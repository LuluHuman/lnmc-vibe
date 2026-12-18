"use client";

import type { MouseEvent } from "react";
import { useEngine, useQueueState } from "@/player/react";
import type { QueueItem } from "@/player/Queue";
import { useContextMenu, menuPosition } from "@/components/menu/ContextMenu";
import { useEntityMenus } from "@/components/menu/menus";
import { songArtistText } from "@/lib/format";

/**
 * The queue, split like Spotify: Now playing / Next in queue (added by you) / Next from <context>.
 * One handler on the list serves every row.
 */
export function QueueList({ limit, showHistory = false }: { limit?: number; showHistory?: boolean }) {
    const engine = useEngine();
    const q = useQueueState();
    const menu = useContextMenu();
    const menus = useEntityMenus();

    const userQueue = limit ? q.userQueue.slice(0, limit) : q.userQueue;
    const ctxLimit = limit ? Math.max(0, limit - userQueue.length) : undefined;
    const contextUpcoming = ctxLimit !== undefined ? q.contextUpcoming.slice(0, ctxLimit) : q.contextUpcoming;
    const all: QueueItem[] = [...(q.current ? [q.current] : []), ...userQueue, ...contextUpcoming, ...(showHistory ? q.history.slice().reverse() : [])];
    const byUid = new Map(all.map((i) => [i.uid, i]));

    const itemOf = (el: EventTarget | null) => {
        const row = (el as HTMLElement | null)?.closest<HTMLElement>("[data-uid]");
        return row ? byUid.get(row.dataset.uid!) ?? null : null;
    };

    const onClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (target.closest("[data-action=clear]")) {
            engine.queue.clearUserQueue();
            return;
        }
        const it = itemOf(target);
        if (!it) return;
        if (target.closest("[data-action=remove]")) {
            engine.queue.remove(it.uid);
            return;
        }
        if (target.closest("[data-action=more]")) {
            menu.open(menuPosition(e, target.closest("button")), menus.song(it.song, { queueUid: it.uid === q.current?.uid ? undefined : it.uid }));
        }
    };

    const onDoubleClick = (e: MouseEvent) => {
        const it = itemOf(e.target);
        if (!it || it.uid === q.current?.uid) return;
        void engine.player.jumpTo(it.uid);
    };

    const onContextMenu = (e: MouseEvent) => {
        const it = itemOf(e.target);
        if (!it) return;
        e.preventDefault();
        menu.open(menuPosition(e), menus.song(it.song, { queueUid: it.uid === q.current?.uid ? undefined : it.uid }));
    };

    const row = (it: QueueItem, current = false, removable = false) => (
        <div key={it.uid} className={"q-row" + (current ? " current" : "")} data-uid={it.uid} title="Double-click to play">
            <img src={engine.client.coverUrl(it.song.coverArt ?? it.song.albumId, 96)} alt="" loading="lazy" />
            <div className="q-text">
                <span className="q-title ellipsis">{it.song.title}</span>
                <span className="q-artist ellipsis">{songArtistText(it.song)}</span>
            </div>
            {removable && (
                <button className="icon-btn sm q-remove" data-action="remove" aria-label="Remove from queue">
                    <span className="icon">close</span>
                </button>
            )}
            <button className="icon-btn sm" data-action="more" aria-label="More">
                <span className="icon">more_vert</span>
            </button>
        </div>
    );

    if (!q.current && !q.userQueue.length) return <p className="muted" style={{ textAlign: "center" }}>Your queue is empty.</p>;

    return (
        <div onClick={onClick} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}>
            {q.current && (
                <>
                    <div className="q-section-title">Now playing</div>
                    {row(q.current, true)}
                </>
            )}
            {userQueue.length > 0 && (
                <>
                    <div className="q-section-title">
                        Next in queue
                        <button className="btn text" style={{ height: 28 }} data-action="clear">
                            Clear
                        </button>
                    </div>
                    {userQueue.map((it) => row(it, false, true))}
                </>
            )}
            {contextUpcoming.length > 0 && (
                <>
                    <div className="q-section-title ellipsis">Next from: {q.context?.name ?? "Queue"}</div>
                    {contextUpcoming.map((it) => row(it, false, true))}
                </>
            )}
            {showHistory && q.history.length > 0 && (
                <>
                    <div className="q-section-title">Recently played</div>
                    {q.history
                        .slice()
                        .reverse()
                        .map((it) => row(it))}
                </>
            )}
        </div>
    );
}
