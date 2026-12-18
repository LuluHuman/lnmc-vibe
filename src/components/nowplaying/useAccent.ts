"use client";

import { useEffect, useState } from "react";
import { readableAccent } from "@/lib/format";
import { useCurrentSong } from "@/player/react";

const cache = new Map<string, string>();
const FALLBACK = "#2c3a55";

/** Accent colour of the current album (Navidrome's dominant colour), darkened for white text. */
export function useAccent(): string {
    const albumId = useCurrentSong()?.albumId;
    const [loaded, setLoaded] = useState<{ id: string; color: string } | null>(null);

    useEffect(() => {
        if (!albumId || cache.has(albumId)) return;
        let live = true;
        fetch(`/api/color?album=${encodeURIComponent(albumId)}`)
            .then((r) => r.json())
            .then(({ color }: { color: string | null }) => {
                const c = readableAccent(color ?? undefined, FALLBACK);
                cache.set(albumId, c);
                if (live) setLoaded({ id: albumId, color: c });
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [albumId]);

    if (!albumId) return FALLBACK;
    return cache.get(albumId) ?? (loaded?.id === albumId ? loaded.color : FALLBACK);
}
