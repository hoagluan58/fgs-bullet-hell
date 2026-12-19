import type { Circle, Point } from '../CombatGeometry';

/** Chooses which candidate to attack. Implementations must not mutate the candidates. */
export interface TargetSelector {
    /** Returns one of the candidates within rangePixels of origin, or null when none qualifies. */
    select<T extends Circle>(origin: Point, rangePixels: number, candidates: readonly T[]): T | null;
}
