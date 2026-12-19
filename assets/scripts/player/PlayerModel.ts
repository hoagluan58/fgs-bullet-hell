export type MovementAxis = -1 | 0 | 1;

export interface PlayerBounds {
    readonly left: number;
    readonly right: number;
    readonly bottom: number;
    readonly top: number;
}

/** Owns player position in parent-local pixels, independently of Cocos and input devices. */
export class PlayerModel {
    private positionX: number;
    private positionY: number;
    private readonly speedPixelsPerSecond: number;
    private readonly bounds: PlayerBounds;

    constructor(x: number, y: number, speedPixelsPerSecond: number, bounds: PlayerBounds) {
        this.bounds = { ...bounds };
        this.speedPixelsPerSecond = speedPixelsPerSecond;
        this.positionX = Math.max(bounds.left, Math.min(bounds.right, x));
        this.positionY = Math.max(bounds.bottom, Math.min(bounds.top, y));
    }

    get x(): number { return this.positionX; }
    get y(): number { return this.positionY; }

    move(horizontal: MovementAxis, vertical: MovementAxis, deltaSeconds: number): void {
        if (deltaSeconds <= 0 || (horizontal === 0 && vertical === 0)) return;
        const distance = this.speedPixelsPerSecond * deltaSeconds / Math.hypot(horizontal, vertical);
        this.translate(horizontal * distance, vertical * distance);
    }

    /** Moves by an offset in pixels; each axis stops at its bound, so diagonal moves slide along walls. */
    translate(deltaX: number, deltaY: number): void {
        this.positionX = Math.max(this.bounds.left, Math.min(this.bounds.right, this.positionX + deltaX));
        this.positionY = Math.max(this.bounds.bottom, Math.min(this.bounds.top, this.positionY + deltaY));
    }
}
