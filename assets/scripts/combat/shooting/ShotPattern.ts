import type { Point } from '../CombatGeometry';

/** Produces launch directions toward a selected target. An empty result means no shot this time. */
export interface ShotPattern {
    directions(origin: Point, target: Point): readonly Point[];
}
