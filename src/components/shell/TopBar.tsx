"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useContextMenu } from "@/components/menu/ContextMenu";
import { logout } from "@/app/login/actions";
import { useUi } from "./ui";

function SearchBox() {
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const [q, setQ] = useState(pathname === "/search" ? (params.get("q") ?? "") : "");
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.key === "/" || (e.key === "k" && (e.metaKey || e.ctrlKey))) && document.activeElement?.tagName !== "INPUT") {
                e.preventDefault();
                inputRef.current?.focus();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    const go = (value: string, replace: boolean) => {
        const url = value.trim() ? `/search?q=${encodeURIComponent(value.trim())}` : "/search";
        if (replace && pathname === "/search") router.replace(url);
        else router.push(url);
    };

    return (
        <form
            className="search-box"
            role="search"
            onSubmit={(e) => {
                e.preventDefault();
                go(q, false);
            }}
        >
            <span className="icon">search</span>
            <input
                ref={inputRef}
                value={q}
                placeholder="Search songs, albums, artists"
                aria-label="Search"
                onChange={(e) => {
                    const v = e.target.value;
                    setQ(v);
                    clearTimeout(timer.current);
                    timer.current = setTimeout(() => go(v, true), 300);
                }}
            />
            {q && (
                <button type="button" className="icon-btn sm" aria-label="Clear" onClick={() => setQ("")}>
                    <span className="icon">close</span>
                </button>
            )}
        </form>
    );
}

export function TopBar({ username }: { username: string }) {
    const ui = useUi();
    const menu = useContextMenu();
    const router = useRouter();
    return (
        <header className="topbar">
            <button className="icon-btn menu-toggle" aria-label="Menu" onClick={() => ui.setSidebarOpen(!ui.sidebarOpen)}>
                <span className="icon">menu</span>
            </button>
            <Link href="/" className="brand">
                <Image src="/navidrome-logo.png" alt="Navidrome" width={36} height={36} priority />
                <span>Navidrome</span>
            </Link>
            <Suspense fallback={<div className="search-box" />}>
                <SearchBox />
            </Suspense>
            <div className="topbar-actions">
                <Link href="/settings" className="icon-btn" aria-label="Settings">
                    <span className="icon">settings</span>
                </Link>
                <button
                    className="avatar"
                    aria-label="Account"
                    onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        menu.open({ x: r.right - 220, y: r.bottom + 8 }, [
                            { label: username, header: true },
                            { label: "Settings", icon: "settings", onSelect: () => router.push("/settings") },
                            { label: "Sign out", icon: "logout", onSelect: () => void logout() },
                        ]);
                    }}
                >
                    {username.slice(0, 1)}
                </button>
            </div>
        </header>
    );
}
