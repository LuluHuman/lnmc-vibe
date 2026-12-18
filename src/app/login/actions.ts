"use server";

import { redirect } from "next/navigation";
import { clearSession, makeSession, toClientCredentials, writeSession } from "@/lib/session";
import { SubsonicClient } from "@/lib/subsonic/client";

export interface LoginState {
    error?: string;
}

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
    const server = String(form.get("server") || process.env.NAVIDROME_URL || "").trim();
    const username = String(form.get("username") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!server || !username || !password) return { error: "Server, username and password are required." };
    let url: URL;
    try {
        url = new URL(server.includes("://") ? server : `https://${server}`);
    } catch {
        return { error: "That server address doesn't look right." };
    }
    const session = makeSession(url.origin + url.pathname.replace(/\/+$/, ""), username, password);
    try {
        await new SubsonicClient(toClientCredentials(session), { cache: "no-store" }).ping();
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return { error: /wrong username|password/i.test(msg) ? "Wrong username or password." : `Couldn't sign in: ${msg}` };
    }
    await writeSession(session);
    redirect("/");
}

export async function logout() {
    await clearSession();
    redirect("/login");
}
