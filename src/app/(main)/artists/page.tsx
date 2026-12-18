import { Suspense } from "react";
import { GridSkeleton } from "@/components/common/Skeletons";
import { ArtistBrowser } from "@/components/cards/ArtistBrowser";
import { artistCard } from "@/lib/cards";
import { getClient } from "@/lib/server";

export const metadata = { title: "Artists" };

export default function ArtistsPage() {
    return (
        <Suspense fallback={<GridSkeleton title="Artists" />}>
            <ArtistsPageContent />
        </Suspense>
    );
}

async function ArtistsPageContent() {
    const client = await getClient();
    const artists = await client.getArtists();
    // albumCount only counts album-artist albums: for track-only artists show their roles instead of "0 albums".
    const subtitle = (a: (typeof artists)[number]) => {
        if (a.albumCount) return `${a.albumCount} ${a.albumCount === 1 ? "album" : "albums"}`;
        const roles = (a.roles ?? []).filter((r) => r !== "maincredit" && r !== "albumartist");
        return roles.length ? roles.map((r) => r[0].toUpperCase() + r.slice(1)).join(", ") : "Artist";
    };
    const items = artists.map((a) => artistCard(client, a, subtitle(a)));
    return (
        <div className="page">
            <h1 className="page-title">Artists</h1>
            <ArtistBrowser items={items} />
        </div>
    );
}
