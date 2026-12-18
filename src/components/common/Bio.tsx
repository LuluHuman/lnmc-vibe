"use client";

import { useState } from "react";

/** Last.fm biographies come with HTML links; show plain text, clamped. */
export function Bio({ html }: { html: string }) {
    const [open, setOpen] = useState(false);
    const text = html
        .replace(/<a [^>]*>.*?<\/a>\.?/gi, "")
        .replace(/<[^>]+>/g, "")
        .trim();
    if (!text) return null;
    return (
        <div>
            <p className={"bio" + (open ? " open" : "")}>{text}</p>
            <button className="btn text" style={{ paddingLeft: 0 }} onClick={() => setOpen(!open)}>
                {open ? "Show less" : "Read more"}
            </button>
        </div>
    );
}
