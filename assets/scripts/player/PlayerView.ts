import { _decorator, Color, Component, Sprite } from 'cc';

const { ccclass, property, requireComponent } = _decorator;

const MAX_OPACITY = 255;

/** Displays model coordinates and ability feedback; gameplay state belongs to the models. */
@ccclass('PlayerView')
@requireComponent(Sprite)
export class PlayerView extends Component {
    @property({ range: [0, MAX_OPACITY, 1], slide: true, tooltip: 'Sprite alpha (0–255) while dashing, showing the invulnerable window.' })
    dashOpacity = 128;

    private sprite: Sprite | null = null;
    private restingOpacity = MAX_OPACITY;
    private showingDash = false;

    onLoad(): void {
        this.sprite = this.getComponent(Sprite);
        if (!this.sprite) throw new Error('PlayerView requires Sprite.');
        if (!Number.isInteger(this.dashOpacity) || this.dashOpacity < 0 || this.dashOpacity > MAX_OPACITY) {
            throw new Error(`Dash opacity must be an integer from 0 to ${MAX_OPACITY}; received ${this.dashOpacity}.`);
        }
        this.restingOpacity = this.sprite.color.a;
    }

    render(x: number, y: number): void {
        this.node.setPosition(x, y, this.node.position.z);
    }

    renderDash(isDashing: boolean): void {
        if (!this.sprite || isDashing === this.showingDash) return;
        this.showingDash = isDashing;
        const { r, g, b } = this.sprite.color;
        this.sprite.color = new Color(r, g, b, isDashing ? this.dashOpacity : this.restingOpacity);
    }
}
