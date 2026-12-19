import { _decorator, Component } from 'cc';
import { EffectSources } from './EffectSources';

const { ccclass, property } = _decorator;

/** Gameplay radius belongs to the root, independently of its visual child. */
@ccclass('CombatBody')
export class CombatBody extends Component {
    @property({ min: 0.1, tooltip: 'Circular hit radius in floor-local pixels.' })
    radiusPixels = 16;

    private readonly intangibility = new EffectSources();

    /**
     * Projectiles fly through an intangible body instead of hitting it. Contact still touches it;
     * use health invulnerability to ignore damage. Currently honored for the player's body.
     */
    get isIntangible(): boolean { return this.intangibility.isActive; }

    /** Turns one named source of intangibility on or off. The feature that turns it on must turn it off. */
    setIntangible(source: string, active: boolean): void { this.intangibility.set(source, active); }

    onLoad(): void {
        if (!Number.isFinite(this.radiusPixels) || this.radiusPixels <= 0) {
            throw new Error(`Combat radius on "${this.node.name}" must be positive and finite; received ${this.radiusPixels}.`);
        }
    }
}
