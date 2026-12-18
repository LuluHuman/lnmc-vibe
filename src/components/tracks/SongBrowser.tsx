"use client";

import { useEffect, useRef, useState } from "react";
import { useEngine } from "@/player/react";
import type { PlayContext } from "@/player/Queue";
import type { Song } from "@/lib/subsonic/types";
import { TrackList } from "./TrackList";

const PAGE = 100;
/** "Play all" loads the library in big pages, up to this many songs. */
const PLAY_ALL_PAGE = 500;
const PLAY_ALL_MAX = 5000;
/** Shuffle asks the server for random songs across the whole library (no need to load it all). */
const SHUFFLE_SIZE = 500;

const CONTEXT: PlayContext = { type: "songs", name: "Songs", href: "/songs" };

/** Every song in the library, loaded in pages as you scroll, with play all / shuffle actions. */
export function SongBrowser({ initial }: { initial: Song[] }) {
    const engine = useEngine();
    const [songs, setSongs] = useState(initial);
    const [done, setDone] = useState(initial.length < PAGE);
    const [busy, setBusy] = useState<null | "all" | "shuffle">(null);
    const loading = useRef(false);
    const sentinel = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = sentinel.current;
        if (!el || done) return;
        const io = new IntersectionObserver(
            async (entries) => {
                if (!entries[0].isIntersecting || loading.current) return;
                loading.current = true;
                try {
                    const r = await engine.client.search("", { artist: 0, album: 0, song: PAGE }, { song: songs.length });
                    const more = r.song ?? [];
                    setSongs((cur) => [...cur, ...more]);
                    if (more.length < PAGE) setDone(true);
                } finally {
                    loading.current = false;
                }
            },
            { rootMargin: "1200px" },
        );
        io.observe(el);
        return () => io.disconnect();
    }, [engine, songs.length, done]);

    /** The whole library (capped), reusing what is already loaded. */
    const allSongs = async () => {
        if (done) return songs;
        const all = [...songs];
        while (all.length < PLAY_ALL_MAX) {
            const r = await engine.client.search("", { artist: 0, album: 0, song: PLAY_ALL_PAGE }, { song: all.length });
            const more = r.song ?? [];
            all.push(...more);
            if (more.length < PLAY_ALL_PAGE) break;
        }
        return all;
    };

    const run = async (kind: "all" | "shuffle") => {
        setBusy(kind);
        try {
            if (kind === "shuffle") engine.playContext({ ...CONTEXT, name: "Songs (shuffled)" }, await engine.client.getRandomSongs(SHUFFLE_SIZE));
            else engine.playContext(CONTEXT, await allSongs());
        } finally {
            setBusy(null);
        }
    };

    return (
        <>
            <div className="hero-actions" style={{ padding: "0 0 16px" }}>
                <button className="play-fab" onClick={() => run("all")} disabled={!songs.length || !!busy} aria-label="Play all songs" title="Play all">
                    <span className="icon filled">{busy === "all" ? "hourglass_top" : "play_arrow"}</span>
                </button>
                <button className="icon-btn lg" onClick={() => run("shuffle")} disabled={!songs.length || !!busy} aria-label="Shuffle all songs" title="Shuffle all">
                    <span className="icon">{busy === "shuffle" ? "hourglass_top" : "shuffle"}</span>
                </button>
            </div>
            <TrackList songs={songs} context={CONTEXT} showCover showAlbum numbering="index" />
            <div ref={sentinel} style={{ height: 1 }} />
        </>
    );
}
