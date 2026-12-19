import { input, Input, type EventKeyboard, type KeyCode } from 'cc';

export type InputBindings<Action extends string> = Readonly<Record<Action, readonly KeyCode[]>>;

/** Turns keys and on-screen controls into named actions supplied by the caller. */
export class InputService<Action extends string> {
    private active = false;
    private readonly heldKeys = new Set<KeyCode>();
    private readonly heldControls = new Set<Action>();
    private readonly presses = new Set<Action>();

    constructor(private readonly bindings: InputBindings<Action>) {}

    /** Listens for keys. On the web it also forgets held keys on blur, because the key release goes elsewhere. */
    start(): void {
        if (this.active) return;
        this.active = true;
        input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.on(Input.EventType.KEY_UP, this.onKeyUp, this);
        // Capture canvas blur as well as window blur.
        if (typeof window !== 'undefined') window.addEventListener('blur', this.onBlur, true);
    }

    stop(): void {
        if (!this.active) return;
        input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.off(Input.EventType.KEY_UP, this.onKeyUp, this);
        if (typeof window !== 'undefined') window.removeEventListener('blur', this.onBlur, true);
        this.active = false;
        this.clear();
    }

    isHeld(action: Action): boolean {
        return this.heldControls.has(action) || this.bindings[action].some(key => this.heldKeys.has(key));
    }

    /** Returns 0 when neither or both actions are held. */
    axis(negative: Action, positive: Action): -1 | 0 | 1 {
        const isNegative = this.isHeld(negative);
        if (isNegative === this.isHeld(positive)) return 0;
        return isNegative ? -1 : 1;
    }

    /** Reports a press once, even if it was released before this call. Repeated presses are not queued. */
    takePress(action: Action): boolean {
        return this.presses.delete(action);
    }

    /** Holds an action from an on-screen control or another device until release() is called. */
    press(action: Action): void {
        if (!this.active || this.heldControls.has(action)) return;
        this.heldControls.add(action);
        this.presses.add(action);
    }

    release(action: Action): void {
        this.heldControls.delete(action);
    }

    /** Forgets held and pressed actions. Call when focus is lost, because key releases can be missed. */
    clear(): void {
        this.heldKeys.clear();
        this.heldControls.clear();
        this.presses.clear();
    }

    private onKeyDown(event: EventKeyboard): void {
        const key = event.keyCode;
        if (this.heldKeys.has(key)) return;
        this.heldKeys.add(key);
        for (const action in this.bindings) {
            if (this.bindings[action].indexOf(key) >= 0) this.presses.add(action);
        }
    }

    private readonly onBlur = (): void => this.clear();

    private onKeyUp(event: EventKeyboard): void {
        this.heldKeys.delete(event.keyCode);
    }
}
