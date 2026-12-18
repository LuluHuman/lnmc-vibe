import { Suspense } from "react";
import { ListSkeleton } from "@/components/common/Skeletons";
import { SongBrowser } from "@/components/tracks/SongBrowser";
import { getClient } from "@/lib/server";

export const metadata = { title: "Songs" };

export default function SongsPage() {
    return (
        <Suspense fallback={<ListSkeleton title="Songs" />}>
            <SongsPageContent />
        </Suspense>
    );
}

async function SongsPageContent() {
    const client = await getClient();
    // Navidrome returns the whole library for an empty search3 query, page by page.
    const r = await client.search("", { artist: 0, album: 0, song: 100 });
    return (
        <div className="page">
            <h1 className="page-title">Songs</h1>
            <SongBrowser initial={r.song ?? []} />
        </div>
    );
}
