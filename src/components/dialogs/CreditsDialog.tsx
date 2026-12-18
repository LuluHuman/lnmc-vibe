"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useEngine } from "@/player/react";
import { useUi } from "@/components/shell/ui";
import { formatTime } from "@/lib/format";
import type { Song } from "@/lib/subsonic/types";
import { CreditsList } from "./CreditsList";

export function CreditsDialog() {
    const { creditsFor, showCredits } = useUi();
    const engine = useEngine();
    const [full, setFull] = useState<Song | null>(null);
    // Show what we have at once; swap in the full song (with contributors) when it arrives.
    const song = full && full.id === creditsFor?.id ? full : creditsFor;

    useEffect(() => {
        if (!creditsFor) return;
        let live = true;
        engine.client
            .getSong(creditsFor.id)
            .then((s) => live && setFull(s))
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [creditsFor, engine]);

    useEffect(() => {
        if (!creditsFor) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && showCredits(null);
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [creditsFor, showCredits]);

    if (!creditsFor || !song) return null;
    const close = () => showCredits(null);
    const fmt = [song.suffix?.toUpperCase(), song.bitRate && `${song.bitRate} kbps`, song.samplingRate && `${(song.samplingRate / 1000).toFixed(1)} kHz`, song.bitDepth && `${song.bitDepth}-bit`, song.channelCount && `${song.channelCount} ch`].filter(Boolean).join(" · ");

    return (
        <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
            <div className="dialog" role="dialog" aria-modal aria-label="Credits">
                <div className="dialog-head">
                    <h2 className="ellipsis">Credits</h2>
                    <button className="icon-btn" onClick={close} aria-label="Close">
                        <span className="icon">close</span>
                    </button>
                </div>
                <div className="dialog-body">
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{song.title}</div>
                    <div className="muted">
                        {song.album && song.albumId ? (
                            <Link href={`/albums/${song.albumId}`} onClick={close}>
                                {song.album}
                            </Link>
                        ) : (
                            song.album
                        )}
                    </div>
                    <CreditsList song={song} onNavigate={close} />
                    <h4>File</h4>
                    <dl className="kv">
                        <dt>Format</dt>
                        <dd>{fmt || "—"}</dd>
                        <dt>Duration</dt>
                        <dd>{formatTime(song.duration)}</dd>
                        {song.year ? (
                            <>
                                <dt>Year</dt>
                                <dd>{song.year}</dd>
                            </>
                        ) : null}
                        {song.isrc?.length ? (
                            <>
                                <dt>ISRC</dt>
                                <dd>{song.isrc.join(", ")}</dd>
                            </>
                        ) : null}
                        {song.bpm ? (
                            <>
                                <dt>BPM</dt>
                                <dd>{song.bpm}</dd>
                            </>
                        ) : null}
                        {song.path && (
                            <>
                                <dt>Path</dt>
                                <dd>{song.path}</dd>
                            </>
                        )}
                    </dl>
                </div>
            </div>
        </div>
    );
}
