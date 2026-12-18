/** Deterministic loading placeholders used as per-page Suspense fallbacks. */

export function GridSkeleton({ title, count = 12 }: { title?: string; count?: number }) {
    return (
        <div className="page" aria-busy>
            {title ? <h1 className="page-title">{title}</h1> : <div className="skeleton" style={{ height: 36, width: 260, marginBottom: 24 }} />}
            <div className="card-grid">
                {Array.from({ length: count }, (_, i) => (
                    <div key={i} style={{ padding: 12 }}>
                        <div className="skeleton" style={{ aspectRatio: "1", marginBottom: 12 }} />
                        <div className="skeleton" style={{ height: 14, width: "80%", marginBottom: 6 }} />
                        <div className="skeleton" style={{ height: 12, width: "50%" }} />
                    </div>
                ))}
            </div>
        </div>
    );
}

export function ListSkeleton({ title, rows = 12 }: { title?: string; rows?: number }) {
    return (
        <div className="page" aria-busy>
            {title ? <h1 className="page-title">{title}</h1> : <div className="skeleton" style={{ height: 36, width: 260, marginBottom: 24 }} />}
            {Array.from({ length: rows }, (_, i) => (
                <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "8px 12px" }}>
                    <div className="skeleton" style={{ width: 40, height: 40, borderRadius: 4 }} />
                    <div style={{ flex: 1 }}>
                        <div className="skeleton" style={{ height: 14, width: "40%", marginBottom: 6 }} />
                        <div className="skeleton" style={{ height: 12, width: "25%" }} />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function HeroSkeleton({ round = false }: { round?: boolean }) {
    return (
        <div aria-busy>
            <header className="hero" style={{ minHeight: 220 }}>
                <div className="skeleton hero-art" style={{ width: 180, height: 180, borderRadius: round ? "50%" : undefined }} />
                <div className="hero-text" style={{ flex: 1 }}>
                    <div className="skeleton" style={{ height: 14, width: 80, marginBottom: 12 }} />
                    <div className="skeleton" style={{ height: 44, width: "50%", marginBottom: 12 }} />
                    <div className="skeleton" style={{ height: 14, width: "30%" }} />
                </div>
            </header>
            <ListSkeleton title="" rows={8} />
        </div>
    );
}
