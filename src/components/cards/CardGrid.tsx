"use client";

import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { useEngine } from "@/player/react";
import { useContextMenu, menuPosition } from "@/components/menu/ContextMenu";
import { useEntityMenus } from "@/components/menu/menus";
import type { ArtistRef } from "@/lib/subsonic/types";

export type CardKind = "album" | "artist" | "playlist";

export interface CardItem {
    kind: CardKind;
    id: string;
    title: string;
    subtitle?: string;
    image?: string;
    href: string;
    starred?: string;
    artistId?: string;
    artist?: string;
    artists?: ArtistRef[];
}

const PLACEHOLDER: Record<CardKind, string> = { album: "album", artist: "person", playlist: "queue_music" };

/**
 * Grid (or horizontal row) of album / artist / playlist cards. Cards are plain markup; the container
 * handles navigation, the hover play button and the right-click menu for all of them.
 */
export function CardGrid({ items, row = false }: { items: CardItem[]; row?: boolean }) {
    const router = useRouter();
    const engine = useEngine();
    const menu = useContextMenu();
    const menus = useEntityMenus();

    const itemOf = (el: EventTarget | null) => {
        const card = (el as HTMLElement | null)?.closest<HTMLElement>("[data-card]");
        return card ? items[Number(card.dataset.card)] : null;
    };

    const menuFor = (it: CardItem) =>
        it.kind === "album"
            ? menus.album({ id: it.id, name: it.title, artistId: it.artistId, artist: it.artist, artists: it.artists, starred: it.starred })
            : it.kind === "artist"
              ? menus.artist({ id: it.id, name: it.title, starred: it.starred })
              : menus.playlist({ id: it.id, name: it.title });

    const play = async (it: CardItem) => {
        const r = it.kind === "album" ? await engine.songsForAlbum(it.id) : it.kind === "playlist" ? await engine.songsForPlaylist(it.id) : await engine.songsForArtist(it.id, it.title);
        engine.playContext(r.context, r.songs);
    };

    const onClick = (e: MouseEvent) => {
        const it = itemOf(e.target);
        if (!it) return;
        const target = e.target as HTMLElement;
        if (target.closest("[data-action=play]")) {
            e.preventDefault();
            void play(it);
            return;
        }
        if (e.metaKey || e.ctrlKey) return; // let the anchor open a new tab
        e.preventDefault();
        router.push(it.href);
    };

    const onContextMenu = (e: MouseEvent) => {
        const it = itemOf(e.target);
        if (!it) return;
        e.preventDefault();
        menu.open(menuPosition(e), menuFor(it));
    };

    return (
        <div className={row ? "card-row" : "card-grid"} onClick={onClick} onContextMenu={onContextMenu}>
            {items.map((it, i) => (
                <a key={`${it.kind}-${it.id}`} href={it.href} className={"media-card" + (it.kind === "artist" ? " round" : "")} data-card={i}>
                    <div className="art">
                        {it.image ? <img src={it.image} alt="" loading="lazy" /> : <span className="icon placeholder">{PLACEHOLDER[it.kind]}</span>}
                        <button className="play-fab card-play" data-action="play" aria-label={`Play ${it.title}`}>
                            <span className="icon filled">play_arrow</span>
                        </button>
                    </div>
                    <span className="title ellipsis">{it.title}</span>
                    {it.subtitle && <span className="subtitle">{it.subtitle}</span>}
                </a>
            ))}
        </div>
    );
}
