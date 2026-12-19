import { _decorator, Component } from 'cc';
import { EventService } from '../../framework/services/event/EventService';
import { HealthModel } from './HealthModel';
import type { DamageResult } from './HealthModel';

const { ccclass } = _decorator;

/** Shared damage entry point. The actor initializes HP and handles its own death effects. */
@ccclass('HealthController')
export class HealthController extends Component {
    /** Emitted by this component once, after lethal damage updates health. No arguments. */
    static readonly DIED = 'health-died';

    /** Emitted by this component with the DamageResult each time damage lowers health, before DIED on a lethal hit. */
    static readonly DAMAGED = 'health-damaged';

    /** Typed events local to this component. Subscriptions survive pooled reuse; unsubscribe on teardown. */
    readonly events = new EventService<{
        [HealthController.DAMAGED]: DamageResult;
        [HealthController.DIED]: void;
    }>();

    private model: HealthModel | null = null;

    /** Call once during actor setup, before querying health or applying damage. */
    initialize(maxHealth: number): void {
        if (this.model) throw new Error(`Health on "${this.node.name}" is already initialized.`);
        this.model = new HealthModel(maxHealth);
    }

    /**
     * Starts a new life at full maxHealth with no invulnerability, whether or not health was set up before. For an
     * actor reused from a pool; the dead stay dead within one life. Emits nothing.
     */
    reset(maxHealth: number): void {
        this.model = new HealthModel(maxHealth);
    }

    /** Whether actor setup has supplied health; safe to read while gameplay config is loading. */
    get isInitialized(): boolean { return this.model !== null; }

    get maxHealth(): number { return this.health.maxHealth; }
    get currentHealth(): number { return this.health.currentHealth; }
    get isDead(): boolean { return this.health.isDead; }
    get isInvulnerable(): boolean { return this.health.isInvulnerable; }

    /**
     * Turns one named source of invulnerability on or off; damage is ignored while any source is on.
     * The feature that turns its source on must turn it off on every exit path.
     */
    setInvulnerable(source: string, active: boolean): void { this.health.setInvulnerable(source, active); }

    /** Applies damage, emits DAMAGED when health drops and DIED once. Invalid damage throws without changing health. */
    takeDamage(amount: number): DamageResult {
        const result = this.health.takeDamage(amount);
        if (result.damageApplied > 0) this.events.emit(HealthController.DAMAGED, result);
        if (result.died) this.events.emit(HealthController.DIED, undefined);
        return result;
    }

    private get health(): HealthModel {
        if (!this.model) throw new Error(`Health on "${this.node.name}" must be initialized before use.`);
        return this.model;
    }

    onDestroy(): void {
        this.events.clear();
    }
}
