"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { Marquee } from "@/components/common/Marquee";
import { CreditsList } from "@/components/dialogs/CreditsList";
import { useContextMenu, menuPosition, type MenuItem } from "@/components/menu/ContextMenu";
import { songPeople, useEntityMenus } from "@/components/menu/menus";
import { useUi } from "@/components/shell/ui";
import { songArtistText } from "@/lib/format";
import { useEngine, usePlayerState, useQueueState } from "@/player/react";
import { ExpandedContent } from "./Expanded";
import { LyricsView } from "./LyricsView";
import { Progress, Volume } from "./Progress";
import { QueueList } from "./QueueList";

/**
 * The main player, on the right (the reference layout): context, artwork, track card with
 * controls, then Lyrics / Queue / Credits cards. Each card can open beside the panel (wide screens)
 * or inside the panel itself. On small screens the panel becomes a full-screen sheet.
 */
export function NowPlayingPanel() {
    const ui = useUi();
    const snap = usePlayerState();
    const q = useQueueState();
    const engine = useEngine();
    const song = snap.item?.song;
    const inline = !!ui.expanded && !ui.wide;

    const className = "np" + (ui.sheetOpen ? " sheet-open" : "") + (inline ? " inline" : "");

    if (!song) {
        return (
            <aside className={className}>
                {ui.sheetOpen && <SheetHeader title="Now playing" />}
                <div className="np-empty">
                    <span className="icon">music_note</span>
                    <strong>Nothing playing</strong>
                    <span>Pick an album, playlist or song to start listening.</span>
                </div>
            </aside>
        );
    }

    if (inline) {
        return (
            <aside className={className}>
                <div className="np-inline-expanded">
                    <ExpandedContent inline />
                </div>
            </aside>
        );
    }

    return (
        <aside className={className} aria-label="Now playing">
            {ui.sheetOpen ? (
                <SheetHeader title={q.context?.name ?? song.album ?? "Now playing"} href={q.context?.href} />
            ) : (
                <div className="np-header">
                    <div className="np-context">
                        <small>Playing from {q.context?.type === "queue" ? "queue" : (q.context?.type ?? "album")}</small>
                        {q.context?.href ? (
                            <Link href={q.context.href}>
                                <Marquee title={q.context.name}>{q.context.name}</Marquee>
                            </Link>
                        ) : (
                            <Marquee title={q.context?.name ?? song.album ?? ""}>{q.context?.name ?? song.album}</Marquee>
                        )}
                    </div>
                </div>
            )}
            <div className="np-art">
                <img src={engine.client.coverUrl(song.coverArt ?? song.albumId, 800)} alt={song.album ?? ""} />
            </div>
            <TrackCard />
            <NpCard panel="lyrics" title="Lyrics">
                <div className="np-lyrics">
                    <LyricsView offsetRatio={0.25} />
                </div>
            </NpCard>
            <NpCard panel="queue" title="Queue">
                <QueueList limit={5} />
                {q.userQueue.length + q.contextUpcoming.length > 4 && (
                    <button className="btn text q-more" style={{ margin: "8px auto 0" }} onClick={() => ui.setExpanded("queue")}>
                        Show full queue
                    </button>
                )}
            </NpCard>
            <NpCard panel="credits" title="Credits">
                <CreditsList song={song} limit={4} />
            </NpCard>
        </aside>
    );
}

/** A card under the track card. While its panel is open beside (or inside) the player it collapses to its header. */
function NpCard({ panel, title, children }: { panel: "lyrics" | "queue" | "credits"; title: string; children: React.ReactNode }) {
    const ui = useUi();
    const open = ui.expanded === panel;
    return (
        <div className={"np-card" + (open ? " collapsed" : "")}>
            <div className="np-card-head">
                <h3 onClick={() => ui.toggleExpanded(panel)}>{title}</h3>
                <button className="icon-btn sm" onClick={() => ui.toggleExpanded(panel)} aria-label={open ? `Close ${title.toLowerCase()}` : `Open ${title.toLowerCase()}`} aria-expanded={open}>
                    <span className="icon">{open ? "close_fullscreen" : "open_in_full"}</span>
                </button>
            </div>
            {!open && children}
        </div>
    );
}

function SheetHeader({ title, href }: { title: string; href?: string }) {
    const ui = useUi();
    return (
        <div className="np-header">
            <button className="icon-btn" onClick={() => ui.setSheetOpen(false)} aria-label="Close player">
                <span className="icon">keyboard_arrow_down</span>
            </button>
            <div className="np-context" style={{ textAlign: "center" }}>
                <small>Now playing</small>
                {href ? (
                    <Link href={href} className="ellipsis" style={{ display: "block" }}>
                        {title}
                    </Link>
                ) : (
                    <span className="ellipsis" style={{ display: "block" }}>
                        {title}
                    </span>
                )}
            </div>
            <span style={{ width: 40 }} />
        </div>
    );
}

/** Title / artist / progress / transport, in the card under the artwork. */
export function TrackCard() {
    const engine = useEngine();
    const snap = usePlayerState();
    const q = useQueueState();
    const menu = useContextMenu();
    const menus = useEntityMenus();
    const router = useRouter();
    const song = snap.item?.song;
    if (!song) return null;

    const playing = snap.status === "playing" || snap.status === "buffering" || snap.status === "loading";
    const starred = !!song.starred;
    const artistText = songArtistText(song);

    // Several credited artists, or extra performers / composers: offer the picker with pictures.
    const onArtist = (e: MouseEvent<HTMLDivElement>) => {
        const pos = menuPosition(e);
        const show = (list: MenuItem[]) => {
            const only = songPeople(song)[0]?.id ?? song.artistId;
            if (list.length <= 1) {
                if (only) router.push(`/artists/${only}`);
            } else menu.open(pos, [{ label: "Artists", header: true }, ...list]);
        };
        const items = menus.artistPicker(song);
        if (Array.isArray(items)) show(items);
        else void items().then(show);
    };

    const cycleRepeat = () => engine.queue.setRepeat(q.repeat === "off" ? "all" : q.repeat === "all" ? "one" : "off");

    return (
        <div className="np-card">
            <div className="np-track">
                <div className="np-title marquee-center">
                    <Marquee title={song.title}>{song.title}</Marquee>
                </div>
                <div className="np-artist marquee-center" onClick={onArtist} role="button" tabIndex={0}>
                    <Marquee title={artistText}>{artistText}</Marquee>
                </div>
                <div className="np-badges">
                    {snap.transcoded && <span className="np-badge" title="The server is converting this track for your browser">Transcoded</span>}
                    {snap.fading && <span className="np-badge">{snap.fading === "smart" ? "Smart mix" : "Crossfade"}</span>}
                    {snap.status === "buffering" && <span className="np-badge">Buffering</span>}
                </div>
            </div>
            <Progress />
            <div className="controls">
                <button className={"icon-btn" + (starred ? " active" : "")} onClick={() => void engine.toggleStar(song)} aria-label={starred ? "Remove from favorites" : "Add to favorites"}>
                    <span className={"icon" + (starred ? " filled" : "")}>favorite</span>
                </button>
                <button className="icon-btn lg" onClick={() => void engine.player.previous()} aria-label="Previous">
                    <span className="icon filled">skip_previous</span>
                </button>
                <button className="play-fab white" onClick={() => engine.player.toggle()} aria-label={playing ? "Pause" : "Play"}>
                    <span className="icon filled">{playing ? "pause" : "play_arrow"}</span>
                </button>
                <button className="icon-btn lg" onClick={() => void engine.player.next()} aria-label="Next">
                    <span className="icon filled">skip_next</span>
                </button>
                <button className="icon-btn" onClick={(e) => menu.open(menuPosition(e, e.currentTarget), menus.song(song))} aria-label="More">
                    <span className="icon">more_horiz</span>
                </button>
            </div>
            <div className="subcontrols">
                <button className={"icon-btn sm" + (q.shuffle ? " active" : "")} onClick={() => engine.queue.setShuffle(!q.shuffle)} aria-label="Shuffle" aria-pressed={q.shuffle}>
                    <span className="icon">shuffle</span>
                </button>
                <Volume />
                <button className={"icon-btn sm" + (q.repeat !== "off" ? " active" : "")} onClick={cycleRepeat} aria-label={`Repeat: ${q.repeat}`}>
                    <span className="icon">{q.repeat === "one" ? "repeat_one" : "repeat"}</span>
                </button>
            </div>
            {snap.error && <p className="muted" style={{ color: "var(--md-error)", textAlign: "center", margin: "8px 0 0" }}>{snap.error}</p>}
        </div>
    );
}
