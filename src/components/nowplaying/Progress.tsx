"use client";

import { useState } from "react";
import { formatTime } from "@/lib/format";
import { useEngine, usePlayerState, usePosition } from "@/player/react";

/** Seek bar. The displayed position is derived from the player's static anchor. */
export function Progress() {
    const { player } = useEngine();
    const snap = usePlayerState();
    const pos = usePosition(4);
    const [drag, setDrag] = useState<number | null>(null);
    const dur = snap.duration || 0;
    const value = drag ?? pos;
    const pct = dur ? Math.min(100, (value / dur) * 100) : 0;

    const commit = () => {
        if (drag !== null) void player.seek(drag);
        setDrag(null);
    };

    return (
        <div className="progress">
            <span>{formatTime(value)}</span>
            <input
                className="slider"
                type="range"
                min={0}
                max={dur || 1}
                step={0.1}
                value={Math.min(value, dur || 1)}
                disabled={!snap.item}
                aria-label="Seek"
                style={{ "--val": `${pct}%` } as React.CSSProperties}
                onChange={(e) => setDrag(Number(e.target.value))}
                onPointerUp={commit}
                onKeyUp={commit}
                onBlur={() => setDrag(null)}
            />
            <span className="t-right">{formatTime(dur)}</span>
        </div>
    );
}

export function Volume() {
    const { player } = useEngine();
    const snap = usePlayerState();
    const v = snap.muted ? 0 : snap.volume;
    const icon = v === 0 ? "volume_off" : v < 0.5 ? "volume_down" : "volume_up";
    return (
        <div className="vol">
            <button className="icon-btn sm" onClick={() => player.setMuted(!snap.muted)} aria-label={snap.muted ? "Unmute" : "Mute"}>
                <span className="icon">{icon}</span>
            </button>
            <input
                className="slider"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={v}
                aria-label="Volume"
                style={{ "--val": `${v * 100}%` } as React.CSSProperties}
                onChange={(e) => player.setVolume(Number(e.target.value))}
            />
        </div>
    );
}
