import type { ItemDate, Song } from "./subsonic/types";

export function formatTime(seconds: number | undefined): string {
    if (!seconds || !Number.isFinite(seconds) || seconds < 0) return "0:00";
    const s = Math.floor(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function formatLongDuration(seconds: number | undefined): string {
    const s = Math.round(seconds ?? 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h) return `${h} hr ${m} min`;
    return `${m} min ${s % 60} sec`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function formatItemDate(d: ItemDate | undefined): string | undefined {
    if (!d?.year) return undefined;
    if (d.month && d.day) return `${MONTHS[d.month - 1]} ${d.day}, ${d.year}`;
    if (d.month) return `${MONTHS[d.month - 1]} ${d.year}`;
    return String(d.year);
}

export function sameDate(a?: ItemDate, b?: ItemDate) {
    return (a?.year ?? 0) === (b?.year ?? 0) && (a?.month ?? 0) === (b?.month ?? 0) && (a?.day ?? 0) === (b?.day ?? 0);
}

export function songArtistText(s: Pick<Song, "displayArtist" | "artist">) {
    return s.displayArtist || s.artist || "Unknown artist";
}

/** Darken / clamp an accent so white text stays readable on top of it. */
export function readableAccent(hex: string | undefined, fallback = "#2c3a55"): string {
    if (!hex || !/^#?[0-9a-f]{6}$/i.test(hex)) return fallback;
    const h = hex.replace("#", "");
    let r = parseInt(h.slice(0, 2), 16);
    let g = parseInt(h.slice(2, 4), 16);
    let b = parseInt(h.slice(4, 6), 16);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const max = 0.42;
    if (lum > max) {
        const k = max / lum;
        r = Math.round(r * k);
        g = Math.round(g * k);
        b = Math.round(b * k);
    }
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
