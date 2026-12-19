import type { ShotSound } from '../audio/ShotSound';
import type { Prefab } from 'cc';
import type { ProjectileConfig } from '../config/GameplayConfig';
import type { Bounds, Circle, Point } from './CombatGeometry';

export interface DamageTarget { takeDamage(amount: number): void; }
export interface CombatTarget extends Circle { readonly health: DamageTarget; }

/** Every context reports whether combat has stopped for good, as when the match ends. While halted, holders do nothing. */
export interface CombatState {
    readonly halted: boolean;
}

/** All positions and dimensions use the floor's local pixel space. */
export interface CombatContext extends CombatState {
    readonly bounds: Bounds;
    getTarget(): CombatTarget | null;
    /** Launches one prefab instance with the given values from position along direction; it can hit only the player. */
    fireProjectile(prefab: Prefab, projectile: ProjectileConfig, position: Point, direction: Point, shotSound?: ShotSound): void;
}

/** Supplied to the player's attacks: living enemies, and projectiles that can hit only enemies. Floor-local pixels. */
export interface PlayerCombatContext extends CombatState {
    getTargets(): readonly CombatTarget[];
    /** Launches one prefab instance with the given values from position along direction; it can hit only enemies. */
    fireProjectile(prefab: Prefab, projectile: ProjectileConfig, position: Point, direction: Point, shotSound?: ShotSound): void;
}

/** A projectile's arena and the living opponents it may hit. Allegiance is decided by whoever supplies the targets. */
export interface ProjectileContext extends CombatState {
    readonly bounds: Bounds;
    getTargets(): readonly CombatTarget[];
}
