import { Suspense } from "react";
import { GridSkeleton } from "@/components/common/Skeletons";
import { CardGrid } from "@/components/cards/CardGrid";
import { Empty, Section } from "@/components/common/Section";
import { playlistCard } from "@/lib/cards";
import { getClient } from "@/lib/server";

export const metadata = { title: "Playlists" };

export default function PlaylistsPage() {
    return (
        <Suspense fallback={<GridSkeleton title="Playlists" />}>
            <PlaylistsPageContent />
        </Suspense>
    );
}

async function PlaylistsPageContent() {
    const client = await getClient();
    const lists = await client.getPlaylists();
    const mine = lists.filter((p) => p.owner === client.username);
    const others = lists.filter((p) => p.owner !== client.username);
    return (
        <div>
            <div className="page" style={{ paddingBottom: 0, minHeight: 0 }}>
                <h1 className="page-title">Playlists</h1>
            </div>
            <Section title="Made by you">
                {mine.length ? <CardGrid items={mine.map((p) => playlistCard(client, p))} /> : <Empty icon="queue_music">You haven&apos;t made any playlists yet. Use “Add to playlist” on any song.</Empty>}
            </Section>
            {others.length > 0 && (
                <Section title="Shared with you">
                    <CardGrid items={others.map((p) => playlistCard(client, p))} />
                </Section>
            )}
        </div>
    );
}
