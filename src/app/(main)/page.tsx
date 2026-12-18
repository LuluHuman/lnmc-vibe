import { Suspense } from "react";
import { GridSkeleton } from "@/components/common/Skeletons";
import { CardGrid } from "@/components/cards/CardGrid";
import { Section } from "@/components/common/Section";
import { albumCard, playlistCard } from "@/lib/cards";
import { getClient } from "@/lib/server";
import type { Album, Playlist } from "@/lib/subsonic/types";

export const metadata = { title: "Home" };

function greeting() {
    const h = new Date().getHours();
    return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Home() {
    return (
        <Suspense fallback={<GridSkeleton />}>
            <HomeContent />
        </Suspense>
    );
}

async function HomeContent() {
    const client = await getClient();
    const none = [] as Album[];
    const [recent, newest, frequent, random, playlists] = await Promise.all([
        client.getAlbumList("recent", 18).catch(() => none),
        client.getAlbumList("newest", 18).catch(() => none),
        client.getAlbumList("frequent", 18).catch(() => none),
        client.getAlbumList("random", 18).catch(() => none),
        client.getPlaylists().catch(() => [] as Playlist[]),
    ]);

    return (
        <div className="accent-page" style={{ "--accent": "#1d2a40" } as React.CSSProperties}>
            <div className="page" style={{ paddingBottom: 0 }}>
                <h1 className="page-title">{greeting()}</h1>
            </div>
            {recent.length > 0 && (
                <Section title="Recently played" more={{ href: "/explore/recent" }}>
                    <CardGrid row items={recent.map((a) => albumCard(client, a))} />
                </Section>
            )}
            <Section title="Recently added" more={{ href: "/explore/newest" }}>
                <CardGrid row items={newest.map((a) => albumCard(client, a))} />
            </Section>
            {playlists.length > 0 && (
                <Section title="Playlists" more={{ href: "/playlists" }}>
                    <CardGrid row items={playlists.slice(0, 18).map((p) => playlistCard(client, p))} />
                </Section>
            )}
            {frequent.length > 0 && (
                <Section title="Most played" more={{ href: "/explore/frequent" }}>
                    <CardGrid row items={frequent.map((a) => albumCard(client, a))} />
                </Section>
            )}
            <Section title="Discover something" more={{ href: "/explore/random", label: "More random picks" }}>
                <CardGrid row items={random.map((a) => albumCard(client, a))} />
            </Section>
        </div>
    );
}
