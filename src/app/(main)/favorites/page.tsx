import { Suspense } from "react";
import { HeroSkeleton } from "@/components/common/Skeletons";
import { CardGrid } from "@/components/cards/CardGrid";
import { EntityActions } from "@/components/common/EntityActions";
import { Empty, Section } from "@/components/common/Section";
import { TrackList } from "@/components/tracks/TrackList";
import { albumCard, artistCard } from "@/lib/cards";
import { getClient } from "@/lib/server";

export const metadata = { title: "Favorites" };

export default function FavoritesPage() {
    return (
        <Suspense fallback={<HeroSkeleton />}>
            <FavoritesPageContent />
        </Suspense>
    );
}

async function FavoritesPageContent() {
    const client = await getClient();
    const s = await client.getStarred();
    const songs = s.song ?? [];
    const ctx = { type: "favorites" as const, name: "Favorites", href: "/favorites" };
    const empty = !songs.length && !s.album?.length && !s.artist?.length;
    return (
        <div className="accent-page" style={{ "--accent": "#4a2f5c" } as React.CSSProperties}>
            <header className="hero" style={{ minHeight: 220 }}>
                <div className="hero-art" style={{ display: "grid", placeItems: "center", background: "linear-gradient(135deg,#5b3d8a,#accbfa)", width: 180, height: 180 }}>
                    <span className="icon filled" style={{ fontSize: 72, color: "#fff" }}>favorite</span>
                </div>
                <div className="hero-text">
                    <span className="hero-kicker">Collection</span>
                    <h1 className="hero-title">Favorites</h1>
                    <div className="hero-meta">{songs.length} songs</div>
                </div>
            </header>
            <EntityActions kind="songs" name="Favorites" songs={songs} context={ctx} />
            {empty && <Empty icon="favorite">Tap the heart on any song, album or artist to keep it here.</Empty>}
            {songs.length > 0 && (
                <Section title="Songs">
                    <TrackList songs={songs} context={ctx} showCover showAlbum numbering="index" />
                </Section>
            )}
            {s.album?.length ? (
                <Section title="Albums">
                    <CardGrid items={s.album.map((a) => albumCard(client, a))} />
                </Section>
            ) : null}
            {s.artist?.length ? (
                <Section title="Artists">
                    <CardGrid items={s.artist.map((a) => artistCard(client, a))} />
                </Section>
            ) : null}
        </div>
    );
}
