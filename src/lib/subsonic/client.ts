/**
 * Isomorphic OpenSubsonic client. Used by Server Components (with the session's credentials)
 * and by the browser (with the token/salt pair handed down by the layout).
 */
import type {
    Album,
    AlbumListType,
    Artist,
    ArtistInfo,
    ClientCredentials,
    ClientInfo,
    Genre,
    Playlist,
    SearchResult,
    Song,
    Starred,
    TranscodeDecision,
} from "./types";

export const CLIENT_NAME = "lnmc";
const API_VERSION = "1.16.1";

export class SubsonicError extends Error {
    constructor(
        message: string,
        public code?: number,
    ) {
        super(message);
        this.name = "SubsonicError";
    }
}

type Params = Record<string, string | number | boolean | undefined | null | (string | number)[]>;

export class SubsonicClient {
    readonly server: string;

    constructor(
        private creds: ClientCredentials,
        private fetchInit: RequestInit = {},
    ) {
        this.server = creds.server.replace(/\/+$/, "");
    }

    get username() {
        return this.creds.username;
    }

    /** Build a /rest URL with auth params. Arrays become repeated keys. */
    url(endpoint: string, params: Params = {}): string {
        const q = new URLSearchParams({
            u: this.creds.username,
            t: this.creds.token,
            s: this.creds.salt,
            v: API_VERSION,
            c: CLIENT_NAME,
            f: "json",
        });
        for (const [k, v] of Object.entries(params)) {
            if (v === undefined || v === null) continue;
            if (Array.isArray(v)) v.forEach((x) => q.append(k, String(x)));
            else q.set(k, String(v));
        }
        return `${this.server}/rest/${endpoint}?${q.toString()}`;
    }

    async call<T = Record<string, unknown>>(endpoint: string, params: Params = {}, init: RequestInit = {}): Promise<T> {
        const res = await fetch(this.url(endpoint, params), { ...this.fetchInit, ...init });
        if (!res.ok) throw new SubsonicError(`${endpoint}: HTTP ${res.status}`, res.status);
        const json = await res.json();
        const body = json["subsonic-response"];
        if (!body || body.status !== "ok") {
            throw new SubsonicError(body?.error?.message ?? `${endpoint} failed`, body?.error?.code);
        }
        return body as T;
    }

    /* ---------------- URLs ---------------- */

    coverUrl(id: string | undefined, size?: number): string | undefined {
        if (!id) return undefined;
        return this.url("getCoverArt", { id, size });
    }

    streamUrl(id: string, opts: { maxBitRate?: number; format?: string; timeOffset?: number } = {}) {
        return this.url("stream", { id, ...opts });
    }

    transcodeStreamUrl(mediaId: string, transcodeParams: string, offset?: number) {
        return this.url("getTranscodeStream", {
            mediaId,
            mediaType: "song",
            transcodeParams,
            offset: offset && offset > 0 ? Math.floor(offset) : undefined,
        });
    }

    downloadUrl(id: string) {
        return this.url("download", { id });
    }

    /* ---------------- System ---------------- */

    ping() {
        return this.call("ping");
    }

    async extensions(): Promise<{ name: string; versions: number[] }[]> {
        const r = await this.call<{ openSubsonicExtensions?: { name: string; versions: number[] }[] }>("getOpenSubsonicExtensions");
        return r.openSubsonicExtensions ?? [];
    }

    /* ---------------- Browsing ---------------- */

    async getAlbum(id: string): Promise<Album> {
        return (await this.call<{ album: Album }>("getAlbum", { id })).album;
    }

    async getAlbumList(type: AlbumListType, size = 30, offset = 0, extra: Params = {}): Promise<Album[]> {
        const r = await this.call<{ albumList2?: { album?: Album[] } }>("getAlbumList2", { type, size, offset, ...extra });
        return r.albumList2?.album ?? [];
    }

    async getArtists(): Promise<Artist[]> {
        const r = await this.call<{ artists?: { index?: { name: string; artist?: Artist[] }[] } }>("getArtists");
        return (r.artists?.index ?? []).flatMap((i) => i.artist ?? []);
    }

    async getArtist(id: string): Promise<Artist> {
        return (await this.call<{ artist: Artist }>("getArtist", { id })).artist;
    }

    async getArtistInfo(id: string, count = 12): Promise<ArtistInfo> {
        const r = await this.call<{ artistInfo2?: ArtistInfo }>("getArtistInfo2", { id, count });
        return r.artistInfo2 ?? {};
    }

    async getTopSongs(artist: string, count = 10): Promise<Song[]> {
        const r = await this.call<{ topSongs?: { song?: Song[] } }>("getTopSongs", { artist, count });
        return r.topSongs?.song ?? [];
    }

    async getSong(id: string): Promise<Song> {
        return (await this.call<{ song: Song }>("getSong", { id })).song;
    }

    async getSimilarSongs(id: string, count = 50): Promise<Song[]> {
        const r = await this.call<{ similarSongs2?: { song?: Song[] } }>("getSimilarSongs2", { id, count });
        return r.similarSongs2?.song ?? [];
    }

    async getRandomSongs(size = 50, extra: Params = {}): Promise<Song[]> {
        const r = await this.call<{ randomSongs?: { song?: Song[] } }>("getRandomSongs", { size, ...extra });
        return r.randomSongs?.song ?? [];
    }

    async getSongsByGenre(genre: string, count = 100, offset = 0): Promise<Song[]> {
        const r = await this.call<{ songsByGenre?: { song?: Song[] } }>("getSongsByGenre", { genre, count, offset });
        return r.songsByGenre?.song ?? [];
    }

    async getGenres(): Promise<Genre[]> {
        const r = await this.call<{ genres?: { genre?: Genre[] } }>("getGenres");
        return r.genres?.genre ?? [];
    }

    async search(query: string, counts: { artist?: number; album?: number; song?: number } = {}, offsets: { song?: number } = {}): Promise<SearchResult> {
        const r = await this.call<{ searchResult3?: SearchResult }>("search3", {
            query,
            artistCount: counts.artist ?? 20,
            albumCount: counts.album ?? 20,
            songCount: counts.song ?? 50,
            songOffset: offsets.song ?? 0,
        });
        return r.searchResult3 ?? {};
    }

    async getStarred(): Promise<Starred> {
        const r = await this.call<{ starred2?: Starred }>("getStarred2");
        return r.starred2 ?? {};
    }

    /* ---------------- Playlists ---------------- */

    async getPlaylists(): Promise<Playlist[]> {
        const r = await this.call<{ playlists?: { playlist?: Playlist[] } }>("getPlaylists");
        return r.playlists?.playlist ?? [];
    }

    async getPlaylist(id: string): Promise<Playlist> {
        return (await this.call<{ playlist: Playlist }>("getPlaylist", { id })).playlist;
    }

    addToPlaylist(playlistId: string, songIds: string[]) {
        return this.call("updatePlaylist", { playlistId, songIdToAdd: songIds });
    }

    createPlaylist(name: string, songIds: string[] = []) {
        return this.call("createPlaylist", { name, songId: songIds });
    }

    /* ---------------- Annotation ---------------- */

    star(ids: { id?: string; albumId?: string; artistId?: string }) {
        return this.call("star", ids);
    }

    unstar(ids: { id?: string; albumId?: string; artistId?: string }) {
        return this.call("unstar", ids);
    }

    scrobble(id: string, time: number, submission: boolean) {
        return this.call("scrobble", { id, time, submission });
    }

    /** OpenSubsonic playbackReport extension. */
    reportPlayback(mediaId: string, positionMs: number, state: "starting" | "playing" | "paused" | "stopped", opts: { playbackRate?: number; ignoreScrobble?: boolean; keepalive?: boolean } = {}) {
        return this.call(
            "reportPlayback",
            {
                mediaId,
                mediaType: "song",
                positionMs: Math.round(positionMs),
                state,
                playbackRate: opts.playbackRate ?? 1,
                ignoreScrobble: opts.ignoreScrobble ?? false,
            },
            opts.keepalive ? { keepalive: true } : {},
        );
    }

    /* ---------------- Lyrics ---------------- */

    async getLyricsBySongId(id: string): Promise<unknown> {
        return this.call("getLyricsBySongId", { id, enhanced: true });
    }

    /* ---------------- Transcoding ---------------- */

    async getTranscodeDecision(mediaId: string, info: ClientInfo): Promise<TranscodeDecision> {
        const r = await this.call<{ transcodeDecision: TranscodeDecision }>(
            "getTranscodeDecision",
            { mediaId, mediaType: "song" },
            { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(info) },
        );
        return r.transcodeDecision;
    }
}
