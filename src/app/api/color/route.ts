import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { nativeGet } from "@/lib/server";

/** Dominant colour of an album (or artist) from Navidrome's native API, for the now-playing accent. */
export async function GET(req: NextRequest) {
    if (!(await getSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const albumId = req.nextUrl.searchParams.get("album");
    const artistId = req.nextUrl.searchParams.get("artist");
    const path = albumId ? `album/${encodeURIComponent(albumId)}` : artistId ? `artist/${encodeURIComponent(artistId)}` : null;
    if (!path) return NextResponse.json({ color: null });
    const r = await nativeGet<{ dominantColor?: string }>(path);
    return NextResponse.json({ color: r?.data.dominantColor ?? null }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
