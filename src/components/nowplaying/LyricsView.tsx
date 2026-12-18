"use client";

import { useCallback } from "react";
import { TtmlLyrics } from "@/components/lyrics/TtmlLyrics";
import { useCurrentSong, useEngine, usePlayerState, useSettings } from "@/player/react";
import { useLyrics } from "./useLyrics";

/** Apple Music style synced lyrics for the current song, driven by the player's static clock. */
export function LyricsView({ offsetRatio = 0.3 }: { offsetRatio?: number }) {
    const engine = useEngine();
    const song = useCurrentSong();
    const snap = usePlayerState();
    const settings = useSettings();
    const { lyrics, loading, error } = useLyrics(song?.id);
    const getTime = useCallback(() => engine.player.getPosition() * 1000, [engine]);

    return (
        <TtmlLyrics
            lyrics={lyrics}
            loading={loading}
            error={error}
            getCurrentTime={getTime}
            playing={snap.status === "playing"}
            onSeek={(ms) => void engine.player.seek(ms / 1000)}
            showTranslation={settings.showTranslation}
            showPronunciation={settings.showPronunciation}
            offsetRatio={offsetRatio}
        />
    );
}
