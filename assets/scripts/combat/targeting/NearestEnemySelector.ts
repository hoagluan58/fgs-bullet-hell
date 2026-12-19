import type { Circle, Point } from '../CombatGeometry';
import type { TargetSelector } from './TargetSelector';

/** Nearest center within range, inclusive. The earlier candidate wins equal distances. */
export class NearestEnemySelector implements TargetSelector {
    select<T extends Circle>(origin: Point, rangePixels: number, candidates: readonly T[]): T | null {
        const rangeSquared = rangePixels * rangePixels;
        let nearest: T | null = null;
        let nearestDistanceSquared = Infinity;
        for (const candidate of candidates) {
            const dx = candidate.position.x - origin.x;
            const dy = candidate.position.y - origin.y;
            const distanceSquared = dx * dx + dy * dy;
            if (distanceSquared <= rangeSquared && distanceSquared < nearestDistanceSquared) {
                nearest = candidate;
                nearestDistanceSquared = distanceSquared;
            }
        }
        return nearest;
    }
}
