import { _decorator, Component, Node } from 'cc';
import type { Point } from '../../combat/CombatGeometry';
import { directionTo } from '../../combat/CombatGeometry';
import { angleDegrees, turnTowardsDegrees } from '../../fx/Facing';
import { FadeOutModel } from '../../fx/FadeOutModel';
import { FlashTimer } from '../../fx/FlashTimer';
import { SingleShotAttack } from '../behaviors/SingleShotAttack';
import { EnemyController } from '../EnemyController';

const { ccclass, property, requireComponent } = _decorator;

/**
 * A shooter's look, telegraphing each shot: the art turns toward the player, a glow grows at the muzzle as the
 * shot charges, and firing flashes the muzzle and kicks the body back. Reads SingleShotAttack's charge and listens
 * for its FIRED event; the art is drawn facing +x. Without a target, as after the match ends, the aim and charge hold.
 */
@ccclass('ShooterVisual')
@requireComponent([EnemyController, SingleShotAttack])
export class ShooterVisual extends Component {
    private unsubscribeFired: (() => void) | null = null;

    @property({ type: Node, tooltip: 'Art child turned toward the player. Its art must point along +x.' })
    art: Node | null = null;

    @property({ type: Node, tooltip: 'Child of the art moved back along -x when the shooter fires.' })
    body: Node | null = null;

    @property({ type: Node, tooltip: 'Glow at the muzzle, scaled up from nothing as the shot charges.' })
    charge: Node | null = null;

    @property({ type: Node, tooltip: 'Muzzle flash, shown briefly when the shooter fires.' })
    muzzle: Node | null = null;

    @property({ min: 1, tooltip: 'Fastest the art turns toward the player, in degrees per second.' })
    turnDegreesPerSecond = 360;

    @property({ range: [0, 0.99, 0.01], slide: true, tooltip: 'Charge (0–1) at which the glow appears; it reaches full size just as the shot fires.' })
    chargeShowsFrom = 0.6;

    @property({ min: 0.01, tooltip: 'Seconds the muzzle flash shows.' })
    muzzleSeconds = 0.08;

    @property({ min: 0, tooltip: 'Pixels the body kicks back when firing.' })
    recoilPixels = 4;

    @property({ min: 0.01, tooltip: 'Seconds the body takes to return from the kick.' })
    recoilSeconds = 0.12;

    private actor: EnemyController | null = null;
    private attack: SingleShotAttack | null = null;
    private muzzleTimer: FlashTimer | null = null;
    private recoil: FadeOutModel | null = null;
    private restX = 0;
    private restY = 0;
    private restingAngle = 0;
    private hasAimed = false;

    onLoad(): void {
        this.actor = this.getComponent(EnemyController);
        this.attack = this.getComponent(SingleShotAttack);
        if (!this.actor || !this.attack || !this.art || !this.body || !this.charge || !this.muzzle) {
            throw new Error(`ShooterVisual on "${this.node.name}" requires its art, body, charge and muzzle children.`);
        }
        if (!Number.isFinite(this.chargeShowsFrom) || this.chargeShowsFrom < 0 || this.chargeShowsFrom >= 1) {
            throw new Error(`ShooterVisual charge threshold must be at least 0 and below 1; received ${this.chargeShowsFrom}.`);
        }
        this.restX = this.body.position.x;
        this.restY = this.body.position.y;
        this.restingAngle = this.art.angle;
        this.unsubscribeFired = this.getComponent(SingleShotAttack)?.events.on(SingleShotAttack.FIRED, payload => this.onFired(payload)) ?? null;
    }

    // Each life starts at rest, as authored, as a pooled shooter keeps its last aim, glow, flash and kick.
    onEnable(): void {
        this.muzzleTimer = new FlashTimer(this.muzzleSeconds);
        this.recoil = null;
        this.hasAimed = false;
        if (this.art) this.art.angle = this.restingAngle;
        if (this.body) this.body.setPosition(this.restX, this.restY, this.body.position.z);
        if (this.charge) this.charge.active = false;
        if (this.muzzle) this.muzzle.active = false;
    }

    onDestroy(): void {
        this.unsubscribeFired?.();
    }

    // After the attack has updated this frame, so the charge and any shot are current.
    lateUpdate(deltaSeconds: number): void {
        this.aim(deltaSeconds);
        this.renderCharge();
        this.renderShot(deltaSeconds);
    }

    private aim(deltaSeconds: number): void {
        const target = this.actor?.combatContext?.getTarget();
        const direction = target ? directionTo(this.node.position, target.position) : null;
        if (direction) this.face(direction, this.turnDegreesPerSecond * deltaSeconds);
    }

    private renderCharge(): void {
        if (!this.charge || !this.attack) return;
        const glow = Math.max(0, (this.attack.chargeProgress - this.chargeShowsFrom) / (1 - this.chargeShowsFrom));
        this.charge.active = glow > 0;
        this.charge.setScale(glow, glow, 1);
    }

    private renderShot(deltaSeconds: number): void {
        this.muzzleTimer?.update(deltaSeconds);
        if (this.muzzle) this.muzzle.active = this.muzzleTimer?.isOn ?? false;
        if (!this.body) return;
        this.recoil?.advance(deltaSeconds);
        const kick = this.recoil ? this.recoilPixels * (1 - this.recoil.progress) : 0;
        this.body.setPosition(this.restX - kick, this.restY, this.body.position.z);
    }

    // Snaps to the shot, so the flash and kick line up with the bullet even if tracking lagged behind.
    private onFired(direction: Point): void {
        this.face(direction, Infinity);
        this.muzzleTimer?.trigger();
        if (this.muzzle) this.muzzle.active = true;
        this.recoil = new FadeOutModel(this.recoilSeconds);
    }

    private face(direction: Point, maxStepDegrees: number): void {
        if (!this.art) return;
        const heading = angleDegrees(direction);
        this.art.angle = this.hasAimed && Number.isFinite(maxStepDegrees)
            ? turnTowardsDegrees(this.art.angle, heading, maxStepDegrees) : heading;
        this.hasAimed = true;
    }
}
