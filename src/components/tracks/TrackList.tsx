"use client";

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useState, type MouseEvent, type KeyboardEvent } from "react";
import { useEngine, usePlayerState } from "@/player/react";
import type { PlayContext } from "@/player/Queue";
import { useContextMenu, menuPosition } from "@/components/menu/ContextMenu";
import { useEntityMenus } from "@/components/menu/menus";
import { formatTime } from "@/lib/format";
import type { Song } from "@/lib/subsonic/types";

export interface TrackListProps {
    songs: Song[];
    context: PlayContext;
    /** Show cover thumbnails and the album column (playlists, search). */
    showCover?: boolean;
    showAlbum?: boolean;
    /** "track" = the album's track numbers; "index" = 1..n. */
    numbering?: "track" | "index";
    /** Group rows by disc (albums with more than one disc). */
    discTitles?: Record<number, string>;
    groupDiscs?: boolean;
}

/**
 * A list of tracks. Rows carry no event handlers of their own: the list element handles every click,
 * double-click, context menu and key press, and finds the row through data-index.
 */
export function TrackList({ songs, context, showCover = false, showAlbum = false, numbering = "track", discTitles, groupDiscs = false }: TrackListProps) {
    const engine = useEngine();
    const router = useRouter();
    const menu = useContextMenu();
    const menus = useEntityMenus();
    const player = usePlayerState();
    const [selected, setSelected] = useState<number | null>(null);
    const [starOverrides, setStarOverrides] = useState<Record<string, boolean>>({});

    const currentId = player.item?.song.id;
    const isPlaying = player.status === "playing" || player.status === "buffering" || player.status === "loading";
    const isStarred = (s: Song) => starOverrides[s.id] ?? !!s.starred;

    const indexOf = (el: EventTarget | null): number | null => {
        const row = (el as HTMLElement | null)?.closest<HTMLElement>("[data-index]");
        return row ? Number(row.dataset.index) : null;
    };

    const play = useCallback((i: number) => engine.playContext(context, songs, i), [engine, context, songs]);

    const openMenu = (i: number, pos: { x: number; y: number }) => {
        const s = { ...songs[i], starred: isStarred(songs[i]) ? songs[i].starred ?? "1" : undefined };
        menu.open(pos, menus.song(s, { context, songs, index: i }));
    };

    const onClick = async (e: MouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        const link = target.closest<HTMLAnchorElement>("a[data-nav]");
        if (link) {
            if (e.metaKey || e.ctrlKey || e.button !== 0) return;
            e.preventDefault();
            router.push(link.getAttribute("href")!);
            return;
        }
        const i = indexOf(target);
        if (i === null) return;
        const action = target.closest<HTMLElement>("[data-action]")?.dataset.action;
        if (action === "play") {
            if (songs[i].id === currentId) engine.player.toggle();
            else play(i);
        } else if (action === "star") {
            const s = songs[i];
            const was = isStarred(s);
            setStarOverrides((o) => ({ ...o, [s.id]: !was }));
            await (was ? engine.client.unstar({ id: s.id }) : engine.client.star({ id: s.id })).catch(() => setStarOverrides((o) => ({ ...o, [s.id]: was })));
            engine.queue.updateSong(s.id, { starred: was ? undefined : new Date().toISOString() });
        } else if (action === "more") {
            openMenu(i, menuPosition(e, target.closest("button")));
        } else {
            setSelected(i);
        }
    };

    const onDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest("a,button")) return;
        const i = indexOf(e.target);
        if (i !== null) play(i);
    };

    const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
        const i = indexOf(e.target);
        if (i === null) return;
        e.preventDefault();
        setSelected(i);
        openMenu(i, menuPosition(e));
    };

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (selected === null) return;
        if (e.key === "Enter") play(selected);
        else if (e.key === "ArrowDown") setSelected(Math.min(songs.length - 1, selected + 1));
        else if (e.key === "ArrowUp") setSelected(Math.max(0, selected - 1));
        else return;
        e.preventDefault();
    };

    const multiDisc = groupDiscs && new Set(songs.map((s) => s.discNumber ?? 1)).size > 1;

    return (
        <div
            className={"tracklist" + (showAlbum ? "" : " no-album")}
            tabIndex={0}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
            onContextMenu={onContextMenu}
            onKeyDown={onKeyDown}
        >
            <div className="tl-head">
                <span style={{ textAlign: "right" }}>#</span>
                <span>Title</span>
                {showAlbum && <span className="col-album">Album</span>}
                <span className="col-star" />
                <span className="right">
                    <span className="icon" style={{ fontSize: 18 }}>schedule</span>
                </span>
            </div>
            {songs.map((s, i) => {
                const disc = s.discNumber ?? 1;
                const discHeader = multiDisc && (i === 0 || (songs[i - 1].discNumber ?? 1) !== disc);
                const playing = s.id === currentId;
                const artists = s.artists?.length ? s.artists : s.artistId ? [{ id: s.artistId, name: s.artist ?? "" }] : [];
                return (
                    <Fragment key={`${s.id}-${i}`}>
                        {discHeader && (
                            <div className="tl-disc">
                                <span className="icon">album</span>
                                Disc {disc}
                                {discTitles?.[disc] ? ` · ${discTitles[disc]}` : ""}
                            </div>
                        )}
                        <div className={"tl-row" + (playing ? " playing" : "") + (selected === i ? " selected" : "")} data-index={i} role="row" aria-selected={selected === i}>
                            <div className="tl-num">
                                <span className="n">
                                    {playing ? (
                                        <span className={"eq-bars" + (isPlaying ? "" : " paused")}>
                                            <i />
                                            <i />
                                            <i />
                                        </span>
                                    ) : numbering === "track" ? (
                                        s.track ?? i + 1
                                    ) : (
                                        i + 1
                                    )}
                                </span>
                                <button className="play-hint" data-action="play" aria-label={`Play ${s.title}`}>
                                    <span className="icon filled">{playing && isPlaying ? "pause" : "play_arrow"}</span>
                                </button>
                            </div>
                            <div className="tl-main">
                                {showCover && <img src={engine.client.coverUrl(s.coverArt ?? s.albumId, 80)} alt="" loading="lazy" />}
                                <div className="tl-text">
                                    <span className="tl-title-text ellipsis">{s.title}</span>
                                    <span className="tl-sub ellipsis">
                                        {s.explicitStatus === "explicit" && <span className="badge">E</span>}
                                        {artists.length
                                            ? artists.map((a, ai) => (
                                                  <Fragment key={a.id + ai}>
                                                      {ai > 0 && ", "}
                                                      <a href={`/artists/${a.id}`} data-nav>
                                                          {a.name}
                                                      </a>
                                                  </Fragment>
                                              ))
                                            : s.displayArtist}
                                    </span>
                                </div>
                            </div>
                            {showAlbum && (
                                <div className="tl-album ellipsis">
                                    {s.albumId ? (
                                        <a href={`/albums/${s.albumId}`} data-nav>
                                            {s.album}
                                        </a>
                                    ) : (
                                        s.album
                                    )}
                                </div>
                            )}
                            <div className="tl-star">
                                <button className={"icon-btn sm" + (isStarred(s) ? " active" : "")} data-action="star" aria-label="Favorite">
                                    <span className={"icon" + (isStarred(s) ? " filled" : "")}>favorite</span>
                                </button>
                            </div>
                            <div className="tl-dur">
                                <span className="dur-text">{formatTime(s.duration)}</span>
                                <button className="icon-btn sm tl-more" data-action="more" aria-label="More">
                                    <span className="icon">more_horiz</span>
                                </button>
                            </div>
                        </div>
                    </Fragment>
                );
            })}
        </div>
    );
}
