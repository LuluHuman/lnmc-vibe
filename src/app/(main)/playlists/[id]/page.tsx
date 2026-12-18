import { Suspense } from "react";
import { HeroSkeleton } from "@/components/common/Skeletons";
import { notFound } from "next/navigation";
import { EntityActions } from "@/components/common/EntityActions";
import { Empty } from "@/components/common/Section";
import { TrackList } from "@/components/tracks/TrackList";
import { formatLongDuration, readableAccent } from "@/lib/format";
import { getAlbumExtras, getClient } from "@/lib/server";

export default function PlaylistPage(props: PageProps<"/playlists/[id]">) {
    return (
        <Suspense fallback={<HeroSkeleton />}>
            <PlaylistPageContent {...props} />
        </Suspense>
    );
}

async function PlaylistPageContent({ params }: PageProps<"/playlists/[id]">) {
    const { id } = await params;
    const client = await getClient();
    const pl = await client.getPlaylist(id).catch(() => null);
    if (!pl) notFound();
    const songs = pl.entry ?? [];
    // Playlists have no colour of their own: borrow the first album's.
    const color = songs[0]?.albumId ? (await getAlbumExtras(songs[0].albumId)).color : undefined;
    const ctx = { type: "playlist" as const, id, name: pl.name, href: `/playlists/${id}` };

    return (
        <div className="accent-page" style={{ "--accent": readableAccent(color) } as React.CSSProperties}>
            <header className="hero">
                <img className="hero-art" src={client.coverUrl(pl.coverArt ?? `pl-${id}`, 600)} alt="" />
                <div className="hero-text">
                    <span className="hero-kicker">{pl.public ? "Public playlist" : "Playlist"}</span>
                    <h1 className="hero-title">{pl.name}</h1>
                    {pl.comment && <p className="hero-meta" style={{ whiteSpace: "pre-line", margin: 0 }}>{pl.comment}</p>}
                    <div className="hero-meta">
                        <strong style={{ color: "#fff" }}>{pl.owner}</strong>
                        <span className="dot">
                            {pl.songCount ?? songs.length} songs, {formatLongDuration(pl.duration)}
                        </span>
                    </div>
                </div>
            </header>
            <EntityActions kind="playlist" id={id} name={pl.name} songs={songs} context={ctx} />
            <div className="section" style={{ paddingTop: 0 }}>
                {songs.length ? <TrackList songs={songs} context={ctx} showCover showAlbum numbering="index" /> : <Empty icon="queue_music">This playlist is empty.</Empty>}
            </div>
        </div>
    );
}
