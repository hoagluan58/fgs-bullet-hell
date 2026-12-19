import { _decorator, Component, Node, Prefab } from 'cc';
import { HealthController } from '../../combat/HealthController';
import type { DamageResult } from '../../combat/HealthModel';
import type { PrewarmsSpawns, SpawnPrewarmer } from '../../combat/SpawnPrewarm';
import { spawnEffect } from '../../fx/spawnEffect';

const { ccclass, property, requireComponent } = _decorator;

/**
 * Plays one-shot effects where an enemy arrives and where it dies. They go in the floor, the parent of the
 * spawner's container, because every child of that container counts toward the enemy limit. The container sits
 * unscaled at the floor origin, so the enemy's position is already in floor space.
 */
@ccclass('EnemyEffects')
@requireComponent(HealthController)
export class EnemyEffects extends Component implements PrewarmsSpawns {
    private unsubscribeDamaged: (() => void) | null = null;

    @property({ type: Prefab, tooltip: 'Optional one-shot effect spawned where the enemy appears.' })
    arrivalEffect: Prefab | null = null;

    @property({ type: Prefab, tooltip: 'One-shot effect spawned where the enemy dies.' })
    deathEffect: Prefab | null = null;

    onLoad(): void {
        if (!this.deathEffect) throw new Error(`EnemyEffects on "${this.node.name}" requires its death effect prefab.`);
        this.unsubscribeDamaged = this.getComponent(HealthController)?.events.on(HealthController.DAMAGED, payload => this.onDamaged(payload)) ?? null;
    }

    onDestroy(): void {
        this.unsubscribeDamaged?.();
    }

    /** Both effects play in the floor, the parent of the spawner's container. */
    prewarmSpawns(prewarmer: SpawnPrewarmer, container: Node): void {
        const floor = container.parent;
        if (!floor) return;
        for (const effect of [this.arrivalEffect, this.deathEffect]) if (effect) prewarmer.effect(effect, floor);
    }

    // On every appearance, including a pooled enemy's reuse. The spawner places and parents the enemy before
    // activating it, so its position is final here.
    onEnable(): void {
        this.spawnInFloor(this.arrivalEffect);
    }

    // DAMAGED comes before DIED, while the enemy is still in its container; EnemyController detaches it on DIED.
    private onDamaged(result: DamageResult): void {
        if (result.died) this.spawnInFloor(this.deathEffect);
    }

    private spawnInFloor(effect: Prefab | null): void {
        const floor: Node | null = this.node.parent?.parent ?? null;
        if (effect && floor) spawnEffect(effect, floor, this.node.position.x, this.node.position.y);
    }
}
