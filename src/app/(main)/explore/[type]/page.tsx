import { Suspense } from "react";
import { GridSkeleton } from "@/components/common/Skeletons";
import { notFound } from "next/navigation";
import { AlbumBrowser } from "@/components/cards/AlbumBrowser";
import { Empty } from "@/components/common/Section";
import { albumCard } from "@/lib/cards";
import { getClient } from "@/lib/server";
import type { AlbumListType } from "@/lib/subsonic/types";

const LISTS: Record<string, { title: string; type: AlbumListType; empty: string }> = {
    newest: { title: "Recently added", type: "newest", empty: "Nothing was added recently." },
    recent: { title: "Recently played", type: "recent", empty: "Albums you play will show up here." },
    frequent: { title: "Most played", type: "frequent", empty: "Play some music and your favourites will rise to the top." },
    highest: { title: "Top rated", type: "highest", empty: "Rate albums in Navidrome to see them here." },
    random: { title: "Random", type: "random", empty: "Your library is empty." },
};

export default function ExplorePage(props: PageProps<"/explore/[type]">) {
    return (
        <Suspense fallback={<GridSkeleton />}>
            <ExplorePageContent {...props} />
        </Suspense>
    );
}

async function ExplorePageContent({ params }: PageProps<"/explore/[type]">) {
    const { type } = await params;
    const list = LISTS[type];
    if (!list) notFound();
    const client = await getClient();
    const albums = await client.getAlbumList(list.type, 60);
    return (
        <div className="page">
            <h1 className="page-title">{list.title}</h1>
            {albums.length ? <AlbumBrowser type={list.type} initial={albums.map((a) => albumCard(client, a))} /> : <Empty>{list.empty}</Empty>}
        </div>
    );
}
