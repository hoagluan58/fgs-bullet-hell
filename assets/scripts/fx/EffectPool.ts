import { _decorator, Component, Node, Prefab } from 'cc';
import { PoolService } from '../../framework/services/pool/PoolService';
import { FadeOutEffect } from './FadeOutEffect';

const { ccclass } = _decorator;

// Idle effects kept per prefab for reuse; a burst beyond this is destroyed as it finishes.
const MAX_IDLE_EFFECTS_PER_PREFAB = 32;

/**
 * Reuses the one-shot effects played in its node, one pool per prefab: an effect returns to its pool when its
 * FadeOutEffect finishes. spawnEffect adds this component to a parent the first time an effect plays there, so the
 * pools live and die with that parent. An effect without FadeOutEffect is never taken back until the parent goes.
 */
@ccclass('EffectPool')
export class EffectPool extends Component {
    private readonly pools = new Map<Prefab, PoolService>();

    /** Plays prefab at (x, y) in this node's local space, drawn above this node's other children. */
    spawn(prefab: Prefab, x: number, y: number): Node {
        return this.poolFor(prefab).spawn(this.node, effect => effect.setPosition(x, y, 0));
    }

    /** Creates up to count idle effects of prefab here, ahead of their first spawn. */
    prewarm(prefab: Prefab, count: number): void {
        this.poolFor(prefab).prewarm(count);
    }

    onDestroy(): void {
        for (const pool of this.pools.values()) pool.dispose();
        this.pools.clear();
    }

    private poolFor(prefab: Prefab): PoolService {
        let pool = this.pools.get(prefab);
        if (!pool) {
            pool = new PoolService(prefab, {
                maxIdle: MAX_IDLE_EFFECTS_PER_PREFAB,
                setup: effect => {
                    // One finish per activation; destruction also clears the effect's subscriptions.
                    effect.getComponent(FadeOutEffect)?.events.once(FadeOutEffect.FINISHED, node => this.onEffectFinished(node));
                },
            });
            this.pools.set(prefab, pool);
        }
        return pool;
    }

    private onEffectFinished(effect: Node): void {
        for (const pool of this.pools.values()) if (pool.recycle(effect)) return;
    }
}
