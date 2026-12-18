import "server-only";
import { redirect } from "next/navigation";
import { getSession, toClientCredentials, type Session } from "./session";
import { SubsonicClient } from "./subsonic/client";
import type { Album, Song } from "./subsonic/types";

/** The signed-in user's Subsonic client. Redirects to /login without a session. */
export async function requireSession(): Promise<Session> {
    const s = await getSession();
    if (!s) redirect("/login");
    return s;
}

export async function getClient(): Promise<SubsonicClient> {
    const s = await requireSession();
    return new SubsonicClient(toClientCredentials(s), { cache: "no-store" });
}

/* ------------------------------------------------------------------ */
/* Native Navidrome API (dominant colours, role filters)               */
/* ------------------------------------------------------------------ */

const nativeTokens = new Map<string, { token: string; at: number }>();
const TOKEN_TTL = 1000 * 60 * 60 * 12;

async function nativeToken(s: Session, force = false): Promise<string | null> {
    const key = `${s.server}|${s.username}`;
    const hit = nativeTokens.get(key);
    if (!force && hit && Date.now() - hit.at < TOKEN_TTL) return hit.token;
    try {
        const res = await fetch(`${s.server}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: s.username, password: s.password }),
            cache: "no-store",
        });
        if (!res.ok) return null;
        const { token } = (await res.json()) as { token?: string };
        if (!token) return null;
        nativeTokens.set(key, { token, at: Date.now() });
        return token;
    } catch {
        return null;
    }
}

/** GET from Navidrome's native REST API. Returns null when unavailable (other Subsonic servers). */
export async function nativeGet<T>(path: string, params: Record<string, string | number> = {}): Promise<{ data: T; total: number } | null> {
    const s = await requireSession();
    const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
    for (let attempt = 0; attempt < 2; attempt++) {
        const token = await nativeToken(s, attempt > 0);
        if (!token) return null;
        const res = await fetch(`${s.server}/api/${path}${q.size ? `?${q}` : ""}`, {
            headers: { "x-nd-authorization": `Bearer ${token}` },
            cache: "no-store",
        });
        if (res.status === 401) continue;
        if (!res.ok) return null;
        return { data: (await res.json()) as T, total: Number(res.headers.get("x-total-count") ?? 0) };
    }
    return null;
}

interface NativeAlbum {
    id: string;
    dominantColor?: string;
    tags?: Record<string, string[]>;
    mbzAlbumId?: string;
    mbzReleaseGroupId?: string;
}

interface NativeArtist {
    id: string;
    name: string;
    dominantColor?: string;
    mbzArtistId?: string;
    externalUrl?: string;
}

export interface AlbumExtras {
    color?: string;
    copyright?: string;
    tags: Record<string, string[]>;
    mbzReleaseGroupId?: string;
    mbzAlbumId?: string;
}

export async function getAlbumExtras(id: string): Promise<AlbumExtras> {
    const r = await nativeGet<NativeAlbum>(`album/${id}`);
    const tags = r?.data.tags ?? {};
    return { color: r?.data.dominantColor, copyright: tags.copyright?.[0], tags, mbzAlbumId: r?.data.mbzAlbumId, mbzReleaseGroupId: r?.data.mbzReleaseGroupId };
}

/** Dominant colour, MusicBrainz id and Last.fm page of an artist (Navidrome native API). */
export async function getArtistExtras(id: string): Promise<{ color?: string; mbid?: string; lastFmUrl?: string }> {
    const r = await nativeGet<NativeArtist>(`artist/${id}`);
    return { color: r?.data.dominantColor, mbid: r?.data.mbzArtistId, lastFmUrl: r?.data.externalUrl };
}

interface NativeAlbumListItem {
    id: string;
    name: string;
    albumArtist?: string;
    albumArtistId?: string;
    maxYear?: number;
    songCount?: number;
    duration?: number;
    compilation?: boolean;
    mbzAlbumType?: string;
}

/**
 * Albums the artist appears on as a track artist but not as album artist (compilations, collabs on
 * other artists' albums). Subsonic's getArtist only lists album-artist albums; Navidrome's own UI uses
 * the native `artist_id` filter, which matches any track-artist credit.
 */
export async function getArtistAppearances(artistId: string, exclude: Iterable<string> = [], limit = 100): Promise<Album[]> {
    const skip = new Set(exclude);
    const r = await nativeGet<NativeAlbumListItem[]>("album", { artist_id: artistId, missing: "false", _start: 0, _end: limit, _sort: "max_year", _order: "DESC" });
    return (r?.data ?? [])
        .filter((a) => !skip.has(a.id))
        .map((a) => ({
            id: a.id,
            name: a.name,
            artist: a.albumArtist,
            artistId: a.albumArtistId,
            year: a.maxYear || undefined,
            songCount: a.songCount,
            duration: a.duration,
            isCompilation: a.compilation,
            releaseTypes: a.mbzAlbumType ? [a.mbzAlbumType] : undefined,
        }) as Album);
}

/**
 * Other artist entries sharing this artist's MusicBrainz id: the same artist under another name
 * (e.g. "Hatsune Miku" and "初音ミク").
 */
export async function getArtistAliases(id: string, mbid: string | undefined): Promise<{ id: string; name: string }[]> {
    if (!mbid) return [];
    const r = await nativeGet<NativeArtist[]>("artist", { mbz_artist_id: mbid, _start: 0, _end: 20 });
    // Guard against servers that ignore the filter: only keep exact MBID matches.
    return (r?.data ?? []).filter((a) => a.id !== id && a.mbzArtistId === mbid).map((a) => ({ id: a.id, name: a.name }));
}

/** Copyright tag lives on files; read the first track's tags. */
export async function getSongTags(id: string): Promise<Record<string, string[]>> {
    const r = await nativeGet<{ tags?: Record<string, string[]> }>(`song/${id}`);
    return r?.data.tags ?? {};
}

export async function getArtistColor(id: string): Promise<string | undefined> {
    const r = await nativeGet<{ dominantColor?: string }>(`artist/${id}`);
    return r?.data.dominantColor;
}

/**
 * Songs where the artist is credited as composer / performer (or other roles) on someone else's track.
 * Albums are found through Navidrome's `role_<role>_id` filters, then the songs are filtered by contributors.
 */
export async function getFeaturedSongs(client: SubsonicClient, artistId: string, limit = 30): Promise<Song[]> {
    const roles = ["composer", "performer", "lyricist", "arranger", "producer", "featured"];
    const albumIds = new Set<string>();
    await Promise.all(
        roles.map(async (role) => {
            const r = await nativeGet<NativeAlbum[]>("album", { _start: 0, _end: 40, [`role_${role}_id`]: artistId });
            r?.data.forEach((a) => albumIds.add(a.id));
        }),
    );
    const albums = await Promise.all(
        [...albumIds].slice(0, 40).map((id) => client.getAlbum(id).catch(() => null as Album | null)),
    );
    const out: Song[] = [];
    for (const album of albums) {
        for (const song of album?.song ?? []) {
            const isMain = song.artists?.some((a) => a.id === artistId) || song.artistId === artistId;
            const credited = song.contributors?.some((c) => c.artist.id === artistId);
            if (credited && !isMain) out.push(song);
        }
    }
    return out.slice(0, limit);
}
