import type { Component, Node, Prefab } from 'cc';

/** Creates pooled nodes before play, so the first of each kind is not instantiated mid-fight. */
export interface SpawnPrewarmer {
    /** Fills the pool of a projectile prefab, and the pools of the effects that projectile plays. */
    projectile(prefab: Prefab): void;
    /** Fills parent's pool of a one-shot effect prefab. */
    effect(prefab: Prefab, parent: Node): void;
}

/**
 * A component that spawns pooled nodes: projectiles or one-shot effects. It may be called on a prefab's unloaded
 * root before any instance exists, so it only reads its own properties and parent and changes nothing.
 */
export interface PrewarmsSpawns {
    /** parent is the node this component's node is, or will be spawned, a child of. */
    prewarmSpawns(prewarmer: SpawnPrewarmer, parent: Node): void;
}

/** Has every component on node's root that spawns pooled nodes prewarm them. */
export function prewarmSpawnsOf(node: Node, prewarmer: SpawnPrewarmer, parent: Node): void {
    for (const component of node.components) {
        if (spawnsPooledNodes(component)) component.prewarmSpawns(prewarmer, parent);
    }
}

// Components implement the hook structurally: an interface leaves nothing to test at runtime but the method.
function spawnsPooledNodes(component: Component): component is Component & PrewarmsSpawns {
    return typeof (component as Partial<PrewarmsSpawns>).prewarmSpawns === 'function';
}
