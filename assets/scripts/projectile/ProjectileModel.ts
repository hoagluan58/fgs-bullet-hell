import { directionTo, segmentHitsCircle } from '../combat/CombatGeometry';
import type { Bounds, Circle, Point } from '../combat/CombatGeometry';

/** Owns straight-line flight and termination. Damage and node lifetime belong to the caller. */
export class ProjectileModel {
    private currentPosition: Point;
    private readonly velocity: Point;
    private readonly radius: number;
    private readonly bounds: Bounds;
    private remainingSeconds: number;
    private readonly lifetimeToleranceSeconds: number;
    private finished = false;

    constructor(position: Point, direction: Point, speedPixelsPerSecond: number,
        radius: number, lifetimeSeconds: number, bounds: Bounds) {
        const normalized = directionTo({ x: 0, y: 0 }, direction);
        if (!normalized || ![normalized.x, normalized.y].every(Number.isFinite)) {
            throw new Error(`Projectile direction must be finite and nonzero; received ${JSON.stringify(direction)}.`);
        }
        if (!Number.isFinite(speedPixelsPerSecond) || speedPixelsPerSecond <= 0
            || !Number.isFinite(radius) || radius <= 0
            || !Number.isFinite(lifetimeSeconds) || lifetimeSeconds <= 0) {
            throw new Error(`Projectile speed (${speedPixelsPerSecond}), radius (${radius}) and lifetime (${lifetimeSeconds}) must be positive and finite.`);
        }
        if (![position.x, position.y, bounds.left, bounds.right, bounds.bottom, bounds.top].every(Number.isFinite)
            || bounds.left + radius > bounds.right - radius || bounds.bottom + radius > bounds.top - radius) {
            throw new Error('Projectile requires a finite position and ordered bounds large enough for its radius.');
        }
        this.currentPosition = { ...position };
        this.velocity = { x: normalized.x * speedPixelsPerSecond, y: normalized.y * speedPixelsPerSecond };
        this.radius = radius;
        this.bounds = { ...bounds };
        this.remainingSeconds = lifetimeSeconds;
        // Allow accumulated roundoff across hundreds of small frame steps.
        this.lifetimeToleranceSeconds = Number.EPSILON * Math.max(1, lifetimeSeconds) * 64;
    }

    get position(): Point { return { ...this.currentPosition }; }

    step(deltaSeconds: number, target: Circle | null): { readonly hit: boolean; readonly finished: boolean } {
        if (this.finished) return { hit: false, finished: true };
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return { hit: false, finished: false };
        const { x, y } = this.currentPosition;
        if (x < this.bounds.left + this.radius || x > this.bounds.right - this.radius
            || y < this.bounds.bottom + this.radius || y > this.bounds.top - this.radius) {
            this.finished = true;
            return { hit: false, finished: true };
        }
        const horizontalSeconds = this.velocity.x > 0 ? (this.bounds.right - this.radius - x) / this.velocity.x
            : this.velocity.x < 0 ? (this.bounds.left + this.radius - x) / this.velocity.x : Infinity;
        const verticalSeconds = this.velocity.y > 0 ? (this.bounds.top - this.radius - y) / this.velocity.y
            : this.velocity.y < 0 ? (this.bounds.bottom + this.radius - y) / this.velocity.y : Infinity;
        const travelSeconds = Math.min(deltaSeconds, this.remainingSeconds, horizontalSeconds, verticalSeconds);
        const next = { x: x + this.velocity.x * travelSeconds, y: y + this.velocity.y * travelSeconds };
        const hit = target !== null && segmentHitsCircle(this.currentPosition, next, target.position, this.radius + target.radius);
        this.currentPosition = next;
        this.remainingSeconds -= travelSeconds;
        this.finished = hit || this.remainingSeconds <= this.lifetimeToleranceSeconds
            || horizontalSeconds <= travelSeconds || verticalSeconds <= travelSeconds;
        return { hit, finished: this.finished };
    }
}
