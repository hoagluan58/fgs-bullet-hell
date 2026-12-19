import { _decorator, Component } from 'cc';
import { CombatBody } from '../combat/CombatBody';
import type { PickupContext } from './PickupContext';
import { PowerUpPickupModel } from './PowerUpPickupModel';

const { ccclass, requireComponent } = _decorator;

/**
 * A power-up lying on the floor. The node is pooled: each life starts with initialize before activation and ends
 * when the player takes it or it expires, when it releases itself back to its spawner.
 */
@ccclass('PowerUpPickup')
@requireComponent(CombatBody)
export class PowerUpPickup extends Component {
    private body: CombatBody | null = null;
    private context: PickupContext | null = null;
    private model: PowerUpPickupModel | null = null;
    private release: (() => void) | null = null;

    /** Supply this life's context, lifetime and how to release the pickup, before activation. */
    initialize(context: PickupContext, lifetimeSeconds: number, release: () => void): void {
        if (this.context) throw new Error(`Power-up "${this.node.name}" is already initialized.`);
        this.context = context;
        this.model = new PowerUpPickupModel(lifetimeSeconds);
        this.release = release;
    }

    onLoad(): void {
        this.body = this.getComponent(CombatBody);
        if (!this.body) throw new Error('PowerUpPickup requires CombatBody.');
    }

    // The life is over, so the next spawn must initialize it again.
    onDisable(): void {
        this.context = null;
        this.model = null;
        this.release = null;
    }

    // Runs after movement updates, so it tests the player where it is this frame.
    lateUpdate(deltaSeconds: number): void {
        const { body, context, model, release } = this;
        if (!body || !context || !model || !release || context.halted) return;
        // The pickup is a child of a container at the floor's origin, so its local position is floor-local.
        const pickup = { position: { x: this.node.position.x, y: this.node.position.y }, radius: body.radiusPixels };
        const state = model.update(deltaSeconds, pickup, context.getPlayer());
        if (state === 'waiting') return;
        if (state === 'collected') context.collect();
        release();
    }
}
