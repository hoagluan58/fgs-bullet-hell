import { directionTo } from '../CombatGeometry';
import type { Point } from '../CombatGeometry';
import type { ShotPattern } from './ShotPattern';

/** One shot straight at the target; none when the centers coincide. */
export class SingleShotPattern implements ShotPattern {
    directions(origin: Point, target: Point): readonly Point[] {
        const direction = directionTo(origin, target);
        return direction ? [direction] : [];
    }
}
