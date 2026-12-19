import { directionTo, segmentCircleEntry } from '../combat/CombatGeometry';
import type { Bounds, Circle, Point } from '../combat/CombatGeometry';

export interface ProjectileStep {
    /** Index into the candidates passed to step, or null when nothing was hit. */
    readonly hitIndex: number | null;
    readonly finished: boolean;
}

// Every projectile steps every frame, so the results that carry no hit are shared rather than allocated.
// They are frozen because all callers receive the same objects.
const IN_FLIGHT: ProjectileStep = Object.freeze({ hitIndex: null, finished: false });
const FINISHED_WITHOUT_HIT: ProjectileStep = Object.freeze({ hitIndex: null, finished: true });

/** Owns straight-line flight and termination. Damage and node lifetime belong to the caller. */
export class ProjectileModel {
    // Updated in place each step to avoid per-frame allocation; never handed out, as position returns a copy.
    private readonly currentPosition: { x: number; y: number };
    private readonly nextPosition = { x: 0, y: 0 };
    private readonly unitDirection: Point;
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
        this.currentPosition = { x: position.x, y: position.y };
        this.unitDirection = { x: normalized.x, y: normalized.y };
        this.velocity = { x: normalized.x * speedPixelsPerSecond, y: normalized.y * speedPixelsPerSecond };
        this.radius = radius;
        this.bounds = { ...bounds };
        this.remainingSeconds = lifetimeSeconds;
        // Allow accumulated roundoff across hundreds of small frame steps.
        this.lifetimeToleranceSeconds = Number.EPSILON * Math.max(1, lifetimeSeconds) * 64;
    }

    get position(): Point { return { x: this.currentPosition.x, y: this.currentPosition.y }; }

    /** The current coordinates, read without allocating a Point, for per-frame callers. */
    get x(): number { return this.currentPosition.x; }
    get y(): number { return this.currentPosition.y; }

    /** The normalized launch direction; flight is straight, so it never changes. */
    get direction(): Point { return { ...this.unitDirection }; }

    /**
     * Moves up to deltaSeconds, clipped by walls and lifetime first, then stops at the earliest
     * candidate the swept body touches. Equal contact times keep candidate order.
     */
    step(deltaSeconds: number, candidates: readonly Circle[]): ProjectileStep {
        if (this.finished) return FINISHED_WITHOUT_HIT;
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return IN_FLIGHT;
        const { x, y } = this.currentPosition;
        if (x < this.bounds.left + this.radius || x > this.bounds.right - this.radius
            || y < this.bounds.bottom + this.radius || y > this.bounds.top - this.radius) {
            this.finished = true;
            return FINISHED_WITHOUT_HIT;
        }
        const horizontalSeconds = this.velocity.x > 0 ? (this.bounds.right - this.radius - x) / this.velocity.x
            : this.velocity.x < 0 ? (this.bounds.left + this.radius - x) / this.velocity.x : Infinity;
        const verticalSeconds = this.velocity.y > 0 ? (this.bounds.top - this.radius - y) / this.velocity.y
            : this.velocity.y < 0 ? (this.bounds.bottom + this.radius - y) / this.velocity.y : Infinity;
        const travelSeconds = Math.min(deltaSeconds, this.remainingSeconds, horizontalSeconds, verticalSeconds);
        const next = this.nextPosition;
        next.x = x + this.velocity.x * travelSeconds;
        next.y = y + this.velocity.y * travelSeconds;
        let hitIndex: number | null = null;
        let hitFraction = Infinity;
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            const fraction = segmentCircleEntry(this.currentPosition, next, candidate.position, this.radius + candidate.radius);
            if (fraction !== null && fraction < hitFraction) {
                hitIndex = i;
                hitFraction = fraction;
            }
        }
        if (hitIndex !== null) {
            const hitSeconds = travelSeconds * hitFraction;
            this.currentPosition.x = x + this.velocity.x * hitSeconds;
            this.currentPosition.y = y + this.velocity.y * hitSeconds;
            this.remainingSeconds -= hitSeconds;
            this.finished = true;
            return { hitIndex, finished: true };
        }
        this.currentPosition.x = next.x;
        this.currentPosition.y = next.y;
        this.remainingSeconds -= travelSeconds;
        this.finished = this.remainingSeconds <= this.lifetimeToleranceSeconds
            || horizontalSeconds <= travelSeconds || verticalSeconds <= travelSeconds;
        return this.finished ? FINISHED_WITHOUT_HIT : IN_FLIGHT;
    }
}
