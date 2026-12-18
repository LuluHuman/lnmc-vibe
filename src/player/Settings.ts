import { Store } from "./Store";

export interface PlaybackSettings {
    /** Regular crossfade, seconds (0 = off). */
    crossfadeSeconds: number;
    /** AudioMuse smart crossfade, when the server supports it. */
    smartCrossfade: boolean;
    /** Max bitrate in kbps for the transcode decision (0 = unlimited). */
    maxBitrate: number;
    showTranslation: boolean;
    showPronunciation: boolean;
}

const KEY = "lnmc.settings.v1";
const DEFAULTS: PlaybackSettings = {
    crossfadeSeconds: 0,
    smartCrossfade: false,
    maxBitrate: 0,
    showTranslation: true,
    showPronunciation: false,
};

export class Settings extends Store<PlaybackSettings> {
    private value: PlaybackSettings = DEFAULTS;

    constructor() {
        super();
        if (typeof localStorage !== "undefined") {
            try {
                this.value = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
            } catch {
                /* defaults */
            }
        }
    }

    protected buildSnapshot() {
        return this.value;
    }

    get() {
        return this.value;
    }

    update(patch: Partial<PlaybackSettings>) {
        this.value = { ...this.value, ...patch };
        try {
            localStorage.setItem(KEY, JSON.stringify(this.value));
        } catch {
            /* ignore */
        }
        this.changed();
    }
}
