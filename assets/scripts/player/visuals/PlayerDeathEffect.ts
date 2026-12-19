import { _decorator, Component, Prefab } from 'cc';
import { HealthController } from '../../combat/HealthController';
import { spawnEffect } from '../../fx/spawnEffect';

const { ccclass, property, requireComponent } = _decorator;

/**
 * Plays a one-shot effect where the player dies, in the player's parent (the floor), so it outlives the hidden
 * player. Player-only: an enemy's parent is the spawner's container, whose children count as enemies.
 */
@ccclass('PlayerDeathEffect')
@requireComponent(HealthController)
export class PlayerDeathEffect extends Component {
    @property({ type: Prefab, tooltip: 'One-shot effect spawned where the player dies.' })
    effect: Prefab | null = null;

    onLoad(): void {
        if (!this.effect) throw new Error('PlayerDeathEffect requires its effect prefab.');
        this.node.on(HealthController.DIED, this.onDied, this);
    }

    onDestroy(): void {
        this.node.off(HealthController.DIED, this.onDied, this);
    }

    private onDied(): void {
        const parent = this.node.parent;
        if (this.effect && parent) spawnEffect(this.effect, parent, this.node.position.x, this.node.position.y);
    }
}
