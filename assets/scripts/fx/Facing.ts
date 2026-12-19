import type { Point } from '../combat/CombatGeometry';

const DEGREES_PER_RADIAN = 180 / Math.PI;
const FULL_TURN_DEGREES = 360;
const HALF_TURN_DEGREES = 180;

/** The angle a direction faces, in degrees counterclockwise from +x, matching Node.angle. Independent of Cocos. */
export function angleDegrees(direction: Point): number {
    return Math.atan2(direction.y, direction.x) * DEGREES_PER_RADIAN;
}

/**
 * Turns current toward target by at most maxStepDegrees, the shorter way round, without overshooting.
 * The result stays continuous with current (it may pass ±180), so an angle eased toward it never spins
 * the long way. A negative or non-finite step leaves current unchanged.
 */
export function turnTowardsDegrees(current: number, target: number, maxStepDegrees: number): number {
    if (!Number.isFinite(maxStepDegrees) || maxStepDegrees < 0) return current;
    const wrapped = ((target - current) % FULL_TURN_DEGREES + FULL_TURN_DEGREES) % FULL_TURN_DEGREES;
    const difference = wrapped > HALF_TURN_DEGREES ? wrapped - FULL_TURN_DEGREES : wrapped;
    return current + Math.max(-maxStepDegrees, Math.min(maxStepDegrees, difference));
}
