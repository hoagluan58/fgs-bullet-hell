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
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared > 0
        ? ((center.x - from.x) * dx + (center.y - from.y) * dy) / lengthSquared : 0;
    const t = Math.max(0, Math.min(1, projection));
    return Math.hypot(from.x + t * dx - center.x, from.y + t * dy - center.y) <= radius;
}
