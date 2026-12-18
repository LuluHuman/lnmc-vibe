import type { Queue, QueueItem } from "./Queue";
import type { SmartFade, TransitionPlan } from "./SmartFade";
import { Store } from "./Store";

/**
 * The audio player. Responsibilities: play, pause, stop, moving forward / backward through the
 * queue, seeking, and crossfading (regular equal-power or AudioMuse smart transitions).
 *
 * Progress is never stored as a ticking variable. The snapshot holds a static anchor
 * (epoch ms + position at that instant); while playing, position = anchorPosition +
 * (now - anchorEpoch) * rate. While paused the anchor position is the position.
 */

export type PlayerStatus = "idle" | "loading" | "playing" | "paused" | "buffering";

export interface PlayerSnapshot {
    status: PlayerStatus;
    item: QueueItem | null;
    /** Epoch ms when the anchor was taken. */
    anchorEpoch: number;
    /** Position (s) at anchorEpoch. */
    anchorPosition: number;
    rate: number;
    duration: number;
    volume: number;
    muted: boolean;
    transcoded: boolean;
    /** Kind of the crossfade in progress, if any. */
    fading: "regular" | "smart" | null;
    error: string | null;
}

export interface CrossfadeSettings {
    /** Regular crossfade length in seconds; 0 = off. */
    seconds: number;
    /** Use AudioMuse transitions when available. */
    smart: boolean;
}

export interface SourceProvider {
    /** Resolve a playable URL. `offset` is only honoured for transcoded streams. */
    resolve(songId: string, offset: number): Promise<{ url: string; transcoded: boolean; objectUrl: boolean; offset: number }>;
}

interface DeckNodes {
    source: MediaElementAudioSourceNode;
    highpass: BiquadFilterNode;
    bass: BiquadFilterNode;
    mid: BiquadFilterNode;
    high: BiquadFilterNode;
    loudness: GainNode;
    fader: GainNode;
}

class Deck {
    readonly audio: HTMLAudioElement;
    nodes: DeckNodes | null = null;
    item: QueueItem | null = null;
    /** Seconds already skipped by the server (transcoded stream requested with an offset). */
    offset = 0;
    transcoded = false;
    objectUrl: string | null = null;
    rateTimer: ReturnType<typeof setInterval> | null = null;
    /** Bumped on every load so a slow, superseded load can tell it is stale. */
    token = 0;

    constructor() {
        this.audio = new Audio();
        this.audio.crossOrigin = "anonymous";
        this.audio.preload = "auto";
        (this.audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
    }

    position() {
        return this.offset + (this.audio.currentTime || 0);
    }

    attach(ctx: AudioContext, out: AudioNode) {
        if (this.nodes) return;
        const source = ctx.createMediaElementSource(this.audio);
        const highpass = ctx.createBiquadFilter();
        highpass.type = "highpass";
        highpass.frequency.value = 10;
        const bass = ctx.createBiquadFilter();
        bass.type = "lowshelf";
        const mid = ctx.createBiquadFilter();
        mid.type = "peaking";
        const high = ctx.createBiquadFilter();
        high.type = "highshelf";
        const loudness = ctx.createGain();
        const fader = ctx.createGain();
        source.connect(highpass).connect(bass).connect(mid).connect(high).connect(loudness).connect(fader).connect(out);
        this.nodes = { source, highpass, bass, mid, high, loudness, fader };
        this.flat();
    }

    /** Cancel automation and return every stage to neutral. */
    flat(fader = 1) {
        if (this.rateTimer) clearInterval(this.rateTimer);
        this.rateTimer = null;
        this.audio.playbackRate = 1;
        const n = this.nodes;
        if (!n) {
            this.audio.volume = fader;
            return;
        }
        const t = n.fader.context.currentTime;
        for (const p of [n.fader.gain, n.bass.gain, n.mid.gain, n.high.gain, n.highpass.frequency]) p.cancelScheduledValues(t);
        n.fader.gain.setValueAtTime(fader, t);
        n.bass.gain.setValueAtTime(0, t);
        n.mid.gain.setValueAtTime(0, t);
        n.high.gain.setValueAtTime(0, t);
        n.highpass.frequency.setValueAtTime(10, t);
    }

    unload() {
        this.flat();
        this.audio.pause();
        this.audio.removeAttribute("src");
        this.audio.load();
        if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = null;
        this.item = null;
        this.offset = 0;
        this.transcoded = false;
        if (this.nodes) this.nodes.loudness.gain.value = 1;
    }
}

const EQUAL_POWER_STEPS = 64;
const equalPower = (fadeIn: boolean) => {
    const c = new Float32Array(EQUAL_POWER_STEPS);
    for (let i = 0; i < EQUAL_POWER_STEPS; i++) {
        const x = i / (EQUAL_POWER_STEPS - 1);
        c[i] = fadeIn ? Math.sin((x * Math.PI) / 2) : Math.cos((x * Math.PI) / 2);
    }
    return c;
};
const dbCurve = (values: number[]) => Float32Array.from(values.length >= 2 ? values : [values[0] ?? 0, values[0] ?? 0]);

/** Preload the next deck this long before a gapless (no-crossfade) switch. */
const PRELOAD_LEAD_S = 15;
/** "Previous" restarts the track instead when past this point. */
const RESTART_THRESHOLD_S = 3;

type PlayerEvent =
    | { type: "trackchange"; item: QueueItem | null; previous: QueueItem | null; playing: boolean }
    | { type: "play" }
    | { type: "pause" }
    | { type: "seek"; position: number }
    | { type: "ended" };

export class Player extends Store<PlayerSnapshot> {
    private decks: [Deck, Deck];
    private active = 0;
    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;
    private state: PlayerSnapshot = {
        status: "idle",
        item: null,
        anchorEpoch: 0,
        anchorPosition: 0,
        rate: 1,
        duration: 0,
        volume: 1,
        muted: false,
        transcoded: false,
        fading: null,
        error: null,
    };
    private crossfade: CrossfadeSettings = { seconds: 0, smart: false };
    private smartPlan: { key: string; plan: TransitionPlan } | null = null;
    private transitionTimer: ReturnType<typeof setTimeout> | null = null;
    private preloadTimer: ReturnType<typeof setTimeout> | null = null;
    /** The outgoing deck ended while a crossfade was still loading the next track. */
    private endedWhileTransitioning = false;
    /** The queue changed while a transition was in flight (its re-plan was deferred). */
    private queueChangedWhileTransitioning = false;
    private fadeTimer: ReturnType<typeof setTimeout> | null = null;
    private preloaded: string | null = null;
    /** True while the player itself moves the queue / swaps decks: queue listeners must not re-plan then. */
    private transitioning = false;
    private eventListeners = new Set<(e: PlayerEvent) => void>();

    constructor(
        private queue: Queue,
        private sources: SourceProvider,
        private smart: SmartFade,
    ) {
        super();
        // Server render: the engine exists for URLs and state only; audio lives in the browser.
        this.decks = typeof window === "undefined" ? ([null, null] as unknown as [Deck, Deck]) : [new Deck(), new Deck()];
        if (typeof window !== "undefined") this.decks.forEach((d, i) => this.bindDeck(d, i));
        queue.subscribe(() => this.onQueueChanged());
    }

    protected buildSnapshot() {
        return { ...this.state };
    }

    on(fn: (e: PlayerEvent) => void) {
        this.eventListeners.add(fn);
        return () => {
            this.eventListeners.delete(fn);
        };
    }

    private emit(e: PlayerEvent) {
        this.eventListeners.forEach((fn) => fn(e));
    }

    private set(patch: Partial<PlayerSnapshot>) {
        this.state = { ...this.state, ...patch };
        this.changed();
    }

    /** Run a queue mutation made by the player itself without re-entering onQueueChanged. */
    private moveQueue<T>(fn: () => T): T {
        const was = this.transitioning;
        this.transitioning = true;
        try {
            return fn();
        } finally {
            this.transitioning = was;
        }
    }

    private get deck() {
        return this.decks[this.active];
    }

    private get other() {
        return this.decks[1 - this.active];
    }

    /* ------------------------------------------------------------------ */
    /* Clock                                                              */
    /* ------------------------------------------------------------------ */

    /** Current position from the static anchor. */
    getPosition(now = Date.now()): number {
        const s = this.state;
        const p = s.status === "playing" ? s.anchorPosition + ((now - s.anchorEpoch) / 1000) * s.rate : s.anchorPosition;
        return s.duration ? Math.min(Math.max(p, 0), s.duration) : Math.max(p, 0);
    }

    /** Re-anchor from the active element (on state-changing events only). */
    private anchor(status?: PlayerStatus) {
        const d = this.deck;
        this.set({
            status: status ?? this.state.status,
            anchorEpoch: Date.now(),
            anchorPosition: d.item ? d.position() : 0,
            rate: d.audio.playbackRate || 1,
        });
    }

    /* ------------------------------------------------------------------ */
    /* Audio graph                                                        */
    /* ------------------------------------------------------------------ */

    /** Created lazily inside a user gesture. Without Web Audio, element volume is used. */
    private ensureGraph() {
        if (this.ctx) {
            if (this.ctx.state === "suspended") void this.ctx.resume();
            return;
        }
        const AC = typeof window !== "undefined" ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
        if (!AC) return;
        try {
            this.ctx = new AC({ latencyHint: "playback" });
            this.master = this.ctx.createGain();
            this.master.connect(this.ctx.destination);
            this.applyVolume();
            this.decks.forEach((d) => d.attach(this.ctx!, this.master!));
        } catch {
            this.ctx = null;
        }
    }

    private applyVolume() {
        const v = this.state.muted ? 0 : this.state.volume;
        if (this.master) this.master.gain.value = v * v; // perceptual curve
        else this.decks.forEach((d) => (d.audio.muted = this.state.muted));
    }

    private bindDeck(d: Deck, index: number) {
        const isActive = () => this.active === index;
        const a = d.audio;
        a.addEventListener("playing", () => isActive() && this.anchor("playing"));
        a.addEventListener("pause", () => {
            if (isActive() && this.state.status !== "loading" && !a.ended) this.anchor("paused");
        });
        a.addEventListener("waiting", () => isActive() && this.state.status === "playing" && this.anchor("buffering"));
        a.addEventListener("seeked", () => isActive() && this.anchor());
        a.addEventListener("ratechange", () => isActive() && this.anchor());
        a.addEventListener("timeupdate", () => {
            // Correct drift only; normal playback needs no state updates.
            if (!isActive() || this.state.status !== "playing") return;
            if (Math.abs(this.getPosition() - d.position()) > 0.35) this.anchor();
        });
        a.addEventListener("durationchange", () => {
            if (isActive() && !this.state.duration && Number.isFinite(a.duration)) this.set({ duration: d.offset + a.duration });
        });
        a.addEventListener("ended", () => isActive() && this.onEnded());
        a.addEventListener("error", () => {
            if (!isActive() || !d.item) return;
            this.set({ error: `Couldn't play “${d.item.song.title}”`, status: "paused" });
            // Skip broken tracks after a moment, like most players.
            setTimeout(() => {
                if (this.deck === d && this.state.error) void this.next(true);
            }, 1500);
        });
    }

    /* ------------------------------------------------------------------ */
    /* Loading                                                            */
    /* ------------------------------------------------------------------ */

    private async loadInto(d: Deck, item: QueueItem, startAt: number): Promise<boolean> {
        d.unload();
        const token = ++d.token;
        d.item = item;
        const src = await this.sources.resolve(item.song.id, startAt);
        if (token !== d.token || d.item !== item) {
            if (src.objectUrl) URL.revokeObjectURL(src.url);
            return false;
        }
        d.objectUrl = src.objectUrl ? src.url : null;
        d.transcoded = src.transcoded;
        d.offset = src.offset;
        d.audio.src = src.url;
        const seekTo = startAt - src.offset;
        if (seekTo > 0.05) {
            await new Promise<void>((resolve) => {
                const go = () => {
                    try {
                        d.audio.currentTime = seekTo;
                    } catch {
                        /* ignore */
                    }
                    resolve();
                };
                if (d.audio.readyState >= 1) go();
                else d.audio.addEventListener("loadedmetadata", go, { once: true });
            });
        }
        return token === d.token;
    }

    /** Start `item` on the active deck (used after the queue loads a context). */
    async playItem(item: QueueItem, opts: { autoplay?: boolean; startAt?: number } = {}) {
        const autoplay = opts.autoplay ?? true;
        if (autoplay) this.ensureGraph();
        this.clearTransitionTimer();
        this.cancelFade();
        this.other.unload();
        this.preloaded = null;
        const previous = this.state.item;
        this.set({
            item,
            status: "loading",
            duration: item.song.duration ?? 0,
            anchorPosition: opts.startAt ?? 0,
            anchorEpoch: Date.now(),
            error: null,
            transcoded: false,
        });
        this.emit({ type: "trackchange", item, previous, playing: autoplay });
        const ok = await this.loadInto(this.deck, item, opts.startAt ?? 0);
        if (!ok) return;
        this.set({ transcoded: this.deck.transcoded });
        if (autoplay) {
            try {
                await this.deck.audio.play();
                this.emit({ type: "play" });
            } catch {
                this.anchor("paused");
            }
        } else {
            this.anchor("paused");
        }
        this.prepareSmartPlan();
        this.scheduleTransition();
    }

    /* ------------------------------------------------------------------ */
    /* Transport                                                          */
    /* ------------------------------------------------------------------ */

    async play() {
        const item = this.state.item ?? this.queue.getCurrent();
        if (!item) return;
        this.ensureGraph();
        if (!this.deck.item) return this.playItem(item, { startAt: this.state.anchorPosition });
        try {
            await this.deck.audio.play();
            if (this.state.fading) await this.other.audio.play().catch(() => undefined);
            this.emit({ type: "play" });
            this.scheduleTransition();
        } catch {
            /* autoplay blocked */
        }
    }

    pause() {
        this.clearTransitionTimer();
        this.deck.audio.pause();
        if (this.state.fading) this.other.audio.pause();
        this.anchor("paused");
        this.emit({ type: "pause" });
    }

    toggle() {
        if (this.state.status === "playing" || this.state.status === "buffering") this.pause();
        else void this.play();
    }

    stop() {
        this.clearTransitionTimer();
        this.cancelFade();
        this.decks.forEach((d) => d.audio.pause());
        const d = this.deck;
        if (d.item && !d.transcoded) d.audio.currentTime = 0;
        else d.unload();
        this.set({ status: this.state.item ? "paused" : "idle", anchorPosition: 0, anchorEpoch: Date.now() });
        this.emit({ type: "pause" });
    }

    async next(auto = false) {
        this.cancelFade();
        const item = this.moveQueue(() => this.queue.next(auto));
        if (!item) {
            this.stop();
            this.emit({ type: "ended" });
            return;
        }
        await this.playItem(item, { autoplay: auto || this.state.status !== "paused" });
    }

    async previous() {
        if (this.getPosition() > RESTART_THRESHOLD_S) return this.seek(0);
        this.cancelFade();
        const item = this.moveQueue(() => this.queue.previous());
        if (!item) return this.seek(0);
        await this.playItem(item, { autoplay: this.state.status !== "paused" });
    }

    async jumpTo(uid: string) {
        this.cancelFade();
        const item = this.moveQueue(() => this.queue.jumpTo(uid));
        if (item) await this.playItem(item);
    }

    async seek(seconds: number) {
        const d = this.deck;
        if (!d.item) return;
        this.cancelFade();
        const dur = this.state.duration || Infinity;
        const t = Math.max(0, Math.min(seconds, dur - 0.25));
        const wasPlaying = this.state.status === "playing" || this.state.status === "buffering";
        if (d.transcoded) {
            // A transcoded stream can't seek by range: request it again from the new offset.
            const item = d.item;
            this.set({ anchorPosition: t, anchorEpoch: Date.now(), status: "loading" });
            const ok = await this.loadInto(d, item, t);
            if (!ok) return;
            if (wasPlaying) await d.audio.play().catch(() => undefined);
            else this.anchor("paused");
        } else {
            d.audio.currentTime = t - d.offset;
            this.set({ anchorPosition: t, anchorEpoch: Date.now() });
        }
        this.emit({ type: "seek", position: t });
        this.scheduleTransition();
    }

    setVolume(v: number) {
        this.set({ volume: Math.max(0, Math.min(1, v)), muted: false });
        this.applyVolume();
    }

    setMuted(m: boolean) {
        this.set({ muted: m });
        this.applyVolume();
    }

    setCrossfade(c: CrossfadeSettings) {
        this.crossfade = c;
        this.prepareSmartPlan();
        this.scheduleTransition();
    }

    /* ------------------------------------------------------------------ */
    /* Transitions                                                        */
    /* ------------------------------------------------------------------ */

    private onQueueChanged() {
        // Song metadata (e.g. starred) may have been patched in place.
        if (this.state.item) this.state = { ...this.state, item: { ...this.state.item } };
        this.changed();
        // The next track may have changed: re-plan (unless the player is the one moving the queue).
        if (this.transitioning) {
            this.queueChangedWhileTransitioning = true;
            return;
        }
        if (!this.state.item || this.state.fading) return;
        const nextId = this.queue.getNext(1)[0]?.song.id ?? null;
        if (this.preloaded && this.preloaded !== nextId) {
            this.other.unload();
            this.preloaded = null;
        }
        this.prepareSmartPlan();
        this.scheduleTransition();
    }

    private pairKey() {
        const cur = this.state.item;
        const next = this.queue.getNext(1)[0];
        if (!cur || !next || next.uid === cur.uid) return null;
        return { key: `${cur.song.id}>${next.song.id}`, from: cur.song.id, to: next.song.id };
    }

    private prepareSmartPlan() {
        if (!this.crossfade.smart) {
            this.smartPlan = null;
            return;
        }
        const pair = this.pairKey();
        if (!pair || this.smartPlan?.key === pair.key) return;
        this.smartPlan = null;
        void this.smart.plan(pair.from, pair.to).then((plan) => {
            if (!plan || this.pairKey()?.key !== pair.key) return;
            this.smartPlan = { key: pair.key, plan };
            // Loudness gain applies to the whole song, so set it as soon as it's known.
            const n = this.deck.nodes;
            if (n && Number.isFinite(plan.from.gain)) n.loudness.gain.setTargetAtTime(plan.from.gain, n.loudness.context.currentTime, 0.5);
            this.scheduleTransition();
        });
    }

    private clearTransitionTimer() {
        if (this.transitionTimer) clearTimeout(this.transitionTimer);
        if (this.preloadTimer) clearTimeout(this.preloadTimer);
        this.transitionTimer = null;
        this.preloadTimer = null;
    }

    /** Compute, from the static clock, when the next transition (or preload) should happen. */
    private scheduleTransition() {
        this.clearTransitionTimer();
        const s = this.state;
        if (this.transitioning || s.status !== "playing" || s.fading || !s.item) return;
        const next = this.queue.getNext(1)[0];
        if (!next || next.uid === s.item.uid) return; // repeat-one / end: handled on "ended"
        const dur = s.duration;
        if (!dur) return;
        const pos = this.getPosition();

        const plan = this.crossfade.smart && this.smartPlan?.key === this.pairKey()?.key ? this.smartPlan?.plan : null;
        let at: number;
        let kind: "smart" | "regular" | "preload";
        if (plan && plan.start > pos) {
            at = plan.start;
            kind = "smart";
        } else if (this.crossfade.seconds > 0 && dur > this.crossfade.seconds * 2 + 1) {
            at = dur - this.crossfade.seconds;
            kind = "regular";
        } else {
            at = dur - PRELOAD_LEAD_S;
            kind = "preload";
        }
        const delay = Math.max(0, ((at - pos) / (s.rate || 1)) * 1000);
        if (kind === "preload" && this.preloaded === next.song.id) return;
        // Load the next track into the idle deck ahead of a crossfade, so the fade starts on time.
        if (kind !== "preload" && this.preloaded !== next.song.id && (!plan || kind !== "smart" || plan.to.start === 0)) {
            const preloadDelay = Math.max(0, ((at - PRELOAD_LEAD_S - pos) / (s.rate || 1)) * 1000);
            this.preloadTimer = setTimeout(() => void this.preload(next), preloadDelay);
        }
        this.transitionTimer = setTimeout(() => {
            if (kind === "preload") void this.preload(next);
            else void this.startCrossfade(kind, kind === "smart" ? (plan ?? null) : null);
        }, delay);
    }

    private async preload(next: QueueItem) {
        if (this.preloaded === next.song.id) return;
        this.preloaded = next.song.id;
        await this.loadInto(this.other, next, 0);
    }

    private onEnded() {
        if (this.state.fading) return;
        if (this.transitioning) {
            // A crossfade is loading the next track: it takes over (or falls back) when done.
            this.endedWhileTransitioning = true;
            return;
        }
        if (this.queue.getRepeat() === "one") {
            this.deck.audio.currentTime = 0;
            void this.deck.audio.play();
            this.emit({ type: "seek", position: 0 });
            return;
        }
        // Gapless-ish: switch to the preloaded deck if it holds the next track.
        const next = this.queue.getNext(1)[0];
        if (next && this.preloaded === next.song.id && this.other.item?.song.id === next.song.id) {
            const item = this.moveQueue(() => this.queue.next(true))!;
            const previous = this.state.item;
            this.deck.unload();
            this.active = 1 - this.active;
            this.preloaded = null;
            this.other.item = null;
            this.deck.item = item;
            this.deck.flat(1);
            this.set({ item, duration: item.song.duration ?? 0, transcoded: this.deck.transcoded, anchorPosition: 0, anchorEpoch: Date.now(), status: "loading" });
            this.emit({ type: "trackchange", item, previous, playing: true });
            void this.deck.audio.play().then(() => {
                this.prepareSmartPlan();
                this.scheduleTransition();
            });
            return;
        }
        void this.next(true);
    }

    private async startCrossfade(kind: "regular" | "smart", plan: TransitionPlan | null) {
        if (this.transitioning || this.state.fading) return;
        this.clearTransitionTimer();
        this.transitioning = true;
        this.endedWhileTransitioning = false;
        this.queueChangedWhileTransitioning = false;
        let started = false;
        try {
            started = await this.crossfadeInto(kind, plan);
        } finally {
            this.transitioning = false;
        }
        // The fade could not start and the old track already ran out: advance normally.
        if (!started && this.endedWhileTransitioning) void this.next(true);
        // The user edited the queue meanwhile: plan again against the new next track.
        else if (!started && this.queueChangedWhileTransitioning) this.onQueueChanged();
        this.endedWhileTransitioning = false;
        this.queueChangedWhileTransitioning = false;
    }

    /** Returns whether the fade started. The queue only advances once the next track is loaded. */
    private async crossfadeInto(kind: "regular" | "smart", plan: TransitionPlan | null): Promise<boolean> {
        const from = this.deck;
        const to = this.other;
        const previous = this.state.item;
        const upcoming = this.queue.getNext(1)[0];
        if (!upcoming || !previous || upcoming.uid === previous.uid) return false;
        this.ensureGraph();

        const startAt = plan ? plan.to.start : 0;
        if (!(to.item?.song.id === upcoming.song.id && startAt === 0 && to.audio.readyState >= 1)) {
            const ok = await this.loadInto(to, upcoming, startAt);
            // Something else (a skip, a new context) took over while loading.
            if (!ok || this.state.item !== previous) return false;
        }
        // The queue may have been edited while loading: only advance if the same track is still next.
        if (this.queue.getNext(1)[0]?.uid !== upcoming.uid) return false;
        const item = this.queue.next(true);
        if (!item || item.uid !== upcoming.uid) return false;
        to.item = item;
        this.preloaded = null;

        // Hand over: the new deck becomes the active one immediately (the UI shows the new track).
        this.active = 1 - this.active;
        const fadeLen = plan ? plan.duration : this.crossfade.seconds;
        this.set({ item, duration: item.song.duration ?? 0, transcoded: to.transcoded, fading: kind, status: "loading", anchorPosition: startAt, anchorEpoch: Date.now(), error: null });
        this.emit({ type: "trackchange", item, previous, playing: true });

        if (plan && from.nodes && to.nodes) this.applySmartCurves(from, to, plan);
        else this.applyEqualPower(from, to, fadeLen);

        await to.audio.play().catch(() => undefined);
        this.fadeTimer = setTimeout(() => this.finishFade(from), fadeLen * 1000 + 100);
        return true;
    }

    private applyEqualPower(from: Deck, to: Deck, seconds: number) {
        if (from.nodes && to.nodes) {
            const t = from.nodes.fader.context.currentTime;
            from.nodes.fader.gain.cancelScheduledValues(t);
            to.nodes.fader.gain.cancelScheduledValues(t);
            from.nodes.fader.gain.setValueCurveAtTime(equalPower(false), t, seconds);
            to.nodes.fader.gain.setValueCurveAtTime(equalPower(true), t, seconds);
            return;
        }
        // No Web Audio: step element volumes.
        const started = Date.now();
        const timer = setInterval(() => {
            const x = Math.min(1, (Date.now() - started) / (seconds * 1000));
            from.audio.volume = Math.cos((x * Math.PI) / 2);
            to.audio.volume = Math.sin((x * Math.PI) / 2);
            if (x >= 1) clearInterval(timer);
        }, 50);
        to.rateTimer = timer;
    }

    /** Play an AudioMuse transition: faders, three-band EQ, high-pass, loudness and tempo glide. */
    private applySmartCurves(from: Deck, to: Deck, plan: TransitionPlan) {
        const ctx = from.nodes!.fader.context;
        const t0 = ctx.currentTime;
        const curveLen = (n: number) => Math.max(plan.step * (n - 1), 0.01);
        const sides: [Deck, TransitionPlan["from"] | TransitionPlan["to"]][] = [
            [from, plan.from],
            [to, plan.to],
        ];
        for (const [deck, side] of sides) {
            const n = deck.nodes!;
            n.bass.frequency.value = plan.filters.bass_hz;
            n.mid.frequency.value = plan.filters.mid_hz;
            n.mid.Q.value = plan.filters.mid_q;
            n.high.frequency.value = plan.filters.high_hz;
            if (Number.isFinite(side.gain)) n.loudness.gain.setValueAtTime(side.gain, t0);
            const automate = (p: AudioParam, values: number[] | null | undefined) => {
                if (!values?.length) return;
                p.cancelScheduledValues(t0);
                p.setValueCurveAtTime(dbCurve(values), t0, curveLen(values.length));
            };
            automate(n.fader.gain, side.volume);
            automate(n.high.gain, side.high_db);
            automate(n.mid.gain, side.mid_db);
            automate(n.bass.gain, side.bass_db);
            // playbackRate is not an AudioParam: step it on the same grid (pitch follows, like a DJ deck).
            if (side.speed?.length && side.speed.some((v) => v !== 1)) {
                const started = performance.now();
                deck.rateTimer = setInterval(() => {
                    const i = Math.min(side.speed.length - 1, Math.floor((performance.now() - started) / 1000 / plan.step));
                    deck.audio.playbackRate = side.speed[i] || 1;
                    if (i >= side.speed.length - 1 && deck.rateTimer) clearInterval(deck.rateTimer);
                }, Math.max(20, plan.step * 1000));
            }
        }
        const hp = plan.to.highpass_hz;
        if (hp?.length) {
            const n = to.nodes!;
            n.highpass.frequency.cancelScheduledValues(t0);
            n.highpass.frequency.setValueCurveAtTime(Float32Array.from(hp.map((v) => Math.max(10, v))), t0, curveLen(hp.length));
        }
    }

    private finishFade(from: Deck) {
        if (this.fadeTimer) clearTimeout(this.fadeTimer);
        this.fadeTimer = null;
        from.unload();
        const keepGain = this.deck.nodes?.loudness.gain.value;
        this.deck.flat(1);
        if (keepGain !== undefined && this.deck.nodes) this.deck.nodes.loudness.gain.value = keepGain;
        this.set({ fading: null });
        this.anchor();
        this.prepareSmartPlan();
        this.scheduleTransition();
    }

    /** Any manual action during a fade completes it at once. */
    private cancelFade() {
        if (!this.state.fading) return;
        this.finishFade(this.other);
    }
}
