"use client";

import { useEffect, useRef, useState } from "react";
import { CardGrid, type CardItem } from "./CardGrid";

const STEP = 120;

/** All artists, rendered in chunks as you scroll (the list can be thousands long). */
export function ArtistBrowser({ items }: { items: CardItem[] }) {
    const [count, setCount] = useState(STEP);
    const [filter, setFilter] = useState("");
    const [favorites, setFavorites] = useState(false);
    const sentinel = useRef<HTMLDivElement>(null);
    const needle = filter.trim().toLowerCase();
    const favoriteCount = items.filter((i) => i.starred).length;
    const filtered = items.filter((i) => (!favorites || i.starred) && (!needle || i.title.toLowerCase().includes(needle)));

    useEffect(() => {
        const el = sentinel.current;
        if (!el) return;
        const io = new IntersectionObserver((entries) => entries[0].isIntersecting && setCount((c) => c + STEP), { rootMargin: "800px" });
        io.observe(el);
        return () => io.disconnect();
    }, []);

    return (
        <>
            <div className="browser-toolbar">
                <div className="search-box" style={{ maxWidth: 360, height: 40, background: "var(--md-surface-container)" }}>
                    <span className="icon">filter_list</span>
                    <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`Filter ${favorites ? favoriteCount : items.length} artists`} aria-label="Filter artists" />
                </div>
                <div className="chips">
                    {([false, true] as const).map((fav) => (
                        <button key={String(fav)} className={"chip" + (favorites === fav ? " selected" : "")} onClick={() => setFavorites(fav)} aria-pressed={favorites === fav}>
                            {favorites === fav && <span className="icon" style={{ fontSize: 18 }}>check</span>}
                            {fav ? `Favorites (${favoriteCount})` : "All"}
                        </button>
                    ))}
                </div>
            </div>
            {filtered.length ? (
                <CardGrid items={filtered.slice(0, count)} />
            ) : (
                <p className="muted" style={{ padding: "24px 0" }}>{favorites && !favoriteCount ? "No favorite artists yet. Use the heart on an artist page to add one." : "No artists match."}</p>
            )}
            <div ref={sentinel} style={{ height: 1 }} />
        </>
    );
}
