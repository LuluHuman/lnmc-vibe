"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use, useState } from "react";
import type { SidebarData } from "@/app/(main)/layout";
import { useUi } from "./ui";

interface NavLink {
    href: string;
    label: string;
    icon: string;
    exact?: boolean;
}

const TOP: NavLink[] = [
    { href: "/", label: "Home", icon: "home", exact: true },
    { href: "/search", label: "Search", icon: "search" },
];

const LIBRARY: NavLink[] = [
    { href: "/albums", label: "Albums", icon: "album" },
    { href: "/artists", label: "Artists", icon: "artist" },
    { href: "/songs", label: "Songs", icon: "music_note" },
    { href: "/favorites", label: "Favorites", icon: "favorite" },
];

const EXPLORE: NavLink[] = [
    { href: "/explore/newest", label: "Recently added", icon: "new_releases" },
    { href: "/explore/recent", label: "Recently played", icon: "history" },
    { href: "/explore/frequent", label: "Most played", icon: "trending_up" },
    { href: "/explore/highest", label: "Top rated", icon: "star" },
    { href: "/explore/random", label: "Random", icon: "casino" },
    { href: "/genres", label: "Genres", icon: "category" },
];

function Item({ link, pathname }: { link: NavLink; pathname: string }) {
    const active = link.exact ? pathname === link.href : pathname === link.href || pathname.startsWith(link.href + "/");
    return (
        <Link href={link.href} className={"nav-item" + (active ? " active" : "")}>
            <span className="icon">{link.icon}</span>
            {link.label}
        </Link>
    );
}

function FeaturedPlaylists({ data, pathname }: { data: Promise<SidebarData>; pathname: string }) {
    const { playlists } = use(data);
    if (!playlists.length) return <div className="nav-sub-item muted">No playlists of your own yet</div>;
    return (
        <>
            {playlists.map((p) => (
                <Link key={p.id} href={`/playlists/${p.id}`} className={"nav-sub-item" + (pathname === `/playlists/${p.id}` ? " active" : "")}>
                    {p.cover ? <img src={p.cover} alt="" loading="lazy" /> : <span className="thumb-fallback" />}
                    <span className="ellipsis">{p.name}</span>
                </Link>
            ))}
        </>
    );
}

function ServerChip({ data }: { data: Promise<SidebarData> }) {
    const d = use(data);
    return (
        <div className="server-chip">
            <span className="icon" style={{ color: "var(--md-primary)" }}>dns</span>
            <div style={{ minWidth: 0 }}>
                <div className="ellipsis" style={{ color: "var(--md-on-surface)", fontWeight: 600 }}>{new URL(d.server).host}</div>
                <div>Navidrome {d.serverVersion?.split(" ")[0] ?? ""}</div>
            </div>
        </div>
    );
}

export function Sidebar({ data }: { data: Promise<SidebarData> }) {
    const pathname = usePathname();
    const ui = useUi();
    const [playlistsOpen, setPlaylistsOpen] = useState(true);
    const playlistsActive = pathname === "/playlists";

    return (
        <nav className={"sidebar" + (ui.sidebarOpen ? " open" : "")} aria-label="Main">
            {TOP.map((l) => (
                <Item key={l.href} link={l} pathname={pathname} />
            ))}

            <div className="nav-section-title">Your Library</div>
            {LIBRARY.map((l) => (
                <Item key={l.href} link={l} pathname={pathname} />
            ))}
            <div className={"nav-item" + (playlistsActive ? " active" : "")}>
                <Link href="/playlists" className="nav-item-link">
                    <span className="icon">queue_music</span>
                    Playlists
                </Link>
                <button
                    className="icon-btn sm nav-expand"
                    aria-label={playlistsOpen ? "Collapse playlists" : "Expand playlists"}
                    onClick={() => setPlaylistsOpen(!playlistsOpen)}
                >
                    <span className="icon">{playlistsOpen ? "expand_less" : "expand_more"}</span>
                </button>
            </div>
            {playlistsOpen && (
                <div className="nav-sub">
                    <Suspense fallback={<div className="nav-sub-item muted">Loading…</div>}>
                        <FeaturedPlaylists data={data} pathname={pathname} />
                    </Suspense>
                </div>
            )}

            <div className="nav-section-title">Explore</div>
            {EXPLORE.map((l) => (
                <Item key={l.href} link={l} pathname={pathname} />
            ))}

            <div className="sidebar-footer">
                <Suspense fallback={null}>
                    <ServerChip data={data} />
                </Suspense>
            </div>
        </nav>
    );
}
