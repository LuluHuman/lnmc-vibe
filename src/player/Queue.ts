import type { Song } from "@/lib/subsonic/types";
import { Store } from "./Store";

export type ContextType = "album" | "playlist" | "artist" | "genre" | "songs" | "radio" | "search" | "favorites" | "queue";

export interface PlayContext {
    type: ContextType;
    id?: string;
    name: string;
    href?: string;
}

export interface QueueItem {
    uid: string;
    song: Song;
    /** "context" = from the album/playlist being played; "queue" = added by the user ("Next in queue"). */
    source: "context" | "queue";
    /** For context items: position in the play order when last played. */
    pos?: number;
}

export type RepeatMode = "off" | "all" | "one";

export interface QueueSnapshot {
    current: QueueItem | null;
    context: PlayContext | null;
    /** User-added tracks, played before the rest of the context. */
    userQueue: QueueItem[];
    /** Remaining context tracks in play order (wraps when repeat = all). */
    contextUpcoming: QueueItem[];
    /** Most recent last. */
    history: QueueItem[];
    shuffle: boolean;
    repeat: RepeatMode;
}

const HISTORY_LIMIT = 200;
const UPCOMING_SNAPSHOT_LIMIT = 200;
const STORAGE_KEY = "lnmc.queue.v1";

let uidCounter = 0;
const newUid = (p: string) => `${p}${Date.now().toString(36)}${(uidCounter++).toString(36)}`;

function shuffled<T>(arr: T[]): T[] {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/** Fields kept when persisting (full songs with contributors can be large). */
function slim(s: Song): Song {
    const { id, title, album, albumId, artist, artistId, artists, displayArtist, coverArt, duration, suffix, bitRate, contentType, starred, track, discNumber, year, replayGain } = s;
    return { id, title, album, albumId, artist, artistId, artists, displayArtist, coverArt, duration, suffix, bitRate, contentType, starred, track, discNumber, year, replayGain };
}

/**
 * The play queue. Responsibilities: holding the loaded context (album / playlist / …) and the
 * user's own queue, moving forward and backward through them, and reporting previous / next tracks.
 * It never touches audio.
 */
export class Queue extends Store<QueueSnapshot> {
    private context: PlayContext | null = null;
    private contextItems: QueueItem[] = [];
    /** Play order: indices into contextItems. */
    private order: number[] = [];
    /** Position in `order` of the latest context item played (-1 = none yet). */
    private pos = -1;
    private userQueue: QueueItem[] = [];
    private current: QueueItem | null = null;
    private history: QueueItem[] = [];
    private shuffle = false;
    private repeat: RepeatMode = "off";

    protected buildSnapshot(): QueueSnapshot {
        return {
            current: this.current,
            context: this.context,
            userQueue: this.userQueue.slice(),
            contextUpcoming: this.contextAhead(UPCOMING_SNAPSHOT_LIMIT),
            history: this.history.slice(-50),
            shuffle: this.shuffle,
            repeat: this.repeat,
        };
    }

    /* ---------------- Reading ---------------- */

    getCurrent() {
        return this.current;
    }

    getContext() {
        return this.context;
    }

    getRepeat() {
        return this.repeat;
    }

    /** Context items after the current position, wrapping around when repeat = all. */
    private contextAhead(limit: number): QueueItem[] {
        const out: QueueItem[] = [];
        for (let p = this.pos + 1; p < this.order.length && out.length < limit; p++) out.push(this.contextItems[this.order[p]]);
        if (this.repeat === "all") {
            for (let p = 0; p <= this.pos && out.length < limit; p++) out.push(this.contextItems[this.order[p]]);
        }
        return out;
    }

    /** The next `n` tracks in the order they will play. */
    getNext(n: number): QueueItem[] {
        if (this.repeat === "one" && this.current) return [this.current];
        return [...this.userQueue, ...this.contextAhead(n)].slice(0, n);
    }

    /** The previous `n` tracks, most recent first. */
    getPrevious(n: number): QueueItem[] {
        return this.history.slice(-n).reverse();
    }

    hasNext() {
        return this.userQueue.length > 0 || this.contextAhead(1).length > 0;
    }

    /* ---------------- Loading ---------------- */

    /** Replace the context and start at `startIndex`. The user queue is kept, like Spotify. */
    loadContext(context: PlayContext, songs: Song[], startIndex = 0, opts: { shuffle?: boolean } = {}): QueueItem | null {
        if (!songs.length) return null;
        if (opts.shuffle !== undefined) this.shuffle = opts.shuffle;
        this.pushHistory(this.current);
        this.context = context;
        this.contextItems = songs.map((song) => ({ uid: newUid("c"), song, source: "context" as const }));
        const start = Math.min(Math.max(startIndex, 0), songs.length - 1);
        const identity = songs.map((_, i) => i);
        if (this.shuffle) {
            // Shuffling from a specific track keeps it first; shuffle-play picks a random start.
            const first = opts.shuffle && startIndex === 0 ? Math.floor(Math.random() * songs.length) : start;
            this.order = [first, ...shuffled(identity.filter((i) => i !== first))];
            this.pos = 0;
        } else {
            this.order = identity;
            this.pos = start;
        }
        this.current = this.markPos(this.contextItems[this.order[this.pos]], this.pos);
        this.changed();
        return this.current;
    }

    playNext(songs: Song[]) {
        this.userQueue.unshift(...songs.map((song) => ({ uid: newUid("q"), song, source: "queue" as const })));
        this.changed();
    }

    addToQueue(songs: Song[]) {
        this.userQueue.push(...songs.map((song) => ({ uid: newUid("q"), song, source: "queue" as const })));
        this.changed();
    }

    /** With nothing loaded yet, adding to the queue should start something. */
    isEmpty() {
        return !this.current && this.userQueue.length === 0;
    }

    /* ---------------- Moving ---------------- */

    /**
     * Advance. `auto` = the track ended by itself (repeat-one replays it).
     * Returns the new current item, or null at the end of the queue (current stays as is).
     */
    next(auto = false): QueueItem | null {
        if (auto && this.repeat === "one" && this.current) return this.current;

        if (this.userQueue.length) {
            this.pushHistory(this.current);
            this.current = this.userQueue.shift()!;
            this.changed();
            return this.current;
        }
        if (this.pos + 1 < this.order.length) {
            this.pushHistory(this.current);
            this.pos++;
        } else if ((this.repeat === "all" || (this.repeat === "one" && !auto)) && this.order.length) {
            this.pushHistory(this.current);
            if (this.shuffle) this.order = shuffled(this.order);
            this.pos = 0;
        } else {
            return null;
        }
        this.current = this.markPos(this.contextItems[this.order[this.pos]], this.pos);
        this.changed();
        return this.current;
    }

    previous(): QueueItem | null {
        const prev = this.history.pop();
        if (!prev) return null;
        const cur = this.current;
        if (cur?.source === "queue") this.userQueue.unshift(cur);
        else if (cur?.source === "context") this.pos = Math.max(-1, (cur.pos ?? this.pos) - 1);
        if (prev.source === "context" && prev.pos !== undefined && this.order[prev.pos] !== undefined) this.pos = prev.pos;
        this.current = prev;
        this.changed();
        return prev;
    }

    /** Jump to any upcoming or previous item by uid. */
    jumpTo(uid: string): QueueItem | null {
        const qi = this.userQueue.findIndex((i) => i.uid === uid);
        if (qi >= 0) {
            this.pushHistory(this.current);
            this.current = this.userQueue[qi];
            this.userQueue = this.userQueue.slice(qi + 1);
            this.changed();
            return this.current;
        }
        const ci = this.contextItems.findIndex((i) => i.uid === uid);
        if (ci >= 0) {
            this.pushHistory(this.current);
            this.pos = this.order.indexOf(ci);
            this.current = this.markPos(this.contextItems[ci], this.pos);
            this.changed();
            return this.current;
        }
        const hi = this.history.findIndex((i) => i.uid === uid);
        if (hi >= 0) {
            const item = this.history[hi];
            this.history.splice(hi, 1);
            this.pushHistory(this.current);
            if (item.source === "context" && item.pos !== undefined) this.pos = item.pos;
            this.current = item;
            this.changed();
            return item;
        }
        return null;
    }

    remove(uid: string) {
        const before = this.userQueue.length;
        this.userQueue = this.userQueue.filter((i) => i.uid !== uid);
        if (this.userQueue.length === before) {
            const ci = this.contextItems.findIndex((i) => i.uid === uid);
            const p = this.order.indexOf(ci);
            if (ci >= 0 && p > this.pos) this.order.splice(p, 1);
        }
        this.changed();
    }

    /** Move a user-queue item to a new index within the user queue. */
    moveInUserQueue(uid: string, to: number) {
        const from = this.userQueue.findIndex((i) => i.uid === uid);
        if (from < 0) return;
        const [item] = this.userQueue.splice(from, 1);
        this.userQueue.splice(Math.max(0, Math.min(to, this.userQueue.length)), 0, item);
        this.changed();
    }

    clearUserQueue() {
        this.userQueue = [];
        this.changed();
    }

    clear() {
        this.context = null;
        this.contextItems = [];
        this.order = [];
        this.pos = -1;
        this.userQueue = [];
        this.current = null;
        this.history = [];
        this.changed();
    }

    /* ---------------- Modes ---------------- */

    setShuffle(on: boolean) {
        if (on === this.shuffle) return;
        this.shuffle = on;
        const curIdx = this.current?.source === "context" ? this.contextItems.indexOf(this.current) : -1;
        const identity = this.contextItems.map((_, i) => i);
        if (on) {
            this.order = curIdx >= 0 ? [curIdx, ...shuffled(identity.filter((i) => i !== curIdx))] : shuffled(identity);
            this.pos = curIdx >= 0 ? 0 : -1;
        } else {
            this.order = identity;
            this.pos = curIdx >= 0 ? curIdx : this.contextItems.indexOf(this.contextItems[this.order[this.pos]] ?? this.contextItems[0]);
        }
        if (this.current?.source === "context") this.current = this.markPos(this.current, this.pos);
        this.changed();
    }

    setRepeat(mode: RepeatMode) {
        this.repeat = mode;
        this.changed();
    }

    /** Patch song metadata everywhere it appears (e.g. after starring). */
    updateSong(id: string, patch: Partial<Song>) {
        const apply = (i: QueueItem) => {
            if (i.song.id === id) i.song = { ...i.song, ...patch };
        };
        this.contextItems.forEach(apply);
        this.userQueue.forEach(apply);
        this.history.forEach(apply);
        if (this.current) apply(this.current);
        this.changed();
    }

    /* ---------------- Persistence ---------------- */

    save() {
        if (typeof localStorage === "undefined") return;
        try {
            const curCtx = this.current?.source === "context" ? this.contextItems.indexOf(this.current) : -1;
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                    context: this.context,
                    songs: this.contextItems.map((i) => slim(i.song)),
                    order: this.order,
                    pos: this.pos,
                    queue: this.userQueue.map((i) => slim(i.song)),
                    current: this.current && curCtx < 0 ? slim(this.current.song) : null,
                    curCtx,
                    shuffle: this.shuffle,
                    repeat: this.repeat,
                }),
            );
        } catch {
            /* quota: ignore */
        }
    }

    restore(): boolean {
        if (typeof localStorage === "undefined") return false;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return false;
            const d = JSON.parse(raw);
            this.context = d.context;
            this.contextItems = (d.songs as Song[]).map((song) => ({ uid: newUid("c"), song, source: "context" as const }));
            this.order = d.order;
            this.pos = d.pos;
            this.userQueue = (d.queue as Song[]).map((song) => ({ uid: newUid("q"), song, source: "queue" as const }));
            this.shuffle = !!d.shuffle;
            this.repeat = d.repeat ?? "off";
            if (d.curCtx >= 0) this.current = this.markPos(this.contextItems[d.curCtx], this.pos);
            else if (d.current) this.current = { uid: newUid("q"), song: d.current, source: "queue" };
            this.changed();
            return !!this.current;
        } catch {
            return false;
        }
    }

    /* ---------------- Internals ---------------- */

    private markPos(item: QueueItem, pos: number): QueueItem {
        item.pos = pos;
        return item;
    }

    private pushHistory(item: QueueItem | null) {
        if (!item) return;
        this.history.push(item);
        if (this.history.length > HISTORY_LIMIT) this.history.splice(0, this.history.length - HISTORY_LIMIT);
    }
}
