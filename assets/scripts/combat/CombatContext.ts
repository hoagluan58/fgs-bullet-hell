import type { Bounds, Circle, Point } from './CombatGeometry';

export interface DamageTarget { takeDamage(amount: number): void; }
export interface CombatTarget extends Circle { readonly health: DamageTarget; }

/** All positions and dimensions use the floor's local pixel space. */
export interface CombatContext {
    readonly bounds: Bounds;
    getTarget(): CombatTarget | null;
    fireProjectile(position: Point, direction: Point): void;
}

/** Supplied to the player's attacks: living enemies, and projectiles that can hit only enemies. Floor-local pixels. */
export interface PlayerCombatContext {
    getTargets(): readonly CombatTarget[];
    fireProjectile(position: Point, direction: Point): void;
}

/** A projectile's arena and the living opponents it may hit. Allegiance is decided by whoever supplies the targets. */
export interface ProjectileContext {
    readonly bounds: Bounds;
    getTargets(): readonly CombatTarget[];
}
