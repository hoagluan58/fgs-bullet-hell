import { _decorator, Component } from 'cc';

const { ccclass, property } = _decorator;

/** Gameplay radius belongs to the root, independently of its visual child. */
@ccclass('CombatBody')
export class CombatBody extends Component {
    @property({ min: 0.1, tooltip: 'Circular hit radius in floor-local pixels.' })
    radiusPixels = 16;

    onLoad(): void {
        if (!Number.isFinite(this.radiusPixels) || this.radiusPixels <= 0) {
            throw new Error(`Combat radius on "${this.node.name}" must be positive and finite; received ${this.radiusPixels}.`);
        }
    }
}
