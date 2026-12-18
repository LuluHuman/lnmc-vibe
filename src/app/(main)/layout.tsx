import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { EngineProvider } from "@/player/react";
import { getClient, requireSession } from "@/lib/server";
import { toClientCredentials } from "@/lib/session";
import type { Playlist } from "@/lib/subsonic/types";

export interface SidebarData {
    playlists: { id: string; name: string; cover?: string }[];
    serverVersion?: string;
    server: string;
}

/** The user's own playlists, most recently changed first: the five featured in the sidebar. */
async function sidebarData(): Promise<SidebarData> {
    const client = await getClient();
    const [lists, ping] = await Promise.all([
        client.getPlaylists().catch(() => [] as Playlist[]),
        client.call<{ serverVersion?: string; type?: string }>("ping").catch(() => ({}) as { serverVersion?: string }),
    ]);
    const own = lists
        .filter((p) => p.owner === client.username)
        .sort((a, b) => (b.changed ?? "").localeCompare(a.changed ?? ""))
        .slice(0, 5)
        .map((p) => ({ id: p.id, name: p.name, cover: client.coverUrl(p.coverArt ?? `pl-${p.id}`, 64) }));
    return { playlists: own, serverVersion: ping.serverVersion, server: client.server };
}

async function AuthedShell({ children }: { children: ReactNode }) {
    const session = await requireSession();
    return (
        <EngineProvider creds={toClientCredentials(session)}>
            <AppShell username={session.username} sidebar={sidebarData()}>
                {children}
            </AppShell>
        </EngineProvider>
    );
}

export default function MainLayout({ children }: { children: ReactNode }) {
    return (
        <Suspense fallback={<div className="shell" />}>
            <AuthedShell>{children}</AuthedShell>
        </Suspense>
    );
}
