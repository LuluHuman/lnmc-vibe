"use client";

import { createContext, use, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ClientCredentials } from "@/lib/subsonic/types";
import { Engine } from "./engine";

const EngineContext = createContext<Engine | null>(null);

let singleton: Engine | null = null;

export function EngineProvider({ creds, children }: { creds: ClientCredentials; children: ReactNode }) {
    const [engine] = useState(() => {
        if (typeof window === "undefined") return new Engine(creds);
        singleton ??= new Engine(creds);
        return singleton;
    });
    useEffect(() => {
        void engine.init();
    }, [engine]);
    return <EngineContext value={engine}>{children}</EngineContext>;
}

export function useEngine(): Engine {
    const e = use(EngineContext);
    if (!e) throw new Error("useEngine outside EngineProvider");
    return e;
}

export function usePlayerState() {
    const { player } = useEngine();
    return useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
}

export function useQueueState() {
    const { queue } = useEngine();
    return useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
}

export function useSettings() {
    const { settings } = useEngine();
    return useSyncExternalStore(settings.subscribe, settings.getSnapshot, settings.getSnapshot);
}

/**
 * Position for display, derived every frame from the player's static anchor
 * (no stored, ticking progress). `fps` caps re-renders.
 */
export function usePosition(fps = 4): number {
    const { player } = useEngine();
    const snap = usePlayerState();
    // Sampled from the static anchor in animation frames; paused = the anchor itself.
    const [frame, setFrame] = useState<{ epoch: number; pos: number } | null>(null);
    useEffect(() => {
        if (snap.status !== "playing") return;
        let raf = 0;
        let last = -Infinity;
        const tick = (t: number) => {
            if (t - last >= 1000 / fps) {
                last = t;
                setFrame({ epoch: snap.anchorEpoch, pos: player.getPosition() });
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [player, snap.status, snap.anchorEpoch, fps]);
    if (snap.status === "playing" && frame?.epoch === snap.anchorEpoch) return frame.pos;
    return snap.duration ? Math.min(snap.anchorPosition, snap.duration) : snap.anchorPosition;
}

/** The current song, or null. */
export function useCurrentSong() {
    return usePlayerState().item?.song ?? null;
}
