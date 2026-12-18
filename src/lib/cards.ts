import type { CardItem } from "@/components/cards/CardGrid";
import type { SubsonicClient } from "./subsonic/client";
import type { Album, Artist, Playlist } from "./subsonic/types";

export const albumCard = (c: SubsonicClient, a: Album, subtitle?: string): CardItem => ({
    kind: "album",
    id: a.id,
    title: a.name,
    subtitle: subtitle ?? [a.year, a.displayArtist || a.artist].filter(Boolean).join(" • "),
    image: c.coverUrl(a.coverArt ?? a.id, 300),
    href: `/albums/${a.id}`,
    starred: a.starred,
    artistId: a.artistId,
    artist: a.artist,
    artists: a.artists,
});

export const artistCard = (c: SubsonicClient, a: Artist, subtitle = "Artist"): CardItem => ({
    kind: "artist",
    id: a.id,
    title: a.name,
    subtitle,
    image: c.coverUrl(a.coverArt ?? `ar-${a.id}`, 300),
    href: `/artists/${a.id}`,
    starred: a.starred,
});

export const playlistCard = (c: SubsonicClient, p: Playlist): CardItem => ({
    kind: "playlist",
    id: p.id,
    title: p.name,
    subtitle: `${p.owner ? `By ${p.owner} • ` : ""}${p.songCount ?? 0} songs`,
    image: c.coverUrl(p.coverArt ?? `pl-${p.id}`, 300),
    href: `/playlists/${p.id}`,
});
