import type { CombatState } from '../combat/CombatContext';
import type { Circle } from '../combat/CombatGeometry';

/** What power-up pickups may see and do. Positions are floor-local pixels. */
export interface PickupContext extends CombatState {
    /** The living player's body, or null when there is none. */
    getPlayer(): Circle | null;
    /** Gives the player the power-up. */
    collect(): void;
}
