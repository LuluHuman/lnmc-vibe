"use client";

import { useEffect, useState } from "react";
import { parseLyricsSource } from "@/components/lyrics/parseSubsonic";
import type { ParsedLyrics } from "@/components/lyrics/parseTtml";
import { useEngine } from "@/player/react";

const cache = new Map<string, ParsedLyrics | null>();

interface Result {
    id: string;
    lyrics: ParsedLyrics | null;
    error?: unknown;
}

/** getLyricsBySongId (enhanced, OpenSubsonic songLyrics v2) parsed for the lyric renderer. */
export function useLyrics(songId: string | undefined) {
    const engine = useEngine();
    const [result, setResult] = useState<Result | null>(null);

    useEffect(() => {
        if (!songId || cache.has(songId)) return;
        let live = true;
        engine.client
            .getLyricsBySongId(songId)
            .then((raw) => {
                let parsed: ParsedLyrics | null = null;
                try {
                    parsed = parseLyricsSource(raw as object);
                } catch {
                    parsed = null;
                }
                cache.set(songId, parsed);
                if (live) setResult({ id: songId, lyrics: parsed });
            })
            .catch((error) => live && setResult({ id: songId, lyrics: null, error }));
        return () => {
            live = false;
        };
    }, [songId, engine]);

    if (!songId) return { lyrics: null, loading: false, error: undefined };
    if (cache.has(songId)) return { lyrics: cache.get(songId) ?? null, loading: false, error: undefined };
    if (result?.id === songId) return { lyrics: result.lyrics, loading: false, error: result.error };
    return { lyrics: null, loading: true, error: undefined };
}
