import { _decorator, Component, KeyCode, UITransform } from 'cc';
import { InputService } from '../../framework/services/input/InputService';
import type { Point } from '../combat/CombatGeometry';
import { HealthController } from '../combat/HealthController';
import { alreadyConfigured, notConfigured } from '../config/GameplayConfig';
import type { PlayerConfig } from '../config/GameplayConfig';
import { PlayerAbility } from './abilities/PlayerAbility';
import type { MovementIntent } from './abilities/PlayerAbility';
import { PlayerModel } from './PlayerModel';
import type { MovementAxis } from './PlayerModel';
import { PlayerView } from './PlayerView';

const { ccclass, requireComponent } = _decorator;
type MovementAction = 'left' | 'right' | 'up' | 'down';

// Cocos 3.7.4 declares getComponents' "abstracted" constructor type without `abstract`, so the abstract
// base needs this cast. It is safe: the lookup matches components with instanceof, finding every subclass.
// Keeping the base abstract makes the compiler require step() and cancel() in every new ability.
const ANY_PLAYER_ABILITY = PlayerAbility as unknown as new () => PlayerAbility;

@ccclass('PlayerController')
@requireComponent([PlayerView, UITransform, HealthController])
export class PlayerController extends Component {
    private unsubscribeDied: (() => void) | null = null;

    private readonly controls = new InputService<MovementAction>({
        left: [KeyCode.KEY_A], right: [KeyCode.KEY_D],
        up: [KeyCode.KEY_W], down: [KeyCode.KEY_S],
    });
    private config: PlayerConfig | null = null;
    private model: PlayerModel | null = null;
    private view: PlayerView | null = null;
    private health: HealthController | null = null;
    private abilities: readonly PlayerAbility[] = [];

    /** Called once by GameplayConfigSource, before this component loads. Uses the movement speed and maximum health. */
    configure(config: PlayerConfig): void {
        if (this.config) throw alreadyConfigured('PlayerController', this.node.name);
        this.config = config;
    }

    onLoad(): void {
        if (!this.config) throw notConfigured('PlayerController', this.node.name);
        const { speedPixelsPerSecond, maxHealth } = this.config;
        // The floor owns the coordinate space and dimensions used for movement bounds.
        const floor = this.node.parent?.getComponent(UITransform);
        const body = this.getComponent(UITransform);
        this.view = this.getComponent(PlayerView);
        this.health = this.getComponent(HealthController);
        if (!floor || !body || !this.view || !this.health) {
            throw new Error('Player requires PlayerView, UITransform, HealthController and a floor parent with UITransform.');
        }
        if (!Number.isFinite(speedPixelsPerSecond) || speedPixelsPerSecond < 0
            || body.width > floor.width || body.height > floor.height) {
            throw new Error('Player requires a finite nonnegative speed and dimensions that fit the floor.');
        }
        this.model = new PlayerModel(this.node.position.x, this.node.position.y,
            speedPixelsPerSecond, {
                left: -floor.width * floor.anchorX + body.width * body.anchorX,
                right: floor.width * (1 - floor.anchorX) - body.width * (1 - body.anchorX),
                bottom: -floor.height * floor.anchorY + body.height * body.anchorY,
                top: floor.height * (1 - floor.anchorY) - body.height * (1 - body.anchorY),
            });
        this.view.render(this.model.x, this.model.y);
        this.health.initialize(maxHealth);
        this.abilities = this.node.getComponents(ANY_PLAYER_ABILITY);
        this.unsubscribeDied = this.health.events.on(HealthController.DIED, () => this.onDied());
    }

    onEnable(): void {
        if (this.health?.isDead) {
            this.node.active = false;
            return;
        }
        this.controls.start();
    }

    // Disabling only this controller, for example at game over, must also end abilities it no longer steps.
    onDisable(): void {
        this.controls.stop();
        this.cancelAbilities();
    }

    onDestroy(): void {
        this.controls.stop();
        this.cancelAbilities();
        this.unsubscribeDied?.();
    }

    /**
     * Holds a walking direction from an on-screen control until the next call; steer(0, 0) lets go. Held keys still
     * count, so a key and the control pointing opposite ways cancel out, as opposite keys do. Ignored while disabled.
     */
    steer(horizontal: MovementAxis, vertical: MovementAxis): void {
        this.holdControl('left', horizontal < 0);
        this.holdControl('right', horizontal > 0);
        this.holdControl('down', vertical < 0);
        this.holdControl('up', vertical > 0);
    }

    // Runs before contact damage and projectiles apply damage in lateUpdate, so an ability started this frame protects this frame.
    update(deltaSeconds: number): void {
        if (!this.model || !this.view || this.health?.isDead) return;
        const intent: MovementIntent = {
            horizontal: this.controls.axis('left', 'right'),
            vertical: this.controls.axis('down', 'up'),
        };
        const abilityOffset = this.stepAbilities(intent, deltaSeconds);
        if (abilityOffset) this.model.translate(abilityOffset.x, abilityOffset.y);
        else this.model.move(intent.horizontal, intent.vertical, deltaSeconds);
        this.view.render(this.model.x, this.model.y);
    }

    /** Steps every enabled ability; the first offset in component order replaces walking. */
    private stepAbilities(intent: MovementIntent, deltaSeconds: number): Point | null {
        let offset: Point | null = null;
        for (const ability of this.abilities) {
            if (!ability.enabledInHierarchy) continue;
            const abilityOffset = ability.step(intent, deltaSeconds);
            if (!offset) offset = abilityOffset;
        }
        return offset;
    }

    private holdControl(action: MovementAction, held: boolean): void {
        if (held) this.controls.press(action);
        else this.controls.release(action);
    }

    private cancelAbilities(): void {
        for (const ability of this.abilities) ability.cancel();
    }

    private onDied(): void {
        this.node.active = false;
    }
}
