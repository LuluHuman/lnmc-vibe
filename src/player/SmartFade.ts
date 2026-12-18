/**
 * AudioMuse-AI smart crossfade. The browser talks to this app's /api/audiomuse proxy, which holds the
 * AudioMuse session server-side. For each (current, next) pair: ask /recording_search/smart_fade
 * (keep_order) where each song should end / start, then /recording_search/transition for the curves.
 */

export interface TransitionSide {
    gain: number;
    speed: number[];
    volume: number[];
    high_db: number[];
    mid_db: number[];
    bass_db: number[];
}

export interface TransitionPlan {
    type: string;
    start: number;
    duration: number;
    middle: number;
    step: number;
    filters: { high_hz: number; mid_hz: number; mid_q: number; bass_hz: number };
    from: TransitionSide;
    to: TransitionSide & { start: number; continue_from: number; highpass_hz: number[] | null };
    info?: Record<string, unknown>;
}

export interface SmartFadeStatus {
    available: boolean;
    reason?: string;
}

export class SmartFade {
    private plans = new Map<string, Promise<TransitionPlan | null>>();
    private statusPromise: Promise<SmartFadeStatus> | null = null;

    status(): Promise<SmartFadeStatus> {
        this.statusPromise ??= fetch("/api/audiomuse/status")
            .then((r) => (r.ok ? r.json() : { available: false, reason: `HTTP ${r.status}` }))
            .catch(() => ({ available: false, reason: "unreachable" }));
        return this.statusPromise;
    }

    refreshStatus() {
        this.statusPromise = null;
        return this.status();
    }

    /** Transition plan from `fromId` into `toId`; cached per pair. Null when unavailable. */
    plan(fromId: string, toId: string): Promise<TransitionPlan | null> {
        const key = `${fromId}>${toId}`;
        let p = this.plans.get(key);
        if (!p) {
            p = this.fetchPlan(fromId, toId);
            this.plans.set(key, p);
            if (this.plans.size > 20) this.plans.delete(this.plans.keys().next().value!);
        }
        return p;
    }

    private async fetchPlan(fromId: string, toId: string): Promise<TransitionPlan | null> {
        try {
            const st = await this.status();
            if (!st.available) return null;
            const order = await fetch("/api/audiomuse/smart-fade", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ item_ids: [fromId, toId], keep_order: true }),
            });
            if (!order.ok) return null;
            const { results } = (await order.json()) as { results: { item_id: string; fade_in_seconds: number | null; fade_out_seconds: number | null }[] };
            const from = results.find((r) => r.item_id === fromId);
            const to = results.find((r) => r.item_id === toId);
            if (from?.fade_out_seconds == null || to?.fade_in_seconds == null) return null;
            const q = new URLSearchParams({ from_id: fromId, to_id: toId, out: String(from.fade_out_seconds), in: String(to.fade_in_seconds) });
            const res = await fetch(`/api/audiomuse/transition?${q}`);
            if (!res.ok) return null;
            const plan = (await res.json()) as TransitionPlan;
            return plan.duration > 0 && plan.step > 0 ? plan : null;
        } catch {
            return null;
        }
    }
}
