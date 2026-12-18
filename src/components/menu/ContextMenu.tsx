"use client";

import { createContext, use, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface MenuItem {
    label: string;
    /** Secondary line (e.g. an artist's role). */
    detail?: string;
    icon?: string;
    /** Round image shown instead of the icon (artist pictures). */
    image?: string;
    onSelect?: () => void;
    /** Static items or a loader (e.g. the user's playlists). */
    submenu?: MenuItem[] | (() => Promise<MenuItem[]>);
    disabled?: boolean;
    divider?: boolean;
    header?: boolean;
}

interface OpenMenu {
    x: number;
    y: number;
    items: MenuItem[];
}

interface MenuApi {
    open: (pos: { x: number; y: number }, items: MenuItem[]) => void;
    close: () => void;
}

const Ctx = createContext<MenuApi | null>(null);

export function useContextMenu() {
    const api = use(Ctx);
    if (!api) throw new Error("useContextMenu outside ContextMenuProvider");
    return api;
}

/** Position for a menu opened from a mouse event or a button. */
export function menuPosition(
    e: { clientX: number; clientY: number; currentTarget?: EventTarget | null; target?: EventTarget | null },
    fromButton?: HTMLElement | null,
) {
    if (fromButton) {
        const r = fromButton.getBoundingClientRect();
        return { x: r.left, y: r.bottom + 4 };
    }
    return { x: e.clientX, y: e.clientY };
}

export function ContextMenuProvider({ children }: { children: ReactNode }) {
    const [menu, setMenu] = useState<OpenMenu | null>(null);
    const open = useCallback((pos: { x: number; y: number }, items: MenuItem[]) => setMenu({ ...pos, items }), []);
    const close = useCallback(() => setMenu(null), []);

    useEffect(() => {
        if (!menu) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
        const onScroll = () => close();
        window.addEventListener("keydown", onKey);
        window.addEventListener("resize", onScroll);
        return () => {
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("resize", onScroll);
        };
    }, [menu, close]);

    return (
        <Ctx value={{ open, close }}>
            {children}
            {menu &&
                createPortal(
                    <div
                        className="menu-layer"
                        onMouseDown={(e) => e.target === e.currentTarget && close()}
                        onContextMenu={(e) => {
                            e.preventDefault();
                            close();
                        }}
                        onWheel={close}
                    >
                        <MenuPanel x={menu.x} y={menu.y} items={menu.items} onDone={close} />
                    </div>,
                    document.body,
                )}
        </Ctx>
    );
}

const LOADING: MenuItem[] = [{ label: "Loading…", header: true }];
const MARGIN = 8;

/**
 * Where to place a menu so it stays fully on screen. Uses layout sizes (offsetWidth/Height), which the
 * scale-in animation doesn't shrink. A menu that doesn't fit below the cursor opens upwards; a submenu
 * that doesn't fit on the right opens on the left of its parent.
 */
function fitInViewport(el: HTMLElement, x: number, y: number, anchorWidth: number) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let left = x;
    if (left + w > vw - MARGIN) left = anchorWidth && x - anchorWidth - w >= MARGIN ? x - anchorWidth - w + 8 : vw - w - MARGIN;
    let top = y;
    if (top + h > vh - MARGIN) top = !anchorWidth && y - h >= MARGIN ? y - h : vh - h - MARGIN;
    const fromRight = left < x;
    const fromBottom = top < y;
    return {
        left: Math.max(MARGIN, left),
        top: Math.max(MARGIN, top),
        origin: `${fromBottom ? "bottom" : "top"} ${fromRight ? "right" : "left"}`,
    };
}

function MenuPanel({ x, y, items, onDone, anchorWidth = 0 }: { x: number; y: number; items: MenuItem[]; onDone: () => void; anchorWidth?: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState({ left: x, top: y, origin: "top left", ready: false });
    const [sub, setSub] = useState<{ index: number; x: number; y: number; w: number; items: MenuItem[] | null } | null>(null);
    const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    // Keep the menu inside the viewport; submenus flip to the left when needed.
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        setPos({ ...fitInViewport(el, x, y, anchorWidth), ready: true });
    }, [x, y, anchorWidth, items]);

    const openSub = async (index: number, el: HTMLElement) => {
        const item = items[index];
        if (!item.submenu) {
            setSub(null);
            return;
        }
        const r = el.getBoundingClientRect();
        const base = { index, x: r.right - 4, y: r.top - 8, w: r.width };
        if (Array.isArray(item.submenu)) {
            setSub({ ...base, items: item.submenu });
        } else {
            setSub({ ...base, items: null });
            const loaded = await item.submenu().catch(() => [{ label: "Couldn't load", disabled: true }]);
            setSub((s) => (s && s.index === index ? { ...s, items: loaded } : s));
        }
    };

    return (
        <>
            <div
                ref={ref}
                className="menu"
                role="menu"
                style={{ left: pos.left, top: pos.top, transformOrigin: pos.origin, visibility: pos.ready ? "visible" : "hidden" }}
            >
                {items.map((item, i) => {
                    if (item.divider) return <div key={i} className="menu-divider" />;
                    if (item.header)
                        return (
                            <div key={i} className="menu-header">
                                {item.label}
                            </div>
                        );
                    return (
                        <button
                            key={i}
                            role="menuitem"
                            className={"menu-item" + (sub?.index === i ? " open" : "")}
                            disabled={item.disabled}
                            onMouseEnter={(e) => {
                                const el = e.currentTarget;
                                clearTimeout(hoverTimer.current);
                                hoverTimer.current = setTimeout(() => void openSub(i, el), item.submenu ? 80 : 150);
                            }}
                            onClick={(e) => {
                                if (item.submenu) {
                                    void openSub(i, e.currentTarget);
                                    return;
                                }
                                item.onSelect?.();
                                onDone();
                            }}
                        >
                            {item.image ? <img className="menu-img" src={item.image} alt="" loading="lazy" /> : <span className="icon">{item.icon ?? ""}</span>}
                            <span className="menu-label">
                                <span className="ellipsis">{item.label}</span>
                                {item.detail && <small className="ellipsis">{item.detail}</small>}
                            </span>
                            {item.submenu && <span className="icon chev">chevron_right</span>}
                        </button>
                    );
                })}
            </div>
            {sub && <MenuPanel key={sub.index} x={sub.x} y={sub.y} items={sub.items ?? LOADING} onDone={onDone} anchorWidth={sub.w} />}
        </>
    );
}
