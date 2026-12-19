import { _decorator, Component } from 'cc';
import type { Point } from '../../combat/CombatGeometry';
import type { MovementAxis } from '../PlayerModel';

const { ccclass } = _decorator;

/** The movement keys held this frame; abilities that need a direction read it from here. */
export interface MovementIntent {
    readonly horizontal: MovementAxis;
    readonly vertical: MovementAxis;
}

/**
 * Base for components that add an ability to the player root, such as a dash. Add one by subclassing,
 * attaching it to Player.prefab and giving it its own Inspector settings and key; PlayerController
 * finds every ability on its node, so it needs no change.
 *
 * PlayerController calls step() once per frame while the player is alive, in component order, before
 * damage is applied in lateUpdate. Abilities never write the node position: PlayerController stays its
 * only writer and applies a returned offset in place of walking.
 */
@ccclass('PlayerAbility')
export abstract class PlayerAbility extends Component {
    /**
     * Advances one frame. Returns an offset in floor-local pixels that replaces walking this frame, or
     * null to let the player walk. When several abilities return an offset, the first in component order wins.
     */
    abstract step(intent: MovementIntent, deltaSeconds: number): Point | null;

    /**
     * Ends the ability at once and undoes every effect it applied (invulnerability, visuals, pending input).
     * Called when the player or its controller is disabled or destroyed; must be safe to call repeatedly.
     */
    abstract cancel(): void;
}
