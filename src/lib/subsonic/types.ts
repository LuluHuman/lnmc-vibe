/** OpenSubsonic response shapes, as returned by Navidrome 0.65. Only the fields this app reads. */

export interface ArtistRef {
    id: string;
    name: string;
}

export interface Contributor {
    role: string;
    subRole?: string;
    artist: ArtistRef;
}

export interface ItemDate {
    year?: number;
    month?: number;
    day?: number;
}

export interface ReplayGain {
    trackGain?: number;
    albumGain?: number;
    trackPeak?: number;
    albumPeak?: number;
}

export interface Song {
    id: string;
    title: string;
    album?: string;
    albumId?: string;
    artist?: string;
    artistId?: string;
    artists?: ArtistRef[];
    displayArtist?: string;
    albumArtists?: ArtistRef[];
    displayAlbumArtist?: string;
    contributors?: Contributor[];
    displayComposer?: string;
    track?: number;
    discNumber?: number;
    year?: number;
    genre?: string;
    coverArt?: string;
    size?: number;
    contentType?: string;
    suffix?: string;
    duration?: number;
    bitRate?: number;
    bitDepth?: number;
    samplingRate?: number;
    channelCount?: number;
    path?: string;
    playCount?: number;
    played?: string;
    starred?: string;
    userRating?: number;
    bpm?: number;
    comment?: string;
    isrc?: string[];
    replayGain?: ReplayGain;
    explicitStatus?: string;
}

export interface RecordLabel {
    name: string;
}

export interface DiscTitle {
    disc: number;
    title: string;
}

export interface Album {
    musicBrainzId?: string;
    id: string;
    name: string;
    artist?: string;
    artistId?: string;
    artists?: ArtistRef[];
    displayArtist?: string;
    coverArt?: string;
    songCount?: number;
    duration?: number;
    playCount?: number;
    created?: string;
    starred?: string;
    year?: number;
    genre?: string;
    genres?: { name: string }[];
    originalReleaseDate?: ItemDate;
    releaseDate?: ItemDate;
    releaseTypes?: string[];
    recordLabels?: RecordLabel[];
    discTitles?: DiscTitle[];
    isCompilation?: boolean;
    version?: string;
    explicitStatus?: string;
    song?: Song[];
}

export interface Artist {
    musicBrainzId?: string;
    id: string;
    name: string;
    coverArt?: string;
    albumCount?: number;
    artistImageUrl?: string;
    starred?: string;
    roles?: string[];
    album?: Album[];
}

export interface ArtistInfo {
    biography?: string;
    lastFmUrl?: string;
    smallImageUrl?: string;
    mediumImageUrl?: string;
    largeImageUrl?: string;
    similarArtist?: Artist[];
}

export interface Playlist {
    id: string;
    name: string;
    comment?: string;
    owner?: string;
    public?: boolean;
    songCount?: number;
    duration?: number;
    created?: string;
    changed?: string;
    coverArt?: string;
    readonly?: boolean;
    entry?: Song[];
}

export interface Genre {
    value: string;
    songCount: number;
    albumCount: number;
}

export interface SearchResult {
    artist?: Artist[];
    album?: Album[];
    song?: Song[];
}

export interface Starred {
    artist?: Artist[];
    album?: Album[];
    song?: Song[];
}

export interface StructuredLyricsResponse {
    lyricsList?: { structuredLyrics?: unknown[] };
}

export interface StreamDetails {
    protocol?: string;
    container?: string;
    codec?: string;
    audioChannels?: number;
    audioBitrate?: number;
    audioSamplerate?: number;
    audioBitdepth?: number;
}

export interface TranscodeDecision {
    canDirectPlay: boolean;
    canTranscode: boolean;
    transcodeReason?: string[];
    errorReason?: string;
    transcodeParams?: string;
    sourceStream?: StreamDetails;
    transcodeStream?: StreamDetails;
}

export interface ClientInfo {
    name: string;
    platform: string;
    maxAudioBitrate?: number;
    maxTranscodingAudioBitrate?: number;
    directPlayProfiles?: { containers: string[]; audioCodecs: string[]; protocols: string[]; maxAudioChannels?: number }[];
    transcodingProfiles?: { container: string; audioCodec: string; protocol: string; maxAudioChannels?: number }[];
    codecProfiles?: unknown[];
}

export type AlbumListType =
    | "random"
    | "newest"
    | "highest"
    | "frequent"
    | "recent"
    | "alphabeticalByName"
    | "alphabeticalByArtist"
    | "starred"
    | "byYear"
    | "byGenre";

/** Credentials the browser uses for direct Navidrome requests (token auth, never the password). */
export interface ClientCredentials {
    server: string;
    username: string;
    token: string;
    salt: string;
}
