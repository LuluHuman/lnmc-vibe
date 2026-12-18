"use client";

import { createContext, use, useCallback, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Song } from "@/lib/subsonic/types";

export type ExpandedPanel = "lyrics" | "queue" | "credits" | null;

interface UiState {
    expanded: ExpandedPanel;
    setExpanded: (p: ExpandedPanel) => void;
    toggleExpanded: (p: Exclude<ExpandedPanel, null>) => void;
    sheetOpen: boolean;
    setSheetOpen: (o: boolean) => void;
    sidebarOpen: boolean;
    setSidebarOpen: (o: boolean) => void;
    creditsFor: Song | null;
    showCredits: (s: Song | null) => void;
    toast: (msg: string) => void;
    /** True when the expanded column fits beside the now playing panel. */
    wide: boolean;
}

const Ctx = createContext<UiState | null>(null);

export function useUi() {
    const v = use(Ctx);
    if (!v) throw new Error("useUi outside UiProvider");
    return v;
}

function useMedia(query: string) {
    return useSyncExternalStore(
        (cb) => {
            const m = window.matchMedia(query);
            m.addEventListener("change", cb);
            return () => m.removeEventListener("change", cb);
        },
        () => window.matchMedia(query).matches,
        () => false,
    );
}

export function UiProvider({ children }: { children: ReactNode }) {
    const [expanded, setExpanded] = useState<ExpandedPanel>(null);
    const [sheetOpen, setSheetOpen] = useState(false);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [creditsFor, showCredits] = useState<Song | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const wide = useMedia("(min-width: 1500px)");

    const toast = useCallback((msg: string) => {
        setMessage(msg);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setMessage(null), 2600);
    }, []);
    const toggleExpanded = useCallback((p: Exclude<ExpandedPanel, null>) => setExpanded((cur) => (cur === p ? null : p)), []);

    return (
        <Ctx value={{ expanded, setExpanded, toggleExpanded, sheetOpen, setSheetOpen, sidebarOpen, setSidebarOpen, creditsFor, showCredits, toast, wide }}>
            {children}
            {message && (
                <div className="toast" role="status">
                    {message}
                </div>
            )}
        </Ctx>
    );
}
