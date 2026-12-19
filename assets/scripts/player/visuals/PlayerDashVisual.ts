import { _decorator, Component, Node, Prefab, Sprite, UITransform } from 'cc';
import type { PrewarmsSpawns, SpawnPrewarmer } from '../../combat/SpawnPrewarm';
import { spawnEffect } from '../../fx/spawnEffect';
import { SpriteTint } from '../../fx/SpriteTint';
import { TrailTimer } from '../../fx/TrailTimer';
import { PlayerDash } from '../abilities/PlayerDash';

const { ccclass, property, requireComponent } = _decorator;

const MAX_OPACITY = 255;

/**
 * How a dash looks: the player turns translucent inside a shield, a burst plays where the dash starts and
 * afterimages trail behind it. Reacts only to PlayerDash's STARTED and ENDED events. Effects are spawned in the
 * player's parent, the floor, so they stay where they started.
 */
@ccclass('PlayerDashVisual')
@requireComponent([SpriteTint, PlayerDash, UITransform])
export class PlayerDashVisual extends Component implements PrewarmsSpawns {
    private unsubscribeDashStarted: (() => void) | null = null;
    private unsubscribeDashEnded: (() => void) | null = null;

    @property({ range: [0, MAX_OPACITY, 1], slide: true, tooltip: 'Sprite alpha (0–255) while dashing, showing the invulnerable window.' })
    dashOpacity = 128;

    @property({ type: Node, tooltip: 'Child shown only while dashing, such as a shield ring.' })
    shield: Node | null = null;

    @property({ type: Prefab, tooltip: 'One-shot effect spawned where a dash starts.' })
    burstEffect: Prefab | null = null;

    @property({ type: Prefab, tooltip: 'Afterimage left behind while dashing. Its root Sprite takes the player\'s sprite frame and size.' })
    afterimageEffect: Prefab | null = null;

    @property({ min: 0.01, tooltip: 'Seconds between afterimages.' })
    afterimageIntervalSeconds = 0.03;

    private tint: SpriteTint | null = null;
    private sprite: Sprite | null = null;
    private size: UITransform | null = null;
    private trail: TrailTimer | null = null;

    onLoad(): void {
        this.tint = this.getComponent(SpriteTint);
        this.sprite = this.getComponent(Sprite);
        this.size = this.getComponent(UITransform);
        if (!this.tint || !this.sprite || !this.size) throw new Error('PlayerDashVisual requires SpriteTint, Sprite and UITransform.');
        if (!Number.isInteger(this.dashOpacity) || this.dashOpacity < 0 || this.dashOpacity > MAX_OPACITY) {
            throw new Error(`Dash opacity must be an integer from 0 to ${MAX_OPACITY}; received ${this.dashOpacity}.`);
        }
        if (!this.shield || !this.burstEffect || !this.afterimageEffect) {
            throw new Error('PlayerDashVisual requires its shield child, burst effect and afterimage effect.');
        }
        if (!this.afterimageEffect.data.getComponent(Sprite)) {
            throw new Error('PlayerDashVisual afterimage prefab requires a Sprite on its root.');
        }
        this.trail = new TrailTimer(this.afterimageIntervalSeconds);
        this.shield.active = false;
        this.unsubscribeDashStarted = this.getComponent(PlayerDash)?.events.on(PlayerDash.STARTED, () => this.onDashStarted()) ?? null;
        this.unsubscribeDashEnded = this.getComponent(PlayerDash)?.events.on(PlayerDash.ENDED, () => this.onDashEnded()) ?? null;
    }

    onDestroy(): void {
        this.unsubscribeDashStarted?.();
        this.unsubscribeDashEnded?.();
    }

    /** Both effects play in the player's parent. */
    prewarmSpawns(prewarmer: SpawnPrewarmer, parent: Node): void {
        for (const effect of [this.burstEffect, this.afterimageEffect]) if (effect) prewarmer.effect(effect, parent);
    }

    update(deltaSeconds: number): void {
        if (this.trail?.update(deltaSeconds)) this.spawnAfterimage();
    }

    private onDashStarted(): void {
        this.trail?.setActive(true);
        if (this.shield) this.shield.active = true;
        this.tint?.setAlpha(this.dashOpacity);
        this.spawnBesidePlayer(this.burstEffect);
    }

    private onDashEnded(): void {
        this.trail?.setActive(false);
        if (this.shield) this.shield.active = false;
        this.tint?.setAlpha(null);
    }

    private spawnBesidePlayer(effect: Prefab | null): Node | null {
        const parent = this.node.parent;
        if (!effect || !parent) return null;
        return spawnEffect(effect, parent, this.node.position.x, this.node.position.y);
    }

    private spawnAfterimage(): void {
        const afterimage = this.spawnBesidePlayer(this.afterimageEffect);
        if (!afterimage || !this.sprite || !this.size) return;
        // Inserted at the player's index, which moves the player up one, so the trail never covers it.
        afterimage.setSiblingIndex(this.node.getSiblingIndex());
        const afterimageSprite = afterimage.getComponent(Sprite);
        if (afterimageSprite) afterimageSprite.spriteFrame = this.sprite.spriteFrame;
        afterimage.getComponent(UITransform)?.setContentSize(this.size.contentSize);
    }
}
