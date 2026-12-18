/**
 * OpenSubsonic `getLyricsBySongId` parser (XML or JSON, with or without `enhanced=true`).
 *
 * Produces the same `ParsedLyrics` model as the TTML parser, so <TtmlLyrics> renders both.
 *
 * Mapping:
 *  - structuredLyrics kind="main"           → lines
 *  - structuredLyrics kind="translation"    → line.translation (matched by cueLine index / line position)
 *  - structuredLyrics kind="pronunciation"  → line.transliteration
 *  - cueLine + cue (enhanced)               → word-synced lines; cue byteStart/byteEnd decide spacing
 *  - cueLines sharing an index whose agent has role="bg" (Navidrome: "__nd_bg__|v1") → line.bg
 *  - plain <line start>                     → line-synced (end = next line's start)
 *  - synced="false"                         → static
 *  - offset (ms, positive = lyrics sooner)  → subtracted from every timestamp
 */

import {
    type LyricAgent,
    type LyricLine,
    type LyricWord,
    type LyricsTiming,
    type ParsedLyrics,
    type ParseOptions,
} from "./parseTtml";

/* ------------------------------------------------------------------ */
/* Normalized raw shape (shared by XML and JSON)                       */
/* ------------------------------------------------------------------ */

interface RawCue {
    start?: number;
    end?: number;
    byteStart?: number;
    byteEnd?: number;
    value: string;
}
interface RawCueLine {
    index?: number;
    start?: number;
    end?: number;
    value: string;
    agentId?: string;
    cues: RawCue[];
}
interface RawLine {
    start?: number;
    value: string;
}
interface RawAgent {
    id: string;
    role?: string;
    name?: string;
}
export interface RawStructuredLyrics {
    kind?: string;
    lang?: string;
    synced?: boolean;
    offset?: number;
    displayArtist?: string;
    displayTitle?: string;
    lines: RawLine[];
    cueLines: RawCueLine[];
    agents: RawAgent[];
}

export class SubsonicError extends Error {
    constructor(message: string, public code?: number) {
        super(message);
        this.name = "SubsonicError";
    }
}

const num = (v: unknown): number | undefined => {
    if (v === null || v === undefined || v === "") return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
};
const bool = (v: unknown): boolean | undefined =>
    v === undefined || v === null ? undefined : v === true || v === "true";
const arr = <T>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/* ------------------------------------------------------------------ */
/* JSON                                                                */
/* ------------------------------------------------------------------ */

/* eslint-disable @typescript-eslint/no-explicit-any */
export function normalizeSubsonicJson(input: any): RawStructuredLyrics[] {
    const resp = input?.["subsonic-response"] ?? input;
    if (resp?.status === "failed") {
        throw new SubsonicError(resp.error?.message ?? "Subsonic request failed", resp.error?.code);
    }
    const list = resp?.lyricsList?.structuredLyrics ?? resp?.structuredLyrics ?? (Array.isArray(resp) ? resp : undefined);
    return arr<any>(list).map((s) => ({
        kind: s.kind,
        lang: s.lang,
        synced: bool(s.synced),
        offset: num(s.offset),
        displayArtist: s.displayArtist,
        displayTitle: s.displayTitle,
        lines: arr<any>(s.line).map((l) => ({ start: num(l.start), value: String(l.value ?? "") })),
        agents: arr<any>(s.agents ?? s.agent).map((a) => ({ id: String(a.id), role: a.role, name: a.name })),
        cueLines: arr<any>(s.cueLine).map((cl) => ({
            index: num(cl.index),
            start: num(cl.start),
            end: num(cl.end),
            value: String(cl.value ?? ""),
            agentId: cl.agentId,
            cues: arr<any>(cl.cue).map((c) => ({
                start: num(c.start),
                end: num(c.end),
                byteStart: num(c.byteStart),
                byteEnd: num(c.byteEnd),
                value: String(c.value ?? ""),
            })),
        })),
    }));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ------------------------------------------------------------------ */
/* Cues → words                                                        */
/* ------------------------------------------------------------------ */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Locate each cue in the line text (by UTF-8 byte offsets, falling back to text search). */
function cuesToWords(cl: RawCueLine, shift: number): LyricWord[] {
    const text = cl.value;
    const bytes = encoder.encode(text);
    const charIndex = (byte: number) => decoder.decode(bytes.subarray(0, Math.max(0, Math.min(byte, bytes.length)))).length;

    let cursor = 0;
    const spans = cl.cues.map((c) => {
        let s: number | undefined;
        let e: number | undefined;
        if (c.byteStart !== undefined && c.byteEnd !== undefined && bytes.length > 0) {
            s = charIndex(c.byteStart);
            // Spec examples use an inclusive byteEnd; accept exclusive too by checking which matches the cue text.
            const incl = charIndex(c.byteEnd + 1);
            const excl = charIndex(c.byteEnd);
            const want = c.value.trim();
            e = !want || text.slice(s, incl).trim() === want ? incl : text.slice(s, excl).trim() === want ? excl : incl;
        } else if (c.value) {
            const idx = text.indexOf(c.value, cursor);
            if (idx >= 0) {
                s = idx;
                e = idx + c.value.length;
            }
        }
        if (e !== undefined) cursor = e;
        return { s, e };
    });

    return cl.cues
        .map((c, i): LyricWord => {
            const { s, e } = spans[i];
            const nextStart = spans[i + 1]?.s;
            let trailingSpace: boolean;
            if (e !== undefined) {
                const gap = text.slice(e, nextStart ?? text.length);
                trailingSpace = i < cl.cues.length - 1 ? /\s/.test(gap) : false;
            } else {
                trailingSpace = i < cl.cues.length - 1; // no positions: assume one cue per word
            }
            const begin = (c.start ?? cl.start ?? 0) - shift;
            const end = (c.end ?? cl.cues[i + 1]?.start ?? cl.end ?? (c.start ?? 0) + 500) - shift;
            return {
                begin,
                end: Math.max(end, begin),
                text: (c.value || (s !== undefined && e !== undefined ? text.slice(s, e) : "")).trimEnd(),
                trailingSpace,
            };
        })
        .filter((w) => w.text.length > 0);
}

/* ------------------------------------------------------------------ */
/* Raw → ParsedLyrics                                                  */
/* ------------------------------------------------------------------ */

export interface SubsonicParseOptions {
    /** Preferred language for the main lyrics when several are returned. */
    lang?: string;
    translationLang?: string;
    transliterationLang?: string;
}

const isBgAgent = (agents: RawAgent[], id?: string) =>
    !!id && (id.startsWith("__nd_bg__") || agents.some((ag) => ag.id === id && ag.role?.toLowerCase() === "bg"));

function pick(list: RawStructuredLyrics[], kinds: string[], lang?: string) {
    const ofKind = list.filter((s) => kinds.includes((s.kind ?? "main").toLowerCase()));
    if (!lang) return ofKind[0];
    const l = lang.toLowerCase();
    return ofKind.find((s) => (s.lang ?? "").toLowerCase().startsWith(l)) ?? ofKind[0];
}

/** Text + optional words per key, for translations / pronunciations. */
function keyedLines(s: RawStructuredLyrics | undefined): Map<string, { text: string; words?: LyricWord[] }> {
    const out = new Map<string, { text: string; words?: LyricWord[] }>();
    if (!s) return out;
    const shift = s.offset ?? 0;
    if (s.cueLines.length > 0) {
        s.cueLines.forEach((cl, pos) => {
            if (isBgAgent(s.agents, cl.agentId)) return;
            const key = String(cl.index ?? pos);
            if (!out.has(key)) out.set(key, { text: cl.value.trim(), words: cl.cues.length ? cuesToWords(cl, shift) : undefined });
        });
    } else {
        s.lines.forEach((l, pos) => out.set(String(pos), { text: l.value.trim() }));
    }
    return out;
}

export function structuredToParsed(list: RawStructuredLyrics[], opts: SubsonicParseOptions = {}): ParsedLyrics | null {
    const main = pick(list, ["main"], opts.lang) ?? list[0];
    if (!main) return null;
    const translation = pick(list, ["translation"], opts.translationLang);
    const pronunciation = pick(list, ["pronunciation", "transliteration", "romanization"], opts.transliterationLang);
    const trMap = keyedLines(translation);
    const prMap = keyedLines(pronunciation);
    const shift = main.offset ?? 0;
    const synced = main.synced !== false;

    const lines: LyricLine[] = [];
    let timing: LyricsTiming;

    if (synced && main.cueLines.length > 0) {
        timing = "Word";
        // Group cueLines by index: one main voice + any background voices.
        const groups = new Map<string, { main?: RawCueLine; bg: RawCueLine[] }>();
        main.cueLines.forEach((cl, pos) => {
            const key = String(cl.index ?? pos);
            const g = groups.get(key) ?? { bg: [] };
            if (isBgAgent(main.agents, cl.agentId)) g.bg.push(cl);
            else if (!g.main) g.main = cl;
            else g.bg.push(cl); // a second foreground voice on the same index is shown under the first
            groups.set(key, g);
        });

        for (const [key, g] of groups) {
            const primary = g.main ?? g.bg.shift()!;
            const words = cuesToWords(primary, shift);
            const bgWords = g.bg.flatMap((b, i, all) => {
                const w = cuesToWords(b, shift);
                if (w.length && i < all.length - 1) w[w.length - 1] = { ...w[w.length - 1], trailingSpace: true };
                return w;
            });
            const fallbackStart = main.lines[Number(key)]?.start;
            const begin = (primary.start ?? primary.cues[0]?.start ?? fallbackStart ?? 0) - shift;
            const ends = [primary.end, ...g.bg.map((b) => b.end)].filter((v): v is number => v !== undefined).map((v) => v - shift);
            const lastWordEnd = Math.max(0, ...words.map((w) => w.end), ...bgWords.map((w) => w.end));
            const end = Math.max(begin, ends.length ? Math.max(...ends) : lastWordEnd);

            const tr = trMap.get(key);
            const pr = prMap.get(key);
            lines.push({
                begin,
                end,
                key,
                agent: primary.agentId ?? "v1",
                text: primary.value.trim(),
                words,
                bg: g.bg.length
                    ? { words: bgWords, text: g.bg.map((b) => b.value.trim()).join(" ") }
                    : undefined,
                translation: tr?.text || undefined,
                transliteration: pr?.words,
                transliterationText: pr && !pr.words ? pr.text || undefined : undefined,
            });
        }
        lines.sort((x, y) => x.begin - y.begin);
    } else {
        const timed = synced && main.lines.some((l) => l.start !== undefined);
        timing = timed ? "Line" : "None";
        main.lines.forEach((l, pos) => {
            const begin = (l.start ?? 0) - shift;
            const nextStart = main.lines[pos + 1]?.start;
            const end = timed ? (nextStart !== undefined ? nextStart - shift : begin + 5000) : 0;
            const key = String(pos);
            const tr = trMap.get(key);
            const pr = prMap.get(key);
            lines.push({
                begin,
                end,
                key,
                agent: "v1",
                text: l.value.trim(),
                words: [],
                translation: tr?.text || undefined,
                transliteration: pr?.words,
                transliterationText: pr && !pr.words ? pr.text || undefined : undefined,
            });
        });
    }

    if (lines.length === 0) return null;

    const agents: LyricAgent[] = main.agents
        .filter((ag) => !isBgAgent(main.agents, ag.id))
        .map((ag) => ({ id: ag.id, type: ag.role?.toLowerCase() === "group" ? "group" : "person", name: ag.name }));

    return {
        title: main.displayTitle,
        artist: main.displayArtist,
        timing,
        lang: main.lang && main.lang !== "xxx" ? main.lang : "en",
        songwriters: [],
        agents,
        duration: Math.max(0, ...lines.map((l) => l.end)),
        sections: [{ begin: lines[0].begin, end: lines[lines.length - 1].end, part: "verse", lines }],
        translationLang: translation?.lang,
        transliterationLang: pronunciation?.lang,
        isTranslationAutomaticallyCreated: false,
        isTransliterationAutomaticallyCreated: false,
    };
}

/* ------------------------------------------------------------------ */
/* Entry point: auto-detect TTML / Subsonic XML / Subsonic JSON        */
/* ------------------------------------------------------------------ */

export type LyricsSource = string | object;

export interface AnyParseOptions extends ParseOptions, SubsonicParseOptions { }

/**
 * Parses any supported lyrics payload. Returns null when the response holds no lyrics.
 * Throws SubsonicError for `status="failed"` responses and Error for malformed input.
 */
export function parseLyricsSource(source: LyricsSource, opts: AnyParseOptions = {}): ParsedLyrics | null {
    if (typeof source === "object") return structuredToParsed(normalizeSubsonicJson(source), opts);

    const s = source.trim();
    if (!s) return null;
    return structuredToParsed(normalizeSubsonicJson(JSON.parse(s)), opts);
}
