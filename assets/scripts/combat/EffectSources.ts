/**
 * Tracks the named reasons an effect is on, such as 'dash' or 'shield'. The effect stays on while any
 * source holds it, so independent features cannot switch off each other's effect. Give each feature its
 * own source name; turning a source on or off twice is harmless.
 */
export class EffectSources {
    private readonly sources = new Set<string>();

    get isActive(): boolean { return this.sources.size > 0; }

    set(source: string, active: boolean): void {
        if (source.length === 0) throw new Error('Effect source name must not be empty.');
        if (active) this.sources.add(source);
        else this.sources.delete(source);
    }
}
