"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import type { Engine } from "@/player/engine";
import { useEngine } from "@/player/react";
import type { PlayContext } from "@/player/Queue";
import type { Album, ArtistRef, Playlist, Song } from "@/lib/subsonic/types";
import { useUi } from "@/components/shell/ui";
import type { MenuItem } from "./ContextMenu";

export interface Person {
    id: string;
    name: string;
    roles: string[];
}

const ROLE_LABEL: Record<string, string> = {
    artist: "Artist",
    albumartist: "Album artist",
    composer: "Composer",
    performer: "Performer",
    lyricist: "Lyricist",
    arranger: "Arranger",
    producer: "Producer",
    conductor: "Conductor",
    remixer: "Remixer",
    mixer: "Mixer",
    engineer: "Engineer",
    director: "Director",
    djmixer: "DJ mixer",
};

export const roleLabel = (r: string) => ROLE_LABEL[r] ?? r;

/**
 * Everyone behind a song: the credited artists (a "A X B feat. C & D" display string is split into
 * its parts by the server), then performers and composers. One entry per person, roles merged.
 */
export function songPeople(song: Song, roles = ["performer", "composer"]): Person[] {
    const map = new Map<string, Person>();
    const add = (a: ArtistRef, role: string) => {
        if (!a?.id) return;
        const p = map.get(a.id) ?? { id: a.id, name: a.name, roles: [] };
        if (!p.roles.includes(role)) p.roles.push(role);
        map.set(a.id, p);
    };
    (song.artists?.length ? song.artists : song.artistId ? [{ id: song.artistId, name: song.artist ?? "" }] : []).forEach((a) => add(a, "artist"));
    for (const c of song.contributors ?? []) {
        if (roles.includes(c.role)) add(c.artist, c.subRole ? `${c.role} (${c.subRole})` : c.role);
    }
    return [...map.values()];
}

export function personDetail(p: Person) {
    return p.roles.map((r) => r.replace(/^(\w+)/, (m) => roleLabel(m))).join(" · ");
}

async function ownedPlaylists(engine: Engine): Promise<Playlist[]> {
    const all = await engine.client.getPlaylists();
    return all.filter((p) => p.owner === engine.client.username && !p.readonly);
}

/** Builders for the right-click menu of every entity type. */
export function useEntityMenus() {
    const engine = useEngine();
    const router = useRouter();
    const ui = useUi();

    return useMemo(() => {
        const artistImage = (id: string) => engine.client.coverUrl(`ar-${id}`, 64);

        const addToPlaylistSubmenu = (getSongs: () => Promise<Song[]>): MenuItem["submenu"] => async () => {
            const lists = await ownedPlaylists(engine);
            const items: MenuItem[] = lists.map((p) => ({
                label: p.name,
                icon: "queue_music",
                onSelect: async () => {
                    const songs = await getSongs();
                    await engine.client.addToPlaylist(p.id, songs.map((s) => s.id));
                    ui.toast(`Added to ${p.name}`);
                    router.refresh();
                },
            }));
            return [
                {
                    label: "New playlist",
                    icon: "add",
                    onSelect: async () => {
                        const name = window.prompt("Playlist name");
                        if (!name) return;
                        const songs = await getSongs();
                        await engine.client.createPlaylist(name, songs.map((s) => s.id));
                        ui.toast(`Created ${name}`);
                        router.refresh();
                    },
                },
                ...(items.length ? [{ label: "", divider: true }, ...items] : []),
            ];
        };

        /** The artist picker: every credited artist, performer and composer, with pictures. */
        const artistPicker = (song: Song): MenuItem[] | (() => Promise<MenuItem[]>) => {
            const build = (s: Song): MenuItem[] =>
                songPeople(s).map((p) => ({
                    label: p.name,
                    detail: personDetail(p),
                    image: artistImage(p.id),
                    onSelect: () => router.push(`/artists/${p.id}`),
                }));
            // Songs restored from the saved queue are slimmed: fetch contributors on demand.
            if (song.contributors) return build(song);
            return async () => build(await engine.client.getSong(song.id));
        };

        const song = (s: Song, opts: { context?: PlayContext; songs?: Song[]; index?: number; queueUid?: string } = {}): MenuItem[] => {
            const items: MenuItem[] = [];
            if (opts.songs && opts.context && opts.index !== undefined) {
                items.push({ label: "Play", icon: "play_arrow", onSelect: () => engine.playContext(opts.context!, opts.songs!, opts.index) });
            }
            items.push(
                { label: "Play next", icon: "playlist_play", onSelect: () => (engine.playNext([s]), ui.toast("Playing next")) },
                { label: "Add to queue", icon: "add_to_queue", onSelect: () => (engine.addToQueue([s]), ui.toast("Added to queue")) },
            );
            if (opts.queueUid) items.push({ label: "Remove from queue", icon: "remove_circle_outline", onSelect: () => engine.queue.remove(opts.queueUid!) });
            items.push(
                { label: "Start radio", icon: "radio", onSelect: () => void engine.startRadio(s) },
                { label: "", divider: true },
                { label: s.starred ? "Remove from favorites" : "Add to favorites", icon: s.starred ? "heart_minus" : "favorite", onSelect: async () => {
                    const on = await engine.toggleStar(s);
                    ui.toast(on ? "Added to favorites" : "Removed from favorites");
                    router.refresh();
                } },
                { label: "Add to playlist", icon: "playlist_add", submenu: addToPlaylistSubmenu(async () => [s]) },
                { label: "", divider: true },
                { label: "Show artists", icon: "person", submenu: artistPicker(s) },
            );
            if (s.albumId) items.push({ label: "Go to album", icon: "album", onSelect: () => router.push(`/albums/${s.albumId}`) });
            items.push(
                { label: "View credits", icon: "badge", onSelect: () => ui.showCredits(s) },
                { label: "", divider: true },
                { label: "Download", icon: "download", onSelect: () => window.open(engine.client.downloadUrl(s.id), "_blank") },
            );
            return items;
        };

        const album = (a: Pick<Album, "id" | "name" | "artistId" | "artist" | "artists" | "starred">): MenuItem[] => {
            const load = () => engine.songsForAlbum(a.id);
            const artists = a.artists?.length ? a.artists : a.artistId ? [{ id: a.artistId, name: a.artist ?? "" }] : [];
            return [
                { label: "Play", icon: "play_arrow", onSelect: async () => { const r = await load(); engine.playContext(r.context, r.songs); } },
                { label: "Shuffle", icon: "shuffle", onSelect: async () => { const r = await load(); engine.playContext(r.context, r.songs, 0, { shuffle: true }); } },
                { label: "Play next", icon: "playlist_play", onSelect: async () => { engine.playNext((await load()).songs); ui.toast("Playing next"); } },
                { label: "Add to queue", icon: "add_to_queue", onSelect: async () => { engine.addToQueue((await load()).songs); ui.toast("Added to queue"); } },
                { label: "", divider: true },
                { label: a.starred ? "Remove from favorites" : "Add to favorites", icon: "favorite", onSelect: async () => {
                    await (a.starred ? engine.client.unstar({ albumId: a.id }) : engine.client.star({ albumId: a.id }));
                    ui.toast(a.starred ? "Removed from favorites" : "Added to favorites");
                    router.refresh();
                } },
                { label: "Add to playlist", icon: "playlist_add", submenu: addToPlaylistSubmenu(async () => (await load()).songs) },
                { label: "", divider: true },
                artists.length > 1
                    ? { label: "Show artists", icon: "person", submenu: artists.map((p) => ({ label: p.name, image: artistImage(p.id), onSelect: () => router.push(`/artists/${p.id}`) })) }
                    : { label: "Go to artist", icon: "person", disabled: !artists[0], onSelect: () => router.push(`/artists/${artists[0].id}`) },
                { label: "Go to album", icon: "album", onSelect: () => router.push(`/albums/${a.id}`) },
            ];
        };

        const artist = (a: { id: string; name: string; starred?: string }): MenuItem[] => {
            const load = () => engine.songsForArtist(a.id, a.name);
            return [
                { label: "Play", icon: "play_arrow", onSelect: async () => { const r = await load(); engine.playContext(r.context, r.songs); } },
                { label: "Shuffle", icon: "shuffle", onSelect: async () => { const r = await load(); engine.playContext(r.context, r.songs, 0, { shuffle: true }); } },
                { label: "Add to queue", icon: "add_to_queue", onSelect: async () => { engine.addToQueue((await load()).songs); ui.toast("Added to queue"); } },
                { label: "", divider: true },
                { label: a.starred ? "Remove from favorites" : "Add to favorites", icon: "favorite", onSelect: async () => {
                    await (a.starred ? engine.client.unstar({ artistId: a.id }) : engine.client.star({ artistId: a.id }));
                    ui.toast(a.starred ? "Removed from favorites" : "Added to favorites");
                    router.refresh();
                } },
                { label: "Go to artist", icon: "person", onSelect: () => router.push(`/artists/${a.id}`) },
            ];
        };

        const playlist = (p: { id: string; name: string }): MenuItem[] => {
            const load = () => engine.songsForPlaylist(p.id);
            return [
                { label: "Play", icon: "play_arrow", onSelect: async () => { const r = await load(); engine.playContext(r.context, r.songs); } },
                { label: "Shuffle", icon: "shuffle", onSelect: async () => { const r = await load(); engine.playContext(r.context, r.songs, 0, { shuffle: true }); } },
                { label: "Play next", icon: "playlist_play", onSelect: async () => { engine.playNext((await load()).songs); ui.toast("Playing next"); } },
                { label: "Add to queue", icon: "add_to_queue", onSelect: async () => { engine.addToQueue((await load()).songs); ui.toast("Added to queue"); } },
                { label: "", divider: true },
                { label: "Go to playlist", icon: "queue_music", onSelect: () => router.push(`/playlists/${p.id}`) },
            ];
        };

        return { song, album, artist, playlist, artistPicker };
    }, [engine, router, ui]);
}
