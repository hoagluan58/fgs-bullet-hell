import { _decorator, Component, Node } from 'cc';
import { HealthController } from '../combat/HealthController';
import { PopScaleModel } from './PopScaleModel';

const { ccclass, property, requireComponent } = _decorator;

/**
 * The only writer of its target's scale: the target pops in when the actor appears and swells briefly on each
 * damaging hit. Sits beside HealthController and scales an art child, so the actor's root and hit radius stay
 * unscaled. Purely visual: the actor is live from its first frame.
 */
@ccclass('PopScale')
@requireComponent(HealthController)
export class PopScale extends Component {
    private unsubscribeDamaged: (() => void) | null = null;

    @property({ type: Node, tooltip: 'Art child to scale. Never the actor root, which must stay unscaled.' })
    target: Node | null = null;

    @property({ min: 0.01, tooltip: 'Seconds to grow from nothing to full size, overshooting slightly.' })
    popSeconds = 0.2;

    @property({ min: 0.01, tooltip: 'Seconds a hit swell takes to ease back to full size.' })
    punchSeconds = 0.12;

    @property({ min: 1, tooltip: 'Scale the target jumps to on each damaging hit.' })
    punchScale = 1.25;

    private model: PopScaleModel | null = null;

    onLoad(): void {
        if (!this.target) throw new Error(`PopScale on "${this.node.name}" requires its target child.`);
        this.unsubscribeDamaged = this.getComponent(HealthController)?.events.on(HealthController.DAMAGED, () => this.onDamaged()) ?? null;
    }

    // Pops in again each time the actor appears, including when a pooled actor is reused.
    onEnable(): void {
        this.model = new PopScaleModel(this.popSeconds, this.punchSeconds, this.punchScale);
        this.render();
    }

    onDestroy(): void {
        this.unsubscribeDamaged?.();
    }

    // Keeps running after the match ends, so a swell from the final hit still settles.
    update(deltaSeconds: number): void {
        if (!this.model || this.model.settled) return;
        this.model.advance(deltaSeconds);
        this.render();
    }

    private onDamaged(): void {
        this.model?.hit();
        this.render();
    }

    private render(): void {
        if (!this.model || !this.target) return;
        const scale = this.model.scale;
        this.target.setScale(scale, scale, 1);
    }
}
