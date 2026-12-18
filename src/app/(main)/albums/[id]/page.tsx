import { Suspense } from "react";
import { HeroSkeleton } from "@/components/common/Skeletons";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CardGrid } from "@/components/cards/CardGrid";
import { EntityActions } from "@/components/common/EntityActions";
import { Section } from "@/components/common/Section";
import { TrackList } from "@/components/tracks/TrackList";
import { albumCard } from "@/lib/cards";
import { formatItemDate, formatLongDuration, readableAccent, sameDate } from "@/lib/format";
import { ExternalLinks, albumLinks } from "@/components/common/ExternalLinks";
import { getAlbumExtras, getClient, getSongTags } from "@/lib/server";
import type { Album } from "@/lib/subsonic/types";

export default function AlbumPage(props: PageProps<"/albums/[id]">) {
    return (
        <Suspense fallback={<HeroSkeleton />}>
            <AlbumPageContent {...props} />
        </Suspense>
    );
}

async function AlbumPageContent({ params }: PageProps<"/albums/[id]">) {
    const { id } = await params;
    const client = await getClient();
    const album = await client.getAlbum(id).catch(() => null);
    if (!album) notFound();
    const songs = album.song ?? [];

    const artists = album.artists?.length ? album.artists : album.artistId ? [{ id: album.artistId, name: album.artist ?? "" }] : [];
    const [extras, firstTags, artistAlbums] = await Promise.all([
        getAlbumExtras(id),
        songs[0] ? getSongTags(songs[0].id) : Promise.resolve({} as Record<string, string[]>),
        artists[0] ? client.getArtist(artists[0].id).then((a) => a.album ?? []).catch(() => [] as Album[]) : Promise.resolve([] as Album[]),
    ]);

    const accent = readableAccent(extras.color);
    const original = album.originalReleaseDate?.year ? album.originalReleaseDate : album.releaseDate;
    const reRelease = album.releaseDate?.year && album.originalReleaseDate?.year && !sameDate(album.releaseDate, album.originalReleaseDate) ? album.releaseDate : undefined;
    const year = original?.year ?? album.year;
    const labels = album.recordLabels?.map((l) => l.name).join(", ");
    const copyrightTag = extras.copyright ?? firstTags.copyright?.[0];
    const phonographic = copyrightTag ? (/^[℗©(]/.test(copyrightTag) ? copyrightTag : `℗ ${copyrightTag}`) : labels ? `℗ ${year ?? ""} ${labels}`.replace(/\s+/g, " ") : undefined;
    const discTitles = Object.fromEntries((album.discTitles ?? []).map((d) => [d.disc, d.title]));
    const kind = album.isCompilation ? "Compilation" : (album.releaseTypes?.find((t) => t !== "album") ?? album.releaseTypes?.[0] ?? "Album");
    const more = artistAlbums.filter((a) => a.id !== id).slice(0, 12);

    return (
        <div className="accent-page" style={{ "--accent": accent } as React.CSSProperties}>
            <header className="hero">
                <img className="hero-art" src={client.coverUrl(album.coverArt ?? album.id, 600)} alt="" />
                <div className="hero-text">
                    <span className="hero-kicker">{kind}</span>
                    <h1 className="hero-title">{album.name}</h1>
                    {album.version && <span className="hero-meta">{album.version}</span>}
                    <div className="hero-meta">
                        {artists.map((a, i) => (
                            <span key={a.id}>
                                {i > 0 && ", "}
                                <Link href={`/artists/${a.id}`} style={{ fontWeight: 700, color: "#fff" }}>
                                    {a.name}
                                </Link>
                            </span>
                        ))}
                        {year && <span className="dot">{year}</span>}
                        <span className="dot">
                            {album.songCount ?? songs.length} songs, {formatLongDuration(album.duration)}
                        </span>
                    </div>
                </div>
            </header>
            <EntityActions kind="album" id={album.id} name={album.name} songs={songs} starred={album.starred} artists={artists} context={{ type: "album", id: album.id, name: album.name, href: `/albums/${album.id}` }} />
            <div className="section" style={{ paddingTop: 0 }}>
                <TrackList songs={songs} context={{ type: "album", id: album.id, name: album.name, href: `/albums/${album.id}` }} groupDiscs discTitles={discTitles} />
            </div>
            <footer className="album-footer">
                {original && <span className="release">{formatItemDate(original)}</span>}
                {reRelease && <span>Re-released {formatItemDate(reRelease)}</span>}
                <span>
                    {songs.length} {songs.length === 1 ? "track" : "tracks"}, {formatLongDuration(album.duration)}
                </span>
                {phonographic && <span className="copyright">{phonographic}</span>}
                {labels && copyrightTag && <span className="copyright">{labels}</span>}
                <ExternalLinks links={albumLinks({ name: album.name, artist: album.displayArtist || album.artist }, { releaseGroup: extras.mbzReleaseGroupId, release: album.musicBrainzId || extras.mbzAlbumId })} />
            </footer>
            {more.length > 0 && artists[0] && (
                <Section title={`More by ${artists[0].name}`} more={{ href: `/artists/${artists[0].id}`, label: "Show discography" }}>
                    <CardGrid row items={more.map((a) => albumCard(client, a, a.year ? String(a.year) : undefined))} />
                </Section>
            )}
        </div>
    );
}
