import { Suspense } from "react";
import { GridSkeleton } from "@/components/common/Skeletons";
import Link from "next/link";
import { AlbumBrowser } from "@/components/cards/AlbumBrowser";
import { albumCard } from "@/lib/cards";
import { getClient } from "@/lib/server";
import type { AlbumListType } from "@/lib/subsonic/types";

export const metadata = { title: "Albums" };

const SORTS: { type: AlbumListType; label: string }[] = [
    { type: "alphabeticalByName", label: "A–Z" },
    { type: "alphabeticalByArtist", label: "Artist" },
    { type: "newest", label: "Recently added" },
    { type: "recent", label: "Recently played" },
    { type: "frequent", label: "Most played" },
    { type: "starred", label: "Favorites" },
    { type: "random", label: "Random" },
];

export default function AlbumsPage(props: PageProps<"/albums">) {
    return (
        <Suspense fallback={<GridSkeleton title="Albums" />}>
            <AlbumsPageContent {...props} />
        </Suspense>
    );
}

async function AlbumsPageContent({ searchParams }: PageProps<"/albums">) {
    const sp = await searchParams;
    const type = (SORTS.find((s) => s.type === sp.sort)?.type ?? "alphabeticalByName") as AlbumListType;
    const client = await getClient();
    const albums = await client.getAlbumList(type, 60, 0);
    return (
        <div className="page">
            <h1 className="page-title">Albums</h1>
            <div className="chips" style={{ marginBottom: 20 }}>
                {SORTS.map((s) => (
                    <Link key={s.type} href={`/albums?sort=${s.type}`} className={"chip" + (s.type === type ? " selected" : "")} replace>
                        {s.type === type && <span className="icon" style={{ fontSize: 18 }}>check</span>}
                        {s.label}
                    </Link>
                ))}
            </div>
            <AlbumBrowser key={type} type={type} initial={albums.map((a) => albumCard(client, a))} />
        </div>
    );
}
