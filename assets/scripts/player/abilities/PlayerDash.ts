import { _decorator, Enum, KeyCode } from 'cc';
import { InputService } from '../../../framework/services/input/InputService';
import { CombatBody } from '../../combat/CombatBody';
import type { Point } from '../../combat/CombatGeometry';
import { HealthController } from '../../combat/HealthController';
import { PlayerView } from '../PlayerView';
import { PlayerAbility } from './PlayerAbility';
import type { MovementIntent } from './PlayerAbility';
import { PlayerDashModel } from './PlayerDashModel';

const { ccclass, property, requireComponent } = _decorator;

/** Names this ability's invulnerability and intangibility, so other effects keep their own. */
const DASH_EFFECT_SOURCE = 'dash';

/**
 * A short, fast burst of movement. While dashing the player takes no damage and enemy bullets fly
 * through; enemies keep targeting it. Timing and direction rules live in PlayerDashModel.
 */
@ccclass('PlayerDash')
@requireComponent([HealthController, CombatBody, PlayerView])
export class PlayerDash extends PlayerAbility {
    @property({ type: Enum(KeyCode), tooltip: 'Key that starts a dash.' })
    key = KeyCode.SPACE;

    @property({ min: 1, tooltip: 'Dash speed in pixels per second. Distance is speed × duration.' })
    speedPixelsPerSecond = 960;

    @property({ min: 0.01, tooltip: 'Seconds a dash lasts; the player is invulnerable and intangible for this time.' })
    durationSeconds = 0.15;

    @property({ min: 0.01, tooltip: 'Seconds after a dash ends before the next one.' })
    cooldownSeconds = 1;

    private model: PlayerDashModel | null = null;
    private controls: InputService<'dash'> | null = null;
    private health: HealthController | null = null;
    private body: CombatBody | null = null;
    private view: PlayerView | null = null;

    /** 0 while dashing and as the cooldown starts, rising to 1 when a dash is ready. 1 before load. */
    get readiness(): number { return this.model?.readiness ?? 1; }

    onLoad(): void {
        this.health = this.getComponent(HealthController);
        this.body = this.getComponent(CombatBody);
        this.view = this.getComponent(PlayerView);
        if (!this.health || !this.body || !this.view) {
            throw new Error('PlayerDash requires HealthController, CombatBody and PlayerView.');
        }
        this.model = new PlayerDashModel(this.speedPixelsPerSecond, this.durationSeconds, this.cooldownSeconds);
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
    }

    step(intent: MovementIntent, deltaSeconds: number): Point | null {
        if (!this.model || !this.controls) return null;
        // Taken every frame so a press made during a dash or cooldown is dropped rather than fired later.
        const dashPressed = this.controls.takePress('dash');
        const offset = this.model.update({ ...intent, dashPressed }, deltaSeconds);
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
        this.view?.renderDash(active);
    }
}
