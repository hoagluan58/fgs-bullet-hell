export type ConfigLoader = (name: string) => Promise<unknown>;
export type ConfigReport = (message: string, ...details: unknown[]) => void;

const warn: ConfigReport = (message, ...details) => console.warn(message, ...details);

/**
 * Loads untrusted settings through the caller's loader and returns them for checked reads.
 * A failed load is reported and reads as empty, so every read falls back to the caller's default.
 */
export async function loadConfig(name: string, loader: ConfigLoader, report: ConfigReport = warn): Promise<ConfigSection> {
    let data: unknown;
    try {
        data = await loader(name);
    } catch (error) {
        report(`Could not load ${name}.`, error);
    }
    return new ConfigSection(data, name, report);
}

/** Reads return undefined for missing, null or invalid values. Only invalid values are reported. */
export class ConfigSection {
    /** Dotted location of this section, used in reports, for example `player.dash`. */
    readonly path: string;
    private readonly values: Readonly<Record<string, unknown>>;
    private readonly report: ConfigReport;

    // Fields are declared rather than written as constructor parameter properties, which Node's
    // type stripping rejects; tests import this file directly.
    constructor(data: unknown, path: string, report: ConfigReport = warn) {
        this.path = path;
        this.report = report;
        if (isRecord(data)) {
            this.values = data;
            return;
        }
        this.values = {};
        if (data !== undefined && data !== null) report(`${path}: expected an object.`);
    }

    section(key: string): ConfigSection {
        return new ConfigSection(this.value(key), this.pathTo(key), this.report);
    }

    /** True when the key holds a value other than null. */
    has(key: string): boolean {
        const value = this.value(key);
        return value !== undefined && value !== null;
    }

    /** The keys this section holds, in their stored order. */
    keys(): string[] {
        return Object.keys(this.values);
    }

    /** Accepts finite numbers within the inclusive range. */
    number(key: string, { min = -Infinity, max = Infinity } = {}): number | undefined {
        return this.read(key, `a finite number from ${min} to ${max}`, (value): value is number =>
            typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max);
    }

    /** Accepts safe integers within the inclusive range. */
    integer(key: string, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}): number | undefined {
        return this.read(key, `a whole number from ${min} to ${max}`, (value): value is number =>
            typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max);
    }

    boolean(key: string): boolean | undefined {
        return this.read(key, 'true or false', (value): value is boolean => typeof value === 'boolean');
    }

    /** Accepts text that is not empty and has no surrounding spaces. */
    string(key: string): string | undefined {
        return this.read(key, 'text without surrounding spaces', (value): value is string =>
            typeof value === 'string' && value.length > 0 && value.trim() === value);
    }

    private read<Value>(
        key: string, expected: string, accepts: (value: unknown) => value is Value,
    ): Value | undefined {
        const value = this.value(key);
        if (value === undefined || value === null) return undefined;
        if (accepts(value)) return value;
        this.report(`${this.pathTo(key)}: expected ${expected}.`, value);
        return undefined;
    }

    private value(key: string): unknown {
        return Object.prototype.hasOwnProperty.call(this.values, key) ? this.values[key] : undefined;
    }

    private pathTo(key: string): string {
        return `${this.path}.${key}`;
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
