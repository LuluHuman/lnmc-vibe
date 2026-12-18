"use client";

import { CreditsList } from "@/components/dialogs/CreditsList";
import { useUi } from "@/components/shell/ui";
import { useCurrentSong } from "@/player/react";
import { LyricsView } from "./LyricsView";
import { QueueList } from "./QueueList";
import { TrackCard } from "./NowPlayingPanel";

const TITLES = { lyrics: "Lyrics", queue: "Queue", credits: "Credits" } as const;

/** An opened card. `inline` = shown inside the now playing panel instead of beside it. */
export function ExpandedContent({ inline = false }: { inline?: boolean }) {
    const ui = useUi();
    const song = useCurrentSong();
    const panel = ui.expanded;
    if (!panel) return null;

    return (
        <section className={"expanded" + (inline ? " inline" : "") + (panel === "lyrics" ? " lyrics-mode" : "")} aria-label={TITLES[panel]}>
            <div className="expanded-head">
                {inline && (
                    <button className="icon-btn" onClick={() => ui.setExpanded(null)} aria-label="Back">
                        <span className="icon">arrow_back</span>
                    </button>
                )}
                <h2>{TITLES[panel]}</h2>
                {(["lyrics", "queue", "credits"] as const)
                    .filter((p) => p !== panel)
                    .map((p) => (
                        <button key={p} className="icon-btn sm" onClick={() => ui.setExpanded(p)} aria-label={TITLES[p]} title={TITLES[p]}>
                            <span className="icon">{p === "lyrics" ? "lyrics" : p === "queue" ? "queue_music" : "badge"}</span>
                        </button>
                    ))}
                {!inline && (
                    <button className="icon-btn" onClick={() => ui.setExpanded(null)} aria-label="Close">
                        <span className="icon">close</span>
                    </button>
                )}
            </div>
            <div className="expanded-body">
                {panel === "lyrics" && <LyricsView offsetRatio={0.3} />}
                {panel === "queue" && <QueueList showHistory />}
                {panel === "credits" && song && <CreditsList song={song} />}
            </div>
            {inline && panel !== "queue" && (
                <div style={{ padding: "0 8px 8px" }}>
                    <TrackCard />
                </div>
            )}
        </section>
    );
}

/** Column beside the now playing panel (wide screens). */
export function ExpandedColumn() {
    return <ExpandedContent />;
}
