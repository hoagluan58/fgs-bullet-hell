import type { ConfigSection } from '../../framework/services/config/ConfigSection';

/**
 * The only layout this reader accepts for each config file. Every file carries its own version; raise this, and
 * migrate the files, when a layout changes. Give a file its own constant once its layout changes on its own.
 */
export const CONFIG_FILE_VERSION = 1;

// Lower limits match what each model accepts, so a bad value is caught here with its path.
const SECONDS = { min: 0.01 };
const SPEED = { min: 0 };
const HIT_POINTS = { min: 1 };
const DAMAGE = { min: 0 };

export interface MatchConfig {
    readonly survivalSeconds: number;
}

export interface EnemySpawnerConfig {
    readonly intervalSeconds: number;
    readonly maxEnemies: number;
    /** The closest a new enemy's center may be placed to the player's center. */
    readonly minPlayerDistancePixels: number;
}

export interface ProjectileConfig {
    readonly speedPixelsPerSecond: number;
    readonly damage: number;
    readonly lifetimeSeconds: number;
}

export interface AutoShootConfig {
    readonly rangePixels: number;
    readonly intervalSeconds: number;
    readonly projectile: ProjectileConfig;
}

export interface DashConfig {
    readonly speedPixelsPerSecond: number;
    readonly durationSeconds: number;
    readonly cooldownSeconds: number;
}

export interface PlayerConfig {
    readonly speedPixelsPerSecond: number;
    readonly maxHealth: number;
    readonly autoShoot: AutoShootConfig;
    readonly dash: DashConfig;
}

export interface ChaseConfig {
    readonly speedPixelsPerSecond: number;
}

export interface ContactDamageConfig {
    readonly damage: number;
    readonly intervalSeconds: number;
}

export interface SingleShotConfig {
    readonly intervalSeconds: number;
    readonly projectile: ProjectileConfig;
}

/** Each optional enemy behaviour's section, by its key in the file. */
export interface EnemyBehaviorConfigs {
    readonly chase: ChaseConfig;
    readonly contactDamage: ContactDamageConfig;
    readonly singleShot: SingleShotConfig;
}

export type EnemyBehaviorKey = keyof EnemyBehaviorConfigs;

/** One enemy prefab's values. A behaviour's section is null when that enemy does not have the behaviour. */
export type EnemyConfig = {
    readonly name: string;
    readonly maxHealth: number;
} & { readonly [Key in EnemyBehaviorKey]: EnemyBehaviorConfigs[Key] | null };

export interface GameplayConfig {
    readonly match: MatchConfig;
    readonly enemySpawner: EnemySpawnerConfig;
    readonly player: PlayerConfig;
    /** Keyed by enemy prefab name. */
    readonly enemies: ReadonlyMap<string, EnemyConfig>;
}

/** The error for a component that loaded before GameplayConfigSource configured it. */
export function notConfigured(component: string, nodeName: string): Error {
    return new Error(`${component} on "${nodeName}" has no gameplay config. GameplayConfigSource must configure it before it loads.`);
}

/** The error for a second configure call; values are set once, before load. */
export function alreadyConfigured(component: string, nodeName: string): Error {
    return new Error(`${component} on "${nodeName}" is already configured.`);
}

/** The root section of each gameplay config file, named after its file. */
export interface GameplayConfigFiles {
    /** match.json: the match's length and how fast enemies arrive. */
    readonly match: ConfigSection;
    /** player.json: movement, health, auto-shoot and dash. */
    readonly player: ConfigSection;
    /** enemies.json: each enemy prefab's values under `prefabs`, keyed by prefab name. */
    readonly enemies: ConfigSection;
}

/**
 * Reads every gameplay value from the config files. Every value is required: a missing or invalid one throws
 * an error naming its path, which starts with its file's name (the section has already reported an invalid
 * value with the value). Each file's version is checked before any of its values is read.
 */
export function readGameplayConfig(files: GameplayConfigFiles): GameplayConfig {
    const match = checkVersion(files.match);
    const spawner = match.section('enemySpawner');
    const prefabs = checkVersion(files.enemies).section('prefabs');
    return Object.freeze({
        match: Object.freeze({ survivalSeconds: requireNumber(match, 'survivalSeconds', SECONDS) }),
        enemySpawner: Object.freeze({
            intervalSeconds: requireNumber(spawner, 'intervalSeconds', SECONDS),
            maxEnemies: requireInteger(spawner, 'maxEnemies', { min: 0 }),
            minPlayerDistancePixels: requireNumber(spawner, 'minPlayerDistancePixels', { min: 0 }),
        }),
        player: readPlayer(checkVersion(files.player)),
        enemies: new Map(prefabs.keys().map(name => [name, readEnemy(name, prefabs.section(name))])),
    });
}

function checkVersion(file: ConfigSection): ConfigSection {
    const version = file.integer('version');
    if (version !== CONFIG_FILE_VERSION) {
        throw new Error(`${file.path}.version must be ${CONFIG_FILE_VERSION}; received ${version ?? 'a missing or invalid value'}.`);
    }
    return file;
}

function readPlayer(player: ConfigSection): PlayerConfig {
    const autoShoot = player.section('autoShoot');
    const dash = player.section('dash');
    return Object.freeze({
        speedPixelsPerSecond: requireNumber(player, 'speedPixelsPerSecond', SPEED),
        maxHealth: requireInteger(player, 'maxHealth', HIT_POINTS),
        autoShoot: Object.freeze({
            rangePixels: requireNumber(autoShoot, 'rangePixels', { min: 1 }),
            intervalSeconds: requireNumber(autoShoot, 'intervalSeconds', SECONDS),
            projectile: readProjectile(autoShoot.section('projectile')),
        }),
        dash: Object.freeze({
            speedPixelsPerSecond: requireNumber(dash, 'speedPixelsPerSecond', { min: 1 }),
            durationSeconds: requireNumber(dash, 'durationSeconds', SECONDS),
            cooldownSeconds: requireNumber(dash, 'cooldownSeconds', SECONDS),
        }),
    });
}

function readEnemy(name: string, enemy: ConfigSection): EnemyConfig {
    return Object.freeze({
        name,
        maxHealth: requireInteger(enemy, 'maxHealth', HIT_POINTS),
        chase: optionalSection(enemy, 'chase', chase => ({
            speedPixelsPerSecond: requireNumber(chase, 'speedPixelsPerSecond', SPEED),
        })),
        contactDamage: optionalSection(enemy, 'contactDamage', contact => ({
            damage: requireInteger(contact, 'damage', DAMAGE),
            intervalSeconds: requireNumber(contact, 'intervalSeconds', SECONDS),
        })),
        singleShot: optionalSection(enemy, 'singleShot', shot => ({
            intervalSeconds: requireNumber(shot, 'intervalSeconds', SECONDS),
            projectile: readProjectile(shot.section('projectile')),
        })),
    });
}

function readProjectile(projectile: ConfigSection): ProjectileConfig {
    return Object.freeze({
        speedPixelsPerSecond: requireNumber(projectile, 'speedPixelsPerSecond', { min: 0.1 }),
        damage: requireInteger(projectile, 'damage', DAMAGE),
        lifetimeSeconds: requireNumber(projectile, 'lifetimeSeconds', SECONDS),
    });
}

function optionalSection<Value extends object>(
    parent: ConfigSection, key: string, read: (section: ConfigSection) => Value,
): Value | null {
    return parent.has(key) ? Object.freeze(read(parent.section(key))) : null;
}

function requireNumber(section: ConfigSection, key: string, range: { min: number }): number {
    return section.number(key, range) ?? missing(section, key);
}

function requireInteger(section: ConfigSection, key: string, range: { min: number }): number {
    return section.integer(key, range) ?? missing(section, key);
}

function missing(section: ConfigSection, key: string): never {
    throw new Error(`${section.path}.${key} is missing or invalid.`);
}
