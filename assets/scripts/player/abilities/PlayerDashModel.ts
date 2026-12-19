import type { Point } from '../../combat/CombatGeometry';
import type { MovementAxis } from '../PlayerModel';

export interface DashInput {
    readonly horizontal: MovementAxis;
    readonly vertical: MovementAxis;
    /** True on the frame the dash key was pressed. Presses that cannot start a dash are dropped. */
    readonly dashPressed: boolean;
}

/**
 * Decides when the player dashes and how far, independently of Cocos, input devices and health.
 * Time within a frame is spent in order: remaining cooldown, then dash, then the next cooldown,
 * so distance and the next ready time do not depend on frame rate.
 */
export class PlayerDashModel {
    private readonly speedPixelsPerSecond: number;
    private readonly durationSeconds: number;
    private readonly cooldownSeconds: number;
    private readonly toleranceSeconds: number;
    private facingX = 0;
    private facingY = 0;
    private dashX = 0;
    private dashY = 0;
    private dashRemainingSeconds = 0;
    private cooldownRemainingSeconds = 0;

    constructor(speedPixelsPerSecond: number, durationSeconds: number, cooldownSeconds: number) {
        for (const [name, value] of [['speed', speedPixelsPerSecond], ['duration', durationSeconds],
            ['cooldown', cooldownSeconds]] as const) {
            if (!Number.isFinite(value) || value <= 0) {
                throw new Error(`Dash ${name} must be positive and finite; received ${value}.`);
            }
        }
        this.speedPixelsPerSecond = speedPixelsPerSecond;
        this.durationSeconds = durationSeconds;
        this.cooldownSeconds = cooldownSeconds;
        // Absorbs roundoff when fractional frames add up to a duration, as ShotTimer does.
        this.toleranceSeconds = Number.EPSILON * Math.max(1, durationSeconds, cooldownSeconds) * 8;
    }

    get isDashing(): boolean { return this.dashRemainingSeconds > 0; }

    /** 0 while dashing and as the cooldown starts, rising to 1 when the next dash is ready. */
    get readiness(): number {
        return this.isDashing ? 0 : 1 - this.cooldownRemainingSeconds / this.cooldownSeconds;
    }

    /**
     * Advances one frame. Returns this frame's dash offset in pixels, or null when the player is not
     * dashing and should walk normally. Nonfinite or negative time changes nothing.
     */
    update(input: DashInput, deltaSeconds: number): Point | null {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return this.isDashing ? { x: 0, y: 0 } : null;
        if (input.horizontal !== 0 || input.vertical !== 0) {
            const length = Math.hypot(input.horizontal, input.vertical);
            this.facingX = input.horizontal / length;
            this.facingY = input.vertical / length;
        }
        let unusedSeconds = deltaSeconds;
        if (!this.isDashing) {
            const cooledSeconds = Math.min(unusedSeconds, this.cooldownRemainingSeconds);
            this.cooldownRemainingSeconds -= cooledSeconds;
            unusedSeconds -= cooledSeconds;
            if (this.cooldownRemainingSeconds <= this.toleranceSeconds) this.cooldownRemainingSeconds = 0;
            if (!input.dashPressed || !this.canStart()) return null;
            this.dashX = this.facingX;
            this.dashY = this.facingY;
            this.dashRemainingSeconds = this.durationSeconds;
        }
        const dashedSeconds = Math.min(unusedSeconds, this.dashRemainingSeconds);
        this.dashRemainingSeconds -= dashedSeconds;
        unusedSeconds -= dashedSeconds;
        if (this.dashRemainingSeconds <= this.toleranceSeconds) {
            this.dashRemainingSeconds = 0;
            this.cooldownRemainingSeconds = Math.max(0, this.cooldownSeconds - unusedSeconds);
        }
        const distance = this.speedPixelsPerSecond * dashedSeconds;
        return { x: this.dashX * distance, y: this.dashY * distance };
    }

    /** Cancels any dash and cooldown, so the next press can dash immediately. */
    reset(): void {
        this.dashRemainingSeconds = 0;
        this.cooldownRemainingSeconds = 0;
    }

    private canStart(): boolean {
        // A player who has never moved has no direction to dash in.
        return this.cooldownRemainingSeconds === 0 && (this.facingX !== 0 || this.facingY !== 0);
    }
}
