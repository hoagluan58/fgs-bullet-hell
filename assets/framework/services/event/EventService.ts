/**
 * One subscription. Declared as a method so every key's listeners fit in one map.
 * Each set only ever holds listeners for its own key, so emit passes each listener its own payload type.
 */
interface Subscription {
    invoke(payload: unknown): void;
}

/**
 * Synchronous typed events, local to each instance. Listeners run in subscription order.
 * A listener added during an emit waits for the next emit. One removed during an emit, including by clear(), is skipped.
 * A listener's error stops the emit and reaches the caller of emit.
 */
export class EventService<Events extends object> {
    private readonly listeners = new Map<keyof Events, Set<Subscription>>();

    /** Returns an unsubscribe function. Calling it again does nothing. */
    on<Key extends keyof Events>(key: Key, listener: (payload: Events[Key]) => void): () => void {
        const bucket = this.listeners.get(key) ?? new Set<Subscription>();
        this.listeners.set(key, bucket);
        const subscription: Subscription = { invoke: listener };
        bucket.add(subscription);
        return () => { bucket.delete(subscription); };
    }

    /** Removed before it runs, so an emit from inside the listener does not call it again. */
    once<Key extends keyof Events>(key: Key, listener: (payload: Events[Key]) => void): () => void {
        const unsubscribe = this.on(key, payload => {
            unsubscribe();
            listener(payload);
        });
        return unsubscribe;
    }

    emit<Key extends keyof Events>(key: Key, payload: Events[Key]): void {
        const bucket = this.listeners.get(key);
        if (!bucket) return;
        // Not [...bucket]: Creator builds compile that to [].concat(bucket), an array holding the Set itself.
        for (const subscription of Array.from(bucket)) {
            if (bucket.has(subscription)) subscription.invoke(payload);
        }
    }

    clear(): void {
        for (const bucket of this.listeners.values()) bucket.clear();
    }
}
