import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HeroSkeleton } from "@/components/common/Skeletons";
import { CardGrid } from "@/components/cards/CardGrid";
import { Bio } from "@/components/common/Bio";
import { EntityActions } from "@/components/common/EntityActions";
import { Empty, Section } from "@/components/common/Section";
import { TrackList } from "@/components/tracks/TrackList";
import { albumCard, artistCard } from "@/lib/cards";
import { readableAccent } from "@/lib/format";
import { ExternalLinks, artistLinks } from "@/components/common/ExternalLinks";
import { getArtistAliases, getArtistAppearances, getArtistExtras, getClient, getFeaturedSongs } from "@/lib/server";
import type { Album, ArtistInfo, Song } from "@/lib/subsonic/types";

const isSingle = (a: Album) => a.releaseTypes?.some((t) => t === "single" || t === "ep") && !a.releaseTypes?.includes("album");
const isCompilation = (a: Album) => a.isCompilation || a.releaseTypes?.includes("compilation");

export default function ArtistPage(props: PageProps<"/artists/[id]">) {
    return (
        <Suspense fallback={<HeroSkeleton round />}>
            <ArtistPageContent {...props} />
        </Suspense>
    );
}

async function ArtistPageContent({ params }: PageProps<"/artists/[id]">) {
    const { id } = await params;
    const client = await getClient();
    const artist = await client.getArtist(id).catch(() => null);
    if (!artist) notFound();
    const albums = artist.album ?? [];

    const [info, extras, appearsOn, popular, featured] = await Promise.all([
        client.getArtistInfo(id, 12).catch(() => ({}) as ArtistInfo),
        getArtistExtras(id),
        getArtistAppearances(id, albums.map((a) => a.id)).catch(() => [] as Album[]),
        client.getTopSongs(artist.name, 10).catch(() => [] as Song[]),
        getFeaturedSongs(client, id, 20).catch(() => [] as Song[]),
    ]);


    // Full track lists of the artist's own albums plus the ones they appear on.
    const fullAlbums = await Promise.all([...albums.slice(0, 40), ...appearsOn.slice(0, 20)].map((a) => client.getAlbum(a.id).catch(() => null)));

    // The user's own top tracks: this artist's songs by the user's play count.
    const own = fullAlbums
        .flatMap((a) => a?.song ?? [])
        .filter((s) => (s.artists?.some((x) => x.id === id) || s.artistId === id) && (s.playCount ?? 0) > 0);
    const seen = new Set<string>();
    const topListening = own
        .sort((a, b) => (b.playCount ?? 0) - (a.playCount ?? 0))
        .filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)))
        .slice(0, 10);
    // Only this artist's songs: appearance albums also hold everyone else's tracks.
    const allSongs = fullAlbums.flatMap((a) => a?.song ?? []).filter((s) => s.artists?.some((x) => x.id === id) || s.artistId === id || albums.some((al) => al.id === s.albumId));
    const playSongs = topListening.length ? topListening : popular.length ? popular : allSongs.slice(0, 50);

    const main = albums.filter((a) => !isSingle(a) && !isCompilation(a));
    const singles = albums.filter(isSingle);
    const comps = albums.filter((a) => isCompilation(a) && !isSingle(a));
    const image = artist.artistImageUrl || info.largeImageUrl || client.coverUrl(`ar-${id}`, 800);
    const accent = readableAccent(extras.color);
    const mbid = artist.musicBrainzId || extras.mbid;
    const aliases = await getArtistAliases(id, mbid).catch(() => []);
    const ctx = { type: "artist" as const, id, name: artist.name, href: `/artists/${id}` };
    const roles = (artist.roles ?? []).filter((r) => r !== "maincredit" && r !== "albumartist");
    const byYear = (list: Album[]) => list.slice().sort((a, b) => (b.year ?? 0) - (a.year ?? 0));

    return (
        <div className="accent-page" style={{ "--accent": accent } as React.CSSProperties}>
            <header className="artist-hero">
                <div className="bg" style={{ backgroundImage: `url("${image}")` }} />
                <div className="hero" style={{ padding: 0, minHeight: 0, position: "relative" }}>
                    <img className="hero-art round" src={client.coverUrl(`ar-${id}`, 600)} alt="" />
                    <div className="hero-text">
                        <span className="hero-kicker">Artist</span>
                        <h1 className="hero-title">{artist.name}</h1>
                        <div className="hero-meta">
                            {albums.length > 0 && <span>{albums.length} {albums.length === 1 ? "release" : "releases"}</span>}
                            {appearsOn.length > 0 && <span className={albums.length ? "dot" : ""}>Appears on {appearsOn.length}</span>}
                            {roles.length ? <span className={albums.length || appearsOn.length ? "dot" : ""} style={{ textTransform: "capitalize" }}>{roles.join(", ")}</span> : null}
                        </div>
                        {aliases.length > 0 && (
                            <div className="alias-tags" aria-label="Also known as">
                                <span className="alias-label">Also known as</span>
                                {aliases.map((a) => (
                                    <Link key={a.id} href={`/artists/${a.id}`} className="chip alias" title={`${a.name}: same MusicBrainz artist`}>
                                        <span className="icon" style={{ fontSize: 16 }}>badge</span>
                                        {a.name}
                                    </Link>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </header>
            <EntityActions kind="artist" id={id} name={artist.name} songs={playSongs} context={ctx} starred={artist.starred} />

            <Section title="Your top tracks">
                {topListening.length ? (
                    <TrackList songs={topListening} context={{ ...ctx, name: `${artist.name}: your top tracks` }} showCover numbering="index" />
                ) : (
                    <Empty icon="headphones">You haven&apos;t played {artist.name} yet. Your most played tracks will show up here.</Empty>
                )}
            </Section>

            {popular.length > 0 && (
                <Section title="Popular">
                    <TrackList songs={popular} context={{ ...ctx, name: `${artist.name}: popular` }} showCover numbering="index" />
                </Section>
            )}

            {featured.length > 0 && (
                <Section title="Featured on">
                    <p className="muted" style={{ marginTop: -6 }}>
                        Tracks by other artists that credit {artist.name} as composer, performer or more.
                    </p>
                    <TrackList songs={featured} context={{ ...ctx, name: `Featuring ${artist.name}` }} showCover showAlbum numbering="index" />
                </Section>
            )}

            {main.length > 0 && (
                <Section title="Albums">
                    <CardGrid items={byYear(main).map((a) => albumCard(client, a, a.year ? String(a.year) : "Album"))} />
                </Section>
            )}
            {singles.length > 0 && (
                <Section title="Singles & EPs">
                    <CardGrid items={byYear(singles).map((a) => albumCard(client, a, [a.year, a.releaseTypes?.includes("ep") ? "EP" : "Single"].filter(Boolean).join(" • ")))} />
                </Section>
            )}
            {comps.length > 0 && (
                <Section title="Compilations">
                    <CardGrid items={byYear(comps).map((a) => albumCard(client, a))} />
                </Section>
            )}

            {appearsOn.length > 0 && (
                <Section title="Appears on">
                    <CardGrid items={appearsOn.map((a) => albumCard(client, a, [a.year, a.artist].filter(Boolean).join(" • ")))} />
                </Section>
            )}

            <Section title="About">
                {info.biography && <Bio html={info.biography} />}
                <ExternalLinks links={artistLinks(artist.name, mbid, info.lastFmUrl || extras.lastFmUrl)} />
            </Section>
            {info.similarArtist?.length ? (
                <Section title="Fans also like">
                    <CardGrid row items={info.similarArtist.filter((a) => a.id).map((a) => artistCard(client, a))} />
                </Section>
            ) : null}
        </div>
    );
}
