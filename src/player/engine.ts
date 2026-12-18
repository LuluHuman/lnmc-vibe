import { SubsonicClient } from "@/lib/subsonic/client";
import type { ClientCredentials, Song } from "@/lib/subsonic/types";
import { songArtistText } from "@/lib/format";
import { Player, type SourceProvider } from "./Player";
import { Queue, type PlayContext } from "./Queue";
import { Scrobbler } from "./Scrobbler";
import { Settings } from "./Settings";
import { SmartFade } from "./SmartFade";
import { TrackCache } from "./TrackCache";
import { TranscodeDecisions, detectBrowserProfile } from "./TranscodeDecisions";

/** How many upcoming tracks get their decision fetched and audio downloaded ahead. */
const LOOKAHEAD = 3;

/**
 * Wires the pieces together: Queue (what plays), Player (audio), Scrobbler (listen time),
 * TranscodeDecisions + TrackCache (where the bytes come from), SmartFade (AudioMuse) and the
 * Media Session. Each class keeps its own single job; this file only connects them.
 */
export class Engine {
    readonly client: SubsonicClient;
    readonly queue = new Queue();
    readonly settings = new Settings();
    readonly decisions: TranscodeDecisions;
    readonly cache: TrackCache;
    readonly smart = new SmartFade();
    readonly player: Player;
    readonly scrobbler: Scrobbler;
    private saveTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(creds: ClientCredentials) {
        this.client = new SubsonicClient(creds);
        this.decisions = new TranscodeDecisions(this.client);
        this.cache = new TrackCache(this.decisions, LOOKAHEAD);

        const sources: SourceProvider = {
            resolve: async (songId, offset) => {
                const cached = await this.cache.objectUrl(songId);
                if (cached) return { url: cached, transcoded: false, objectUrl: true, offset: 0 };
                const first = await this.decisions.resolve(songId);
                if (first.transcoded && offset > 0) {
                    const withOffset = await this.decisions.resolve(songId, offset);
                    return { url: withOffset.url, transcoded: true, objectUrl: false, offset: Math.floor(offset) };
                }
                return { url: first.url, transcoded: first.transcoded, objectUrl: false, offset: 0 };
            },
        };

        this.player = new Player(this.queue, sources, this.smart);
        this.scrobbler = new Scrobbler(this.client, () => this.player.getPosition() * 1000);
    }

    /** Browser-only setup: codec profile, server features, restore, media session. */
    async init() {
        const s = this.settings.get();
        this.decisions.setProfile(detectBrowserProfile(s.maxBitrate));
        this.applyCrossfade();
        this.settings.subscribe(() => {
            const cur = this.settings.get();
            this.decisions.setProfile(detectBrowserProfile(cur.maxBitrate));
            this.applyCrossfade();
        });

        this.player.on((e) => {
            switch (e.type) {
                case "trackchange":
                    if (e.item) this.scrobbler.trackStarted(e.item.song, false);
                    else this.scrobbler.finish();
                    this.updateMediaMetadata();
                    this.lookahead();
                    break;
                case "play":
                    this.scrobbler.resumed();
                    break;
                case "pause":
                    this.scrobbler.paused();
                    break;
                case "seek":
                    this.scrobbler.seeked();
                    break;
                case "ended":
                    this.scrobbler.finish();
                    break;
            }
        });
        // Buffering / resuming from the element also count as play/pause for listen time.
        let lastStatus = this.player.getSnapshot().status;
        this.player.subscribe(() => {
            const snap = this.player.getSnapshot();
            if (snap.status !== lastStatus) {
                if (snap.status === "playing") this.scrobbler.resumed();
                else if (lastStatus === "playing") this.scrobbler.paused();
                lastStatus = snap.status;
            }
            this.updateMediaPosition();
        });
        this.queue.subscribe(() => {
            this.lookahead();
            this.scheduleSave();
        });

        window.addEventListener("pagehide", () => {
            this.queue.save();
            this.scrobbler.finish(true);
        });

        this.setupMediaSession();

        try {
            const ext = await this.client.extensions();
            const has = (n: string) => ext.some((e) => e.name === n);
            this.decisions.setSupported(has("transcoding"));
            this.scrobbler.setPlaybackReportSupported(has("playbackReport"));
        } catch {
            this.decisions.setSupported(false);
        }

        if (this.queue.restore()) {
            const cur = this.queue.getCurrent();
            if (cur) void this.player.playItem(cur, { autoplay: false });
        }
    }

    private applyCrossfade() {
        const s = this.settings.get();
        this.player.setCrossfade({ seconds: s.crossfadeSeconds, smart: s.smartCrossfade });
    }

    private scheduleSave() {
        if (this.saveTimer) clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => this.queue.save(), 800);
    }

    /** Fetch decisions and download audio for the next tracks. */
    private lookahead() {
        const cur = this.queue.getCurrent();
        const ids = this.queue
            .getNext(LOOKAHEAD + 1)
            .map((i) => i.song.id)
            .filter((id) => id !== cur?.song.id);
        void this.decisions.prefetch(ids.slice(0, LOOKAHEAD));
        void this.cache.update(cur?.song.id, ids);
    }

    /* ------------------------------------------------------------------ */
    /* High-level actions used by the UI                                  */
    /* ------------------------------------------------------------------ */

    playContext(context: PlayContext, songs: Song[], index = 0, opts: { shuffle?: boolean } = {}) {
        const item = this.queue.loadContext(context, songs, index, opts);
        if (item) void this.player.playItem(item);
    }

    playNext(songs: Song[]) {
        if (this.queue.isEmpty()) return this.playContext({ type: "queue", name: "Queue" }, songs);
        this.queue.playNext(songs);
    }

    addToQueue(songs: Song[]) {
        if (this.queue.isEmpty()) return this.playContext({ type: "queue", name: "Queue" }, songs);
        this.queue.addToQueue(songs);
    }

    async toggleStar(song: Song) {
        const starred = !song.starred;
        await (starred ? this.client.star({ id: song.id }) : this.client.unstar({ id: song.id }));
        this.queue.updateSong(song.id, { starred: starred ? new Date().toISOString() : undefined });
        return starred;
    }

    /* ---- loaders for context menus / play buttons outside a track list ---- */

    async songsForAlbum(id: string) {
        const a = await this.client.getAlbum(id);
        return { context: { type: "album" as const, id, name: a.name, href: `/albums/${id}` }, songs: a.song ?? [] };
    }

    async songsForPlaylist(id: string) {
        const p = await this.client.getPlaylist(id);
        return { context: { type: "playlist" as const, id, name: p.name, href: `/playlists/${id}` }, songs: p.entry ?? [] };
    }

    async songsForArtist(id: string, name: string) {
        const top = await this.client.getTopSongs(name, 50).catch(() => []);
        let songs = top;
        if (!songs.length) {
            const a = await this.client.getArtist(id);
            const albums = await Promise.all((a.album ?? []).slice(0, 20).map((al) => this.client.getAlbum(al.id)));
            songs = albums.flatMap((al) => al.song ?? []);
        }
        if (!songs.length) {
            // Track artist only (no album-artist albums): find their songs by name, keep exact credits.
            const r = await this.client.search(name, { artist: 0, album: 0, song: 200 }).catch(() => ({ song: [] as Song[] }));
            songs = (r.song ?? []).filter((s) => s.artists?.some((x) => x.id === id) || s.artistId === id);
        }
        return { context: { type: "artist" as const, id, name, href: `/artists/${id}` }, songs };
    }

    async startRadio(song: Song) {
        const similar = await this.client.getSimilarSongs(song.id, 50).catch(() => []);
        this.playContext({ type: "radio", id: song.id, name: `${song.title} Radio` }, [song, ...similar.filter((s) => s.id !== song.id)]);
    }

    /* ------------------------------------------------------------------ */
    /* Media Session                                                      */
    /* ------------------------------------------------------------------ */

    private setupMediaSession() {
        if (!("mediaSession" in navigator)) return;
        const ms = navigator.mediaSession;
        const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
            try {
                ms.setActionHandler(a, h);
            } catch {
                /* unsupported action */
            }
        };
        set("play", () => void this.player.play());
        set("pause", () => this.player.pause());
        set("stop", () => this.player.stop());
        set("nexttrack", () => void this.player.next());
        set("previoustrack", () => void this.player.previous());
        set("seekto", (d) => d.seekTime !== undefined && void this.player.seek(d.seekTime));
        set("seekforward", (d) => void this.player.seek(this.player.getPosition() + (d.seekOffset ?? 10)));
        set("seekbackward", (d) => void this.player.seek(this.player.getPosition() - (d.seekOffset ?? 10)));
    }

    private updateMediaMetadata() {
        if (!("mediaSession" in navigator)) return;
        const song = this.player.getSnapshot().item?.song;
        if (!song) {
            navigator.mediaSession.metadata = null;
            return;
        }
        navigator.mediaSession.metadata = new MediaMetadata({
            title: song.title,
            artist: songArtistText(song),
            album: song.album ?? "",
            artwork: [96, 256, 512].map((size) => ({
                src: this.client.coverUrl(song.coverArt ?? song.albumId, size)!,
                sizes: `${size}x${size}`,
                type: "image/jpeg",
            })),
        });
    }

    private updateMediaPosition() {
        if (!("mediaSession" in navigator)) return;
        const s = this.player.getSnapshot();
        navigator.mediaSession.playbackState = s.status === "playing" || s.status === "buffering" ? "playing" : s.item ? "paused" : "none";
        if (s.duration > 0) {
            try {
                navigator.mediaSession.setPositionState({ duration: s.duration, position: Math.min(this.player.getPosition(), s.duration), playbackRate: s.rate || 1 });
            } catch {
                /* invalid state while loading */
            }
        }
    }
}
