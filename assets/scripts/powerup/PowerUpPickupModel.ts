import { circlesOverlap } from '../combat/CombatGeometry';
import type { Circle } from '../combat/CombatGeometry';

export type PickupState = 'waiting' | 'collected' | 'expired';

// Frames that add up to the lifetime leave float roundoff, which must not keep a pickup an extra frame.
const LIFETIME_ROUNDOFF_SECONDS = 1e-9;

/** One pickup's life on the floor, without Cocos: the player takes it by touching it, or it expires untouched. */
export class PowerUpPickupModel {
    private readonly lifetimeSeconds: number;
    private ageSeconds = 0;
    private state: PickupState = 'waiting';

    constructor(lifetimeSeconds: number) {
        if (!Number.isFinite(lifetimeSeconds) || lifetimeSeconds <= 0) {
            throw new Error(`Power-up lifetime must be positive and finite; received ${lifetimeSeconds}.`);
        }
        this.lifetimeSeconds = lifetimeSeconds;
    }

    /**
     * Advances one frame. Touching, tangency included, collects it; a touch on the frame it would expire still
     * counts. player is null when there is no living player. Once collected or expired the state stays.
     */
    update(deltaSeconds: number, pickup: Circle, player: Circle | null): PickupState {
        if (this.state !== 'waiting') return this.state;
        if (player && circlesOverlap(pickup.position, pickup.radius, player.position, player.radius)) {
            this.state = 'collected';
            return this.state;
        }
        if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) this.ageSeconds += deltaSeconds;
        if (this.ageSeconds >= this.lifetimeSeconds - LIFETIME_ROUNDOFF_SECONDS) this.state = 'expired';
        return this.state;
    }
}
