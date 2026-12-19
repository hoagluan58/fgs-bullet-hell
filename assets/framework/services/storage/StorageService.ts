export interface StorageAdapter {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export function createMemoryStorage(): StorageAdapter {
    const values = new Map<string, string>();
    return {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => { values.set(key, value); },
        removeItem: key => { values.delete(key); },
    };
}

export interface SaveSchema<Value> {
    readonly version: number;
    readonly validate: (data: unknown) => data is Value;
    readonly migrate?: (data: unknown, fromVersion: number) => unknown;
}

type Failure = { status: 'error'; error: unknown };
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type ReadResult<Value> =
    | { status: 'ok'; value: Value }
    | { status: 'missing' | 'invalid' | 'unsupported-version' }
    | Failure;

export class StorageService {
    constructor(private readonly adapter: StorageAdapter, private readonly namespace: string) {}

    read<Value>(key: string, schema: SaveSchema<Value>): ReadResult<Value> {
        let raw: string | null;
        try {
            raw = this.adapter.getItem(this.key(key));
        } catch (error) {
            return { status: 'error', error };
        }
        if (raw === null) return { status: 'missing' };

        try {
            const record: unknown = JSON.parse(raw);
            if (!isRecord(record) || !('value' in record)) {
                return { status: 'invalid' };
            }
            const { version, value } = record;
            if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) {
                return { status: 'invalid' };
            }
            if (version > schema.version || (version < schema.version && !schema.migrate)) {
                return { status: 'unsupported-version' };
            }
            const decoded = version === schema.version ? value : schema.migrate?.(value, version);
            return schema.validate(decoded) ? { status: 'ok', value: decoded } : { status: 'invalid' };
        } catch {
            return { status: 'invalid' };
        }
    }

    write<Value>(key: string, schema: SaveSchema<Value>, value: Value): { status: 'ok' | 'invalid' } | Failure {
        try {
            if (!Number.isSafeInteger(schema.version) || schema.version < 0 || !schema.validate(value)) {
                return { status: 'invalid' };
            }
            const raw = JSON.stringify({ version: schema.version, value });
            const record: unknown = JSON.parse(raw);
            if (!isRecord(record) || !('value' in record) || !schema.validate(record.value)) {
                return { status: 'invalid' };
            }
            this.adapter.setItem(this.key(key), raw);
            return { status: 'ok' };
        } catch (error) {
            return { status: 'error', error };
        }
    }

    remove(key: string): { status: 'ok' } | Failure {
        try {
            this.adapter.removeItem(this.key(key));
            return { status: 'ok' };
        } catch (error) {
            return { status: 'error', error };
        }
    }

    private key(key: string): string {
        return JSON.stringify([this.namespace, key]);
    }
}
