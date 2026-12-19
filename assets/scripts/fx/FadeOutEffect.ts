import { _decorator, Component, Node, UIOpacity } from 'cc';
import { EventService } from '../../framework/services/event/EventService';
import { easeOutQuad, FadeOutModel } from './FadeOutModel';

const { ccclass, property, requireComponent } = _decorator;

const MAX_OPACITY = 255;

/**
 * A one-shot effect: from the moment it is spawned it scales from startScale to endScale while fading
 * to transparent, then emits FINISHED so its pool can take it back; outside a pool it destroys its node.
 * UIOpacity fades the node's children with it, so an effect can layer several sprites. It keeps playing
 * after the match ends, so a final hit or death still shows. Each activation plays it again from the start.
 */
@ccclass('FadeOutEffect')
@requireComponent(UIOpacity)
export class FadeOutEffect extends Component {
    /** Emitted by this component, with the node, when the effect has faded out. */
    static readonly FINISHED = 'fade-out-finished';

    /** Typed events local to this component. Subscriptions survive pooled reuse; unsubscribe on teardown. */
    readonly events = new EventService<{
        [FadeOutEffect.FINISHED]: Node;
    }>();

    @property({ min: 0.01, tooltip: 'Seconds from spawn until the effect has faded out and removes itself.' })
    durationSeconds = 0.25;

    @property({ min: 0, tooltip: 'Uniform scale when spawned.' })
    startScale = 1;

    @property({ min: 0, tooltip: 'Uniform scale when fully faded; eases out from startScale.' })
    endScale = 1;

    @property({ range: [0, MAX_OPACITY, 1], slide: true, tooltip: 'Opacity (0–255) when spawned, fading linearly to 0.' })
    startOpacity = MAX_OPACITY;

    private model: FadeOutModel | null = null;
    private opacity: UIOpacity | null = null;

    onLoad(): void {
        this.opacity = this.getComponent(UIOpacity);
        if (!this.opacity) throw new Error('FadeOutEffect requires UIOpacity.');
        if (!Number.isInteger(this.startOpacity) || this.startOpacity < 0 || this.startOpacity > MAX_OPACITY) {
            throw new Error(`Effect start opacity must be an integer from 0 to ${MAX_OPACITY}; received ${this.startOpacity}.`);
        }
        if (![this.startScale, this.endScale].every(scale => Number.isFinite(scale) && scale >= 0)) {
            throw new Error(`Effect scales must be finite and nonnegative; received ${this.startScale} and ${this.endScale}.`);
        }
    }

    onEnable(): void {
        if (!this.opacity) return;
        this.model = new FadeOutModel(this.durationSeconds);
        this.render(this.model, this.opacity);
    }

    update(deltaSeconds: number): void {
        if (!this.model || !this.opacity) return;
        this.model.advance(deltaSeconds);
        this.render(this.model, this.opacity);
        if (!this.model.finished) return;
        this.model = null;
        this.events.emit(FadeOutEffect.FINISHED, this.node);
        // A pool deactivates the node it takes back; nothing took this one.
        if (this.node.active) this.node.destroy();
    }

    private render(model: FadeOutModel, opacity: UIOpacity): void {
        const scale = this.startScale + (this.endScale - this.startScale) * easeOutQuad(model.progress);
        this.node.setScale(scale, scale, 1);
        opacity.opacity = Math.round(this.startOpacity * (1 - model.progress));
    }

    onDestroy(): void {
        this.events.clear();
    }
}
