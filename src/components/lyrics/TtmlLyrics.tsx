"use client";

import React, {
    memo,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
} from "react";
import { useLatest } from "@/lib/useLatest";
import { directionFor, type LyricLine, type LyricWord, type ParsedLyrics } from "./parseTtml";
import "./TtmlLyrics.css";

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export interface LyricsReadyInfo {
    language: string;
    timing: ParsedLyrics["timing"];
    hasTranslations: boolean;
    hasPronunciations: boolean;
    lyrics: ParsedLyrics;
}

export interface TtmlLyricsProps {
    /** Pre-parsed lyrics (e.g. from useSubsonicLyrics). Takes precedence over `source`. `null` = no lyrics. */
    lyrics?: ParsedLyrics | null;
    /** Show the loading state (e.g. while fetching). */
    loading?: boolean;
    /** Show the error state. */
    error?: unknown;
    /**
     * Current playback position in ms. Can update coarsely (e.g. 4x/second like MusicKit's
     * playbackTimeDidChange); the component interpolates between updates while `playing`.
     */
    currentTime?: number;
    /** Alternative to `currentTime`: polled every animation frame while playing (e.g. () => audio.currentTime * 1000). */
    getCurrentTime?: () => number;
    playing?: boolean;
    /** Called with a time in ms when the user clicks a line (the original's jumpToTime). */
    onSeek?: (ms: number) => void;
    onReady?: (info: LyricsReadyInfo) => void;
    showTranslation?: boolean;
    showPronunciation?: boolean;
    /** Force static (unsynced) rendering. Lyrics with timing="None" are always static. */
    staticLyrics?: boolean;
    /** Where the active line sits vertically, 0 (top) to 1 (bottom). */
    offsetRatio?: number;
    /** Shift lyric timing by this many ms (positive = lyrics later). */
    timeOffset?: number;
    /** Minimum gap (ms) between lines that shows the interlude dots. Set to Infinity to disable. */
    interludeThreshold?: number;
    /** After the user scrolls manually, resume auto-scroll after this many ms. */
    autoScrollResumeDelay?: number;
    className?: string;
    style?: CSSProperties;
}

/* ------------------------------------------------------------------ */
/* Playback clock: interpolates coarse time updates with rAF           */
/* ------------------------------------------------------------------ */

function usePlaybackTime(currentTime: number | undefined, getCurrentTime: (() => number) | undefined, playing: boolean) {
    const [now, setNow] = useState(() => getCurrentTime?.() ?? currentTime ?? 0);
    const nowRef = useRef(now);
    // `at` is set whenever the clock is (re)anchored, before it is read.
    const anchor = useRef({ t: currentTime ?? 0, at: 0 });
    const getterRef = useLatest(getCurrentTime);

    const commit = (t: number) => {
        nowRef.current = t;
        setNow(t);
    };

    // A new coarse time from the parent replaces the interpolated one (adjusted during render).
    const [lastCurrentTime, setLastCurrentTime] = useState(currentTime);
    if (currentTime !== lastCurrentTime) {
        setLastCurrentTime(currentTime);
        if (currentTime !== undefined) setNow(currentTime);
    }
    useEffect(() => {
        if (currentTime === undefined) return;
        anchor.current = { t: currentTime, at: performance.now() };
        nowRef.current = currentTime;
    }, [currentTime]);

    useEffect(() => {
        const getter = getterRef.current;
        if (!playing) {
            if (!getter) return;
            // Paused: poll slowly so seeks made while paused still move the highlight.
            commit(getter());
            const id = window.setInterval(() => {
                const g = getterRef.current;
                if (g) {
                    const v = g();
                    if (v !== nowRef.current) commit(v);
                }
            }, 200);
            return () => window.clearInterval(id);
        }
        anchor.current = { t: nowRef.current, at: performance.now() };
        let raf = 0;
        const tick = () => {
            const g = getterRef.current;
            commit(g ? g() : anchor.current.t + (performance.now() - anchor.current.at));
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [playing, getterRef]);

    return now;
}

/* ------------------------------------------------------------------ */
/* Timeline model                                                      */
/* ------------------------------------------------------------------ */

type ItemState = "past" | "active" | "future";

type TimelineItem =
    | { kind: "line"; line: LyricLine; begin: number; end: number; sectionStart: boolean; align: "start" | "end" }
    | { kind: "interlude"; begin: number; end: number };

function buildTimeline(lyrics: ParsedLyrics, interludeThreshold: number): TimelineItem[] {
    // Duet alignment: first "person" agent on the start side, second on the end side, and so on.
    const typeOf = new Map(lyrics.agents.map((a) => [a.id, a.type]));
    const order: string[] = [];
    for (const s of lyrics.sections)
        for (const l of s.lines)
            if (!order.includes(l.agent) && (typeOf.get(l.agent) ?? "person") === "person") order.push(l.agent);
    const alignOf = (agent: string): "start" | "end" => (order.indexOf(agent) % 2 === 1 ? "end" : "start");

    const items: TimelineItem[] = [];
    let lastEnd = 0;
    lyrics.sections.forEach((section, si) => {
        section.lines.forEach((line, li) => {
            if (line.begin - lastEnd >= interludeThreshold) {
                items.push({ kind: "interlude", begin: lastEnd, end: line.begin });
            }
            items.push({
                kind: "line",
                line,
                begin: line.begin,
                end: line.end,
                sectionStart: si > 0 && li === 0,
                align: alignOf(line.agent),
            });
            lastEnd = Math.max(lastEnd, line.end);
        });
    });
    return items;
}

const stateAt = (begin: number, end: number, t: number): ItemState =>
    t < begin ? "future" : t >= end ? "past" : "active";

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

function groupSyllables(words: LyricWord[]): LyricWord[][] {
    const groups: LyricWord[][] = [];
    let cur: LyricWord[] = [];
    for (const w of words) {
        cur.push(w);
        if (w.trailingSpace) {
            groups.push(cur);
            cur = [];
        }
    }
    if (cur.length) groups.push(cur);
    return groups;
}

/* ------------------------------------------------------------------ */
/* Word-level rendering                                                */
/* ------------------------------------------------------------------ */

function SyncedWords({ words, time, active }: { words: LyricWord[]; time: number; active: boolean }) {
    const groups = useMemo(() => groupSyllables(words), [words]);
    return (
        <>
            {groups.map((group, gi) => (
                <React.Fragment key={gi}>
                    <span className="ttml-group">
                        {group.map((w, wi) => {
                            const dur = Math.max(1, w.end - w.begin);
                            const p = active ? clamp01((time - w.begin) / dur) : 0;
                            // Long, held words get a soft glow that peaks mid-word (Apple's "sustain" effect).
                            const sustain = dur >= 1000 && w.text.length <= 12;
                            const glow = sustain && active ? Math.sin(p * Math.PI) : 0;
                            return (
                                <span
                                    key={wi}
                                    className={"ttml-word" + (sustain ? " is-sustain" : "")}
                                    style={{ "--p": p.toFixed(4), "--glow": glow.toFixed(3) } as CSSProperties}
                                >
                                    {w.text}
                                </span>
                            );
                        })}
                    </span>
                    {gi < groups.length - 1 ? " " : null}
                </React.Fragment>
            ))}
        </>
    );
}

/* ------------------------------------------------------------------ */
/* Line                                                                */
/* ------------------------------------------------------------------ */

interface LineProps {
    index: number;
    line: LyricLine;
    state: ItemState;
    /** Only meaningful while active; inactive lines get 0 so memo skips re-rendering them. */
    time: number;
    mode: "Word" | "Line";
    align: "start" | "end";
    sectionStart: boolean;
    showTranslation: boolean;
    showPronunciation: boolean;
    onSeek: (ms: number) => void;
    register: (index: number, el: HTMLElement | null) => void;
}

const Line = memo(function Line({
    index,
    line,
    state,
    time,
    mode,
    align,
    sectionStart,
    showTranslation,
    showPronunciation,
    onSeek,
    register,
}: LineProps) {
    const active = state === "active";
    const wordSynced = mode === "Word" && line.words.length > 0;
    const bg = line.bg;

    const className = [
        "ttml-line",
        `is-${state}`,
        align === "end" ? "is-end" : "is-start",
        wordSynced ? "is-word-synced" : "is-line-synced",
        sectionStart ? "is-section-start" : "",
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <div
            ref={(el) => register(index, el)}
            className={className}
            role="button"
            tabIndex={0}
            data-key={line.key}
            onClick={() => onSeek(line.begin)}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSeek(line.begin);
                }
            }}
        >
            <div className="ttml-main">
                {wordSynced ? <SyncedWords words={line.words} time={time} active={active} /> : <span className="ttml-text">{line.text}</span>}
            </div>

            {bg && (bg.words.length > 0 || bg.text) && (
                <div className="ttml-bg">
                    {mode === "Word" && bg.words.length > 0 ? (
                        <SyncedWords words={bg.words} time={time} active={active} />
                    ) : (
                        <span className="ttml-text">{bg.text}</span>
                    )}
                </div>
            )}

            {showPronunciation && (line.transliteration || line.transliterationText) && (
                <div className="ttml-sub ttml-pronunciation">
                    {line.transliteration && mode === "Word" ? (
                        <SyncedWords words={line.transliteration} time={time} active={active} />
                    ) : (
                        line.transliterationText ?? line.transliteration?.map((w) => w.text + (w.trailingSpace ? " " : "")).join("")
                    )}
                </div>
            )}

            {showTranslation && line.translation && <div className="ttml-sub ttml-translation">{line.translation}</div>}
            {showTranslation && bg?.translation && <div className="ttml-sub ttml-translation is-bg">{bg.translation}</div>}
        </div>
    );
});

/* ------------------------------------------------------------------ */
/* Interlude dots                                                      */
/* ------------------------------------------------------------------ */

const Interlude = memo(function Interlude({
    index,
    state,
    progress,
    register,
}: {
    index: number;
    state: ItemState;
    progress: number;
    register: (index: number, el: HTMLElement | null) => void;
}) {
    // Each dot fills over a third of the gap; the group shrinks away in the last 8%.
    const dots = [0, 1, 2].map((i) => clamp01(progress * 3 - i));
    const exiting = progress > 0.92;
    return (
        <div ref={(el) => register(index, el)} className={`ttml-interlude is-${state}${exiting ? " is-exiting" : ""}`} aria-hidden>
            <div className="ttml-dots">
                {dots.map((d, i) => (
                    <span key={i} className="ttml-dot" style={{ "--d": d.toFixed(3) } as CSSProperties} />
                ))}
            </div>
        </div>
    );
});

/* ------------------------------------------------------------------ */
/* Static view                                                         */
/* ------------------------------------------------------------------ */

function StaticLyrics({
    lyrics,
    showTranslation,
    showPronunciation,
}: {
    lyrics: ParsedLyrics;
    showTranslation: boolean;
    showPronunciation: boolean;
}) {
    return (
        <div className="ttml-static">
            {lyrics.sections.map((s, si) => (
                <div className="ttml-static-section" key={si}>
                    {s.lines.map((l, li) => (
                        <div className="ttml-static-line" key={li}>
                            <div>{l.text}</div>
                            {l.bg?.text && <div className="ttml-bg">{l.bg.text}</div>}
                            {showPronunciation && (l.transliterationText || l.transliteration) && (
                                <div className="ttml-sub">
                                    {l.transliterationText ?? l.transliteration!.map((w) => w.text + (w.trailingSpace ? " " : "")).join("")}
                                </div>
                            )}
                            {showTranslation && l.translation && <div className="ttml-sub">{l.translation}</div>}
                        </div>
                    ))}
                </div>
            ))}
            <Credits songwriters={lyrics.songwriters} />
        </div>
    );
}

function Credits({ songwriters }: { songwriters: string[] }) {
    if (songwriters.length === 0) return null;
    return <div className="ttml-credits">Written by: {songwriters.join(", ")}</div>;
}

/* ------------------------------------------------------------------ */
/* Root component                                                      */
/* ------------------------------------------------------------------ */

export function TtmlLyrics({
    lyrics,
    loading = false,
    error: errorProp,
    currentTime,
    getCurrentTime,
    playing = false,
    onSeek,
    onReady,
    showTranslation = false,
    showPronunciation = false,
    staticLyrics = false,
    offsetRatio = 0.15,
    timeOffset = 0,
    interludeThreshold = 4000,
    autoScrollResumeDelay = 3000,
    className,
    style,
}: TtmlLyricsProps) {
    const hasError = !loading && (errorProp !== undefined);

    const onReadyRef = useLatest(onReady);
    useEffect(() => {
        if (!lyrics) return;
        const lines = lyrics.sections.flatMap((s) => s.lines);
        onReadyRef.current?.({
            language: lyrics.lang,
            timing: lyrics.timing,
            hasTranslations: lines.some((l) => !!l.translation),
            hasPronunciations: lines.some((l) => (l.transliteration?.length ?? 0) > 0 || !!l.transliterationText),
            lyrics,
        });
    }, [lyrics, onReadyRef]);

    const isStatic = staticLyrics || !lyrics || lyrics.timing === "None";
    const mode: "Word" | "Line" = lyrics?.timing === "Word" ? "Word" : "Line";

    const timeline = useMemo(
        () => (lyrics && !isStatic ? buildTimeline(lyrics, interludeThreshold) : []),
        [lyrics, isStatic, interludeThreshold]
    );

    /* ---- clock ---- */
    const rawTime = usePlaybackTime(currentTime, getCurrentTime, playing && !isStatic);
    const t = rawTime - timeOffset;

    /* ---- active / scroll target ---- */
    const states = timeline.map((it) => stateAt(it.begin, it.end, t));
    let target = states.indexOf("active");
    if (target === -1) {
        for (let i = timeline.length - 1; i >= 0; i--)
            if (timeline[i].begin <= t) {
                target = i;
                break;
            }
        if (target === -1) target = 0;
    }

    /* ---- auto-scroll ---- */
    const containerRef = useRef<HTMLDivElement>(null);
    const itemEls = useRef<(HTMLElement | null)[]>([]);
    const register = useCallback((i: number, el: HTMLElement | null) => {
        itemEls.current[i] = el;
    }, []);

    const [autoScroll, setAutoScroll] = useState(true);
    const resumeTimer = useRef<number | undefined>(undefined);
    const firstScroll = useRef(true);

    const pauseAutoScroll = useCallback(() => {
        setAutoScroll(false);
        window.clearTimeout(resumeTimer.current);
        resumeTimer.current = window.setTimeout(() => setAutoScroll(true), autoScrollResumeDelay);
    }, [autoScrollResumeDelay]);
    useEffect(() => () => window.clearTimeout(resumeTimer.current), []);

    useEffect(() => {
        firstScroll.current = true;
    }, [lyrics]);

    useLayoutEffect(() => {
        if (isStatic || !autoScroll) return;
        const c = containerRef.current;
        const el = itemEls.current[target];
        if (!c || !el) return;
        c.scrollTo({
            top: el.offsetTop - c.clientHeight * offsetRatio,
            behavior: firstScroll.current ? "auto" : "smooth",
        });
        firstScroll.current = false;
    }, [target, autoScroll, isStatic, offsetRatio, showTranslation, showPronunciation]);

    /* ---- seeking ---- */
    const onSeekRef = useLatest(onSeek);
    const handleSeek = useCallback(
        (ms: number) => {
            window.clearTimeout(resumeTimer.current);
            setAutoScroll(true);
            onSeekRef.current?.(ms + timeOffset);
        },
        [timeOffset, onSeekRef]
    );

    /* ---- render ---- */
    const dir = directionFor(lyrics?.lang ?? "en");
    const rootClass = [
        "ttml-lyrics",
        isStatic ? "is-static" : "is-synced",
        autoScroll ? "is-auto-scrolling" : "is-user-scrolling",
        playing ? "is-playing" : "is-paused",
        className ?? "",
    ]
        .filter(Boolean)
        .join(" ");

    let content: React.ReactNode;
    if (loading) content = <p className="ttml-status">Loading lyrics…</p>;
    else if (hasError) content = <p className="ttml-status">Couldn’t load lyrics.</p>;
    else if (!lyrics || lyrics.sections.every((s) => s.lines.length === 0)) content = (
        <div className="ttml-status">
            <p className="ttml-status-title">Lyrics Unavailable</p>
            <p>Lyrics for this song aren’t available yet.</p>
        </div>
    );
    else if (isStatic) content = <StaticLyrics lyrics={lyrics} showTranslation={showTranslation} showPronunciation={showPronunciation} />;
    else content = (
        <>
            <div className="ttml-pad" style={{ height: `${offsetRatio * 100}%` }} />
            {timeline.map((item, i) => {
                const state = states[i];
                if (item.kind === "interlude") {
                    const progress = state === "active" ? clamp01((t - item.begin) / (item.end - item.begin)) : 0;
                    return <Interlude key={`i${i}`} index={i} state={state} progress={progress} register={register} />;
                }
                return (
                    <Line
                        key={`l${i}`}
                        index={i}
                        line={item.line}
                        state={state}
                        time={state === "active" ? t : 0}
                        mode={mode}
                        align={item.align}
                        sectionStart={item.sectionStart}
                        showTranslation={showTranslation}
                        showPronunciation={showPronunciation}
                        onSeek={handleSeek}
                        register={register}
                    />
                );
            })}
            <Credits songwriters={lyrics.songwriters} />
            <div className="ttml-pad" style={{ height: `${(1 - offsetRatio) * 100}%` }} />
        </>
    );

    return (
        <div
            ref={containerRef}
            className={rootClass}
            style={style}
            dir={dir}
            lang={lyrics?.lang}
            onWheel={isStatic ? undefined : pauseAutoScroll}
            onTouchMove={isStatic ? undefined : pauseAutoScroll}
        >
            {content}
        </div>
    );
}

export default TtmlLyrics;
