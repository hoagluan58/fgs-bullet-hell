import { formatCountdown, formatHealth } from './HudFormat';

/** The gameplay values the HUD shows. Read once per frame; implementations may compute them on demand. */
export interface HudState {
    readonly currentHealth: number;
    /** Positive. */
    readonly maxHealth: number;
    readonly remainingSeconds: number;
    /** 0 to 1: how far the next dash is from ready. */
    readonly dashReadiness: number;
}

/** Draws HUD values exactly as given; it makes no decisions of its own. */
export interface HudDisplay {
    showHealth(fraction: number, text: string): void;
    showTimeLeft(text: string): void;
    showDashReadiness(fraction: number): void;
}

// The dash dial changes in hundredths: finer steps are invisible on a dial a few dozen pixels wide.
const DASH_READINESS_STEPS = 100;

/**
 * Decides what the HUD shows, without Cocos. Each present() reads the state and passes the display only values whose
 * shown form changed, so labels are laid out again once per second or per hit rather than every frame.
 */
export class HudPresenter {
    private readonly state: HudState;
    private readonly display: HudDisplay;
    private shownHealth: string | null = null;
    private shownTimeLeft: string | null = null;
    private shownDashStep: number | null = null;

    constructor(state: HudState, display: HudDisplay) {
        this.state = state;
        this.display = display;
    }

    present(): void {
        const { currentHealth, maxHealth, remainingSeconds, dashReadiness } = this.state;
        const health = formatHealth(currentHealth, maxHealth);
        if (health !== this.shownHealth) {
            this.shownHealth = health;
            this.display.showHealth(currentHealth / maxHealth, health);
        }
        const timeLeft = formatCountdown(remainingSeconds);
        if (timeLeft !== this.shownTimeLeft) {
            this.shownTimeLeft = timeLeft;
            this.display.showTimeLeft(timeLeft);
        }
        const dashStep = Math.round(Math.min(1, Math.max(0, dashReadiness)) * DASH_READINESS_STEPS);
        if (dashStep !== this.shownDashStep) {
            this.shownDashStep = dashStep;
            this.display.showDashReadiness(dashStep / DASH_READINESS_STEPS);
        }
    }
}
