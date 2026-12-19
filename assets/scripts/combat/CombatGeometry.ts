export interface Point { readonly x: number; readonly y: number; }
export interface Bounds {
    readonly left: number;
    readonly right: number;
    readonly bottom: number;
    readonly top: number;
}
export interface Circle { readonly position: Point; readonly radius: number; }

export function directionTo(from: Point, to: Point): Point | null {
    const x = to.x - from.x;
    const y = to.y - from.y;
    const distance = Math.hypot(x, y);
    return distance > 0 ? { x: x / distance, y: y / distance } : null;
}

export function circlesOverlap(a: Point, aRadius: number, b: Point, bRadius: number): boolean {
    return Math.hypot(b.x - a.x, b.y - a.y) <= aRadius + bRadius;
}

/** Includes initial overlap and tangency, including a stationary segment. */
export function segmentHitsCircle(from: Point, to: Point, center: Point, radius: number): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    return closestDistanceSquared(from, dx, dy, dx * dx + dy * dy, center) <= radius * radius;
}

/**
 * Fraction of the segment (0…1) at which it first touches the circle, or null when it never does.
 * Initial overlap and tangency report contact, consistently with segmentHitsCircle.
 */
export function segmentCircleEntry(from: Point, to: Point, center: Point, radius: number): number | null {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    const radiusSquared = radius * radius;
    if (closestDistanceSquared(from, dx, dy, lengthSquared, center) > radiusSquared) return null;
    const fx = from.x - center.x;
    const fy = from.y - center.y;
    const startOutside = fx * fx + fy * fy - radiusSquared;
    if (startOutside <= 0 || lengthSquared === 0) return 0;
    const halfB = fx * dx + fy * dy;
    // Clamp roundoff at tangency, where the discriminant is mathematically zero.
    const discriminant = Math.max(0, halfB * halfB - lengthSquared * startOutside);
    return Math.max(0, Math.min(1, (-halfB - Math.sqrt(discriminant)) / lengthSquared));
}

/**
 * Squared distance from center to the nearest point of the segment from `from` along (dx, dy).
 * Swept collision runs this for every projectile and candidate each frame, where Math.hypot dominated the
 * profile; floor-pixel coordinates are far too small for squaring to overflow.
 */
function closestDistanceSquared(from: Point, dx: number, dy: number, lengthSquared: number, center: Point): number {
    const projection = lengthSquared > 0
        ? ((center.x - from.x) * dx + (center.y - from.y) * dy) / lengthSquared : 0;
    const t = Math.max(0, Math.min(1, projection));
    const x = from.x + t * dx - center.x;
    const y = from.y + t * dy - center.y;
    return x * x + y * y;
}
