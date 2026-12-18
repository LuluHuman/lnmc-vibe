import { Suspense } from "react";
import { ListSkeleton } from "@/components/common/Skeletons";
import { AlbumBrowser } from "@/components/cards/AlbumBrowser";
import { EntityActions } from "@/components/common/EntityActions";
import { Section } from "@/components/common/Section";
import { TrackList } from "@/components/tracks/TrackList";
import { albumCard } from "@/lib/cards";
import { getClient } from "@/lib/server";

export default function GenrePage(props: PageProps<"/genres/[name]">) {
    return (
        <Suspense fallback={<ListSkeleton />}>
            <GenrePageContent {...props} />
        </Suspense>
    );
}

async function GenrePageContent({ params }: PageProps<"/genres/[name]">) {
    const genre = decodeURIComponent((await params).name);
    const client = await getClient();
    const [albums, songs] = await Promise.all([client.getAlbumList("byGenre", 60, 0, { genre }), client.getSongsByGenre(genre, 50)]);
    const ctx = { type: "genre" as const, id: genre, name: genre, href: `/genres/${encodeURIComponent(genre)}` };
    return (
        <div className="accent-page" style={{ "--accent": "#24324a" } as React.CSSProperties}>
            <div className="page" style={{ paddingBottom: 0, minHeight: 0 }}>
                <span className="hero-kicker">Genre</span>
                <h1 className="page-title" style={{ fontSize: 48, fontWeight: 800 }}>{genre}</h1>
            </div>
            <EntityActions kind="songs" name={genre} songs={songs} context={ctx} />
            {songs.length > 0 && (
                <Section title="Songs">
                    <TrackList songs={songs.slice(0, 10)} context={ctx} showCover showAlbum numbering="index" />
                </Section>
            )}
            <Section title="Albums">
                <AlbumBrowser type="byGenre" extra={{ genre }} initial={albums.map((a) => albumCard(client, a))} />
            </Section>
        </div>
    );
}
