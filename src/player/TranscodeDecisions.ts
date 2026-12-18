import { jwtDecode } from "jwt-decode";
import type { SubsonicClient } from "@/lib/subsonic/client";
import type { ClientInfo, TranscodeDecision } from "@/lib/subsonic/types";

/**
 * Transcoding decisions, done the way Navidrome's own web UI does them:
 * probe the browser's codecs with canPlayType, send that profile to getTranscodeDecision,
 * cache each decision until its transcodeParams JWT is about to expire, and stream through
 * getTranscodeStream (or plain stream when the server returns no params).
 */

const CODEC_PROBES = [
    { codec: "mp3", container: "mp3", mime: ['audio/mpeg; codecs="mp3"'] },
    { codec: "opus", container: "ogg", mime: ['audio/ogg; codecs="opus"'] },
    { codec: "vorbis", container: "ogg", mime: ['audio/ogg; codecs="vorbis"'] },
    { codec: "flac", container: "flac", mime: ["audio/flac", 'audio/flac; codecs="flac"'] },
    { codec: "wav", container: "wav", mime: ['audio/wav; codecs="1"'] },
    { codec: "alac", container: "mp4", mime: ['audio/mp4; codecs="alac"'] },
    { codec: "aac", container: "mp4", mime: ['audio/mp4; codecs="mp4a.40.2"'] },
];

/** Transcode targets in preference order; mp3 is always kept as the universal fallback. */
const TRANSCODE_CODECS = ["flac", "opus", "mp3"];
/** Safari can't stream non-seekable Ogg or FLAC transcodes reliably. */
const SAFARI_TRANSCODE_CODECS = ["mp3"];

function canPlay(audio: HTMLAudioElement, mimes: string[]) {
    return mimes.some((m) => {
        const r = audio.canPlayType(m);
        return r === "probably" || r === "maybe";
    });
}

function isSafari() {
    const ua = navigator.userAgent;
    return ua.includes("Safari") && !ua.includes("Chrome") && !ua.includes("Chromium");
}

export function detectBrowserProfile(maxBitrateKbps = 0): ClientInfo {
    const audio = new Audio();
    const directPlayProfiles = CODEC_PROBES.filter((p) => canPlay(audio, p.mime)).map((p) => ({
        containers: [p.container],
        audioCodecs: [p.codec],
        protocols: ["http"],
    }));
    const codecs = isSafari() ? SAFARI_TRANSCODE_CODECS : TRANSCODE_CODECS;
    const transcodingProfiles = codecs.flatMap((codec) => {
        const probe = CODEC_PROBES.find((p) => p.codec === codec);
        if (!probe || !(canPlay(audio, probe.mime) || codec === "mp3")) return [];
        return [{ container: probe.container, audioCodec: codec, protocol: "http" }];
    });
    return {
        name: "lnmc",
        platform: navigator.userAgent,
        maxAudioBitrate: maxBitrateKbps ? maxBitrateKbps * 1000 : 0,
        maxTranscodingAudioBitrate: maxBitrateKbps ? maxBitrateKbps * 1000 : 0,
        directPlayProfiles,
        transcodingProfiles,
        codecProfiles: [],
    };
}

function jwtExp(token: string | undefined): number | null {
    if (!token) return null;
    try {
        const p = jwtDecode<{ exp?: number }>(token);
        return typeof p.exp === "number" ? p.exp : null;
    } catch {
        return null;
    }
}

export interface ResolvedSource {
    url: string;
    /** True when the server re-encodes: seeking then needs a new request with an offset. */
    transcoded: boolean;
    /** Identifies the format, so a cached copy made under another profile isn't reused. */
    formatKey: string;
    decision: TranscodeDecision | null;
}

export class TranscodeDecisions {
    private cache = new Map<string, TranscodeDecision>();
    private inflight = new Map<string, Promise<TranscodeDecision | null>>();
    private profile: ClientInfo | null = null;
    private supported = true;

    constructor(private client: SubsonicClient) {}

    setProfile(p: ClientInfo) {
        this.profile = p;
        this.cache.clear();
    }

    /** Disable when the server lacks the `transcoding` extension. */
    setSupported(on: boolean) {
        this.supported = on;
    }

    private fresh(d: TranscodeDecision) {
        const exp = jwtExp(d.transcodeParams);
        // No JWT (non-Navidrome servers): keep it for the session.
        if (exp == null) return true;
        return Date.now() < (exp - 60) * 1000;
    }

    async get(songId: string): Promise<TranscodeDecision | null> {
        if (!this.supported || !this.profile) return null;
        const hit = this.cache.get(songId);
        if (hit && this.fresh(hit)) return hit;
        const pending = this.inflight.get(songId);
        if (pending) return pending;
        const p = this.client
            .getTranscodeDecision(songId, this.profile)
            .then((d) => {
                this.cache.set(songId, d);
                return d;
            })
            .catch(() => null)
            .finally(() => this.inflight.delete(songId));
        this.inflight.set(songId, p);
        return p;
    }

    prefetch(ids: string[]) {
        return Promise.allSettled(ids.map((id) => this.get(id)));
    }

    async resolve(songId: string, offset = 0): Promise<ResolvedSource> {
        const d = await this.get(songId);
        if (!d?.transcodeParams) {
            return { url: this.client.streamUrl(songId, offset ? { timeOffset: Math.floor(offset) } : {}), transcoded: false, formatKey: "raw", decision: d };
        }
        const t = d.canDirectPlay ? d.sourceStream : d.transcodeStream;
        return {
            url: this.client.transcodeStreamUrl(songId, d.transcodeParams, offset),
            transcoded: !d.canDirectPlay,
            formatKey: d.canDirectPlay ? "raw" : `${t?.codec ?? "x"}-${t?.audioBitrate ?? 0}`,
            decision: d,
        };
    }
}
