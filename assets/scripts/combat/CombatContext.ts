import type { Bounds, Circle, Point } from './CombatGeometry';

export interface DamageTarget { takeDamage(amount: number): void; }
export interface CombatTarget extends Circle { readonly health: DamageTarget; }

/** All positions and dimensions use the floor's local pixel space. */
export interface CombatContext {
    readonly bounds: Bounds;
    getTarget(): CombatTarget | null;
    fireProjectile(position: Point, direction: Point): void;
}
