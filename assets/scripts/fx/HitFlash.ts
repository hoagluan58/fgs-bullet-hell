import { _decorator, Color, Component } from 'cc';
import { HealthController } from '../combat/HealthController';
import { FlashTimer } from './FlashTimer';
import { SpriteTint } from './SpriteTint';

const { ccclass, property, requireComponent } = _decorator;

/**
 * Tints an actor's sprite briefly each time damage lowers its health. Hits absorbed by invulnerability show nothing.
 * Sits beside HealthController; the sprite may be on a child, as on enemies whose art turns while the root stays still.
 */
@ccclass('HitFlash')
@requireComponent(HealthController)
export class HitFlash extends Component {
    private unsubscribeDamaged: (() => void) | null = null;

    @property({ type: SpriteTint, tooltip: 'Sprite tint to flash, such as one on the art child. Leave empty to use the SpriteTint on this node.' })
    tint: SpriteTint | null = null;

    @property({ tooltip: 'Tint shown after each damaging hit. Its alpha is ignored.' })
    color = new Color(255, 80, 80, 255);

    @property({ min: 0.01, tooltip: 'Seconds the tint lasts; another hit restarts it.' })
    durationSeconds = 0.12;

    private timer: FlashTimer | null = null;

    onLoad(): void {
        this.tint ??= this.getComponent(SpriteTint);
        if (!this.tint) throw new Error(`HitFlash on "${this.node.name}" requires a SpriteTint, set as its tint or on its own node.`);
        this.unsubscribeDamaged = this.getComponent(HealthController)?.events.on(HealthController.DAMAGED, () => this.onDamaged()) ?? null;
    }

    // A pooled actor's lethal hit leaves the flash on; its next life starts untinted.
    onEnable(): void {
        this.timer = new FlashTimer(this.durationSeconds);
        this.tint?.setFlash(null);
    }

    onDestroy(): void {
        this.unsubscribeDamaged?.();
    }

    // Keeps running after the match ends, so a flash from the final hit still clears.
    update(deltaSeconds: number): void {
        if (!this.timer?.isOn) return;
        this.timer.update(deltaSeconds);
        if (!this.timer.isOn) this.tint?.setFlash(null);
    }

    private onDamaged(): void {
        this.timer?.trigger();
        this.tint?.setFlash(this.color);
    }
}
