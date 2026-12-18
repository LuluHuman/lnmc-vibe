"use client";

import Link from "next/link";
import { useEngine } from "@/player/react";
import { personDetail, songPeople } from "@/components/menu/menus";
import type { Song } from "@/lib/subsonic/types";

const ALL_ROLES = ["performer", "composer", "lyricist", "arranger", "producer", "conductor", "remixer", "mixer", "engineer", "director", "djmixer"];

/** Every person credited on a song, with their picture and roles. */
export function CreditsList({ song, limit, onNavigate }: { song: Song; limit?: number; onNavigate?: () => void }) {
    const engine = useEngine();
    const people = songPeople(song, ALL_ROLES);
    const shown = limit ? people.slice(0, limit) : people;
    if (!people.length) return <p className="muted">No credits for this track.</p>;
    return (
        <div>
            {shown.map((p) => (
                <div className="credit-row" key={p.id}>
                    <img src={engine.client.coverUrl(`ar-${p.id}`, 80)} alt="" loading="lazy" />
                    <div className="ellipsis" style={{ display: "flex", flexDirection: "column" }}>
                        <Link className="who ellipsis" href={`/artists/${p.id}`} onClick={onNavigate}>
                            {p.name}
                        </Link>
                        <span className="role ellipsis">{personDetail(p)}</span>
                    </div>
                </div>
            ))}
        </div>
    );
}
