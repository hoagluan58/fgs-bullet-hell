import { game, Game } from 'cc';

export class LifecycleService {
    private active = false;
    private background = false;
    private manualPause = false;
    private readonly listeners = new Set<(paused: boolean) => void>();

    get paused(): boolean {
        return this.background || this.manualPause;
    }

    start(): void {
        if (this.active) return;
        this.active = true;
        game.on(Game.EVENT_HIDE, this.hide);
        game.on(Game.EVENT_SHOW, this.show);
        this.setBackground(typeof document !== 'undefined' && document.hidden);
    }

    stop(): void {
        if (!this.active) return;
        game.off(Game.EVENT_HIDE, this.hide);
        game.off(Game.EVENT_SHOW, this.show);
        this.active = false;
    }

    subscribe(listener: (paused: boolean) => void): () => void {
        // A wrapper per call, so subscribing one function twice gives two independent subscriptions.
        const subscription = (paused: boolean): void => listener(paused);
        this.listeners.add(subscription);
        return () => { this.listeners.delete(subscription); };
    }

    setPaused(paused: boolean): void {
        const previous = this.paused;
        this.manualPause = paused;
        this.notify(previous);
    }

    private readonly hide = (): void => this.setBackground(true);
    private readonly show = (): void => this.setBackground(false);

    private setBackground(background: boolean): void {
        const previous = this.paused;
        this.background = background;
        this.notify(previous);
    }

    private notify(previous: boolean): void {
        const paused = this.paused;
        if (paused === previous) return;
        for (const listener of Array.from(this.listeners)) {
            if (this.paused !== paused) break;
            if (this.listeners.has(listener)) listener(paused);
        }
    }
}
