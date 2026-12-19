import { _decorator, Color, Component } from 'cc';
import { HealthController } from '../combat/HealthController';
import { FlashTimer } from './FlashTimer';
import { SpriteTint } from './SpriteTint';

const { ccclass, property, requireComponent } = _decorator;

/** Tints an actor's sprite briefly each time damage lowers its health. Hits absorbed by invulnerability show nothing. */
@ccclass('HitFlash')
@requireComponent([SpriteTint, HealthController])
export class HitFlash extends Component {
    @property({ tooltip: 'Tint shown after each damaging hit. Its alpha is ignored.' })
    color = new Color(255, 80, 80, 255);

    @property({ min: 0.01, tooltip: 'Seconds the tint lasts; another hit restarts it.' })
    durationSeconds = 0.12;

    private tint: SpriteTint | null = null;
    private timer: FlashTimer | null = null;

    onLoad(): void {
        this.tint = this.getComponent(SpriteTint);
        if (!this.tint) throw new Error('HitFlash requires SpriteTint.');
        this.timer = new FlashTimer(this.durationSeconds);
        this.node.on(HealthController.DAMAGED, this.onDamaged, this);
    }

    onDestroy(): void {
        this.node.off(HealthController.DAMAGED, this.onDamaged, this);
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
