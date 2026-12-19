import { _decorator, Component } from 'cc';
import { HealthModel } from './HealthModel';
import type { DamageResult } from './HealthModel';

const { ccclass } = _decorator;

/** Shared damage entry point. The actor initializes HP and handles its own death effects. */
@ccclass('HealthController')
export class HealthController extends Component {
    /** Emitted on this node once, after lethal damage updates health. No arguments. */
    static readonly DIED = 'health-died';

    private model: HealthModel | null = null;

    /** Call once during actor setup, before querying health or applying damage. */
    initialize(maxHealth: number): void {
        if (this.model) throw new Error(`Health on "${this.node.name}" is already initialized.`);
        this.model = new HealthModel(maxHealth);
    }

    get maxHealth(): number { return this.health.maxHealth; }
    get currentHealth(): number { return this.health.currentHealth; }
    get isDead(): boolean { return this.health.isDead; }

    /** Applies damage and emits DIED once. Invalid damage throws without changing health. */
    takeDamage(amount: number): DamageResult {
        const result = this.health.takeDamage(amount);
        if (result.died) this.node.emit(HealthController.DIED);
        return result;
    }

    private get health(): HealthModel {
        if (!this.model) throw new Error(`Health on "${this.node.name}" must be initialized before use.`);
        return this.model;
    }
}
