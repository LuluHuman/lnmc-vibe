"use client";

import {
    useCallback,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
    type CSSProperties,
    type ReactNode,
} from "react";
import { useLatest } from "@/lib/useLatest";

/*
 ------------------------------------------------------------------ 
 Animation helpers (module 9874 in the original bundle / https://open.spotifycdn.com/cdn/build/web-player/web-player.5aef7a95.js)             
 Written by big bro claude
 ChatBBB gave me a `You've reached the maximum length for this conversation, but you can keep talking by starting a new chat.` (i only asked 3 things)
 test 1n1Ht7FpBC3Vz4biWZvHzP for long song name (nobodycanfightmecausewheneverilookmyeyesturnredtheygetscaredofme)
 test 6yOVnZf8wJTUuH2bWRq3dQ for long artist name (ぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬぬ)
 ------------------------------------------------------------------ 
*/

const PX_PER_SECOND = 12;
const EDGE_PAUSE_MS = 1000;

type Direction = "normal" | "reverse";

/** Constant speed: longer overflow = longer duration. */
export function durationFor(distance: number): number {
    return (distance / PX_PER_SECOND) * 1000;
}

/** Slide left by exactly the hidden amount. RTL text runs the other way. */
export function keyframesFor(distance: number, isRTL: boolean): Keyframe[] {
    const start: Keyframe = { transform: "translateX(0px)" };
    const end: Keyframe = { transform: `translateX(${-distance}px)` };
    return isRTL ? [end, start] : [start, end];
}

/**
 * When the container resizes mid-animation, keep the text from jumping.
 * A reverse pass counts time from the far end, so it gets shifted by the
 * duration difference.
 */
export function remapCurrentTime({
    currentTime,
    direction,
    newDistance,
    oldDistance,
}: {
    currentTime: number;
    direction: Direction;
    newDistance: number;
    oldDistance: number;
}): number {
    if (oldDistance <= 0 || newDistance <= 0) return 0;
    const shifted =
        direction === "reverse"
            ? currentTime + durationFor(newDistance - oldDistance)
            : currentTime;
    return Math.min(Math.max(shifted, 0), durationFor(newDistance));
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* Small hooks that the bundle imported from elsewhere                 */
/* ------------------------------------------------------------------ */

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const subscribeReducedMotion = (onChange: () => void) => {
    const mql = window.matchMedia(REDUCED_MOTION);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
};

/** Server render assumes motion is allowed; the client value takes over after hydration. */
function usePrefersReducedMotion(): boolean {
    return useSyncExternalStore(
        subscribeReducedMotion,
        () => window.matchMedia(REDUCED_MOTION).matches,
        () => false,
    );
}

/** Calls onResize on mount and whenever the element's width changes. */
function useWidthObserver(
    ref: React.RefObject<HTMLElement | null>,
    onResize: () => void,
) {
    const cb = useLatest(onResize);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        let lastWidth = -1;
        const ro = new ResizeObserver(([entry]) => {
            const w = entry.contentRect.width;
            if (w !== lastWidth) {
                lastWidth = w;
                cb.current();
            }
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [ref, cb]);
}

/* ------------------------------------------------------------------ */
/* Styles (the original used a hashed CSS module)                      */
/* ------------------------------------------------------------------ */

const styles = {
    container: {
        overflow: "hidden",
        minWidth: 0,
        maxWidth: "100%",
    },
    marquee: {
        display: "block",
        whiteSpace: "nowrap",
    },
    inner: {
        display: "inline-block",
        willChange: "transform",
    },
} satisfies Record<string, CSSProperties>;

/* ------------------------------------------------------------------ */
/* Component (module 74250)                                            */
/* ------------------------------------------------------------------ */

export interface MarqueeProps {
    /** Full text, shown as a tooltip when the content overflows. */
    title: string;
    children: ReactNode;
    className?: string;
}

function MarqueeInner({ title, children, className }: MarqueeProps) {
    const reducedMotion = usePrefersReducedMotion();

    const containerRef = useRef<HTMLDivElement>(null);
    const innerRef = useRef<HTMLSpanElement>(null);
    const animRef = useRef<Animation | null>(null);

    const [isOverflowing, setIsOverflowing] = useState(false);
    const distanceRef = useRef(0);
    const directionRef = useRef<Direction>("normal");
    const pausedByUserRef = useRef(false);
    const isFirstRunRef = useRef(true);

    const getDistance = useCallback((): number => {
        const inner = innerRef.current;
        const box = containerRef.current;
        if (!inner || !box) return 0;
        const textW = inner.getBoundingClientRect().width;
        const boxW = box.getBoundingClientRect().width;
        return textW === 0 || boxW === 0 ? 0 : Math.max(textW - boxW, 0);
    }, []);

    const isRTL = useCallback((): boolean => {
        const el = innerRef.current?.querySelector("[dir]");
        return !!el && getComputedStyle(el).direction === "rtl";
    }, []);

    // Re-measure on resize and patch the running animation in place.
    useWidthObserver(containerRef, () => {
        const newDistance = getDistance();
        setIsOverflowing(newDistance > 0);

        const anim = animRef.current;
        const effect = anim?.effect;
        const currentTime = anim?.currentTime;
        const oldDistance = distanceRef.current;

        if (
            !anim ||
            !(effect instanceof KeyframeEffect) ||
            typeof currentTime !== "number" ||
            oldDistance === 0 ||
            newDistance === 0
        ) {
            distanceRef.current = newDistance;
            return;
        }

        const nextTime = remapCurrentTime({
            currentTime,
            direction: directionRef.current,
            newDistance,
            oldDistance,
        });
        effect.setKeyframes(keyframesFor(newDistance, isRTL()));
        effect.updateTiming({ duration: durationFor(newDistance) });
        anim.currentTime = nextTime;
        distanceRef.current = newDistance;
    });

    // The left/right ping-pong.
    useEffect(() => {
        if (!innerRef.current || reducedMotion || !isOverflowing) return;

        // Guards against a stale async pass touching a newer animation.
        let disposed = false;

        async function run(direction: Direction, autoPlay: boolean) {
            const inner = innerRef.current;
            if (disposed || !inner || !containerRef.current) return;

            animRef.current?.cancel();
            distanceRef.current = getDistance();
            directionRef.current = direction;

            const anim = inner.animate(keyframesFor(distanceRef.current, isRTL()), {
                duration: durationFor(distanceRef.current),
                iterations: 1,
                direction,
                fill: "both",
                easing: "linear",
            });
            animRef.current = anim;
            anim.pause();

            if (autoPlay) {
                await sleep(EDGE_PAUSE_MS);
                if (disposed || animRef.current !== anim) return;
                if (!pausedByUserRef.current) anim.play();
            }

            try {
                // Stays pending while paused; resolves when the pass completes.
                await anim.finished;
            } catch {
                return; // cancelled
            }
            if (disposed) return;

            const next: Direction = direction === "normal" ? "reverse" : "normal";
            // Only the return trip auto-plays. The next leftward pass waits
            // paused until the pointer leaves or focus is lost.
            void run(next, next === "reverse");
        }

        void run("normal", isFirstRunRef.current);
        isFirstRunRef.current = false;

        return () => {
            disposed = true;
            animRef.current?.cancel();
            animRef.current = null;
            distanceRef.current = 0;
        };
    }, [reducedMotion, isOverflowing, getDistance, isRTL]);

    const pause = useCallback(() => {
        pausedByUserRef.current = true;
        animRef.current?.pause();
    }, []);

    const resume = useCallback(() => {
        pausedByUserRef.current = false;
        animRef.current?.play();
    }, []);

    return (
        <div
            ref={containerRef}
            className={className}
            style={styles.container}
            title={isOverflowing ? title : undefined}
            onPointerEnter={pause}
            onPointerLeave={resume}
            onFocus={pause}
            onBlur={resume}
        >
            <span style={styles.marquee}>
                <span ref={innerRef} style={styles.inner}>
                    {children}
                </span>
            </span>
        </div>
    );
}

/** Renders nothing unless both a title and children are given. */
export function Marquee(props: MarqueeProps) {
    if (!props.title || !props.children) return null;
    return <MarqueeInner {...props} />;
}

export default Marquee;