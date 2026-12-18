/** Minimal external store: subscribe + immutable snapshot, for useSyncExternalStore. */
export abstract class Store<S> {
    private listeners = new Set<() => void>();
    private snapshot: S | null = null;

    protected abstract buildSnapshot(): S;

    subscribe = (fn: () => void) => {
        this.listeners.add(fn);
        return () => {
            this.listeners.delete(fn);
        };
    };

    getSnapshot = (): S => {
        if (this.snapshot === null) this.snapshot = this.buildSnapshot();
        return this.snapshot;
    };

    protected changed() {
        this.snapshot = null;
        this.listeners.forEach((fn) => fn());
    }
}
