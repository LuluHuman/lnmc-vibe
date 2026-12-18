import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cookies } from "next/headers";
import type { ClientCredentials } from "./subsonic/types";

export const SESSION_COOKIE = "lnmc_session";
const MAX_AGE = 60 * 60 * 24 * 30;

export interface Session {
    server: string;
    username: string;
    /** Kept server-side only (encrypted cookie) for the native Navidrome API login. */
    password: string;
    salt: string;
    token: string;
}

/** SESSION_SECRET from the environment, else a random key persisted next to the project. */
function secretKey(): Buffer {
    const env = process.env.SESSION_SECRET;
    if (env) return createHash("sha256").update(env).digest();
    const file = join(process.cwd(), ".lnmc-secret");
    if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
    return createHash("sha256").update(readFileSync(file, "utf8").trim()).digest();
}

export function seal(data: Session): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
    const enc = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64url");
}

export function unseal(value: string): Session | null {
    try {
        const raw = Buffer.from(value, "base64url");
        const decipher = createDecipheriv("aes-256-gcm", secretKey(), raw.subarray(0, 12));
        decipher.setAuthTag(raw.subarray(12, 28));
        const dec = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
        return JSON.parse(dec.toString("utf8")) as Session;
    } catch {
        return null;
    }
}

export function makeSession(server: string, username: string, password: string): Session {
    const salt = randomBytes(8).toString("hex");
    const token = createHash("md5").update(password + salt).digest("hex");
    return { server: server.replace(/\/+$/, ""), username, password, salt, token };
}

export async function getSession(): Promise<Session | null> {
    const value = (await cookies()).get(SESSION_COOKIE)?.value;
    return value ? unseal(value) : null;
}

export async function writeSession(s: Session) {
    (await cookies()).set(SESSION_COOKIE, seal(s), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: MAX_AGE,
    });
}

export async function clearSession() {
    (await cookies()).delete(SESSION_COOKIE);
}

export function toClientCredentials(s: Session): ClientCredentials {
    return { server: s.server, username: s.username, token: s.token, salt: s.salt };
}
