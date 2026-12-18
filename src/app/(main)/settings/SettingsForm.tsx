"use client";

import { useEffect, useState } from "react";
import { useEngine, useSettings } from "@/player/react";
import type { SmartFadeStatus } from "@/player/SmartFade";
import { useUi } from "@/components/shell/ui";
import { logout } from "@/app/login/actions";

function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
    return (
        <label className="switch">
            <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
            <span className="track" />
        </label>
    );
}

export function SettingsForm() {
    const engine = useEngine();
    const s = useSettings();
    const ui = useUi();
    const [smart, setSmart] = useState<SmartFadeStatus | null>(null);

    useEffect(() => {
        void engine.smart.refreshStatus().then(setSmart);
    }, [engine]);

    const set = engine.settings.update.bind(engine.settings);

    return (
        <>
            <div className="settings-group">
                <h2>Playback</h2>
                <div className="setting">
                    <div className="label">
                        <strong>Crossfade</strong>
                        <small>{s.crossfadeSeconds ? `Songs blend over ${s.crossfadeSeconds} seconds` : "Off: tracks play back to back"}</small>
                    </div>
                    <input
                        className="slider"
                        type="range"
                        min={0}
                        max={12}
                        step={1}
                        value={s.crossfadeSeconds}
                        style={{ "--val": `${(s.crossfadeSeconds / 12) * 100}%` } as React.CSSProperties}
                        onChange={(e) => set({ crossfadeSeconds: Number(e.target.value) })}
                        aria-label="Crossfade seconds"
                    />
                </div>
                <div className="setting">
                    <div className="label">
                        <strong>Smart crossfade (AudioMuse-AI)</strong>
                        <small>
                            {smart === null
                                ? "Checking AudioMuse…"
                                : smart.available
                                  ? "Beat-matched, EQ'd transitions planned by AudioMuse. Falls back to the regular crossfade when a pair can't be planned."
                                  : smart.reason}
                        </small>
                    </div>
                    <Switch checked={s.smartCrossfade && !!smart?.available} disabled={!smart?.available} onChange={(v) => set({ smartCrossfade: v })} />
                </div>
                <div className="setting">
                    <div className="label">
                        <strong>Streaming quality</strong>
                        <small>Sent to the server with your browser&apos;s codecs, like Navidrome&apos;s web player. The server decides whether to transcode.</small>
                    </div>
                    <select value={s.maxBitrate} onChange={(e) => set({ maxBitrate: Number(e.target.value) })} aria-label="Maximum bitrate">
                        <option value={0}>Original (no limit)</option>
                        <option value={320}>320 kbps</option>
                        <option value={256}>256 kbps</option>
                        <option value={192}>192 kbps</option>
                        <option value={128}>128 kbps</option>
                        <option value={96}>96 kbps</option>
                    </select>
                </div>
                <div className="setting">
                    <div className="label">
                        <strong>Downloaded tracks</strong>
                        <small>The next 3 tracks are downloaded ahead so skips and crossfades start instantly.</small>
                    </div>
                    <button
                        className="btn outlined"
                        onClick={async () => {
                            await engine.cache.purgeAll();
                            ui.toast("Cleared downloaded tracks");
                        }}
                    >
                        Clear
                    </button>
                </div>
            </div>

            <div className="settings-group">
                <h2>Lyrics</h2>
                <div className="setting">
                    <div className="label">
                        <strong>Show translations</strong>
                        <small>When the lyrics include a translation.</small>
                    </div>
                    <Switch checked={s.showTranslation} onChange={(v) => set({ showTranslation: v })} />
                </div>
                <div className="setting">
                    <div className="label">
                        <strong>Show pronunciation</strong>
                        <small>Romanization, when available.</small>
                    </div>
                    <Switch checked={s.showPronunciation} onChange={(v) => set({ showPronunciation: v })} />
                </div>
            </div>

            <div className="settings-group">
                <h2>Account</h2>
                <div className="setting">
                    <div className="label">
                        <strong>Signed in as {engine.client.username}</strong>
                        <small>{engine.client.server}</small>
                    </div>
                    <button className="btn tonal" onClick={() => void logout()}>
                        Sign out
                    </button>
                </div>
            </div>
        </>
    );
}
