/** Outbound links to MusicBrainz / Last.fm, shown as small outlined chips. */

export interface ExternalLink {
    label: string;
    href: string;
}

/** Last.fm's URL scheme: path segments with spaces as "+", everything else percent-encoded. */
const lastFmSegment = (s: string) => encodeURIComponent(s).replace(/%20/g, "+");

export function artistLinks(name: string, mbid?: string, lastFmUrl?: string): ExternalLink[] {
    const links: ExternalLink[] = [];
    if (mbid) links.push({ label: "MusicBrainz", href: `https://musicbrainz.org/artist/${mbid}` });
    links.push({ label: "Last.fm", href: lastFmUrl || `https://www.last.fm/music/${lastFmSegment(name)}` });
    return links;
}

export function albumLinks(album: { name: string; artist?: string }, mb: { releaseGroup?: string; release?: string }, lastFmUrl?: string): ExternalLink[] {
    const links: ExternalLink[] = [];
    if (mb.releaseGroup) links.push({ label: "MusicBrainz", href: `https://musicbrainz.org/release-group/${mb.releaseGroup}` });
    else if (mb.release) links.push({ label: "MusicBrainz", href: `https://musicbrainz.org/release/${mb.release}` });
    if (lastFmUrl) links.push({ label: "Last.fm", href: lastFmUrl });
    else if (album.artist) links.push({ label: "Last.fm", href: `https://www.last.fm/music/${lastFmSegment(album.artist)}/${lastFmSegment(album.name)}` });
    return links;
}

export function ExternalLinks({ links }: { links: ExternalLink[] }) {
    if (!links.length) return null;
    return (
        <div className="external-links">
            {links.map((l) => (
                <a key={l.label} className="chip" href={l.href} target="_blank" rel="noopener noreferrer">
                    {l.label}
                    <span className="icon" style={{ fontSize: 16 }}>open_in_new</span>
                </a>
            ))}
        </div>
    );
}
