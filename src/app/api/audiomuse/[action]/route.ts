import { NextResponse, type NextRequest } from "next/server";
import { audiomuseFetch, audiomuseStatus } from "@/lib/audiomuse";
import { getSession } from "@/lib/session";

/** Only signed-in users may use the proxy, and only these endpoints are exposed. */
async function guard() {
    return (await getSession()) ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

async function relay(res: Response) {
    return new NextResponse(await res.text(), { status: res.status, headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" } });
}

export async function GET(req: NextRequest, ctx: RouteContext<"/api/audiomuse/[action]">) {
    const denied = await guard();
    if (denied) return denied;
    const { action } = await ctx.params;
    if (action === "status") return NextResponse.json(await audiomuseStatus());
    if (action === "transition") {
        const q = new URLSearchParams();
        for (const k of ["from_id", "to_id", "out", "in"]) {
            const v = req.nextUrl.searchParams.get(k);
            if (v === null) return NextResponse.json({ error: `missing ${k}` }, { status: 400 });
            q.set(k, v);
        }
        return relay(await audiomuseFetch(`/api/recording_search/transition?${q}`));
    }
    return NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/audiomuse/[action]">) {
    const denied = await guard();
    if (denied) return denied;
    const { action } = await ctx.params;
    if (action === "smart-fade") {
        const body = (await req.json()) as { item_ids?: unknown; keep_order?: unknown };
        if (!Array.isArray(body.item_ids) || !body.item_ids.every((x) => typeof x === "string")) {
            return NextResponse.json({ error: "item_ids must be a list of ids" }, { status: 400 });
        }
        return relay(
            await audiomuseFetch("/api/recording_search/smart_fade", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ item_ids: body.item_ids, keep_order: body.keep_order === true }),
            }),
        );
    }
    return NextResponse.json({ error: "Not found" }, { status: 404 });
}
