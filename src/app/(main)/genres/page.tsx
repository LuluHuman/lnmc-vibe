import { Suspense } from "react";
import { GridSkeleton } from "@/components/common/Skeletons";
import Link from "next/link";
import { getClient } from "@/lib/server";

export const metadata = { title: "Genres" };

/** A stable hue per genre name, for the tiles. */
function hue(name: string) {
    let h = 0;
    for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
}

export default function GenresPage() {
    return (
        <Suspense fallback={<GridSkeleton title="Genres" />}>
            <GenresPageContent />
        </Suspense>
    );
}

async function GenresPageContent() {
    const client = await getClient();
    const genres = (await client.getGenres()).sort((a, b) => b.songCount - a.songCount);
    return (
        <div className="page">
            <h1 className="page-title">Genres</h1>
            <div className="genre-grid">
                {genres.map((g) => (
                    <Link key={g.value} href={`/genres/${encodeURIComponent(g.value)}`} className="genre-tile" style={{ background: `linear-gradient(135deg, hsl(${hue(g.value)} 45% 38%), hsl(${(hue(g.value) + 40) % 360} 50% 22%))` }}>
                        <span>{g.value}</span>
                        <small>
                            {g.albumCount} albums · {g.songCount} songs
                        </small>
                    </Link>
                ))}
            </div>
        </div>
    );
}
