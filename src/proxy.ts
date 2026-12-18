import { NextResponse, type NextRequest } from "next/server";

/** Optimistic check: no session cookie → login page. Real validation happens in requireSession(). */
export function proxy(req: NextRequest) {
    if (!req.cookies.has("lnmc_session")) {
        return NextResponse.redirect(new URL("/login", req.url));
    }
    return NextResponse.next();
}

export const config = {
    matcher: ["/((?!login|api|_next|navidrome-logo.png|favicon.ico).*)"],
};
