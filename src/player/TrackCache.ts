import type { TranscodeDecisions } from "./TranscodeDecisions";

/**
 * Downloads the next few tracks ahead of time (Cache Storage, falling back to memory) so that
 * skipping and crossfading start instantly and survive a flaky connection.
 * Downloads run one at a time so they never compete with the track that is playing.
 */
const CACHE_NAME = "lnmc-audio-v1";
const keyFor = (songId: string, formatKey: string) => `https://lnmc.cache/audio/${songId}/${formatKey}`;

export class TrackCache {
    private memory = new Map<string, Blob>();
    private keep = new Set<string>();
    private queue: string[] = [];
    private running = false;
    private controller: AbortController | null = null;
    private downloading: string | null = null;
    private ready = new Map<string, string>(); // songId -> cache key

    constructor(
        private decisions: TranscodeDecisions,
        private size = 3,
    ) {}

    private async store(): Promise<Cache | null> {
        if (typeof caches === "undefined") return null;
        try {
            return await caches.open(CACHE_NAME);
        } catch {
            return null;
        }
    }

    /** Keep `current` and the next `size` tracks; drop everything else. */
    async update(currentId: string | undefined, upcomingIds: string[]) {
        const want = upcomingIds.filter((id) => id !== currentId).slice(0, this.size);
        this.keep = new Set([...(currentId ? [currentId] : []), ...want]);
        this.queue = want.filter((id) => !this.ready.has(id));
        // The download in progress may no longer be wanted.
        if (this.controller && this.downloading && !this.keep.has(this.downloading)) this.controller.abort();
        await this.evict();
        void this.pump();
    }

    private async evict() {
        for (const [songId, key] of this.ready) {
            if (this.keep.has(songId)) continue;
            this.ready.delete(songId);
            this.memory.delete(key);
            const c = await this.store();
            await c?.delete(key);
        }
    }

    private async pump() {
        if (this.running) return;
        this.running = true;
        try {
            while (this.queue.length) {
                const songId = this.queue.shift()!;
                if (!this.keep.has(songId) || this.ready.has(songId)) continue;
                const src = await this.decisions.resolve(songId);
                const key = keyFor(songId, src.formatKey);
                const c = await this.store();
                if (c && (await c.match(key))) {
                    this.ready.set(songId, key);
                    continue;
                }
                this.controller = new AbortController();
                this.downloading = songId;
                try {
                    const res = await fetch(src.url, { signal: this.controller.signal });
                    if (!res.ok) continue;
                    const blob = await res.blob();
                    if (!this.keep.has(songId)) continue;
                    if (c) {
                        await c.put(key, new Response(blob, { headers: { "Content-Type": blob.type || res.headers.get("Content-Type") || "audio/mpeg" } }));
                    } else {
                        this.memory.set(key, blob);
                    }
                    this.ready.set(songId, key);
                } catch {
                    /* aborted or network error: it will stream instead */
                } finally {
                    this.controller = null;
                    this.downloading = null;
                }
            }
        } finally {
            this.running = false;
        }
    }

    /** An object URL for a cached track, or null. The caller revokes it. */
    async objectUrl(songId: string): Promise<string | null> {
        const key = this.ready.get(songId);
        if (!key) return null;
        let blob = this.memory.get(key) ?? null;
        if (!blob) {
            const c = await this.store();
            const res = await c?.match(key);
            if (res) blob = await res.blob();
        }
        return blob ? URL.createObjectURL(blob) : null;
    }

    has(songId: string) {
        return this.ready.has(songId);
    }

    /** Remove stale entries from earlier sessions. */
    async purgeAll() {
        this.ready.clear();
        this.memory.clear();
        if (typeof caches !== "undefined") await caches.delete(CACHE_NAME).catch(() => undefined);
    }
}
