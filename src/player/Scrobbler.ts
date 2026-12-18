import type { SubsonicClient } from "@/lib/subsonic/client";
import type { Song } from "@/lib/subsonic/types";

/**
 * Scrobbling. Counts how long a track has *actually* been listened to: wall-clock time while
 * playing, independent of the playhead, so seeking never changes it. The scrobble is sent once
 * that time reaches min(50% of the duration, 2 minutes).
 *
 * Now-playing state goes to the OpenSubsonic playbackReport extension (with ignoreScrobble, since
 * this class decides when a play counts), or to scrobble?submission=false on older servers.
 */
const MAX_THRESHOLD_MS = 2 * 60 * 1000;
const HEARTBEAT_MS = 30_000;

export class Scrobbler {
    private song: Song | null = null;
    private startedAt = 0; // epoch ms when the track began (scrobble timestamp)
    private listenedMs = 0; // accumulated while paused
    private playingSince: number | null = null; // epoch ms of the last resume
    private scrobbled = false;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private heartbeat: ReturnType<typeof setInterval> | null = null;
    private usePlaybackReport = false;

    constructor(
        private client: SubsonicClient,
        /** Position for now-playing reports only. Never used for the threshold. */
        private getPositionMs: () => number,
        /** Wall clock (injectable for tests). */
        private now: () => number = () => Date.now(),
    ) {}

    setPlaybackReportSupported(on: boolean) {
        this.usePlaybackReport = on;
    }

    private threshold() {
        const dur = (this.song?.duration ?? 0) * 1000;
        return dur > 0 ? Math.min(dur * 0.5, MAX_THRESHOLD_MS) : MAX_THRESHOLD_MS;
    }

    /** Wall-clock listening time so far. */
    listened(now = this.now()) {
        return this.listenedMs + (this.playingSince !== null ? now - this.playingSince : 0);
    }

    /** A new track became current. */
    trackStarted(song: Song, playing: boolean) {
        this.finish();
        this.song = song;
        this.startedAt = this.now();
        this.listenedMs = 0;
        this.scrobbled = false;
        this.playingSince = null;
        this.report("starting");
        if (playing) this.resumed();
    }

    resumed() {
        if (!this.song || this.playingSince !== null) return;
        this.playingSince = this.now();
        this.schedule();
        this.report("playing");
        this.heartbeat ??= setInterval(() => this.report("playing"), HEARTBEAT_MS);
    }

    paused() {
        if (!this.song || this.playingSince === null) return;
        this.listenedMs = this.listened();
        this.playingSince = null;
        this.clearTimer();
        this.check();
        this.report("paused");
        this.stopHeartbeat();
    }

    /** Seeks are reported for now-playing accuracy but never touch the listened time. */
    seeked() {
        if (this.song) this.report(this.playingSince !== null ? "playing" : "paused");
    }

    /** The track is done (ended, skipped or replaced). */
    finish(keepalive = false) {
        if (!this.song) return;
        if (this.playingSince !== null) {
            this.listenedMs = this.listened();
            this.playingSince = null;
        }
        this.clearTimer();
        this.stopHeartbeat();
        this.check();
        this.report("stopped", keepalive);
        this.song = null;
    }

    private schedule() {
        this.clearTimer();
        if (this.scrobbled) return;
        const remaining = this.threshold() - this.listened();
        this.timer = setTimeout(() => this.check(), Math.max(0, remaining) + 50);
    }

    private check() {
        if (!this.song || this.scrobbled) return;
        if (this.listened() < this.threshold()) {
            // Timers can fire early in throttled tabs: reschedule.
            if (this.playingSince !== null) this.schedule();
            return;
        }
        this.scrobbled = true;
        this.clearTimer();
        void this.client.scrobble(this.song.id, this.startedAt, true).catch(() => undefined);
    }

    private report(state: "starting" | "playing" | "paused" | "stopped", keepalive = false) {
        const song = this.song;
        if (!song) return;
        if (this.usePlaybackReport) {
            void this.client
                .reportPlayback(song.id, this.getPositionMs(), state, { ignoreScrobble: true, keepalive })
                .catch(() => undefined);
        } else if (state === "starting") {
            void this.client.scrobble(song.id, this.now(), false).catch(() => undefined);
        }
    }

    private clearTimer() {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
    }

    private stopHeartbeat() {
        if (this.heartbeat) clearInterval(this.heartbeat);
        this.heartbeat = null;
    }
}
