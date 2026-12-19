import { Node, Prefab } from 'cc';
import { EffectPool } from './EffectPool';

/**
 * Plays a one-shot effect at (x, y) in parent's local space, drawn above parent's other children, reusing a
 * finished effect of the same prefab in that parent when there is one. The effect returns to the pool when it has
 * played; destroying parent also removes it.
 */
export function spawnEffect(prefab: Prefab, parent: Node, x: number, y: number): Node {
    return effectPoolOf(parent).spawn(prefab, x, y);
}

/** Creates up to count idle effects of prefab in parent, so its first spawns there need not instantiate. */
export function prewarmEffect(prefab: Prefab, parent: Node, count: number): void {
    effectPoolOf(parent).prewarm(prefab, count);
}

function effectPoolOf(parent: Node): EffectPool {
    return parent.getComponent(EffectPool) ?? parent.addComponent(EffectPool);
}
