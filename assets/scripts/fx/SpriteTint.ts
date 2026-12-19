import { _decorator, Color, Component, Sprite } from 'cc';

const { ccclass, requireComponent } = _decorator;

const MAX_OPACITY = 255;

/**
 * The only writer of its Sprite's color, so several effects can tint one sprite without undoing each other.
 * A flash replaces the resting RGB and an alpha override replaces the resting alpha; clearing either with null
 * restores the color the sprite had when it loaded. Add a channel here rather than writing Sprite.color elsewhere.
 */
@ccclass('SpriteTint')
@requireComponent(Sprite)
export class SpriteTint extends Component {
    private sprite: Sprite | null = null;
    private restingColor = new Color(255, 255, 255, MAX_OPACITY);
    private flashColor: Color | null = null;
    private alphaOverride: number | null = null;

    onLoad(): void {
        this.sprite = this.getComponent(Sprite);
        if (!this.sprite) throw new Error('SpriteTint requires Sprite.');
        const { r, g, b, a } = this.sprite.color;
        this.restingColor = new Color(r, g, b, a);
        this.apply();
    }

    /** Shows color's RGB instead of the resting RGB until called with null. Its alpha is ignored. */
    setFlash(color: Readonly<Color> | null): void {
        this.flashColor = color ? new Color(color.r, color.g, color.b, MAX_OPACITY) : null;
        this.apply();
    }

    /** Shows alpha (an integer from 0 to 255) instead of the resting alpha until called with null. */
    setAlpha(alpha: number | null): void {
        if (alpha !== null && (!Number.isInteger(alpha) || alpha < 0 || alpha > MAX_OPACITY)) {
            throw new Error(`Sprite alpha must be an integer from 0 to ${MAX_OPACITY}; received ${alpha}.`);
        }
        this.alphaOverride = alpha;
        this.apply();
    }

    // Before onLoad there is no resting color yet; onLoad applies whatever was set by then.
    private apply(): void {
        if (!this.sprite) return;
        const { r, g, b } = this.flashColor ?? this.restingColor;
        this.sprite.color = new Color(r, g, b, this.alphaOverride ?? this.restingColor.a);
    }
}
