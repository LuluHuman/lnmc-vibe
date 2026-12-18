"use client";

import { Marquee } from "@/components/common/Marquee";
import { useUi } from "@/components/shell/ui";
import { songArtistText } from "@/lib/format";
import { useEngine, usePlayerState, usePosition } from "@/player/react";

/** Collapsed player for small screens; tapping it opens the full now playing sheet. */
export function MiniPlayer() {
    const engine = useEngine();
    const snap = usePlayerState();
    const ui = useUi();
    const pos = usePosition(2);
    const song = snap.item?.song;
    if (!song || ui.sheetOpen) return null;
    const playing = snap.status === "playing" || snap.status === "buffering" || snap.status === "loading";
    const pct = snap.duration ? Math.min(1, pos / snap.duration) : 0;

    return (
        <div
            className="mini"
            onClick={(e) => {
                if (!(e.target as HTMLElement).closest("button")) ui.setSheetOpen(true);
            }}
        >
            <img src={engine.client.coverUrl(song.coverArt ?? song.albumId, 96)} alt="" />
            <div className="mini-text">
                <div className="mini-title">
                    <Marquee title={song.title}>{song.title}</Marquee>
                </div>
                <span className="mini-artist ellipsis">{songArtistText(song)}</span>
            </div>
            <button className="icon-btn" onClick={() => void engine.toggleStar(song)} aria-label="Favorite">
                <span className={"icon" + (song.starred ? " filled" : "")}>favorite</span>
            </button>
            <button className="icon-btn" onClick={() => engine.player.toggle()} aria-label={playing ? "Pause" : "Play"}>
                <span className="icon filled">{playing ? "pause" : "play_arrow"}</span>
            </button>
            <div className="mini-progress">
                <i style={{ transform: `scaleX(${pct})` }} />
            </div>
        </div>
    );
}
