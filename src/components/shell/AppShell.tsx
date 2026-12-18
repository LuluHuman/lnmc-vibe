"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import type { SidebarData } from "@/app/(main)/layout";
import { ContextMenuProvider } from "@/components/menu/ContextMenu";
import { CreditsDialog } from "@/components/dialogs/CreditsDialog";
import { NowPlayingPanel } from "@/components/nowplaying/NowPlayingPanel";
import { ExpandedColumn } from "@/components/nowplaying/Expanded";
import { MiniPlayer } from "@/components/nowplaying/MiniPlayer";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { UiProvider, useUi } from "./ui";
import { useAccent } from "@/components/nowplaying/useAccent";

export function AppShell({ username, sidebar, children }: { username: string; sidebar: Promise<SidebarData>; children: ReactNode }) {
    return (
        <UiProvider>
            <ContextMenuProvider>
                <ShellLayout username={username} sidebar={sidebar}>
                    {children}
                </ShellLayout>
            </ContextMenuProvider>
        </UiProvider>
    );
}

function ShellLayout({ username, sidebar, children }: { username: string; sidebar: Promise<SidebarData>; children: ReactNode }) {
    const ui = useUi();
    const pathname = usePathname();
    const accent = useAccent();

    // Close drawers on navigation and reset scroll like a normal page load.
    useEffect(() => {
        ui.setSidebarOpen(false);
        ui.setSheetOpen(false);
        document.getElementById("content")?.scrollTo({ top: 0 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);

    return (
        <div className="shell" style={{ "--accent": accent } as React.CSSProperties}>
            <TopBar username={username} />
            <Sidebar data={sidebar} />
            <main className="content" id="content">
                {children}
            </main>
            {ui.wide && ui.expanded && <ExpandedColumn />}
            <NowPlayingPanel />
            <MiniPlayer />
            <CreditsDialog />
            {ui.sidebarOpen && <div className="dialog-backdrop" style={{ zIndex: 65, background: "rgba(0,0,0,.4)" }} onClick={() => ui.setSidebarOpen(false)} />}
        </div>
    );
}
