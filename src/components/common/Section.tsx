import Link from "next/link";
import type { ReactNode } from "react";

export function Section({ title, more, children }: { title: string; more?: { href: string; label?: string }; children: ReactNode }) {
    return (
        <section className="section">
            <div className="section-head">
                <h2>{title}</h2>
                {more && <Link href={more.href}>{more.label ?? "Show all"}</Link>}
            </div>
            {children}
        </section>
    );
}

export function Empty({ icon = "library_music", children }: { icon?: string; children: ReactNode }) {
    return (
        <div className="empty">
            <span className="icon">{icon}</span>
            <div>{children}</div>
        </div>
    );
}
