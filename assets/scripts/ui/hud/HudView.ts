import { _decorator, Component, Label, ProgressBar, Sprite } from 'cc';
import type { HudDisplay } from './HudPresenter';

const { ccclass, property } = _decorator;

/** Draws the HUD widgets configured in the scene. Knows nothing about gameplay; HudController feeds it. */
@ccclass('HudView')
export class HudView extends Component implements HudDisplay {
    @property(ProgressBar)
    healthBar: ProgressBar | null = null;

    @property(Label)
    healthLabel: Label | null = null;

    @property(Label)
    timeLeftLabel: Label | null = null;

    @property({ type: Sprite, tooltip: 'A filled sprite; its fill range shows how ready the dash is.' })
    dashDial: Sprite | null = null;

    onLoad(): void {
        if (!this.healthBar || !this.healthLabel || !this.timeLeftLabel || !this.dashDial) {
            throw new Error(`HudView on "${this.node.name}" requires healthBar, healthLabel, timeLeftLabel and dashDial.`);
        }
    }

    showHealth(fraction: number, text: string): void {
        if (this.healthBar) this.healthBar.progress = fraction;
        if (this.healthLabel) this.healthLabel.string = text;
    }

    showTimeLeft(text: string): void {
        if (this.timeLeftLabel) this.timeLeftLabel.string = text;
    }

    showDashReadiness(fraction: number): void {
        if (this.dashDial) this.dashDial.fillRange = fraction;
    }
}
