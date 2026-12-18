"use client";

import { useState } from "react";
import { useEngine } from "@/player/react";
import type { AlbumListType } from "@/lib/subsonic/types";
import { CardGrid, type CardItem } from "./CardGrid";

const PAGE = 60;

/** Server-rendered first page of an album list, with "Load more" fetching the rest in the browser. */
export function AlbumBrowser({ initial, type, extra = {} }: { initial: CardItem[]; type: AlbumListType; extra?: Record<string, string | number> }) {
    const engine = useEngine();
    const [items, setItems] = useState(initial);
    const [done, setDone] = useState(initial.length < PAGE);
    const [loading, setLoading] = useState(false);

    const more = async () => {
        setLoading(true);
        try {
            const albums = await engine.client.getAlbumList(type, PAGE, items.length, extra);
            setItems((cur) => [
                ...cur,
                ...albums.map<CardItem>((a) => ({
                    kind: "album",
                    id: a.id,
                    title: a.name,
                    subtitle: [a.year, a.displayArtist || a.artist].filter(Boolean).join(" • "),
                    image: engine.client.coverUrl(a.coverArt ?? a.id, 300),
                    href: `/albums/${a.id}`,
                    starred: a.starred,
                    artistId: a.artistId,
                    artist: a.artist,
                    artists: a.artists,
                })),
            ]);
            if (albums.length < PAGE) setDone(true);
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <CardGrid items={items} />
            {!done && (
                <div className="load-more">
                    <button className="btn tonal" onClick={more} disabled={loading}>
                        {loading ? "Loading…" : "Load more"}
                    </button>
                </div>
            )}
        </>
    );
}
