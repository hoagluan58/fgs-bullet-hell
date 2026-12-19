import { instantiate, Node, Prefab } from 'cc';

/**
 * Instantiates a one-shot effect at (x, y) in parent's local space, drawn above parent's other children.
 * The effect removes itself when it has played; destroying parent also removes it.
 */
export function spawnEffect(prefab: Prefab, parent: Node, x: number, y: number): Node {
    const effect = instantiate(prefab);
    effect.setPosition(x, y, 0);
    effect.parent = parent;
    return effect;
}
