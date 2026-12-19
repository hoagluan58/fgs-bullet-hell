const SECONDS_PER_MINUTE = 60;

/**
 * Formats a countdown as m:ss, rounding up to whole seconds: a full minute reads 1:00 until its first second has
 * passed, the last second reads 0:01, and only time's end reads 0:00. Negative or non-finite time reads 0:00.
 */
export function formatCountdown(seconds: number): string {
    const wholeSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
    const minutes = Math.floor(wholeSeconds / SECONDS_PER_MINUTE);
    const secondsOfMinute = wholeSeconds % SECONDS_PER_MINUTE;
    // Cocos's TypeScript library predates String.padStart.
    const paddedSeconds = secondsOfMinute < 10 ? `0${secondsOfMinute}` : `${secondsOfMinute}`;
    return `${minutes}:${paddedSeconds}`;
}

/** Formats hit points as "current / maximum". */
export function formatHealth(currentHealth: number, maxHealth: number): string {
    return `${currentHealth} / ${maxHealth}`;
}
