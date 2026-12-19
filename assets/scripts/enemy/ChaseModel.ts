import { directionTo } from '../combat/CombatGeometry';
import type { Bounds, Point } from '../combat/CombatGeometry';

/** Calculates movement; the caller owns the actor's position and target. */
export class ChaseModel {
    private readonly speedPixelsPerSecond: number;

    constructor(speedPixelsPerSecond: number) {
        if (!Number.isFinite(speedPixelsPerSecond) || speedPixelsPerSecond < 0) {
            throw new Error(`Chase speed must be finite and nonnegative; received ${speedPixelsPerSecond}.`);
        }
        this.speedPixelsPerSecond = speedPixelsPerSecond;
    }

    move(position: Point, target: Point, deltaSeconds: number, bounds: Bounds, radius: number): Point {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return { ...position };
        const direction = directionTo(position, target);
        if (!direction) return { ...position };
        const distance = Math.min(this.speedPixelsPerSecond * deltaSeconds,
            Math.hypot(target.x - position.x, target.y - position.y));
        return {
            x: Math.max(bounds.left + radius, Math.min(bounds.right - radius, position.x + direction.x * distance)),
            y: Math.max(bounds.bottom + radius, Math.min(bounds.top - radius, position.y + direction.y * distance)),
        };
    }
}
