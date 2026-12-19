import { directionTo } from '../CombatGeometry';
import type { Point } from '../CombatGeometry';
import type { ShotPattern } from './ShotPattern';

const RADIANS_PER_DEGREE = Math.PI / 180;
const MAX_SPACING_DEGREES = 180;

interface Rotation { readonly cos: number; readonly sin: number; }

/**
 * A fan of shots spaced evenly around the aim, ordered counterclockwise; with an odd count the middle shot is
 * aimed exactly. None when the centers coincide.
 */
export class SpreadShotPattern implements ShotPattern {
    private readonly rotations: readonly Rotation[];

    constructor(shotCount: number, spacingDegrees: number) {
        if (!Number.isSafeInteger(shotCount) || shotCount < 1) {
            throw new Error(`Spread shot count must be a whole number of at least 1; received ${shotCount}.`);
        }
        if (!Number.isFinite(spacingDegrees) || spacingDegrees < 0 || spacingDegrees > MAX_SPACING_DEGREES) {
            throw new Error(`Spread spacing must be from 0 to ${MAX_SPACING_DEGREES} degrees; received ${spacingDegrees}.`);
        }
        this.rotations = Array.from({ length: shotCount }, (_, index) => {
            const radians = (index - (shotCount - 1) / 2) * spacingDegrees * RADIANS_PER_DEGREE;
            return { cos: Math.cos(radians), sin: Math.sin(radians) };
        });
    }

    directions(origin: Point, target: Point): readonly Point[] {
        const aim = directionTo(origin, target);
        if (!aim) return [];
        return this.rotations.map(({ cos, sin }) => ({ x: aim.x * cos - aim.y * sin, y: aim.x * sin + aim.y * cos }));
    }
}
