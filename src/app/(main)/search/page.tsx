import { Suspense } from "react";
import { ListSkeleton } from "@/components/common/Skeletons";
import { CardGrid } from "@/components/cards/CardGrid";
import { Empty, Section } from "@/components/common/Section";
import { TrackList } from "@/components/tracks/TrackList";
import { albumCard, artistCard } from "@/lib/cards";
import { getClient } from "@/lib/server";

export const metadata = { title: "Search" };

export default function SearchPage(props: PageProps<"/search">) {
    return (
        <Suspense fallback={<ListSkeleton />}>
            <SearchPageContent {...props} />
        </Suspense>
    );
}

async function SearchPageContent({ searchParams }: PageProps<"/search">) {
    const q = String((await searchParams).q ?? "").trim();
    if (!q) {
        return (
            <div className="page">
                <h1 className="page-title">Search</h1>
                <Empty icon="search">Type in the search bar to find songs, albums and artists.</Empty>
            </div>
        );
    }
    const client = await getClient();
    const r = await client.search(q, { artist: 12, album: 18, song: 30 });
    const songs = r.song ?? [];
    const nothing = !songs.length && !r.album?.length && !r.artist?.length;
    return (
        <div>
            <div className="page" style={{ paddingBottom: 0, minHeight: 0 }}>
                <h1 className="page-title">Results for “{q}”</h1>
            </div>
            {nothing && <Empty icon="search_off">No results for “{q}”.</Empty>}
            {songs.length > 0 && (
                <Section title="Songs">
                    <TrackList songs={songs} context={{ type: "search", name: `Search: ${q}`, href: `/search?q=${encodeURIComponent(q)}` }} showCover showAlbum numbering="index" />
                </Section>
            )}
            {r.artist?.length ? (
                <Section title="Artists">
                    <CardGrid row items={r.artist.map((a) => artistCard(client, a))} />
                </Section>
            ) : null}
            {r.album?.length ? (
                <Section title="Albums">
                    <CardGrid items={r.album.map((a) => albumCard(client, a))} />
                </Section>
            ) : null}
        </div>
    );
}
