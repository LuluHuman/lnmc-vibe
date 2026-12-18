import "server-only";

/**
 * Server-side AudioMuse-AI client. Credentials come from the environment and never reach the browser:
 *   AUDIOMUSE_URL, and either AUDIOMUSE_API_TOKEN (bearer) or AUDIOMUSE_USER + AUDIOMUSE_PASSWORD.
 * AudioMuse must point at the same Navidrome server, so its item ids are Navidrome song ids.
 */

const base = () => process.env.AUDIOMUSE_URL?.replace(/\/+$/, "");

let sessionCookie: string | null = null;

export function audiomuseConfigured() {
    return !!base();
}

async function login(): Promise<string | null> {
    const user = process.env.AUDIOMUSE_USER;
    const password = process.env.AUDIOMUSE_PASSWORD;
    if (!user || !password) return null;
    const res = await fetch(`${base()}/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify({ user, password }),
        cache: "no-store",
        redirect: "manual",
    });
    if (!res.ok) return null;
    const cookies = res.headers.getSetCookie?.() ?? [];
    const jar = cookies.map((c) => c.split(";")[0]).join("; ");
    return jar || null;
}

/** fetch() against AudioMuse with auth, re-logging in once on 401. */
export async function audiomuseFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const b = base();
    if (!b) return new Response(JSON.stringify({ error: "AudioMuse is not configured" }), { status: 503 });
    const token = process.env.AUDIOMUSE_API_TOKEN;
    for (let attempt = 0; attempt < 2; attempt++) {
        const headers = new Headers(init.headers);
        if (token) headers.set("Authorization", `Bearer ${token}`);
        else {
            if (!sessionCookie || attempt > 0) sessionCookie = await login();
            if (sessionCookie) headers.set("Cookie", sessionCookie);
        }
        const res = await fetch(`${b}${path}`, { ...init, headers, cache: "no-store" });
        if (res.status === 401 && !token && attempt === 0) continue;
        return res;
    }
    return new Response(JSON.stringify({ error: "AudioMuse authentication failed" }), { status: 401 });
}

export interface AudiomuseStatus {
    available: boolean;
    reason?: string;
}

let statusCache: { at: number; value: AudiomuseStatus } | null = null;

/** Smart crossfade needs AudioMuse's neural fingerprint model. */
export async function audiomuseStatus(): Promise<AudiomuseStatus> {
    if (!audiomuseConfigured()) return { available: false, reason: "AudioMuse is not configured (AUDIOMUSE_URL)." };
    if (statusCache && Date.now() - statusCache.at < 60_000) return statusCache.value;
    let value: AudiomuseStatus;
    try {
        const res = await audiomuseFetch("/api/models");
        if (!res.ok) value = { available: false, reason: `AudioMuse returned HTTP ${res.status}.` };
        else {
            const body = (await res.json()) as { models?: Record<string, { enabled?: boolean }> };
            const nf = body.models?.["neural-fingerprint"];
            value = nf?.enabled ? { available: true } : { available: false, reason: "AudioMuse's neural fingerprint model is disabled, so smart transitions are unavailable." };
        }
    } catch {
        value = { available: false, reason: "AudioMuse is unreachable." };
    }
    statusCache = { at: Date.now(), value };
    return value;
}
