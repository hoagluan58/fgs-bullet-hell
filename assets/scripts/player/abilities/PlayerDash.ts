import { _decorator, Enum, KeyCode } from 'cc';
import { EventService } from '../../../framework/services/event/EventService';
import { InputService } from '../../../framework/services/input/InputService';
import { CombatBody } from '../../combat/CombatBody';
import type { Point } from '../../combat/CombatGeometry';
import { HealthController } from '../../combat/HealthController';
import { alreadyConfigured, notConfigured } from '../../config/GameplayConfig';
import type { DashConfig } from '../../config/GameplayConfig';
import { PlayerAbility } from './PlayerAbility';
import type { MovementIntent } from './PlayerAbility';
import { PlayerDashModel } from './PlayerDashModel';

const { ccclass, property, requireComponent } = _decorator;

/** Names this ability's invulnerability and intangibility, so other effects keep their own. */
const DASH_EFFECT_SOURCE = 'dash';

/**
 * A short, fast burst of movement. While dashing the player takes no damage and enemy bullets fly
 * through; enemies keep targeting it. Timing and direction rules live in PlayerDashModel. It knows nothing
 * of how a dash looks: visuals listen for STARTED and ENDED through this component.
 */
@ccclass('PlayerDash')
@requireComponent([HealthController, CombatBody])
export class PlayerDash extends PlayerAbility {
    /** Emitted by this component when a dash starts. No arguments. */
    static readonly STARTED = 'dash-started';

    /** Emitted by this component when a dash ends or is cancelled, always after STARTED. No arguments. */
    static readonly ENDED = 'dash-ended';

    /** Typed events local to this component. Subscriptions survive pooled reuse; unsubscribe on teardown. */
    readonly events = new EventService<{
        [PlayerDash.STARTED]: void;
        [PlayerDash.ENDED]: void;
    }>();

    @property({ type: Enum(KeyCode), tooltip: 'Key that starts a dash.' })
    key = KeyCode.SPACE;

    private config: DashConfig | null = null;
    private model: PlayerDashModel | null = null;
    private controls: InputService<'dash'> | null = null;
    private health: HealthController | null = null;
    private body: CombatBody | null = null;
    private effectsActive = false;

    /** 0 while dashing and as the cooldown starts, rising to 1 when a dash is ready. 1 before load. */
    get readiness(): number { return this.model?.readiness ?? 1; }

    /** Called once by GameplayConfigSource, before this component loads. The key stays an Inspector property. */
    configure(config: DashConfig): void {
        if (this.config) throw alreadyConfigured('PlayerDash', this.node.name);
        this.config = config;
    }

    onLoad(): void {
        if (!this.config) throw notConfigured('PlayerDash', this.node.name);
        this.health = this.getComponent(HealthController);
        this.body = this.getComponent(CombatBody);
        if (!this.health || !this.body) throw new Error('PlayerDash requires HealthController and CombatBody.');
        const { speedPixelsPerSecond, durationSeconds, cooldownSeconds } = this.config;
        this.model = new PlayerDashModel(speedPixelsPerSecond, durationSeconds, cooldownSeconds);
        // Built here because the key comes from the Inspector, which is applied after construction.
        this.controls = new InputService({ dash: [this.key] });
    }

    onEnable(): void { this.controls?.start(); }

    onDisable(): void {
        this.controls?.stop();
        this.cancel();
    }

    onDestroy(): void {
        this.controls?.stop();
        this.cancel();
        this.events.clear();
    }

    /**
     * Presses dash once from an on-screen control, as the key does: the next step dashes if it can, and otherwise
     * drops the press. Ignored while disabled.
     */
    pressDash(): void {
        // Released at once: a dash reads only the press, and a held control would block the next one.
        this.controls?.press('dash');
        this.controls?.release('dash');
    }

    step(intent: MovementIntent, deltaSeconds: number): Point | null {
        if (!this.model || !this.controls) return null;
        // Taken every frame so a press made during a dash or cooldown is dropped rather than fired later.
        const dashPressed = this.controls.takePress('dash');
        const wasDashing = this.model.isDashing;
        const offset = this.model.update({ ...intent, dashPressed }, deltaSeconds);
        // A long frame can consume the entire accepted dash. Feedback must still see its start and end.
        if (offset && !wasDashing) this.applyEffects(true);
        this.applyEffects(this.model.isDashing);
        return offset;
    }

    cancel(): void {
        if (!this.model) return;
        const wasDashing = this.model.isDashing;
        this.model.reset();
        this.controls?.clear();
        // Effects are on only while dashing, so there is nothing to undo otherwise.
        if (wasDashing) this.applyEffects(false);
    }

    private applyEffects(active: boolean): void {
        this.health?.setInvulnerable(DASH_EFFECT_SOURCE, active);
        this.body?.setIntangible(DASH_EFFECT_SOURCE, active);
        if (active === this.effectsActive) return;
        this.effectsActive = active;
        this.events.emit(active ? PlayerDash.STARTED : PlayerDash.ENDED, undefined);
    }
}
