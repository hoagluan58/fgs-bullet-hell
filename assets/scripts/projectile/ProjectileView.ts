import { _decorator, Component, Node, Prefab } from 'cc';
import type { Point } from '../combat/CombatGeometry';
import type { PrewarmsSpawns, SpawnPrewarmer } from '../combat/SpawnPrewarm';
import { spawnEffect } from '../fx/spawnEffect';
import { ProjectileController } from './ProjectileController';
import type { ProjectileFinish } from './ProjectileController';

const { ccclass, property, requireComponent } = _decorator;

const DEGREES_PER_RADIAN = 180 / Math.PI;
/** Projectile art is drawn pointing up (+y), a quarter turn from the zero angle (+x). */
const ART_FACING_DEGREES = 90;

/**
 * The projectile's look, on its root beside ProjectileController, which it only reads and listens to. It turns
 * the art child to the launch direction and plays one-shot effects where the projectile is fired and where it
 * stops. Effects go in the projectile's container, so they share its floor-local coordinates and scene cleanup.
 */
@ccclass('ProjectileView')
@requireComponent(ProjectileController)
export class ProjectileView extends Component implements PrewarmsSpawns {
    private unsubscribeFinished: (() => void) | null = null;

    @property({ type: Node, tooltip: 'Child holding the sprites, turned to face the launch direction. Keeps the root, and so the hit radius, unrotated.' })
    art: Node | null = null;

    @property({ type: Prefab, tooltip: 'Optional one-shot effect spawned where the projectile is fired.' })
    launchEffect: Prefab | null = null;

    @property({ type: Prefab, tooltip: 'Optional one-shot effect spawned where the projectile stops: on a hit, at a wall or when its lifetime ends.' })
    impactEffect: Prefab | null = null;

    onLoad(): void {
        if (!this.art) throw new Error(`ProjectileView on "${this.node.name}" requires its art child.`);
        this.unsubscribeFinished = this.getComponent(ProjectileController)?.events.on(ProjectileController.FINISHED, payload => this.onFinished(payload)) ?? null;
    }

    onDestroy(): void {
        this.unsubscribeFinished?.();
    }

    /** Both effects play in the projectile's container, its parent. */
    prewarmSpawns(prewarmer: SpawnPrewarmer, container: Node): void {
        for (const effect of [this.launchEffect, this.impactEffect]) if (effect) prewarmer.effect(effect, container);
    }

    // Runs on each launch of a reused projectile: the spawner has initialized and parented it before activating it,
    // before its first flight step.
    onEnable(): void {
        const direction = this.getComponent(ProjectileController)?.direction;
        if (!direction) return;
        if (this.art) this.art.angle = Math.atan2(direction.y, direction.x) * DEGREES_PER_RADIAN - ART_FACING_DEGREES;
        this.spawnInContainer(this.launchEffect, this.node.position);
    }

    private onFinished(finish: ProjectileFinish): void {
        this.spawnInContainer(this.impactEffect, finish.position);
    }

    private spawnInContainer(effect: Prefab | null, position: Readonly<Point>): void {
        const container = this.node.parent;
        if (effect && container) spawnEffect(effect, container, position.x, position.y);
    }
}
