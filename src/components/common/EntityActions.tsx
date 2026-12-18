"use client";

import { useEngine, usePlayerState, useQueueState } from "@/player/react";
import type { PlayContext } from "@/player/Queue";
import { useContextMenu, menuPosition } from "@/components/menu/ContextMenu";
import { useEntityMenus } from "@/components/menu/menus";
import type { ArtistRef, Song } from "@/lib/subsonic/types";

interface Props {
    kind: "album" | "artist" | "playlist" | "songs";
    id?: string;
    name: string;
    songs: Song[];
    context: PlayContext;
    starred?: string;
    artists?: ArtistRef[];
}

/** Play / shuffle / favorite / more, under a page header. */
export function EntityActions({ kind, id, name, songs, context, starred, artists }: Props) {
    const engine = useEngine();
    const player = usePlayerState();
    const queue = useQueueState();
    const menu = useContextMenu();
    const menus = useEntityMenus();

    const isThisContext = !!queue.context && queue.context.type === context.type && queue.context.id === context.id && queue.context.name === context.name;
    const playing = isThisContext && (player.status === "playing" || player.status === "buffering");

    const onPlay = () => {
        if (isThisContext && player.item) engine.player.toggle();
        else engine.playContext(context, songs);
    };

    const more = (e: React.MouseEvent<HTMLButtonElement>) => {
        const pos = menuPosition(e, e.currentTarget);
        const items =
            kind === "album" && id
                ? menus.album({ id, name, artists, starred })
                : kind === "artist" && id
                  ? menus.artist({ id, name, starred })
                  : kind === "playlist" && id
                    ? menus.playlist({ id, name })
                    : [];
        if (items.length) menu.open(pos, items);
    };

    return (
        <div className="hero-actions">
            <button className="play-fab" onClick={onPlay} disabled={!songs.length} aria-label={playing ? "Pause" : "Play"}>
                <span className="icon filled">{playing ? "pause" : "play_arrow"}</span>
            </button>
            <button className="icon-btn lg" onClick={() => engine.playContext(context, songs, 0, { shuffle: true })} disabled={!songs.length} aria-label="Shuffle">
                <span className="icon">shuffle</span>
            </button>
            <button className="icon-btn lg" onClick={() => (engine.addToQueue(songs))} disabled={!songs.length} aria-label="Add to queue" title="Add to queue">
                <span className="icon">add_to_queue</span>
            </button>
            {kind !== "songs" && (
                <button className="icon-btn lg" onClick={more} aria-label="More">
                    <span className="icon">more_horiz</span>
                </button>
            )}
        </div>
    );
}
