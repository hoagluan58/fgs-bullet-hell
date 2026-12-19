const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
// Use the compiler bundled with the installed editor, without adding a project dependency.
const ts = require(process.env.COCOS_TYPESCRIPT_PATH || 'typescript');

// Plain {x, y, z(, w)} values, so tests can compare them deeply, with a hidden clone() as Cocos vectors have.
function vector(values) {
    return Object.defineProperty({ ...values }, 'clone', { value() { return vector(this); } });
}
class Node {
    static EventType = { TOUCH_START: 'touch-start', TOUCH_MOVE: 'touch-move', TOUCH_END: 'touch-end', TOUCH_CANCEL: 'touch-cancel' };
    constructor(name = '') {
        this.name = name; this.components = []; this.children = []; this.events = new Map();
        this.position = vector({ x: 0, y: 0, z: 0 }); this._active = true; this.valid = true; this.layer = 0;
        this.angle = 0; this.scale = vector({ x: 1, y: 1, z: 1 }); this.rotation = vector({ x: 0, y: 0, z: 0, w: 1 });
    }
    get activeInHierarchy() { return this.active && (!this.parent || this.parent.activeInHierarchy); }
    get active() { return this._active; }
    // Like Cocos activation: every component not yet loaded runs onLoad, then every enabled one runs onEnable.
    // Deactivation runs onDisable only on components that have loaded.
    set active(value) {
        if (value === this._active) return;
        this._active = value;
        if (value) {
            for (const c of this.components) if (!c.loaded) c.onLoad?.();
            for (const c of this.components) if (c.enabled) c.onEnable?.();
        } else {
            for (const c of this.components) if (c.loaded && c.enabled) c.onDisable?.();
        }
    }
    get parent() { return this._parent; }
    set parent(value) { this.removeFromParent(); this._parent = value; value?.children.push(this); }
    // Records when onLoad runs, whether a test calls it or activation does, so activation never loads twice.
    addComponent(Type) {
        const c = new Type(); c.node = this; this.components.push(c);
        const onLoad = c.onLoad;
        if (onLoad) c.onLoad = function () { this.loaded = true; return onLoad.apply(this, arguments); };
        else c.loaded = true;
        return c;
    }
    getComponent(Type) { return this.components.find(c => c instanceof Type) ?? null; }
    getComponents(Type) { return this.components.filter(c => c instanceof Type); }
    getComponentInChildren(Type) {
        for (const child of this.children) {
            const found = child.getComponent(Type) ?? child.getComponentInChildren(Type);
            if (found) return found;
        }
        return null;
    }
    // Like Cocos, also takes a vector.
    setPosition(x, y, z = 0) { this.position = typeof x === 'object' ? vector(x) : vector({ x, y, z }); }
    setScale(x, y = x, z = 1) { this.scale = typeof x === 'object' ? vector(x) : vector({ x, y, z }); }
    setRotation(rotation) { this.rotation = vector(rotation); }
    addChild(child) { child.parent = this; }
    getSiblingIndex() { return this.parent ? this.parent.children.indexOf(this) : 0; }
    setSiblingIndex(index) {
        const siblings = this.parent?.children;
        if (!siblings) return;
        siblings.splice(siblings.indexOf(this), 1);
        siblings.splice(Math.max(0, Math.min(index, siblings.length)), 0, this);
    }
    getWorldPosition(out) {
        const parent = this.parent?.getWorldPosition({}) ?? { x: 0, y: 0, z: 0 };
        return Object.assign(out, { x: this.position.x + parent.x, y: this.position.y + parent.y, z: 0 });
    }
    removeFromParent() {
        if (this._parent) this._parent.children.splice(this._parent.children.indexOf(this), 1);
        this._parent = null;
    }
    destroy() { this.valid = false; this.destroyCalls = (this.destroyCalls ?? 0) + 1; }
    // Like a scene unload, which destroys children before their parents' components and clears their events.
    destroyImmediate() { this.valid = false; this.events = null; }
    on(event, callback, target) {
        const bucket = this.events.get(event) ?? []; bucket.push({ callback, target }); this.events.set(event, bucket);
    }
    off(event, callback, target) {
        this.events.set(event, (this.events.get(event) ?? []).filter(c => c.callback !== callback || c.target !== target));
    }
    // Like Cocos, passes the event arguments to each listener.
    emit(event, ...args) { for (const c of [...(this.events.get(event) ?? [])]) c.callback.call(c.target, ...args); }
}
class Component {
    isEnabled = true;
    get enabled() { return this.isEnabled; }
    // Like Cocos, toggling a component on an active node runs onEnable or onDisable.
    set enabled(value) {
        if (value === this.isEnabled) return;
        this.isEnabled = value;
        if (!this.node?.activeInHierarchy) return;
        if (value) this.onEnable?.(); else this.onDisable?.();
    }
    get enabledInHierarchy() { return this.enabled && this.node.activeInHierarchy; }
    getComponent(Type) { return this.node.getComponent(Type); }
}
class UITransform extends Component {
    static conversions = 0;
    width = 896; height = 480; anchorX = 0.5; anchorY = 0.5;
    get contentSize() { return { width: this.width, height: this.height }; }
    setContentSize(size) { this.width = size.width; this.height = size.height; }
    convertToNodeSpaceAR(position, out) {
        UITransform.conversions++;
        const world = this.node.getWorldPosition({});
        return Object.assign(out, { x: position.x - world.x, y: position.y - world.y, z: 0 });
    }
}
class Color { constructor(r = 255, g = 255, b = 255, a = 255) { Object.assign(this, { r, g, b, a }); } }
class Sprite extends Component { color = new Color(); fillRange = 0; }
class UIOpacity extends Component { opacity = 255; }
class Label extends Component { string = ''; }
class ProgressBar extends Component { progress = 0; }
class Button extends Component { static EventType = { CLICK: 'click' }; }
class AudioClip {
    constructor(name) { this.name = name; this.refs = 0; this.acquired = 0; }
    addRef() { this.refs++; this.acquired++; }
    decRef() { this.refs--; }
}
class AudioSource extends Component {
    static EventType = { STARTED: "started" };
    pause() { this.state = AudioSource.AudioState.PAUSED; }
    static AudioState = { PAUSED: 3, INITIALIZING: 0, PLAYING: 1, STOPPED: 2 };
    state = AudioSource.AudioState.STOPPED;
    clip = null;
    volume = 1;
    play() { this.state = AudioSource.AudioState.PLAYING; this.node.emit(AudioSource.EventType.STARTED, this); if (!this.loop) audioPlays.push({ clip: this.clip.name, volume: this.volume, source: this }); }
    stop() { this.state = AudioSource.AudioState.STOPPED; }
    destroy() { this.node.components.splice(this.node.components.indexOf(this), 1); }
}
const audioPlays = [];
// touchScreen is what hasFeature(INPUT_TOUCH) reports; a test that changes it restores it.
const sys = {
    isBrowser: true, touchScreen: true, Feature: { INPUT_TOUCH: 'INPUT_TOUCH' },
    hasFeature(feature) { return feature === this.Feature.INPUT_TOUCH && this.touchScreen; },
};
class Vec2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { Object.assign(this, { x, y, z }); return this; }
}
const Game = { EVENT_HIDE: 'hide', EVENT_SHOW: 'show' };
const game = new Node('Game');
// Global keyboard input; tests emit key events through it.
const input = {
    listeners: [],
    on(type, callback, target) { this.listeners.push({ type, callback, target }); },
    off(type, callback, target) {
        this.listeners = this.listeners.filter(l => l.type !== type || l.callback !== callback || l.target !== target);
    },
    emit(type, keyCode) { for (const l of [...this.listeners]) if (l.type === type) l.callback.call(l.target, { keyCode }); },
};
const Input = { EventType: { KEY_DOWN: 'keydown', KEY_UP: 'keyup', MOUSE_UP: 'mouse-up', TOUCH_END: 'touch-end' } };
const KeyCode = { MOBILE_BACK: 6, ESCAPE: 27, KEY_A: 65, KEY_D: 68, KEY_E: 69, KEY_S: 83, KEY_W: 87, SPACE: 32 };
// Records scene loads; a test finishes a load by calling its onLaunched callback.
const director = {
    scene: { name: 'game' }, loads: [],
    getScene() { return this.scene; },
    loadScene(name, onLaunched) { this.loads.push({ name, onLaunched }); return true; },
    persistRootNodes: [],
    addPersistRootNode(node) { this.persistRootNodes.push(node); },
    // Each call reports a new frame, so values cached per frame are always fresh, unless a test pins the frame.
    frames: 0, pinnedFrame: null,
    getTotalFrames() { return this.pinnedFrame ?? ++this.frames; },
};
const loggedErrors = [];
// Counts references like a Cocos asset; create() plays instantiate.
class Prefab {
    constructor(name = '', create = () => new Node(name)) { this.name = name; this.create = create; this.data = create(); this.refs = 0; }
    addRef() { this.refs++; return this; }
    decRef() { this.refs--; return this; }
}
// The resources bundle: a load waits until the test calls flush(), as an engine load completes later.
const resources = {
    assets: new Map(), requests: [],
    load(path, type, done) { this.requests.push({ path, done }); },
    flush() {
        for (const { path, done } of this.requests.splice(0)) {
            const asset = this.assets.get(path);
            if (asset) done(null, asset); else done(new Error(`No resource at ${path}.`));
        }
    },
};
class JsonAsset {
    name = ''; json = null; refs = 0; acquired = 0;
    addRef() { this.refs++; this.acquired++; return this; }
    decRef() { this.refs--; return this; }
}
const cc = {
    AudioClip, AudioSource, sys, Game, game,
    Component, Node, UITransform, Prefab, JsonAsset, Asset: class {}, resources, assetManager: { getBundle: () => null }, Vec2, Vec3, Color, Sprite, UIOpacity, Label, ProgressBar, Button, input, Input, KeyCode, Enum: values => values,
    director, error: (...args) => loggedErrors.push(args),
    isValid: node => node.valid,
    instantiate: prefab => prefab.create(),
    _decorator: {
        ccclass: () => Type => Type, property: () => () => {}, requireComponent: () => Type => Type,
        executionOrder: () => Type => Type,
    },
};
const cache = new Map();
function load(relative) {
    const file = path.resolve(__dirname, '../../assets/scripts', relative);
    return loadFile(file);
}
function loadFile(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
    });
    const evaluate = vm.runInThisContext(`(function(require,module,exports){${outputText}\n})`, { filename: file });
    evaluate(name => name === 'cc' ? cc : loadFile(path.resolve(path.dirname(file), name + '.ts')), module, module.exports);
    return module.exports;
}
const { EnemyController } = load('enemy/EnemyController.ts');
const { HealthController } = load('combat/HealthController.ts');
const { CombatBody } = load('combat/CombatBody.ts');
const { CombatController } = load('combat/CombatController.ts');
const { ChaseMovement } = load('enemy/behaviors/ChaseMovement.ts');
const { ContactDamage } = load('enemy/behaviors/ContactDamage.ts');
const { SingleShotAttack } = load('enemy/behaviors/SingleShotAttack.ts');
const { ProjectileController } = load('projectile/ProjectileController.ts');
const { ProjectileView } = load('projectile/ProjectileView.ts');
const { EnemySpawnController } = load('enemy/EnemySpawnController.ts');
const { PlayerAutoShoot } = load('player/PlayerAutoShoot.ts');
const { PlayerController } = load('player/PlayerController.ts');
const { PlayerView } = load('player/PlayerView.ts');
const { PlayerDash } = load('player/abilities/PlayerDash.ts');
const { SpriteTint } = load('fx/SpriteTint.ts');
const { HitFlash } = load('fx/HitFlash.ts');
const { PlayerDashVisual } = load('player/visuals/PlayerDashVisual.ts');
const { PlayerDeathEffect } = load('player/visuals/PlayerDeathEffect.ts');
const { PopScale } = load('fx/PopScale.ts');
const { EnemyEffects } = load('enemy/visuals/EnemyEffects.ts');
const { ChaserVisual } = load('enemy/visuals/ChaserVisual.ts');
const { ShooterVisual } = load('enemy/visuals/ShooterVisual.ts');
const { MatchController } = load('match/MatchController.ts');
const { GameplayConfigSource } = load('config/GameplayConfigSource.ts');
const { FadeOutEffect } = load('fx/FadeOutEffect.ts');
const { spawnEffect } = load('fx/spawnEffect.ts');
const { PoolService } = load('../framework/services/pool/PoolService.ts');
const { PowerUpSpawnController } = load('powerup/PowerUpSpawnController.ts');
const { PowerUpPickup } = load('powerup/PowerUpPickup.ts');
const bounds = { left: -448, right: 448, bottom: -240, top: 240 };
// Gameplay config values these tests were written against. They match the shipped files in assets/resources/config, except
// spawning, whose interval and limit each test sets for itself.
const PROJECTILE = Object.freeze({ speedPixelsPerSecond: 240, damage: 10, lifetimeSeconds: 5 });
const PLAYER_CONFIG = Object.freeze({
    speedPixelsPerSecond: 240, maxHealth: 100,
    autoShoot: Object.freeze({
        rangePixels: 300, intervalSeconds: 0.5, projectile: PROJECTILE,
        boost: Object.freeze({ durationSeconds: 5, fireRateMultiplier: 2, shotCount: 3, spacingDegrees: 15 }),
    }),
    dash: Object.freeze({ speedPixelsPerSecond: 960, durationSeconds: 0.15, cooldownSeconds: 1 }),
});
// Every behaviour section is present, so any combination of behaviours loads.
const enemyConfig = name => Object.freeze({
    name, maxHealth: 30, chase: { speedPixelsPerSecond: 100 }, contactDamage: { damage: 10, intervalSeconds: 1 },
    singleShot: { intervalSeconds: 2, projectile: PROJECTILE },
});
const enemyConfigs = (...names) => new Map(names.map(name => [name, enemyConfig(name)]));
const spawnerConfig = (maxEnemies, minPlayerDistancePixels = 0) => Object.freeze({ intervalSeconds: 1, maxEnemies, minPlayerDistancePixels });
// Instances are named after the prefab, so tests can tell which prefab each shot used.
const bulletPrefab = name => new Prefab(name, () => {
    const node = new Node(name); node.addComponent(CombatBody).radiusPixels = 4;
    node.addComponent(ProjectileController); return node;
});
const playerBullet = bulletPrefab('PlayerBullet');
const enemyBullet = bulletPrefab('EnemyBullet');
const POWER_UP_CONFIG = Object.freeze({ intervalSeconds: 10, maxOnField: 1, lifetimeSeconds: 8, minPlayerDistancePixels: 120 });
const pickupPrefab = () => new Prefab('PowerUp', () => {
    const node = new Node('PowerUp'); node.addComponent(CombatBody).radiusPixels = 12;
    node.addComponent(PowerUpPickup); return node;
});
// A loaded power-up spawner on floor, which combat requires.
function addPowerUps(floor, config = POWER_UP_CONFIG) {
    const powerUps = floor.addComponent(PowerUpSpawnController);
    powerUps.pickupPrefab = pickupPrefab();
    powerUps.configure(config);
    powerUps.onLoad();
    return powerUps;
}
function target() {
    const node = new Node('Player');
    const health = node.addComponent(HealthController); health.initialize(100);
    const snapshot = { position: { x: 0, y: 0 }, radius: 24, health };
    const shots = [];
    const context = { bounds, halted: false, getTarget: () => health.isDead || !node.valid ? null : snapshot,
        fireProjectile: (prefab, projectile, position, direction) =>
            shots.push({ prefab, projectile, position: { ...position }, direction: { ...direction } }) };
    return { node, health, snapshot, shots, context };
}
// An enemy loaded and enabled as Cocos activation would. Releasing it on death detaches it, as the spawner's pool
// does, and counts the release.
function enemy(context, behaviors, config = enemyConfig('Enemy')) {
    const node = new Node('Enemy');
    node.addComponent(HealthController);
    node.addComponent(CombatBody).radiusPixels = 16;
    node.releaseCalls = 0;
    const release = () => { node.releaseCalls++; node.active = false; node.removeFromParent(); };
    const actor = node.addComponent(EnemyController); actor.initialize(context, config, release);
    for (const Type of behaviors) node.addComponent(Type);
    const attack = node.getComponent(SingleShotAttack);
    if (attack) attack.projectilePrefab = enemyBullet;
    for (const component of node.components) component.onLoad?.();
    for (const component of node.components) component.onEnable?.();
    return node;
}

test('chaser moves, applies contact damage on cooldown, and stops after player death', () => {
    const player = target();
    const node = enemy(player.context, [ChaseMovement, ContactDamage]); node.setPosition(100, 0);
    node.getComponent(ChaseMovement).update(0.2);
    assert.equal(node.position.x, 80);
    const contact = node.getComponent(ContactDamage);
    contact.lateUpdate(0.2);
    assert.equal(player.health.currentHealth, 100, 'no contact while apart');
    node.getComponent(ChaseMovement).update(1);
    contact.lateUpdate(0); contact.lateUpdate(0.5);
    assert.equal(player.health.currentHealth, 90);
    contact.lateUpdate(0.5);
    assert.equal(player.health.currentHealth, 80);
    const restingX = node.position.x;
    player.health.takeDamage(80);
    node.getComponent(ChaseMovement).update(1); contact.lateUpdate(1);
    assert.equal(node.position.x, restingX);
    assert.equal(player.health.currentHealth, 0);
});

test('a chaser stops where its body touches the player and keeps dealing contact damage there', () => {
    const player = target();
    const node = enemy(player.context, [ChaseMovement, ContactDamage]); node.setPosition(130, 90);
    const chase = node.getComponent(ChaseMovement);
    const contact = node.getComponent(ContactDamage);
    // About 158 px away at 100 px/s, so contact starts near 1.2 s: two hits in three seconds.
    for (let frame = 0; frame < 180; frame++) { chase.update(1 / 60); contact.lateUpdate(1 / 60); }
    const distance = Math.hypot(node.position.x, node.position.y);
    assert.ok(distance >= 39.9 && distance <= 40, `center distance ${distance} is the 16 + 24 px radii`);
    assert.equal(player.health.currentHealth, 80, 'one hit per second once in contact');
});

test('stationary shooter waits for its interval and captures a new direction for each shot', () => {
    const player = target();
    const node = enemy(player.context, [SingleShotAttack]); node.setPosition(100, 0);
    const attack = node.getComponent(SingleShotAttack);
    attack.update(1.9); assert.equal(player.shots.length, 0);
    attack.update(0.1); assert.deepEqual(player.shots[0].direction, { x: -1, y: 0 });
    player.snapshot.position = { x: 100, y: 100 };
    attack.update(2); assert.deepEqual(player.shots[1].direction, { x: 0, y: 1 });
    assert.deepEqual(node.position, { x: 100, y: 0, z: 0 });
    node.getComponent(HealthController).takeDamage(30);
    attack.update(10); assert.equal(player.shots.length, 2);
    assert.equal(node.releaseCalls, 1);
});

test('a shooter reports its charge and announces each shot with its direction', () => {
    const player = target();
    const node = enemy(player.context, [SingleShotAttack]); node.setPosition(100, 0);
    const attack = node.getComponent(SingleShotAttack);
    const fired = [];
    node.getComponent(SingleShotAttack).events.on(SingleShotAttack.FIRED, direction => fired.push(direction));
    attack.update(1.5);
    assert.equal(attack.chargeProgress, 0.75);
    assert.equal(fired.length, 0);
    attack.update(0.5);
    assert.deepEqual(fired, [{ x: -1, y: 0 }]);
    assert.equal(attack.chargeProgress, 0);
    player.health.takeDamage(100);
    attack.update(0.5);
    assert.equal(attack.chargeProgress, 0, 'losing the target resets the charge');
});

test('a skipped shot is not announced, and the charge reads zero before load', () => {
    const player = target();
    const node = enemy(player.context, [SingleShotAttack]);
    const fired = [];
    node.getComponent(SingleShotAttack).events.on(SingleShotAttack.FIRED, direction => fired.push(direction));
    node.getComponent(SingleShotAttack).update(2);
    assert.equal(fired.length, 0, 'coincident positions skip the shot');
    assert.equal(new SingleShotAttack().chargeProgress, 0);
});

test('movement and shooting compose without changing the enemy controller', () => {
    const player = target();
    const node = enemy(player.context, [ChaseMovement, SingleShotAttack]); node.setPosition(300, 0);
    node.getComponent(ChaseMovement).update(1);
    node.getComponent(SingleShotAttack).update(2);
    assert.equal(node.position.x, 200);
    assert.equal(player.shots.length, 1);
    player.health.takeDamage(100);
    node.getComponent(SingleShotAttack).update(10);
    assert.equal(player.shots.length, 1);
});

test('coincident shooter and player positions never produce an invalid projectile', () => {
    const player = target();
    enemy(player.context, [SingleShotAttack]).getComponent(SingleShotAttack).update(2);
    assert.equal(player.shots.length, 0);
});

test('projectile controller applies a swept hit once and releases the projectile immediately', () => {
    const player = target();
    const container = new Node('Projectiles');
    const node = new Node('Bullet'); node.parent = container;
    node.addComponent(CombatBody).radiusPixels = 4;
    const flight = node.addComponent(ProjectileController);
    let releases = 0;
    flight.initialize({ x: -100, y: 0 }, { x: 1, y: 0 }, { bounds, halted: false, getTargets: () => [player.snapshot] },
        PROJECTILE, () => releases++);
    flight.lateUpdate(1);
    assert.equal(player.health.currentHealth, 90);
    assert.equal(releases, 1);
    // The finished flight is over: further updates neither hit nor release again.
    flight.lateUpdate(1);
    assert.equal(player.health.currentHealth, 90);
    assert.equal(releases, 1);
    assert.equal(flight.direction, null);
});

test('combat provider reports the player in floor space and rejects dead or destroyed targets', () => {
    const floor = new Node('Floor'); floor.setPosition(400, 200);
    floor.addComponent(UITransform);
    const spawner = floor.addComponent(EnemySpawnController);
    spawner.enemyPrefabs = [new Prefab('Enemy', () => {
        const node = new Node('Enemy'); node.addComponent(UITransform).width = 32;
        node.addComponent(CombatBody).radiusPixels = 16; node.addComponent(HealthController); node.addComponent(EnemyController);
        return node;
    })];
    spawner.configure(spawnerConfig(1), enemyConfigs('Enemy'));
    spawner.onLoad();
    addPowerUps(floor);
    const player = target(); player.node.parent = floor; player.node.setPosition(30, 40);
    player.node.addComponent(CombatBody).radiusPixels = 24;
    const autoShoot = player.node.addComponent(PlayerAutoShoot);
    autoShoot.configure(PLAYER_CONFIG.autoShoot);
    autoShoot.projectilePrefab = playerBullet; autoShoot.onLoad();
    const combat = floor.addComponent(CombatController);
    combat.player = player.node;
    combat.start();
    const conversions = UITransform.conversions;
    assert.deepEqual(combat.getTarget().position, { x: 30, y: 40 });
    assert.equal(combat.getTarget().radius, 24);
    assert.equal(UITransform.conversions, conversions, 'the player is already in floor space');
    combat.fireProjectile(enemyBullet, PROJECTILE, { x: -100, y: 40 }, { x: 1, y: 0 });
    const projectiles = floor.children.find(child => child.name === 'Projectiles');
    assert.equal(projectiles.children.length, 1);
    projectiles.children[0].getComponent(ProjectileController).lateUpdate(1);
    assert.equal(player.health.currentHealth, 90);
    assert.equal(projectiles.children.length, 0);
    player.node.valid = false; assert.equal(combat.getTarget(), null);
    player.node.valid = true; player.health.takeDamage(100); assert.equal(combat.getTarget(), null);
    combat.onDestroy(); assert.equal(combat.getTarget(), null);
    assert.throws(() => spawner.initialize(player.context), /already initialized/);
});

test('spawner supplies context before activation, shares its population limit, and replaces dead enemies', () => {
    const player = target();
    const floor = new Node('Floor'); floor.addComponent(UITransform);
    const spawner = floor.addComponent(EnemySpawnController);
    function prefab(name) {
        const create = () => {
            const node = new Node(name);
            const size = node.addComponent(UITransform); size.width = 32; size.height = 32;
            node.addComponent(CombatBody); node.addComponent(HealthController); node.addComponent(EnemyController);
            return node;
        };
        return new Prefab(name, create);
    }
    spawner.enemyPrefabs = [prefab('Chaser'), prefab('Shooter')];
    spawner.configure(spawnerConfig(2), enemyConfigs('Chaser', 'Shooter'));
    spawner.onLoad(); spawner.initialize(player.context); spawner.update(100);
    const enemies = floor.children.find(child => child.name === 'Enemies');
    assert.equal(enemies.children.length, 2);
    const first = enemies.children[0];
    assert.equal(first.getComponent(EnemyController).combatContext, player.context);
    spawner.update(10);
    first.getComponent(HealthController).takeDamage(30);
    assert.equal(enemies.children.length, 1);
    spawner.update(0); assert.equal(enemies.children.length, 1);
    spawner.update(1); assert.equal(enemies.children.length, 2);
});

// Loads the player feedback components as Player.prefab configures them; effects are plain named prefabs.
function addPlayerVisuals(player) {
    const shield = new Node('Shield'); shield.parent = player;
    player.addComponent(SpriteTint);
    player.addComponent(HitFlash);
    const dashVisual = player.addComponent(PlayerDashVisual);
    dashVisual.shield = shield;
    dashVisual.burstEffect = new Prefab('Burst');
    dashVisual.afterimageEffect = new Prefab('Ghost', () => {
        const node = new Node('Ghost'); node.addComponent(UITransform); node.addComponent(Sprite); return node;
    });
    player.addComponent(PlayerDeathEffect).effect = new Prefab('Explosion');
    for (const Type of [SpriteTint, HitFlash, PlayerDashVisual, PlayerDeathEffect]) player.getComponent(Type).onLoad();
    for (const Type of [SpriteTint, HitFlash, PlayerDashVisual, PlayerDeathEffect]) player.getComponent(Type).onEnable?.();
}
function arena(maxEnemies, {
    controlled = false, dashKey = KeyCode.SPACE, decorateEnemy = () => {}, minPlayerDistancePixels = 0, powerUpConfig = POWER_UP_CONFIG,
} = {}) {
    const floor = new Node('Floor'); floor.setPosition(400, 200);
    floor.addComponent(UITransform);
    const spawner = floor.addComponent(EnemySpawnController);
    const createEnemy = () => {
        const node = new Node('Enemy');
        const size = node.addComponent(UITransform); size.width = 32; size.height = 32;
        node.addComponent(CombatBody).radiusPixels = 16;
        node.addComponent(HealthController); node.addComponent(EnemyController);
        decorateEnemy(node);
        return node;
    };
    spawner.enemyPrefabs = [new Prefab('Enemy', createEnemy)];
    spawner.configure(spawnerConfig(maxEnemies, minPlayerDistancePixels), enemyConfigs('Enemy'));
    const player = new Node('Player'); player.parent = floor;
    const health = player.addComponent(HealthController);
    player.addComponent(CombatBody).radiusPixels = 24;
    const autoShoot = player.addComponent(PlayerAutoShoot);
    autoShoot.configure(PLAYER_CONFIG.autoShoot);
    autoShoot.projectilePrefab = playerBullet; autoShoot.onLoad();
    let controller = null;
    let dash = null;
    if (controlled) {
        // Loads and enables the player as Cocos activation would; the controller initializes health.
        const size = player.addComponent(UITransform); size.width = 48; size.height = 48;
        player.addComponent(Sprite);
        player.addComponent(PlayerView);
        controller = player.addComponent(PlayerController); controller.configure(PLAYER_CONFIG);
        dash = player.addComponent(PlayerDash); dash.key = dashKey; dash.configure(PLAYER_CONFIG.dash);
        controller.onLoad(); dash.onLoad();
        addPlayerVisuals(player);
        controller.onEnable(); dash.onEnable();
    } else {
        health.initialize(100);
    }
    const combat = floor.addComponent(CombatController);
    combat.player = player;
    spawner.onLoad();
    const powerUps = addPowerUps(floor, powerUpConfig);
    const container = name => floor.children.find(child => child.name === name)?.children ?? [];
    // Spawns every free slot, which activates the new enemies, and places them.
    const spawn = (...positions) => {
        const before = container('Enemies').length;
        spawner.update(100);
        const added = container('Enemies').slice(before);
        assert.equal(added.length, positions.length);
        added.forEach((node, i) => node.setPosition(positions[i].x, positions[i].y));
        return added;
    };
    return { floor, spawner, powerUps, player, health, autoShoot, combat, controller, dash, spawn,
        enemies: () => container('Enemies'), bullets: () => container('Projectiles'), pickups: () => container('PowerUps') };
}
const hp = node => node.getComponent(HealthController).currentHealth;
const flyAll = (scene, seconds) => {
    for (const bullet of [...scene.bullets()]) bullet.getComponent(ProjectileController).lateUpdate(seconds);
};

test('the player target is shared while the player is unchanged and rebuilt once it moves or resizes', () => {
    const scene = arena(1);
    scene.combat.start();
    scene.player.setPosition(30, 40);
    const first = scene.combat.getTarget();
    assert.equal(scene.combat.getTarget(), first);
    assert.ok(Object.isFrozen(first) && Object.isFrozen(first.position));
    scene.player.setPosition(31, 40);
    const moved = scene.combat.getTarget();
    assert.notEqual(moved, first);
    assert.deepEqual(moved.position, { x: 31, y: 40 });
    assert.deepEqual(first.position, { x: 30, y: 40 }, 'an earlier snapshot keeps its values');
    scene.player.getComponent(CombatBody).radiusPixels = 30;
    assert.equal(scene.combat.getTarget().radius, 30);
});

test('enemy bullets test the player where it is now, not where an earlier query saw it', () => {
    const scene = arena(1);
    scene.combat.start();
    assert.deepEqual(scene.combat.getTarget().position, { x: 0, y: 0 });
    scene.player.setPosition(0, 100);
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: -100, y: 0 }, { x: 1, y: 0 });
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: -100, y: 100 }, { x: 1, y: 0 });
    flyAll(scene, 1);
    assert.equal(scene.health.currentHealth, 90, 'only the bullet on the player\'s new row hits');
    assert.equal(scene.bullets().length, 1);
});

test('spawner reports only active, living enemies with copied floor-local positions', () => {
    const scene = arena(3);
    scene.combat.start();
    scene.spawner.update(100);
    const [living, inactive, destroyed] = scene.enemies();
    living.setPosition(10, 20); inactive.active = false; destroyed.destroy();
    const targets = scene.spawner.getLivingTargets();
    assert.equal(targets.length, 1);
    assert.deepEqual(targets[0].position, { x: 10, y: 20 });
    assert.equal(targets[0].radius, 16);
    assert.equal(targets[0].health, living.getComponent(HealthController));
    living.setPosition(99, 99);
    assert.deepEqual(targets[0].position, { x: 10, y: 20 });
    living.getComponent(HealthController).takeDamage(30);
    assert.deepEqual(scene.spawner.getLivingTargets(), []);
    assert.equal(scene.enemies().length, 2);
    scene.spawner.onDestroy();
    assert.deepEqual(scene.spawner.getLivingTargets(), []);
});

test('player auto-shoot does nothing before combat supplies its context', () => {
    const scene = arena(1);
    scene.autoShoot.lateUpdate(10);
    assert.equal(scene.bullets().length, 0);
    scene.combat.start();
    assert.throws(() => scene.autoShoot.initialize({ getTargets: () => [], fireProjectile() {} }), /already initialized/);
});

test('player shoots the nearest enemy after its interval, kills it, and retargets a replacement', () => {
    const scene = arena(2);
    scene.combat.start();
    const [near, far] = scene.spawn({ x: 100, y: 0 }, { x: 0, y: -250 });
    scene.autoShoot.lateUpdate(0.25);
    assert.equal(scene.bullets().length, 0);
    scene.autoShoot.lateUpdate(0.25);
    assert.equal(scene.bullets().length, 1);
    flyAll(scene, 1);
    assert.equal(hp(near), 20);
    assert.equal(hp(far), 30);
    assert.equal(scene.health.currentHealth, 100);
    assert.equal(scene.bullets().length, 0);
    for (let i = 0; i < 2; i++) { scene.autoShoot.lateUpdate(0.5); flyAll(scene, 1); }
    assert.equal(hp(near), 0);
    assert.equal(scene.enemies().length, 1);
    const [replacement] = scene.spawn({ x: -50, y: 0 });
    scene.autoShoot.lateUpdate(0.5); flyAll(scene, 1);
    assert.equal(hp(replacement), 20);
    assert.equal(hp(far), 30);
});

test('moving the player retargets the nearest enemy and aims from the current position', () => {
    const scene = arena(2);
    scene.combat.start();
    const [right, below] = scene.spawn({ x: 100, y: 0 }, { x: 0, y: -250 });
    scene.player.setPosition(0, -200);
    scene.autoShoot.lateUpdate(0.5);
    const [bullet] = scene.bullets();
    assert.deepEqual(bullet.position, { x: 0, y: -200, z: 0 });
    flyAll(scene, 0.1);
    assert.deepEqual(bullet.position, { x: 0, y: -224, z: 0 });
    flyAll(scene, 1);
    assert.equal(hp(below), 20);
    assert.equal(hp(right), 30);
});

test('enemy bullets pass through other enemies and damage only the player', () => {
    const scene = arena(1);
    scene.combat.start();
    const [bystander] = scene.spawn({ x: -100, y: 0 });
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: -200, y: 0 }, { x: 1, y: 0 });
    flyAll(scene, 1);
    assert.equal(hp(bystander), 30);
    assert.equal(scene.health.currentHealth, 90);
});

test('auto-shoot respects range and resets on loss of target or disable', () => {
    const scene = arena(1);
    scene.combat.start();
    const [enemy] = scene.spawn({ x: 301, y: 0 });
    scene.autoShoot.lateUpdate(1);
    assert.equal(scene.bullets().length, 0);
    enemy.setPosition(300, 0);
    scene.autoShoot.lateUpdate(0.4);
    enemy.setPosition(301, 0);
    scene.autoShoot.lateUpdate(0.1);
    enemy.setPosition(300, 0);
    scene.autoShoot.lateUpdate(0.4);
    assert.equal(scene.bullets().length, 0);
    scene.autoShoot.lateUpdate(0.1);
    assert.equal(scene.bullets().length, 1);
    scene.autoShoot.lateUpdate(0.4);
    scene.autoShoot.onDisable();
    scene.autoShoot.lateUpdate(0.4);
    assert.equal(scene.bullets().length, 1);
    scene.autoShoot.lateUpdate(0.1);
    assert.equal(scene.bullets().length, 2);
});

test('player death stops new shots while existing bullets still hit enemies', () => {
    const scene = arena(1);
    scene.combat.start();
    const [enemy] = scene.spawn({ x: 100, y: 0 });
    scene.autoShoot.lateUpdate(0.5);
    scene.health.takeDamage(100);
    scene.autoShoot.lateUpdate(10);
    assert.equal(scene.bullets().length, 1);
    flyAll(scene, 1);
    assert.equal(hp(enemy), 20);
});

test('scene teardown leaves in-flight bullets harmless and stops new shots', () => {
    const scene = arena(1);
    scene.combat.start();
    const [enemy] = scene.spawn({ x: 100, y: 0 });
    scene.autoShoot.lateUpdate(0.5);
    const [bullet] = scene.bullets();
    scene.combat.onDestroy();
    bullet.getComponent(ProjectileController).lateUpdate(1);
    assert.equal(hp(enemy), 30);
    const count = scene.bullets().length;
    scene.autoShoot.lateUpdate(0.5);
    assert.equal(scene.bullets().length, count);
});

const press = keyCode => { input.emit(Input.EventType.KEY_DOWN, keyCode); input.emit(Input.EventType.KEY_UP, keyCode); };
const holdKey = keyCode => input.emit(Input.EventType.KEY_DOWN, keyCode);
const releaseKey = keyCode => input.emit(Input.EventType.KEY_UP, keyCode);
// Each test enables its own player; disable it afterwards so its key listeners do not leak.
const dashScene = (t, maxEnemies = 1) => {
    const scene = arena(maxEnemies, { controlled: true });
    t.after(() => { scene.player.active = false; });
    return scene;
};
const opacity = scene => scene.player.getComponent(Sprite).color.a;

test('space dashes the player in the held direction, then walking resumes', t => {
    const scene = dashScene(t);
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.15);
    assert.equal(scene.player.position.x, 144);
    scene.controller.update(0.1);
    assert.equal(scene.player.position.x, 168);
    releaseKey(KeyCode.KEY_D);
});

test('a dash stops at the wall, and a press during the cooldown is dropped', t => {
    const scene = dashScene(t);
    holdKey(KeyCode.KEY_W);
    scene.controller.update(0.9);
    assert.equal(scene.player.position.y, 216);
    releaseKey(KeyCode.KEY_W);
    press(KeyCode.SPACE);
    scene.controller.update(0.15);
    assert.equal(scene.player.position.y, 216);
    holdKey(KeyCode.KEY_S);
    press(KeyCode.SPACE);
    scene.controller.update(0.5);
    assert.equal(scene.player.position.y, 96);
    assert.equal(scene.health.isInvulnerable, false);
    scene.controller.update(0.5);
    assert.equal(scene.health.isInvulnerable, false, 'a press made during the cooldown must not fire later');
    releaseKey(KeyCode.KEY_S);
});

test('a dashing player is invulnerable and translucent only while dashing', t => {
    const scene = dashScene(t);
    holdKey(KeyCode.KEY_A);
    press(KeyCode.SPACE);
    scene.controller.update(0.1);
    assert.equal(scene.health.isInvulnerable, true);
    assert.equal(opacity(scene), 128);
    assert.deepEqual(scene.health.takeDamage(50), { damageApplied: 0, died: false });
    scene.controller.update(0.1);
    assert.equal(scene.health.isInvulnerable, false);
    assert.equal(opacity(scene), 255);
    assert.equal(scene.health.takeDamage(10).damageApplied, 10);
    releaseKey(KeyCode.KEY_A);
});

test('enemy bullets fly through a dashing player and hit once the dash ends', t => {
    const scene = dashScene(t);
    scene.combat.start();
    holdKey(KeyCode.KEY_D);
    scene.controller.update(2);
    releaseKey(KeyCode.KEY_D);
    assert.equal(scene.player.position.x, 424);
    // Dashing into the wall keeps the player in the bullet's path for the whole dash.
    press(KeyCode.SPACE);
    scene.controller.update(0.1);
    // Starts overlapping the player (x = 424, radius 24) and is still overlapping after this step.
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: 410, y: 0 }, { x: 1, y: 0 });
    flyAll(scene, 0.05);
    assert.equal(scene.bullets().length, 1);
    assert.equal(scene.health.currentHealth, 100);
    assert.ok(scene.combat.getTarget(), 'enemies keep targeting a dashing player');
    scene.controller.update(0.1);
    flyAll(scene, 0.01);
    assert.equal(scene.health.currentHealth, 90);
    assert.equal(scene.bullets().length, 0);
});

test('contact damage is ignored during a dash while the chaser keeps its target', t => {
    const scene = dashScene(t);
    scene.combat.start();
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    releaseKey(KeyCode.KEY_D);
    const chaser = enemy(scene.combat, [ContactDamage]);
    chaser.setPosition(scene.player.position.x, 0);
    chaser.getComponent(ContactDamage).lateUpdate(0.05);
    assert.equal(scene.health.currentHealth, 100);
    assert.notEqual(scene.combat.getTarget(), null);
});

test('auto-shoot keeps firing while the player dashes', t => {
    const scene = dashScene(t);
    scene.combat.start();
    scene.spawn({ x: 200, y: 0 });
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.1);
    releaseKey(KeyCode.KEY_D);
    scene.autoShoot.lateUpdate(0.5);
    assert.equal(scene.bullets().length, 1);
    assert.deepEqual(scene.bullets()[0].position, { x: 96, y: 0, z: 0 });
});

test('disabling mid-dash clears invulnerability and opacity and readies the next dash', t => {
    const scene = dashScene(t);
    holdKey(KeyCode.KEY_W);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    scene.player.active = false;
    assert.equal(scene.health.isInvulnerable, false);
    assert.equal(opacity(scene), 255);
    scene.player.active = true;
    holdKey(KeyCode.KEY_W);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    assert.equal(scene.health.isInvulnerable, true);
    releaseKey(KeyCode.KEY_W);
});

test('a dead player cannot dash', t => {
    const scene = dashScene(t);
    scene.health.takeDamage(100);
    assert.equal(scene.player.active, false);
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.15);
    assert.equal(scene.player.position.x, 0);
    assert.equal(scene.health.isInvulnerable, false);
    releaseKey(KeyCode.KEY_D);
});

test('a dash ending leaves other invulnerability sources in place', t => {
    const scene = dashScene(t);
    scene.health.setInvulnerable('shield', true);
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.2);
    releaseKey(KeyCode.KEY_D);
    assert.equal(scene.health.takeDamage(10).damageApplied, 0);
    scene.health.setInvulnerable('shield', false);
    assert.equal(scene.health.takeDamage(10).damageApplied, 10);
});

test('an invulnerable but tangible player absorbs enemy bullets without damage', t => {
    const scene = dashScene(t);
    scene.combat.start();
    scene.health.setInvulnerable('shield', true);
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: -100, y: 0 }, { x: 1, y: 0 });
    flyAll(scene, 1);
    assert.equal(scene.bullets().length, 0);
    assert.equal(scene.health.currentHealth, 100);
});

test('disabling only the controller ends an active dash', t => {
    const scene = dashScene(t);
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    releaseKey(KeyCode.KEY_D);
    scene.controller.onDisable();
    assert.equal(scene.health.isInvulnerable, false);
    assert.equal(scene.player.getComponent(CombatBody).isIntangible, false);
    assert.equal(opacity(scene), 255);
});

test('a disabled ability component is not stepped', t => {
    const scene = dashScene(t);
    scene.dash.enabled = false;
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.1);
    releaseKey(KeyCode.KEY_D);
    assert.equal(scene.player.position.x, 24);
    assert.equal(scene.health.isInvulnerable, false);
});

test('the dash key is configurable', t => {
    const scene = arena(1, { controlled: true, dashKey: KeyCode.KEY_E });
    t.after(() => { scene.player.active = false; });
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.1);
    assert.equal(scene.player.position.x, 24);
    press(KeyCode.KEY_E);
    scene.controller.update(0.15);
    assert.equal(scene.player.position.x, 168);
    releaseKey(KeyCode.KEY_D);
});

// Adds behaviors to a spawned enemy and loads them as Cocos activation would.
const behave = (node, ...behaviors) => {
    for (const Type of behaviors) {
        const behavior = node.addComponent(Type);
        if (behavior instanceof SingleShotAttack) behavior.projectilePrefab = enemyBullet;
        behavior.onLoad();
        behavior.onEnable?.();
    }
    return node;
};

test('halted combat reports no target, creates no projectiles, and tolerates a second halt', () => {
    const scene = arena(1);
    scene.combat.start();
    assert.equal(scene.combat.halted, false);
    scene.combat.halt(); scene.combat.halt();
    assert.equal(scene.combat.halted, true);
    assert.equal(scene.combat.getTarget(), null);
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: -100, y: 0 }, { x: 1, y: 0 });
    assert.equal(scene.bullets().length, 0);
});

test('the spawner places every new enemy at least its clearance away from the player', t => {
    let seed = 1;
    t.mock.method(Math, 'random', () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const scene = arena(15, { minPlayerDistancePixels: 150 });
    scene.player.setPosition(-300, 100);
    scene.combat.start();
    for (let wave = 0; wave < 20; wave++) {
        scene.spawner.update(100);
        assert.equal(scene.enemies().length, 15);
        for (const enemy of scene.enemies()) {
            const distance = Math.hypot(enemy.position.x + 300, enemy.position.y - 100);
            assert.ok(distance >= 150, `enemy at ${enemy.position.x},${enemy.position.y} is ${distance} px from the player`);
            enemy.getComponent(HealthController).takeDamage(30);
        }
    }
});

test('a halted chaser neither moves nor deals contact damage', () => {
    const scene = arena(1);
    scene.combat.start();
    const [chaser] = scene.spawn({ x: 30, y: 0 });
    behave(chaser, ChaseMovement, ContactDamage);
    scene.combat.halt();
    chaser.getComponent(ChaseMovement).update(1);
    chaser.getComponent(ContactDamage).lateUpdate(1);
    assert.deepEqual(chaser.position, { x: 30, y: 0, z: 0 });
    assert.equal(scene.health.currentHealth, 100);
});

test('a halted shooter fires nothing', () => {
    const scene = arena(1);
    scene.combat.start();
    const [shooter] = scene.spawn({ x: 100, y: 0 });
    const attack = behave(shooter, SingleShotAttack).getComponent(SingleShotAttack);
    attack.update(1.9);
    scene.combat.halt();
    attack.update(10);
    assert.equal(scene.bullets().length, 0);
});

test('a halted spawner adds no enemies', () => {
    const scene = arena(2);
    scene.combat.start();
    scene.combat.halt();
    scene.spawner.update(100);
    assert.equal(scene.enemies().length, 0);
});

test('halted enemy bullets stay in place and do not hit the player', () => {
    const scene = arena(1);
    scene.combat.start();
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: -100, y: 0 }, { x: 1, y: 0 });
    flyAll(scene, 0.1);
    scene.combat.halt();
    flyAll(scene, 1);
    assert.deepEqual(scene.bullets()[0].position, { x: -76, y: 0, z: 0 });
    assert.equal(scene.health.currentHealth, 100);
});

test('halted player bullets stay in place and do not hit enemies', () => {
    const scene = arena(1);
    scene.combat.start();
    const [enemy] = scene.spawn({ x: 100, y: 0 });
    scene.autoShoot.lateUpdate(0.5);
    scene.combat.halt();
    flyAll(scene, 1);
    assert.deepEqual(scene.bullets()[0].position, { x: 0, y: 0, z: 0 });
    assert.equal(hp(enemy), 30);
});

test('a halted player stops firing', () => {
    const scene = arena(1);
    scene.combat.start();
    scene.spawn({ x: 100, y: 0 });
    scene.combat.halt();
    scene.autoShoot.lateUpdate(10);
    assert.equal(scene.bullets().length, 0);
});

// A controlled player, combat and a match on World, loaded and started in Cocos order.
const matchScene = (t, survivalSeconds = 60) => {
    const scene = dashScene(t);
    const match = new Node('World').addComponent(MatchController);
    match.configure({ survivalSeconds }); match.combat = scene.combat; match.player = scene.player;
    match.onLoad();
    scene.combat.start();
    t.after(() => match.onDestroy());
    return { ...scene, match };
};

test('the match keeps running until its time is up', t => {
    const scene = matchScene(t);
    scene.match.update(59.9);
    assert.equal(scene.match.result, null);
    assert.equal(scene.combat.halted, false);
    assert.equal(scene.controller.enabled, true);
});

test('surviving ends the match, halts combat and freezes a living player in view', t => {
    const scene = matchScene(t);
    scene.match.update(60);
    assert.deepEqual(scene.match.result, { outcome: 'survived' });
    assert.equal(scene.combat.halted, true);
    assert.equal(scene.controller.enabled, false);
    assert.equal(scene.player.active, true);
    holdKey(KeyCode.KEY_D);
    scene.controller.update(1);
    releaseKey(KeyCode.KEY_D);
    assert.equal(scene.player.position.x, 0);
});

test('surviving mid-dash cancels the dash and its invulnerability', t => {
    const scene = matchScene(t);
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    releaseKey(KeyCode.KEY_D);
    assert.equal(scene.health.isInvulnerable, true);
    scene.match.update(60);
    assert.equal(scene.health.isInvulnerable, false);
    assert.equal(scene.player.getComponent(CombatBody).isIntangible, false);
});

test('player death ends the match as defeated, halts combat and hides the player', t => {
    const scene = matchScene(t);
    scene.health.takeDamage(100);
    assert.deepEqual(scene.match.result, { outcome: 'defeated' });
    assert.equal(scene.combat.halted, true);
    assert.equal(scene.player.active, false);
});

test('contact after surviving deals no damage', t => {
    const scene = matchScene(t);
    const [chaser] = scene.spawn({ x: 30, y: 0 });
    const contact = behave(chaser, ContactDamage).getComponent(ContactDamage);
    scene.match.update(60);
    contact.lateUpdate(1);
    assert.equal(scene.health.currentHealth, 100);
});

test('dying after surviving keeps the survived result', t => {
    const scene = matchScene(t);
    scene.match.update(60);
    scene.health.takeDamage(100);
    assert.deepEqual(scene.match.result, { outcome: 'survived' });
});

test('time running out after a defeat keeps the defeated result', t => {
    const scene = matchScene(t);
    scene.health.takeDamage(100);
    scene.match.update(60);
    assert.deepEqual(scene.match.result, { outcome: 'defeated' });
});

test('ended is sent once with the result to every current listener', t => {
    const scene = matchScene(t);
    const received = [];
    const removed = [];
    scene.match.onEnded(result => received.push(result));
    const unsubscribe = scene.match.onEnded(result => removed.push(result));
    unsubscribe();
    scene.match.update(60);
    scene.health.takeDamage(100);
    scene.match.update(60);
    assert.deepEqual(received, [{ outcome: 'survived' }]);
    assert.deepEqual(removed, []);
});

test('listeners see combat already halted when ended is sent', t => {
    const scene = matchScene(t);
    let haltedWhenEnded = null;
    scene.match.onEnded(() => { haltedWhenEnded = scene.combat.halted; });
    scene.match.update(60);
    assert.equal(haltedWhenEnded, true);
});

test('a destroyed match no longer listens for player death', t => {
    const scene = matchScene(t);
    scene.match.onDestroy();
    scene.health.takeDamage(100);
    assert.equal(scene.match.result, null);
    assert.equal(scene.combat.halted, false);
});

test('a match without its references or with an invalid survival time fails on load', () => {
    const scene = arena(1);
    const create = (combat, player, survivalSeconds = 60) => {
        const match = new Node('World').addComponent(MatchController);
        Object.assign(match, { combat, player });
        match.configure({ survivalSeconds });
        return () => match.onLoad();
    };
    assert.throws(create(scene.combat, scene.player), /player with PlayerController/);
    scene.player.addComponent(PlayerController);
    assert.throws(create(null, scene.player), /missing its combat reference/);
    assert.throws(create(scene.combat, null), /player with PlayerController/);
    assert.throws(create(scene.combat, scene.player, 0), /received 0/);
});

test('restart reloads the current scene and ignores repeats while loading', t => {
    const scene = matchScene(t);
    director.loads.length = 0;
    scene.match.restart();
    scene.match.restart();
    assert.deepEqual(director.loads.map(load => load.name), ['game']);
});

test('a failed restart is logged and a later restart can try again', async t => {
    const scene = matchScene(t);
    director.loads.length = 0; loggedErrors.length = 0;
    scene.match.restart();
    director.loads[0].onLaunched(new Error('missing scene'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(loggedErrors.length, 1);
    assert.match(loggedErrors[0][0], /game/);
    scene.match.restart();
    assert.equal(director.loads.length, 2);
});

test('restart without a running scene throws', t => {
    const scene = matchScene(t);
    const running = director.scene;
    director.scene = null;
    t.after(() => { director.scene = running; });
    assert.throws(() => scene.match.restart(), /scene/);
});

const { HudView } = load('ui/hud/HudView.ts');
const { HudController } = load('ui/hud/HudController.ts');
const { MatchResultPopup } = load('ui/popups/MatchResultPopup.ts');
const { MatchResultController } = load('ui/popups/MatchResultController.ts');

function hudView() {
    const view = new Node('HUD').addComponent(HudView);
    view.healthBar = new Node('HealthBar').addComponent(ProgressBar);
    view.healthLabel = new Node('HealthLabel').addComponent(Label);
    view.timeLeftLabel = new Node('TimeLeft').addComponent(Label);
    view.dashDial = new Node('DashDial').addComponent(Sprite);
    view.onLoad();
    return view;
}
const hudScene = t => {
    const scene = matchScene(t);
    const view = hudView();
    const hud = view.node.addComponent(HudController);
    hud.match = scene.match; hud.player = scene.player; hud.view = view;
    hud.onLoad();
    return { ...scene, hud, view };
};
const shown = view => ({ progress: view.healthBar.progress, health: view.healthLabel.string,
    timeLeft: view.timeLeftLabel.string, dash: view.dashDial.fillRange });

test('the HUD shows full health, the full countdown and a ready dash on its first frame', t => {
    const scene = hudScene(t);
    scene.hud.update();
    assert.deepEqual(shown(scene.view), { progress: 1, health: '100 / 100', timeLeft: '1:00', dash: 1 });
});

test('the HUD follows damage and the match clock', t => {
    const scene = hudScene(t);
    scene.health.takeDamage(20);
    scene.match.update(1.5);
    scene.hud.update();
    assert.deepEqual(shown(scene.view), { progress: 0.8, health: '80 / 100', timeLeft: '0:59', dash: 1 });
});

test('the dash dial empties on a dash and refills over the cooldown', t => {
    const scene = hudScene(t);
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    releaseKey(KeyCode.KEY_D);
    scene.hud.update();
    assert.equal(scene.view.dashDial.fillRange, 0);
    scene.controller.update(0.1 + 0.5);
    scene.hud.update();
    assert.equal(scene.view.dashDial.fillRange, 0.5);
    scene.controller.update(0.5);
    scene.hud.update();
    assert.equal(scene.view.dashDial.fillRange, 1);
});

test('the HUD reads zero time once the player survives and an empty bar once the player dies', t => {
    const survived = hudScene(t);
    survived.match.update(60);
    survived.hud.update();
    assert.equal(survived.view.timeLeftLabel.string, '0:00');
    const defeated = hudScene(t);
    defeated.match.update(30);
    defeated.health.takeDamage(100);
    defeated.match.update(5);
    defeated.hud.update();
    assert.deepEqual(shown(defeated.view), { progress: 0, health: '0 / 100', timeLeft: '0:30', dash: 1 });
});

test('the HUD fails on load without its references or widgets', t => {
    const scene = matchScene(t);
    for (const missing of ['match', 'player', 'view']) {
        const hud = new Node('HUD').addComponent(HudController);
        Object.assign(hud, { match: scene.match, player: scene.player, view: hudView() }, { [missing]: null });
        assert.throws(() => hud.onLoad(), /HudController/, missing);
    }
    const view = new Node('HUD').addComponent(HudView);
    assert.throws(() => view.onLoad(), /dashDial/);
});

test('a popup without its restart button fails on load', () => {
    assert.throws(() => new Node('Popup').addComponent(MatchResultPopup).onLoad(), /restartButton/);
});

test('a match tears down after its player node was destroyed first, as a scene unload does', t => {
    const scene = matchScene(t);
    scene.player.destroyImmediate();
    assert.doesNotThrow(() => scene.match.onDestroy());
});

test('a popup tears down after its restart button was destroyed first, as a scene unload does', async () => {
    const popup = new Node('Popup').addComponent(MatchResultPopup);
    popup.restartButton = new Node('Restart').addComponent(Button);
    popup.onLoad();
    popup.restartButton.node.destroyImmediate();
    assert.doesNotThrow(() => popup.onDestroy());
});

const { UIView } = load('ui/core/UIView.ts');
const { UIRouter } = load('ui/core/UIRouter.ts');
const { UI_LAYERS } = load('ui/core/UIRoute.ts');
const { UIRoot } = load('ui/core/UIRoot.ts');
const { UIRoutes } = load('ui/UIRoutes.ts');
const UI_2D_LAYER = 1 << 25;
const UI_3D_LAYER = 1 << 23;
// Lets pending promise callbacks run.
const tick = () => new Promise(resolve => setImmediate(resolve));
// AssetService schedules the bundle request and handle delivery on promise continuations.
async function flushResources() {
    await tick();
    resources.flush();
    await tick();
}

class TestView extends UIView {
    opened = []; closedCount = 0;
    onOpen(data) { this.opened.push(data); }
    onClose() { this.closedCount++; }
    choose(result) { this.close(result); }
}
class StickyView extends TestView { get closesOnBack() { return false; } }

function routerScene() {
    const layers = {};
    for (const name of UI_LAYERS) { layers[name] = new Node(name); layers[name].layer = UI_3D_LAYER; }
    const loads = [];
    const router = new UIRouter(layers, prefabPath => new Promise((resolve, reject) => loads.push({ prefabPath, resolve, reject })));
    const prefab = (view, name = 'View') => new Prefab(name, () => {
        const root = new Node(name); root.layer = UI_2D_LAYER;
        const child = new Node('Child'); child.layer = UI_2D_LAYER; child.parent = root;
        root.addComponent(view);
        return root;
    });
    // Finishes the load at index with the prefab, as AssetService would, and returns the handle.
    const complete = async (index, asset) => {
        const handle = { asset, released: 0, release() { this.released++; } };
        loads[index].resolve(handle);
        await tick();
        return handle;
    };
    const shown = layer => layers[layer].children.filter(node => node.active);
    return { layers, loads, router, prefab, complete, shown };
}
const route = (prefabPath, layer, view) => ({ prefabPath, layer, view });

test('the router loads a view on open and shows it on its layer with the opener data', async () => {
    const { router, loads, prefab, complete, shown } = routerScene();
    router.open(route('ui/A', 'popup', TestView), { level: 3 });
    assert.deepEqual(loads.map(load => load.prefabPath), ['ui/A']);
    assert.deepEqual(shown('popup'), []);
    await complete(0, prefab(TestView));
    const [node] = shown('popup');
    assert.deepEqual(node.getComponent(TestView).opened, [{ level: 3 }]);
    assert.deepEqual([node.layer, node.children[0].layer], [UI_3D_LAYER, UI_3D_LAYER], 'drawn by the UI camera');
});

test('a view closing itself gives the opener its result and releases its prefab', async () => {
    const { router, prefab, complete, shown } = routerScene();
    const asset = prefab(TestView);
    const handle = router.open(route('ui/A', 'popup', TestView));
    const loaded = await complete(0, asset);
    const view = shown('popup')[0].getComponent(TestView);
    view.choose('accept');
    assert.equal(await handle.result, 'accept');
    assert.equal(view.closedCount, 1);
    assert.deepEqual(shown('popup'), []);
    assert.equal(view.node.valid, false);
    assert.equal(loaded.released, 1);
    assert.equal(asset.refs, 0);
    view.choose('again');
    assert.equal(view.closedCount, 1);
});

test('opening an open route returns its handle without loading it again', async () => {
    const { router, loads, prefab, complete, shown } = routerScene();
    const target = route('ui/A', 'popup', TestView);
    const first = router.open(target);
    assert.equal(router.open(target), first);
    await complete(0, prefab(TestView));
    assert.equal(router.open(target), first);
    assert.equal(loads.length, 1);
    assert.equal(shown('popup').length, 1);
});

test('the opener can dismiss a view, which resolves undefined', async () => {
    const { router, prefab, complete, shown } = routerScene();
    const handle = router.open(route('ui/A', 'popup', TestView));
    const loaded = await complete(0, prefab(TestView));
    handle.close();
    handle.close();
    assert.equal(await handle.result, undefined);
    assert.deepEqual(shown('popup'), []);
    assert.equal(loaded.released, 1);
});

test('a view dismissed while loading is never shown and its prefab is released on arrival', async () => {
    const { router, prefab, complete, shown } = routerScene();
    const handle = router.open(route('ui/A', 'popup', TestView));
    handle.close();
    assert.equal(await handle.result, undefined);
    const loaded = await complete(0, prefab(TestView));
    assert.deepEqual(shown('popup'), []);
    assert.equal(loaded.released, 1);
});

test('a failed load rejects the result and the route can be opened again', async () => {
    const { router, loads } = routerScene();
    const target = route('ui/A', 'popup', TestView);
    const handle = router.open(target);
    loads[0].reject(new Error('missing prefab'));
    await assert.rejects(handle.result, /missing prefab/);
    assert.notEqual(router.open(target), handle);
});

test('a prefab without the route view rejects and is released', async () => {
    const { router, prefab, complete, shown } = routerScene();
    const handle = router.open(route('ui/A', 'popup', StickyView));
    const rejected = assert.rejects(handle.result, /StickyView/);
    const loaded = await complete(0, prefab(TestView));
    await rejected;
    assert.deepEqual(shown('popup'), []);
    assert.equal(loaded.released, 1);
});

test('back dismisses the newest view on the highest layer first', async () => {
    const { router, prefab, complete, shown } = routerScene();
    const screen = router.open(route('ui/Screen', 'screen', TestView));
    const older = router.open(route('ui/Older', 'popup', TestView));
    const newer = router.open(route('ui/Newer', 'popup', TestView));
    for (let i = 0; i < 3; i++) await complete(i, prefab(TestView));
    const order = [];
    for (const [name, handle] of [['screen', screen], ['older', older], ['newer', newer]]) handle.result.then(() => order.push(name));
    while (router.back()) await tick();
    assert.deepEqual(order, ['newer', 'older', 'screen']);
    assert.deepEqual([...shown('screen'), ...shown('popup')], []);
});

test('a view that refuses back keeps it from the views below and stays open', async () => {
    const { router, prefab, complete, shown } = routerScene();
    router.open(route('ui/Popup', 'popup', TestView));
    router.open(route('ui/Loading', 'overlay', StickyView));
    await complete(0, prefab(TestView));
    await complete(1, prefab(StickyView));
    assert.equal(router.back(), true);
    assert.equal(shown('overlay').length, 1);
    assert.equal(shown('popup').length, 1);
});

test('back with nothing shown reports that nothing took it', () => {
    const { router } = routerScene();
    router.open(route('ui/Loading', 'overlay', TestView));
    assert.equal(router.back(), false);
});

test('a disposed router dismisses every view and refuses new ones', async () => {
    const { router, prefab, complete, shown } = routerScene();
    const shownHandle = router.open(route('ui/A', 'popup', TestView));
    const loadingHandle = router.open(route('ui/B', 'screen', TestView));
    await complete(0, prefab(TestView));
    router.dispose();
    assert.deepEqual(await Promise.all([shownHandle.result, loadingHandle.result]), [undefined, undefined]);
    assert.deepEqual(shown('popup'), []);
    assert.throws(() => router.open(route('ui/C', 'popup', TestView)), /shut down/);
});

function uiRoot(t) {
    const root = new Node('UIRoot').addComponent(UIRoot);
    for (const name of UI_LAYERS) {
        const layer = new Node(name); layer.layer = UI_3D_LAYER; layer.parent = root.node;
        root[`${name}Layer`] = layer;
    }
    root.onLoad(); root.onEnable();
    t.after(() => { root.onDisable(); root.onDestroy(); });
    return root;
}

test('the UI root persists across scenes and serves the router until destroyed', t => {
    assert.throws(() => UIRoot.router, /UIRoot prefab/);
    const root = uiRoot(t);
    assert.ok(director.persistRootNodes.includes(root.node));
    assert.ok(UIRoot.router instanceof UIRouter);
    root.onDisable(); root.onDestroy();
    assert.throws(() => UIRoot.router, /UIRoot prefab/);
});

test('a UI root in a scene loaded later removes itself and leaves the running one in charge', t => {
    const running = uiRoot(t);
    const router = UIRoot.router;
    const copy = new Node('UIRoot').addComponent(UIRoot);
    copy.onLoad(); copy.onEnable();
    assert.equal(copy.node.destroyCalls, 1);
    assert.deepEqual(director.persistRootNodes.filter(node => node === copy.node), []);
    copy.onDisable(); copy.onDestroy();
    assert.equal(UIRoot.router, router);
    assert.ok(running.node.valid);
});

test('a UI root without its layers fails on load', async () => {
    const root = new Node('UIRoot').addComponent(UIRoot);
    assert.throws(() => root.onLoad(), /overlayLayer/);
});

function registerPopup(prefabPath, name) {
    resources.assets.set(prefabPath, new Prefab(name, () => {
        const node = new Node(name);
        const popup = node.addComponent(MatchResultPopup);
        popup.restartButton = new Node('Restart').addComponent(Button);
        return node;
    }));
}
registerPopup(UIRoutes.matchSurvived.prefabPath, 'SurvivedPopup');
registerPopup(UIRoutes.matchDefeated.prefabPath, 'GameOverPopup');

const resultScene = t => {
    const scene = matchScene(t);
    const root = uiRoot(t);
    const results = new Node('MatchResult').addComponent(MatchResultController);
    results.match = scene.match;
    results.onLoad(); results.start();
    t.after(() => results.onDestroy());
    // Finishes resource loads, then loads the shown popups as Cocos activation would; the fake does not.
    const openPopups = async () => {
        await tick(); await flushResources(); await tick();
        return root.popupLayer.children.filter(node => node.active).map(node => {
            const popup = node.getComponent(MatchResultPopup);
            if (!popup.loaded) { popup.onLoad(); popup.loaded = true; }
            return popup;
        });
    };
    return { ...scene, root, results, openPopups };
};

test('no result popup opens while the match is running', async t => {
    const scene = resultScene(t);
    scene.match.update(30);
    assert.deepEqual(await scene.openPopups(), []);
    assert.deepEqual(resources.requests, []);
});

test('surviving opens the survived popup on the UI root popup layer', async t => {
    const scene = resultScene(t);
    scene.match.update(60);
    assert.deepEqual((await scene.openPopups()).map(popup => popup.node.name), ['SurvivedPopup']);
});

test('defeat opens the game over popup', async t => {
    const scene = resultScene(t);
    scene.health.takeDamage(100);
    assert.deepEqual((await scene.openPopups()).map(popup => popup.node.name), ['GameOverPopup']);
});

test('restart closes the popup and restarts the match', async t => {
    const scene = resultScene(t);
    scene.match.update(60);
    const [popup] = await scene.openPopups();
    director.loads.length = 0;
    popup.restartButton.node.emit(Button.EventType.CLICK);
    await tick();
    assert.deepEqual(director.loads.map(load => load.name), ['game']);
    assert.deepEqual(await scene.openPopups(), []);
    assert.equal(resources.assets.get(UIRoutes.matchSurvived.prefabPath).refs, 0);
});

test('back and escape cannot dismiss the result popup', async t => {
    const scene = resultScene(t);
    scene.match.update(60);
    await scene.openPopups();
    press(KeyCode.ESCAPE);
    scene.root.update();
    assert.equal((await scene.openPopups()).length, 1);
});

test('escape dismisses a view that allows back', async t => {
    const root = uiRoot(t);
    resources.assets.set('test/Plain', new Prefab('Plain', () => { const node = new Node('Plain'); node.addComponent(TestView); return node; }));
    const handle = UIRoot.router.open(route('test/Plain', 'screen', TestView));
    await tick(); await flushResources(); await tick();
    press(KeyCode.ESCAPE);
    root.update();
    assert.equal(await handle.result, undefined);
});

test('a scene unloading with its result popup open closes the popup', async t => {
    const scene = resultScene(t);
    scene.match.update(60);
    await scene.openPopups();
    scene.results.onDestroy();
    assert.deepEqual(await scene.openPopups(), []);
});

test('a result controller without its match fails on load, and outside boot fails on start', t => {
    assert.throws(() => new Node('MatchResult').addComponent(MatchResultController).onLoad(), /match/);
    const scene = matchScene(t);
    const results = new Node('MatchResult').addComponent(MatchResultController);
    results.match = scene.match;
    results.onLoad();
    assert.throws(() => results.start(), /UIRoot prefab/);
});

// Visual feedback: effects are plain prefabs here, so tests check where they spawn, not how they look.
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${actual} to be near ${expected}`);
const tint = scene => { const { r, g, b, a } = scene.player.getComponent(Sprite).color; return { r, g, b, a }; };
const named = (parent, name) => parent.children.filter(child => child.name === name);
// A bullet as PlayerBullet.prefab builds it: the view on the root, the sprites on an Art child it turns.
function viewedBullet(container, effects = {}) {
    const node = new Node('Bullet'); node.parent = container;
    node.addComponent(CombatBody).radiusPixels = 4;
    const flight = node.addComponent(ProjectileController);
    const art = new Node('Art'); art.parent = node;
    const view = node.addComponent(ProjectileView);
    Object.assign(view, { art, ...effects });
    view.onLoad();
    return { node, flight, art, view };
}

test('a projectile turns its art, not its root, to its travel direction', () => {
    for (const [direction, angle] of [[{ x: 0, y: 1 }, 0], [{ x: 1, y: 0 }, -90], [{ x: -1, y: 0 }, 90], [{ x: 0, y: -1 }, -180]]) {
        const { node, flight, art, view } = viewedBullet(new Node('Projectiles'));
        flight.initialize({ x: 0, y: 0 }, direction, { bounds, halted: false, getTargets: () => [] }, PROJECTILE, () => {});
        view.onEnable();
        near(art.angle, angle);
        assert.equal(node.angle, 0, 'the root stays unrotated');
    }
});

test('a projectile spawns its launch effect where it is fired and its impact effect where it stops', () => {
    const player = target();
    const container = new Node('Projectiles');
    const { node, flight, view } = viewedBullet(container, { launchEffect: new Prefab('Launch'), impactEffect: new Prefab('Impact') });
    // Detaches on release, as the projectile pool does.
    flight.initialize({ x: -100, y: 0 }, { x: 1, y: 0 }, { bounds, halted: false, getTargets: () => [player.snapshot] },
        PROJECTILE, () => node.removeFromParent());
    view.onEnable();
    assert.deepEqual(named(container, 'Launch')[0].position, { x: -100, y: 0, z: 0 });
    flight.lateUpdate(1);
    const [impact] = named(container, 'Impact');
    // The 4-pixel bullet stops where it touches the player's 24-pixel radius.
    near(impact.position.x, -28);
    assert.deepEqual(container.children.map(child => child.name), ['Launch', 'Impact']);
});

test('a projectile announces where it stopped and whether it hit', () => {
    const player = target();
    for (const [targets, hit, x] of [[[player.snapshot], true, -28], [[], false, 444]]) {
        const container = new Node('Projectiles');
        const node = new Node('Bullet'); node.parent = container;
        node.addComponent(CombatBody).radiusPixels = 4;
        const flight = node.addComponent(ProjectileController);
        const finishes = [];
        node.getComponent(ProjectileController).events.on(ProjectileController.FINISHED, finish => finishes.push({ finish, parent: node.parent }));
        flight.initialize({ x: -100, y: 0 }, { x: 1, y: 0 }, { bounds, halted: false, getTargets: () => targets }, PROJECTILE, () => {});
        flight.lateUpdate(10);
        assert.equal(finishes.length, 1);
        assert.equal(finishes[0].finish.hit, hit);
        near(finishes[0].finish.position.x, x);
        assert.equal(finishes[0].parent, container, 'listeners must still find the container');
    }
});

test('each attack fires the projectile prefab it names', () => {
    const scene = arena(1);
    scene.combat.start();
    const [shooter] = scene.spawn({ x: 100, y: 0 });
    scene.autoShoot.lateUpdate(0.5);
    behave(shooter, SingleShotAttack).getComponent(SingleShotAttack).update(2);
    assert.deepEqual(scene.bullets().map(bullet => bullet.name), ['PlayerBullet', 'EnemyBullet']);
});

test('combat starts without any projectile prefab of its own', () => {
    const scene = arena(1);
    assert.doesNotThrow(() => scene.combat.start());
    assert.equal('playerBulletPrefab' in scene.combat || 'enemyBulletPrefab' in scene.combat, false);
});

test('attacks reject a missing projectile prefab or one that cannot fly', () => {
    const flightless = new Prefab('Flightless', () => { const node = new Node('Flightless'); node.addComponent(CombatBody); return node; });
    for (const prefab of [null, flightless]) {
        const player = new Node('Player'); player.addComponent(HealthController);
        const autoShoot = player.addComponent(PlayerAutoShoot); autoShoot.projectilePrefab = prefab;
        autoShoot.configure(PLAYER_CONFIG.autoShoot);
        assert.throws(() => autoShoot.onLoad(), /PlayerAutoShoot requires a projectile prefab/);
        const shooter = enemy(target().context, []);
        const attack = shooter.addComponent(SingleShotAttack); attack.projectilePrefab = prefab;
        assert.throws(() => attack.onLoad(), /SingleShotAttack requires a projectile prefab/);
    }
});

test('health emits damaged with the damage result for each hit that lowers health, before died', () => {
    const node = new Node('Actor');
    const health = node.addComponent(HealthController); health.initialize(20);
    const events = [];
    node.getComponent(HealthController).events.on(HealthController.DAMAGED, result => events.push(result));
    node.getComponent(HealthController).events.on(HealthController.DIED, () => events.push('died'));
    health.takeDamage(0);
    health.setInvulnerable('test', true); health.takeDamage(5); health.setInvulnerable('test', false);
    assert.deepEqual(events, [], 'hits that change nothing must not emit');
    health.takeDamage(5); health.takeDamage(50); health.takeDamage(5);
    assert.deepEqual(events, [{ damageApplied: 5, died: false }, { damageApplied: 15, died: true }, 'died']);
});

test('a dash announces its start and end once each, including when death cuts it short', t => {
    const scene = dashScene(t);
    const events = [];
    scene.player.getComponent(PlayerDash).events.on(PlayerDash.STARTED, () => events.push('started'));
    scene.player.getComponent(PlayerDash).events.on(PlayerDash.ENDED, () => events.push('ended'));
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    scene.controller.update(0.05);
    scene.controller.update(0.2);
    scene.controller.update(0.9);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    releaseKey(KeyCode.KEY_D);
    scene.player.getComponent(HealthController).setInvulnerable('dash', false);
    scene.health.takeDamage(100);
    assert.deepEqual(events, ['started', 'ended', 'started', 'ended']);
});

test('a damaging hit tints the player until the flash ends, keeping the dash translucency', t => {
    const scene = dashScene(t);
    const flash = scene.player.getComponent(HitFlash);
    scene.health.takeDamage(10);
    assert.deepEqual(tint(scene), { r: 255, g: 80, b: 80, a: 255 });
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    assert.deepEqual(tint(scene), { r: 255, g: 80, b: 80, a: 128 });
    flash.update(0.12);
    assert.deepEqual(tint(scene), { r: 255, g: 255, b: 255, a: 128 });
    scene.controller.update(0.2);
    assert.deepEqual(tint(scene), { r: 255, g: 255, b: 255, a: 255 });
    releaseKey(KeyCode.KEY_D);
});

test('a hit absorbed during a dash does not flash the player', t => {
    const scene = dashScene(t);
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    scene.health.takeDamage(10);
    assert.deepEqual(tint(scene), { r: 255, g: 255, b: 255, a: 128 });
    releaseKey(KeyCode.KEY_D);
});

test('a dash shows the shield and bursts where it starts; death spawns the death effect where the player was', t => {
    const scene = dashScene(t);
    const [shield] = named(scene.player, 'Shield');
    assert.equal(shield.active, false, 'the shield starts hidden');
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    assert.equal(shield.active, true);
    assert.deepEqual(named(scene.floor, 'Burst').map(burst => burst.position), [{ x: 0, y: 0, z: 0 }]);
    scene.controller.update(0.2);
    releaseKey(KeyCode.KEY_D);
    assert.equal(shield.active, false);
    const { x, y } = scene.player.position;
    scene.health.takeDamage(100);
    assert.equal(scene.player.active, false);
    assert.deepEqual(named(scene.floor, 'Explosion').map(explosion => explosion.position), [{ x, y, z: 0 }]);
});

test('dash afterimages take the player sprite and size and sit behind the player', t => {
    const scene = dashScene(t);
    const visual = scene.player.getComponent(PlayerDashVisual);
    scene.player.getComponent(Sprite).spriteFrame = 'player-frame';
    visual.update(0.016);
    assert.equal(named(scene.floor, 'Ghost').length, 0, 'no afterimage before a dash');
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.016);
    visual.update(0.016);
    releaseKey(KeyCode.KEY_D);
    const [ghost] = named(scene.floor, 'Ghost');
    assert.equal(ghost.getComponent(Sprite).spriteFrame, 'player-frame');
    assert.deepEqual(ghost.getComponent(UITransform).contentSize, { width: 48, height: 48 });
    assert.ok(scene.floor.children.indexOf(ghost) < scene.floor.children.indexOf(scene.player));
});

test('the dash visual rejects an afterimage prefab without a sprite', () => {
    const player = new Node('Player');
    player.addComponent(UITransform); player.addComponent(Sprite);
    player.addComponent(SpriteTint).onLoad();
    const visual = player.addComponent(PlayerDashVisual);
    Object.assign(visual, { shield: new Node('Shield'), burstEffect: new Prefab('Burst'), afterimageEffect: new Prefab('Ghost') });
    assert.throws(() => visual.onLoad(), /afterimage prefab requires a Sprite/);
});

test('sprite tint restores the resting color as each override clears', () => {
    const node = new Node('Actor');
    node.addComponent(Sprite).color = new Color(10, 20, 30, 200);
    const spriteTint = node.addComponent(SpriteTint); spriteTint.onLoad();
    const color = () => { const { r, g, b, a } = node.getComponent(Sprite).color; return { r, g, b, a }; };
    spriteTint.setAlpha(50);
    spriteTint.setFlash(new Color(255, 0, 0, 0));
    assert.deepEqual(color(), { r: 255, g: 0, b: 0, a: 50 });
    spriteTint.setAlpha(null);
    assert.deepEqual(color(), { r: 255, g: 0, b: 0, a: 200 });
    spriteTint.setFlash(null);
    assert.deepEqual(color(), { r: 10, g: 20, b: 30, a: 200 });
    for (const alpha of [-1, 256, 1.5, Number.NaN]) assert.throws(() => spriteTint.setAlpha(alpha), /integer from 0 to 255/);
});

// Builds an enemy's art as its prefab does: the Visual child turns and scales; its Body child holds the tinted sprite.
function enemyArt(node) {
    const art = new Node('Visual'); art.parent = node;
    const body = new Node('Body'); body.parent = art;
    body.addComponent(Sprite);
    const tint = body.addComponent(SpriteTint); tint.onLoad();
    return { art, body, tint };
}
const rgb = node => { const { r, g, b } = node.getComponent(Sprite).color; return { r, g, b }; };

test('an enemy hit flash tints the sprite on its body child and restores it', () => {
    const node = enemy(target().context, []);
    const { body, tint } = enemyArt(node);
    const flash = node.addComponent(HitFlash);
    flash.tint = tint; flash.color = new Color(255, 60, 60); flash.durationSeconds = 0.1;
    flash.onLoad(); flash.onEnable();
    node.getComponent(HealthController).takeDamage(10);
    assert.deepEqual(rgb(body), { r: 255, g: 60, b: 60 });
    flash.update(0.1);
    assert.deepEqual(rgb(body), { r: 255, g: 255, b: 255 });
});

test('a hit flash with no sprite tint to drive fails on load', () => {
    const node = new Node('Actor'); node.addComponent(HealthController);
    assert.throws(() => node.addComponent(HitFlash).onLoad(), /SpriteTint/);
});

test('an enemy pops in when it appears and swells on each damaging hit', () => {
    const node = enemy(target().context, []);
    const { art } = enemyArt(node);
    const pop = node.addComponent(PopScale);
    Object.assign(pop, { target: art, popSeconds: 0.2, punchSeconds: 0.1, punchScale: 1.3 });
    pop.onLoad(); pop.onEnable();
    near(art.scale.x, 0);
    pop.update(0.2);
    assert.deepEqual(art.scale, { x: 1, y: 1, z: 1 });
    node.getComponent(HealthController).takeDamage(10);
    near(art.scale.x, 1.3);
    pop.update(0.1);
    assert.deepEqual(art.scale, { x: 1, y: 1, z: 1 });
    pop.onDestroy();
    node.getComponent(HealthController).takeDamage(10);
    assert.equal(art.scale.x, 1, 'a destroyed pop no longer listens');
});

test('enemy effects play its arrival and death in the floor, never in the enemy container', () => {
    const floor = new Node('Floor');
    const enemies = new Node('Enemies'); enemies.parent = floor;
    const node = enemy(target().context, []); node.parent = enemies; node.setPosition(40, -20);
    const effects = node.addComponent(EnemyEffects);
    effects.arrivalEffect = new Prefab('Arrival'); effects.deathEffect = new Prefab('Explosion');
    effects.onLoad(); effects.onEnable();
    const placed = name => floor.children.filter(child => child.name === name).map(child => child.position);
    assert.deepEqual(placed('Arrival'), [{ x: 40, y: -20, z: 0 }]);
    node.getComponent(HealthController).takeDamage(10);
    assert.deepEqual(placed('Explosion'), [], 'only the lethal hit explodes');
    node.getComponent(HealthController).takeDamage(20);
    assert.deepEqual(placed('Explosion'), [{ x: 40, y: -20, z: 0 }]);
    assert.equal(enemies.children.length, 0, 'effects never count toward the enemy limit');
});

test('enemy effects need a death effect; the arrival effect is optional', () => {
    const node = enemy(target().context, []);
    assert.throws(() => node.addComponent(EnemyEffects).onLoad(), /death effect/);
    const floor = new Node('Floor'); const enemies = new Node('Enemies'); enemies.parent = floor; node.parent = enemies;
    const effects = node.addComponent(EnemyEffects); effects.deathEffect = new Prefab('Explosion');
    effects.onLoad(); effects.onEnable();
    assert.equal(floor.children.length, 1, 'no arrival effect is spawned without one');
});

function chaserVisual(node) {
    const { art } = enemyArt(node);
    const thruster = new Node('Thruster'); thruster.parent = art;
    const visual = node.addComponent(ChaserVisual);
    Object.assign(visual, { art, thruster, turnDegreesPerSecond: 360 });
    visual.onLoad();
    return { visual, art, thruster };
}

test('a chaser snaps to its first heading, then turns toward new ones at its turn rate', () => {
    const node = enemy(target().context, []);
    const { visual, art, thruster } = chaserVisual(node);
    visual.lateUpdate(0.016);
    assert.equal(thruster.active, false, 'no thrust before it moves');
    node.setPosition(10, 0); visual.lateUpdate(0.1);
    near(art.angle, 0);
    assert.equal(thruster.active, true);
    node.setPosition(10, 10); visual.lateUpdate(0.1);
    near(art.angle, 36);
    visual.lateUpdate(0.1);
    near(art.angle, 36);
    assert.equal(thruster.active, false, 'a still chaser keeps its facing and cuts its thrust');
});

function shooterVisual(context) {
    const node = enemy(context, [SingleShotAttack]); node.setPosition(100, 0);
    const { art, body } = enemyArt(node);
    const charge = new Node('Charge'); charge.parent = art;
    const muzzle = new Node('Muzzle'); muzzle.parent = art;
    const visual = node.addComponent(ShooterVisual);
    Object.assign(visual, { art, body, charge, muzzle, turnDegreesPerSecond: 90, chargeShowsFrom: 0.5,
        muzzleSeconds: 0.1, recoilPixels: 4, recoilSeconds: 0.2 });
    visual.onLoad();
    return { node, attack: node.getComponent(SingleShotAttack), visual, art, body, charge, muzzle };
}

test('a shooter snaps its aim to the player, then tracks at its turn rate and holds without a target', () => {
    const player = target();
    const shooter = shooterVisual(player.context);
    shooter.visual.lateUpdate(0.016);
    near(shooter.art.angle, 180);
    player.snapshot.position = { x: 100, y: 100 };
    shooter.visual.lateUpdate(0.1);
    near(shooter.art.angle, 171);
    player.health.takeDamage(100);
    shooter.visual.lateUpdate(1);
    near(shooter.art.angle, 171);
});

test('a shooter glows late in its charge, then flashes its muzzle and recoils when it fires', () => {
    const player = target();
    const shooter = shooterVisual(player.context);
    shooter.attack.update(0.5); shooter.visual.lateUpdate(0);
    assert.equal(shooter.charge.active, false, 'no glow early in the charge');
    shooter.attack.update(1); shooter.visual.lateUpdate(0);
    assert.equal(shooter.charge.active, true);
    near(shooter.charge.scale.x, 0.5);
    player.snapshot.position = { x: 100, y: -100 };
    shooter.attack.update(0.5);
    near(shooter.art.angle, -90, 'the shot snaps the aim to where the bullet goes');
    assert.equal(shooter.muzzle.active, true);
    shooter.visual.lateUpdate(0);
    near(shooter.body.position.x, -4);
    assert.equal(shooter.charge.active, false);
    shooter.visual.lateUpdate(0.1);
    assert.equal(shooter.muzzle.active, false);
    near(shooter.body.position.x, -2);
    shooter.visual.lateUpdate(0.1);
    near(shooter.body.position.x, 0);
    shooter.visual.onDestroy();
    shooter.node.getComponent(SingleShotAttack).events.emit(SingleShotAttack.FIRED, { x: 1, y: 0 });
    assert.equal(shooter.muzzle.active, false, 'a destroyed visual no longer listens');
});

test('enemy visuals fail on load without their child references', () => {
    const node = enemy(target().context, [SingleShotAttack]);
    for (const Type of [PopScale, ChaserVisual, ShooterVisual]) {
        assert.throws(() => node.addComponent(Type).onLoad(), /requires/, Type.name);
    }
});

// One shipped config file as Cocos loads it: a JSON asset named after its file.
const shippedConfig = name => {
    const asset = new JsonAsset();
    asset.name = name;
    asset.json = JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../assets/resources/config/${name}.json`), 'utf8'));
    return asset;
};
// The game scene's tuned components, unconfigured and unloaded, with a GameplayConfigSource referencing them.
function configuredScene() {
    const floor = new Node('Floor'); floor.addComponent(UITransform);
    const player = new Node('Player'); player.parent = floor;
    const size = player.addComponent(UITransform); size.width = 48; size.height = 48;
    player.addComponent(HealthController);
    player.addComponent(CombatBody).radiusPixels = 24;
    player.addComponent(PlayerView);
    const controller = player.addComponent(PlayerController);
    const dash = player.addComponent(PlayerDash);
    const autoShoot = player.addComponent(PlayerAutoShoot);
    autoShoot.projectilePrefab = playerBullet;
    const spawner = floor.addComponent(EnemySpawnController);
    const createEnemy = () => {
        const node = new Node('ChaserEnemy');
        const enemySize = node.addComponent(UITransform); enemySize.width = 32; enemySize.height = 32;
        node.addComponent(CombatBody).radiusPixels = 16;
        node.addComponent(HealthController); node.addComponent(EnemyController);
        return node;
    };
    spawner.enemyPrefabs = [new Prefab('ChaserEnemy', createEnemy)];
    const match = new Node('World').addComponent(MatchController);
    Object.assign(match, { combat: floor.addComponent(CombatController), player });
    const source = new Node('World').addComponent(GameplayConfigSource);
    for (const name of ['match', 'player', 'enemies']) resources.assets.set('config/' + name, shippedConfig(name));
    const powerUps = floor.addComponent(PowerUpSpawnController);
    powerUps.pickupPrefab = pickupPrefab();
    Object.assign(source, { match, enemySpawner: spawner, powerUpSpawner: powerUps, player });
    return { source, match, spawner, powerUps, controller, dash, autoShoot, player };
}

test('the gameplay config source configures every scene component before it loads', async t => {
    const scene = configuredScene();
    scene.source.onLoad();
    assert.equal(scene.source.node.active, false);
    await flushResources();
    await new Promise(setImmediate);
    assert.equal(scene.source.node.active, true);
    t.after(() => scene.match.onDestroy());
    for (const component of [scene.match, scene.spawner, scene.powerUps, scene.controller, scene.dash, scene.autoShoot]) {
        assert.doesNotThrow(() => component.onLoad(), component.constructor.name);
    }
    assert.equal(scene.match.remainingSeconds, 60);
    assert.equal(scene.player.getComponent(HealthController).maxHealth, 100);
    assert.equal(scene.dash.readiness, 1);
});

test('the HUD waits for player health while gameplay config loads, then shows live values', async t => {
    const scene = configuredScene();
    const view = hudView();
    const hud = view.node.addComponent(HudController);
    Object.assign(hud, { match: scene.match, player: scene.player, view });
    scene.source.onLoad();
    hud.onLoad();
    const beforeLoad = shown(view);
    for (let frame = 0; frame < 3; frame++) hud.update();
    assert.deepEqual(shown(view), beforeLoad);

    await flushResources();
    await new Promise(setImmediate);
    t.after(() => scene.match.onDestroy());
    scene.match.onLoad();
    scene.controller.onLoad();
    scene.dash.onLoad();
    hud.update();
    assert.deepEqual(shown(view), { progress: 1, health: '100 / 100', timeLeft: '1:00', dash: 1 });

    scene.player.getComponent(HealthController).takeDamage(20);
    scene.match.update(1.5);
    hud.update();
    assert.deepEqual(shown(view), { progress: 0.8, health: '80 / 100', timeLeft: '0:59', dash: 1 });
});

test('failed gameplay config loading leaves the world inactive with a diagnostic', async () => {
    const scene = configuredScene();
    resources.assets.delete('config/player');
    const count = loggedErrors.length;
    scene.source.onLoad();
    await flushResources();
    await new Promise(setImmediate);
    assert.equal(scene.source.node.active, false);
    assert.equal(loggedErrors.length, count + 1);
    assert.match(loggedErrors.at(-1)[1].message, /config\/player/);
});

test('invalid gameplay config leaves the world inactive before component configuration', async () => {
    const scene = configuredScene();
    resources.assets.get('config/player').json.maxHealth = 0;
    scene.source.onLoad();
    await flushResources();
    await new Promise(setImmediate);
    assert.equal(scene.source.node.active, false);
    assert.match(loggedErrors.at(-1)[1].message, /player.maxHealth/);
});

test('a tuned component fails on load without its gameplay config and rejects a second configure', async () => {
    const scene = configuredScene();
    for (const component of [scene.match, scene.spawner, scene.powerUps, scene.controller, scene.dash, scene.autoShoot]) {
        assert.throws(() => component.onLoad(), /has no gameplay config\. GameplayConfigSource must configure it/, component.constructor.name);
    }
    scene.source.onLoad();
    await flushResources();
    await new Promise(setImmediate);
    scene.source.onLoad();
    await flushResources();
    await new Promise(setImmediate);
    assert.match(loggedErrors.at(-1)[1].message, /is already configured/);
});

test('an enemy prefab without a gameplay config entry fails the spawner on load, naming it', async () => {
    const scene = configuredScene();
    scene.spawner.enemyPrefabs[0].name = 'Renamed';
    scene.source.onLoad();
    await flushResources();
    await new Promise(setImmediate);
    assert.throws(() => scene.spawner.onLoad(), /Enemy prefab "Renamed" has no entry under prefabs in enemies\.json; it has: ChaserEnemy, ShooterEnemy\./);
});

test('an enemy behaviour without its config section fails on load, naming the enemy and section', () => {
    const config = Object.freeze({ ...enemyConfig('ShooterEnemy'), chase: null });
    const node = enemy(target().context, [], config);
    const chase = node.addComponent(ChaseMovement);
    assert.throws(() => chase.onLoad(), /Enemy "ShooterEnemy" has ChaseMovement but enemies\.json has no prefabs\.ShooterEnemy\.chase\./);
});

test('an enemy fails on activation when it was not initialized with its gameplay config', () => {
    const node = new Node('Enemy');
    node.addComponent(HealthController);
    const controller = node.addComponent(EnemyController);
    controller.onLoad();
    assert.throws(() => controller.onEnable(), /must be initialized with its gameplay config/);
});

test('each projectile takes speed, damage and lifetime from the attack that fired it', () => {
    const scene = arena(1);
    scene.combat.start();
    const slow = { speedPixelsPerSecond: 100, damage: 7, lifetimeSeconds: 2 };
    const config = Object.freeze({ ...enemyConfig('Enemy'), singleShot: { intervalSeconds: 2, projectile: slow } });
    const shooter = enemy(scene.combat, [SingleShotAttack], config);
    shooter.parent = scene.floor; shooter.setPosition(150, 0);
    shooter.getComponent(SingleShotAttack).update(2);
    const [bullet] = scene.bullets();
    flyAll(scene, 0.5);
    assert.equal(bullet.position.x, 100, 'moved at 100 pixels per second');
    flyAll(scene, 1);
    assert.equal(scene.health.currentHealth, 93);
    const shortLived = { speedPixelsPerSecond: 100, damage: 7, lifetimeSeconds: 0.5 };
    scene.combat.fireProjectile(enemyBullet, shortLived, { x: 0, y: 100 }, { x: 1, y: 0 });
    const [stray] = scene.bullets();
    flyAll(scene, 0.4);
    assert.equal(stray.active, true);
    flyAll(scene, 0.2);
    assert.equal(stray.active, false, 'removed when its half-second lifetime ends');
});

// Pooling: finished projectiles, effects and dead enemies are reused, and every reuse starts afresh.

test('every projectile in a frame shares one enemy list, collected again after a death or in a new frame', t => {
    const scene = arena(2);
    scene.combat.start();
    const [first, second] = scene.spawn({ x: 100, y: 0 }, { x: -100, y: 0 });
    director.pinnedFrame = 1; t.after(() => { director.pinnedFrame = null; });
    const targets = scene.spawner.getLivingTargets();
    assert.equal(targets.length, 2);
    assert.equal(scene.spawner.getLivingTargets(), targets, 'the same frame reuses the list');
    first.getComponent(HealthController).takeDamage(30);
    assert.deepEqual(scene.spawner.getLivingTargets().map(target => target.health), [second.getComponent(HealthController)],
        'a death drops the enemy within the frame');
    second.setPosition(-50, 0);
    director.pinnedFrame = 2;
    assert.deepEqual(scene.spawner.getLivingTargets()[0].position, { x: -50, y: 0 }, 'a new frame reads current positions');
});

test('a bullet later in the frame flies past an enemy an earlier bullet killed', t => {
    const scene = arena(1);
    scene.combat.start();
    const [enemy] = scene.spawn({ x: 100, y: 0 });
    enemy.getComponent(HealthController).takeDamage(20);
    scene.autoShoot.lateUpdate(0.5); scene.autoShoot.lateUpdate(0.5);
    assert.equal(scene.bullets().length, 2);
    director.pinnedFrame = 1; t.after(() => { director.pinnedFrame = null; });
    flyAll(scene, 1);
    assert.equal(enemy.getComponent(EnemyController).isDead, true);
    assert.equal(scene.bullets().length, 1, 'the second bullet is still flying');
});

test('a killed enemy is reused for the next spawn of its prefab, starting a fresh life', () => {
    const scene = arena(1);
    scene.combat.start();
    const [enemy] = scene.spawn({ x: 100, y: 0 });
    enemy.getComponent(HealthController).takeDamage(30);
    assert.equal(scene.enemies().length, 0);
    assert.equal(enemy.active, false);
    const [again] = scene.spawn({ x: -100, y: 0 });
    assert.equal(again, enemy, 'the same node comes back');
    const health = again.getComponent(HealthController);
    assert.equal(health.currentHealth, 30);
    assert.equal(again.getComponent(EnemyController).combatContext, scene.combat);
    assert.equal(scene.spawner.getLivingTargets().length, 1);
    health.takeDamage(30);
    assert.equal(scene.enemies().length, 0, 'the reused enemy dies and frees its slot again');
});

test('a reused enemy starts its next life with its contact cooldown ready and its shot uncharged', () => {
    const player = target();
    const node = enemy(player.context, [ContactDamage, SingleShotAttack]);
    const contact = node.getComponent(ContactDamage);
    const attack = node.getComponent(SingleShotAttack);
    contact.lateUpdate(0);
    attack.update(1.5);
    assert.equal(player.health.currentHealth, 90);
    assert.equal(attack.chargeProgress, 0.75);
    node.getComponent(HealthController).takeDamage(30);
    assert.equal(node.getComponent(EnemyController).combatContext, null, 'a released enemy has no context');
    node.getComponent(EnemyController).initialize(player.context, enemyConfig('Enemy'), () => {});
    node.active = true;
    assert.equal(node.getComponent(HealthController).currentHealth, 30);
    assert.equal(attack.chargeProgress, 0);
    contact.lateUpdate(0);
    assert.equal(player.health.currentHealth, 80, 'contact hits at once again');
});

test('a reused enemy looks new: untinted, popping in, facing as authored, with its arrival effect again', () => {
    const floor = new Node('Floor');
    const enemies = new Node('Enemies'); enemies.parent = floor;
    const node = enemy(target().context, []); node.parent = enemies; node.setPosition(40, -20);
    const { art, body, tint } = enemyArt(node);
    const thruster = new Node('Thruster'); thruster.parent = art;
    const flash = node.addComponent(HitFlash); flash.tint = tint;
    const pop = node.addComponent(PopScale); pop.target = art;
    const chaser = node.addComponent(ChaserVisual); Object.assign(chaser, { art, thruster });
    const effects = node.addComponent(EnemyEffects);
    effects.arrivalEffect = new Prefab('Arrival'); effects.deathEffect = new Prefab('Explosion');
    for (const component of [flash, pop, chaser, effects]) { component.onLoad(); component.onEnable(); }
    pop.update(1);
    node.setPosition(60, -20); chaser.lateUpdate(0.016); chaser.lateUpdate(0.016);
    node.setPosition(60, 0); chaser.lateUpdate(0.016);
    assert.notEqual(art.angle, 0);
    assert.equal(thruster.active, true);
    node.getComponent(HealthController).takeDamage(30);
    assert.notDeepEqual(rgb(body), { r: 255, g: 255, b: 255 }, 'the lethal hit flashes');
    node.getComponent(EnemyController).initialize(target().context, enemyConfig('Enemy'), () => {});
    node.parent = enemies; node.setPosition(-30, 10);
    node.active = true;
    assert.deepEqual(rgb(body), { r: 255, g: 255, b: 255 });
    near(art.scale.x, 0);
    assert.equal(art.angle, 0);
    assert.equal(thruster.active, false);
    assert.deepEqual(named(floor, 'Arrival').map(arrival => arrival.position), [{ x: 40, y: -20, z: 0 }, { x: -30, y: 10, z: 0 }]);
});

test('a finished projectile is reused for the next shot of its prefab, with a fresh flight', () => {
    const scene = arena(1);
    scene.combat.start();
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: -100, y: 0 }, { x: 1, y: 0 });
    const [first] = scene.bullets();
    flyAll(scene, 1);
    assert.equal(scene.health.currentHealth, 90);
    assert.equal(scene.bullets().length, 0);
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: 100, y: 0 }, { x: -1, y: 0 });
    assert.deepEqual(scene.bullets(), [first], 'the same node comes back');
    assert.deepEqual(first.position, { x: 100, y: 0, z: 0 });
    flyAll(scene, 1);
    assert.equal(scene.health.currentHealth, 80);
    scene.combat.fireProjectile(playerBullet, PROJECTILE, { x: 100, y: 0 }, { x: -1, y: 0 });
    assert.notEqual(scene.bullets()[0], first, 'another prefab has its own pool');
});

test('a reused projectile turns to its new direction and plays its launch effect again', () => {
    const scene = arena(1);
    scene.combat.start();
    const viewed = new Prefab('Viewed', () => {
        const node = new Node('Viewed'); node.addComponent(CombatBody).radiusPixels = 4;
        node.addComponent(ProjectileController);
        const art = new Node('Art'); art.parent = node;
        Object.assign(node.addComponent(ProjectileView), { art, launchEffect: new Prefab('Launch') });
        return node;
    });
    scene.combat.fireProjectile(viewed, PROJECTILE, { x: 0, y: 100 }, { x: 0, y: -1 });
    const [bullet] = scene.bullets();
    // Only the bullet flies; its launch effect shares the container.
    bullet.getComponent(ProjectileController).lateUpdate(1);
    scene.combat.fireProjectile(viewed, PROJECTILE, { x: 100, y: 0 }, { x: 0, y: 1 });
    assert.equal(scene.bullets().find(child => child.name === 'Viewed'), bullet);
    near(bullet.children[0].angle, 0);
    assert.deepEqual(named(scene.floor.children.find(child => child.name === 'Projectiles'), 'Launch').map(launch => launch.position),
        [{ x: 0, y: 100, z: 0 }, { x: 100, y: 0, z: 0 }]);
});

// A FadeOutEffect prefab: fades from 200 opacity at scale 1 to scale 2 over 0.2 seconds.
const fadingEffect = name => new Prefab(name, () => {
    const node = new Node(name); node.addComponent(UIOpacity);
    Object.assign(node.addComponent(FadeOutEffect), { durationSeconds: 0.2, startScale: 1, endScale: 2, startOpacity: 200 });
    return node;
});

test('a finished one-shot effect is reused for the next play of its prefab, from the start and on top', () => {
    const parent = new Node('Floor');
    const prefab = fadingEffect('Spark');
    const first = spawnEffect(prefab, parent, 10, 20);
    assert.equal(first.getComponent(UIOpacity).opacity, 200);
    first.getComponent(FadeOutEffect).update(0.2);
    assert.equal(first.active, false);
    assert.deepEqual(named(parent, 'Spark'), []);
    assert.equal(first.destroyCalls, undefined, 'kept for reuse');
    new Node('Other').parent = parent;
    const second = spawnEffect(prefab, parent, -5, 7);
    assert.equal(second, first);
    assert.deepEqual(second.position, { x: -5, y: 7, z: 0 });
    assert.equal(parent.children.at(-1), second, 'drawn above the parent\'s other children');
    assert.equal(second.getComponent(UIOpacity).opacity, 200);
    assert.deepEqual(second.scale, { x: 1, y: 1, z: 1 });
});

test('a one-shot effect outside any pool destroys itself when it has faded', () => {
    const node = fadingEffect('Loose').create();
    const fade = node.getComponent(FadeOutEffect);
    fade.onLoad(); fade.onEnable();
    fade.update(0.2);
    assert.equal(node.destroyCalls, 1);
});

test('a pooled spawn whose setup fails leaves nothing behind in the parent', () => {
    const parent = new Node('Enemies');
    const pool = new PoolService(new Prefab('Enemy'), { maxIdle: 1 });
    assert.throws(() => pool.spawn(parent, () => { throw new Error('bad setup'); }), /bad setup/);
    assert.equal(parent.children.length, 0);
});

test('scene teardown destroys idle projectiles and enemies and releases their prefabs', () => {
    const scene = arena(1);
    scene.combat.start();
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: -100, y: 0 }, { x: 1, y: 0 });
    const [bullet] = scene.bullets();
    flyAll(scene, 1);
    const [enemy] = scene.spawn({ x: 100, y: 0 });
    enemy.getComponent(HealthController).takeDamage(30);
    const enemyPrefab = scene.spawner.enemyPrefabs[0];
    assert.equal(bullet.valid && enemy.valid, true, 'idle, not destroyed');
    scene.combat.onDestroy(); scene.spawner.onDestroy();
    assert.equal(bullet.valid, false);
    assert.equal(enemy.valid, false);
    assert.equal(enemyPrefab.refs, 0);
});

test('scene teardown does not destroy containers the unload already destroyed', () => {
    const scene = arena(1);
    scene.combat.start();
    const containers = ['Enemies', 'Projectiles', 'PowerUps'].map(name => scene.floor.children.find(child => child.name === name));
    for (const container of containers) container.destroyImmediate();
    scene.combat.onDestroy(); scene.spawner.onDestroy(); scene.powerUps.onDestroy();
    // The engine warns about each second destroy of the same node.
    assert.deepEqual(containers.map(container => container.destroyCalls), [undefined, undefined, undefined]);
});

// Counts how often prefab is instantiated from now on.
function counted(prefab) {
    const create = prefab.create;
    prefab.created = 0;
    prefab.create = () => { prefab.created++; return create(); };
    return prefab;
}

test('a prewarmed pool spawns its idle nodes before instantiating, and fills no further than maxIdle', () => {
    const prefab = counted(new Prefab('Spark'));
    const pool = new PoolService(prefab, { maxIdle: 2 });
    pool.prewarm(3);
    assert.equal(prefab.created, 2);
    pool.prewarm(2);
    assert.equal(prefab.created, 2, 'already full');
    const parent = new Node('Floor');
    pool.spawn(parent); pool.spawn(parent);
    assert.equal(prefab.created, 2);
    pool.spawn(parent);
    assert.equal(prefab.created, 3);
});

test('prewarmed nodes stay detached and unloaded until they are spawned', () => {
    class Probe extends Component { onLoad() {} }
    const instances = [];
    const pool = new PoolService(new Prefab('Enemy', () => {
        const node = new Node('Enemy'); node.addComponent(Probe); instances.push(node); return node;
    }), { maxIdle: 1 });
    instances.length = 0;
    pool.prewarm(1);
    const [idle] = instances;
    assert.ok(!idle.parent, "detached");
    assert.notEqual(idle.getComponent(Probe).loaded, true);
    assert.equal(pool.spawn(new Node('Enemies')), idle);
    assert.equal(idle.getComponent(Probe).loaded, true);
});

test('a pool refuses a prewarm count that is negative or fractional, and a prewarm once disposed', () => {
    const pool = new PoolService(new Prefab('Spark'), { maxIdle: 2 });
    assert.throws(() => pool.prewarm(-1), /nonnegative integer; received -1/);
    assert.throws(() => pool.prewarm(1.5), /nonnegative integer; received 1.5/);
    pool.dispose();
    assert.throws(() => pool.prewarm(1), /disposed/);
});

test('combat start creates the fight\'s enemies, projectiles and effects ahead of play, out of the scene', () => {
    const launch = counted(new Prefab('Launch')), impact = counted(new Prefab('Impact'));
    const shot = counted(new Prefab('Shot', () => {
        const node = new Node('Shot'); node.addComponent(CombatBody).radiusPixels = 4; node.addComponent(ProjectileController);
        const art = new Node('Art'); art.parent = node;
        Object.assign(node.addComponent(ProjectileView), { art, launchEffect: launch, impactEffect: impact });
        return node;
    }));
    const arrival = counted(new Prefab('Arrival')), death = counted(new Prefab('Death'));
    const scene = arena(2, { controlled: true, decorateEnemy: node => {
        node.addComponent(SingleShotAttack).projectilePrefab = shot;
        Object.assign(node.addComponent(EnemyEffects), { arrivalEffect: arrival, deathEffect: death });
    } });
    const enemyPrefab = counted(scene.spawner.enemyPrefabs[0]);
    const playerShot = counted(bulletPrefab('PlayerShot'));
    scene.autoShoot.projectilePrefab = playerShot;
    const dashVisual = scene.player.getComponent(PlayerDashVisual);
    const [burst, ghost] = [counted(dashVisual.burstEffect), counted(dashVisual.afterimageEffect)];
    const explosion = counted(scene.player.getComponent(PlayerDeathEffect).effect);
    const floorChildren = [...scene.floor.children];
    scene.combat.start();
    assert.deepEqual([enemyPrefab, shot, playerShot].map(prefab => prefab.created), [2, 16, 16]);
    assert.deepEqual([launch, impact, arrival, death, burst, ghost, explosion].map(prefab => prefab.created), [8, 8, 8, 8, 8, 8, 8]);
    assert.deepEqual(scene.floor.children.filter(child => !floorChildren.includes(child)).map(child => child.name), ['Projectiles']);
    assert.deepEqual(scene.bullets(), [], 'idle until fired');
    // Play uses what was prewarmed, in the parents each component spawns into.
    const [first] = scene.spawn({ x: 100, y: 0 }, { x: -100, y: 0 });
    scene.combat.fireProjectile(shot, PROJECTILE, { x: 0, y: 100 }, { x: 0, y: -1 });
    first.getComponent(HealthController).takeDamage(30);
    scene.health.takeDamage(100);
    const created = [enemyPrefab, shot, launch, arrival, death, explosion].map(prefab => prefab.created);
    assert.deepEqual(created, [2, 16, 8, 8, 8, 8]);
    assert.equal(named(scene.floor, 'Arrival').length, 2);
    assert.equal(named(scene.floor.children.find(child => child.name === 'Projectiles'), 'Launch').length, 1);
});

test('combat refuses a player that is not a direct child of the floor', async () => {
    const scene = arena(1);
    const holder = new Node('Holder'); holder.parent = scene.floor; scene.player.parent = holder;
    assert.throws(() => scene.combat.start(), /player "Player" to be a direct child of the floor "Floor"/);
});

const stepPickups = (scene, seconds) => {
    for (const pickup of [...scene.pickups()]) pickup.getComponent(PowerUpPickup).lateUpdate(seconds);
};
// Waits out the spawn interval and returns the one new pickup.
const placePickup = scene => {
    scene.powerUps.update(POWER_UP_CONFIG.intervalSeconds);
    assert.equal(scene.pickups().length, 1);
    return scene.pickups()[0];
};
const standOn = (scene, pickup) => scene.player.setPosition(pickup.position.x, pickup.position.y);

test('a power-up appears after its interval, wholly on the floor and away from the player', () => {
    const scene = arena(1);
    scene.combat.start();
    scene.powerUps.update(9.9);
    assert.equal(scene.pickups().length, 0);
    // The placement is random, so check it over many pickups; each expires to make room for the next.
    for (let i = 0; i < 50; i++) {
        const { x, y } = placePickup(scene).position;
        assert.ok(Math.abs(x) <= 448 - 12 && Math.abs(y) <= 240 - 12, `inside the floor at ${x}, ${y}`);
        assert.ok(Math.hypot(x, y) >= 120, `away from the player at ${x}, ${y}`);
        stepPickups(scene, POWER_UP_CONFIG.lifetimeSeconds);
        assert.equal(scene.pickups().length, 0);
    }
});

test('combat prewarms one pickup, and pickups draw beneath the enemies', () => {
    const scene = arena(1);
    const created = counted(scene.powerUps.pickupPrefab);
    scene.combat.start();
    assert.equal(created.created, 1);
    placePickup(scene);
    assert.equal(created.created, 1, 'the prewarmed pickup is used');
    const names = scene.floor.children.map(child => child.name);
    assert.ok(names.indexOf('PowerUps') < names.indexOf('Enemies'), names.join(', '));
});

test('touching a power-up takes it and fires the spread at twice the rate for 5 seconds', () => {
    const scene = arena(1);
    scene.combat.start();
    const pickup = placePickup(scene);
    standOn(scene, pickup);
    const { x, y } = scene.player.position;
    scene.spawn({ x: x > 0 ? x - 100 : x + 100, y });
    stepPickups(scene, 0);
    assert.equal(scene.pickups().length, 0);
    assert.equal(scene.autoShoot.boostRemainingSeconds, 5);
    scene.autoShoot.lateUpdate(0.25);
    assert.equal(scene.bullets().length, 3);
    scene.autoShoot.lateUpdate(0.25);
    assert.equal(scene.bullets().length, 6);
    for (let i = 0; i < 18; i++) scene.autoShoot.lateUpdate(0.25);
    assert.equal(scene.autoShoot.boostRemainingSeconds, 0);
    const count = scene.bullets().length;
    scene.autoShoot.lateUpdate(0.5);
    assert.equal(scene.bullets().length, count + 1);
});

test('an untouched power-up expires after its lifetime, and the next comes a full interval later', () => {
    const scene = arena(1);
    scene.combat.start();
    placePickup(scene);
    scene.powerUps.update(100);
    assert.equal(scene.pickups().length, 1, 'one at most');
    stepPickups(scene, 7.9);
    assert.equal(scene.pickups().length, 1);
    stepPickups(scene, 0.1);
    assert.equal(scene.pickups().length, 0);
    assert.equal(scene.autoShoot.boostRemainingSeconds, 0);
    scene.powerUps.update(9.9);
    assert.equal(scene.pickups().length, 0);
    scene.powerUps.update(0.1);
    assert.equal(scene.pickups().length, 1);
});

test('a dead player takes no power-up and cannot be boosted', () => {
    const scene = arena(1);
    scene.combat.start();
    const pickup = placePickup(scene);
    scene.health.takeDamage(100);
    standOn(scene, pickup);
    stepPickups(scene, 0);
    assert.equal(scene.pickups().length, 1);
    scene.autoShoot.activateBoost();
    assert.equal(scene.autoShoot.boostRemainingSeconds, 0);
});

test('halted combat neither places, expires nor hands out power-ups', () => {
    const scene = arena(1);
    scene.combat.start();
    const pickup = placePickup(scene);
    scene.combat.halt();
    standOn(scene, pickup);
    stepPickups(scene, 100);
    assert.equal(scene.pickups().length, 1);
    assert.equal(scene.autoShoot.boostRemainingSeconds, 0);
    scene.powerUps.update(100);
    assert.deepEqual(scene.pickups(), [pickup]);
});

test('a dashing player still takes a power-up', t => {
    const scene = dashScene(t);
    scene.combat.start();
    const pickup = placePickup(scene);
    holdKey(KeyCode.KEY_D);
    press(KeyCode.SPACE);
    scene.controller.update(0.05);
    releaseKey(KeyCode.KEY_D);
    assert.equal(scene.player.getComponent(CombatBody).isIntangible, true);
    standOn(scene, pickup);
    stepPickups(scene, 0);
    assert.equal(scene.autoShoot.boostRemainingSeconds, 5);
});

test('scene teardown removes every power-up', () => {
    const scene = arena(1);
    scene.combat.start();
    const pickup = placePickup(scene);
    const container = scene.floor.children.find(child => child.name === 'PowerUps');
    scene.powerUps.onDestroy();
    assert.equal(pickup.valid, false);
    assert.equal(container.valid, false);
});

test('a power-up spawner refuses a pickup prefab without its components and a second context', () => {
    const floor = new Node('Floor'); floor.addComponent(UITransform);
    const powerUps = floor.addComponent(PowerUpSpawnController);
    powerUps.pickupPrefab = new Prefab('Bare');
    powerUps.configure(POWER_UP_CONFIG);
    assert.throws(() => powerUps.onLoad(), /pickup prefab with CombatBody and PowerUpPickup/);
    const context = { halted: false, getPlayer: () => null, collect() {} };
    powerUps.initialize(context);
    assert.throws(() => powerUps.initialize(context), /already initialized/);
});

test('boosting auto-shoot before it loads throws', () => {
    const autoShoot = new Node('Player').addComponent(PlayerAutoShoot);
    assert.throws(() => autoShoot.activateBoost(), /must load before it is boosted/);
});

const { ShotSound } = load('audio/ShotSound.ts');
const { GameAudioController } = load('audio/GameAudioController.ts');
const { AUDIO_CUES: GAME_AUDIO_CUES } = load('audio/AudioCuePolicy.ts');
const { SoundEffects } = loadFile(path.resolve(__dirname, '../../assets/framework/services/audio/SoundEffects.ts'));

async function audioScene(t, { unlock = true, loadClips = true, loadBank = true, freshBrowser = true } = {}) {
    // Each fixture represents a new browser session unless testing a scene reload.
    if (freshBrowser) GameAudioController.browserActivated = false;
    audioPlays.length = 0;
    const scene = matchScene(t);
    const audio = scene.match.node.addComponent(GameAudioController);
    Object.assign(audio, { combat: scene.combat, match: scene.match });
    const bank = Object.fromEntries(GAME_AUDIO_CUES.map(cue => [cue, 'sfx/' + cue]));
    bank.gameplayMusic = 'music/arena';
    resources.assets.set(bank.gameplayMusic, new AudioClip('arena'));
    resources.assets.set('config/sound-bank', Object.assign(new JsonAsset(), { json: bank }));
    for (const cue of GAME_AUDIO_CUES) resources.assets.set(bank[cue], new AudioClip(cue));
    audio.onLoad(); audio.onEnable();
    if (loadBank) await flushResources();
    if (loadBank && loadClips) await flushResources();
    if (unlock) audio.enableSound();
    t.after(() => audio.onDestroy());
    return { ...scene, audio };
}

const playedCues = () => audioPlays.map(play => play.clip);

test('audio drops browser startup cues and starts only new cues after a gesture', async t => {
    const scene = await audioScene(t, { unlock: false });
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: 100, y: 0 }, { x: -1, y: 0 });
    scene.player.getComponent(PlayerDash).events.emit(PlayerDash.STARTED);
    assert.deepEqual(playedCues(), []);
    input.emit(Input.EventType.MOUSE_UP);
    assert.deepEqual(playedCues(), [], 'unlock does not replay stale shots or dash');
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: 100, y: 0 }, { x: -1, y: 0 });
    assert.deepEqual(playedCues(), ['enemyShot']);
});

test('actual player and enemy launches each sound once, while halted launches stay silent', async t => {
    const scene = await audioScene(t);
    assert.deepEqual(playedCues(), [], 'prewarming does not play launch sounds');
    scene.spawn({ x: 100, y: 0 });
    scene.autoShoot.lateUpdate(0.5);
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: 100, y: 0 }, { x: -1, y: 0 });
    assert.deepEqual(playedCues(), ['playerShot', 'enemyShot']);
    flyAll(scene, 6);
    scene.audio.update(0.5);
    scene.autoShoot.lateUpdate(0.5);
    assert.equal(playedCues().filter(cue => cue === 'playerShot').length, 2, 'pooled flight sounds again');
    scene.combat.halt();
    scene.combat.fireProjectile(enemyBullet, PROJECTILE, { x: 100, y: 0 }, { x: -1, y: 0 });
    assert.equal(playedCues().filter(cue => cue === 'enemyShot').length, 1);
});

test('a player weapon can use the large laser sound and still hit an enemy', async t => {
    const scene = await audioScene(t);
    const [enemy] = scene.spawn({ x: 100, y: 0 });
    scene.autoShoot.shotSound = ShotSound.LargeLaser;
    scene.autoShoot.lateUpdate(0.5);
    assert.deepEqual(playedCues(), ['enemyShot']);
    flyAll(scene, 0.5);
    assert.ok(hp(enemy) < 30);
});

test('damage chooses hurt or destruction once across pooled enemy lives', async t => {
    const scene = await audioScene(t);
    const [first] = scene.spawn({ x: 100, y: 0 });
    first.getComponent(HealthController).takeDamage(10);
    first.getComponent(HealthController).takeDamage(20);
    assert.deepEqual(playedCues(), ['enemyHurt', 'enemyDestroyed']);
    assert.equal(first.active, false);
    assert.equal(audioPlays[1].source.state, AudioSource.AudioState.PLAYING, 'scene-host death sound outlives enemy');
    scene.audio.update(1);
    const events = first.getComponent(HealthController).events;
    const subscribe = events.on.bind(events);
    let subscriptions = 0;
    events.on = (...args) => { subscriptions++; return subscribe(...args); };
    const [reused] = scene.spawn({ x: 100, y: 0 });
    assert.equal(reused, first);
    reused.getComponent(HealthController).takeDamage(30);
    assert.deepEqual(playedCues(), ['enemyHurt', 'enemyDestroyed', 'enemyDestroyed']);
    assert.equal(subscriptions, 0, 'reusing an enemy must not register another damage listener');
});

test('invulnerable and zero damage are silent; lethal player damage plays only defeat', async t => {
    const scene = await audioScene(t);
    scene.health.setInvulnerable('test', true);
    scene.health.takeDamage(10);
    scene.health.setInvulnerable('test', false);
    scene.health.takeDamage(0);
    assert.deepEqual(playedCues(), []);
    scene.health.takeDamage(10);
    scene.health.takeDamage(90);
    scene.health.takeDamage(10);
    scene.floor.getComponent(CombatController).events.emit(CombatController.SHOT_FIRED, ShotSound.SmallLaser);
    assert.deepEqual(playedCues(), ['playerHurt', 'defeated']);
    assert.equal(audioPlays[0].source.state, AudioSource.AudioState.STOPPED);
});

test('accepted dash sounds once and ignored cooldown input stays silent', async t => {
    const scene = await audioScene(t);
    const transitions = [];
    scene.player.getComponent(PlayerDash).events.on(PlayerDash.STARTED, () => transitions.push('started'));
    scene.player.getComponent(PlayerDash).events.on(PlayerDash.ENDED, () => transitions.push('ended'));
    holdKey(KeyCode.KEY_D); press(KeyCode.SPACE);
    scene.controller.update(0.15);
    releaseKey(KeyCode.SPACE); press(KeyCode.SPACE);
    scene.controller.update(0.1);
    assert.deepEqual(playedCues(), ['dash']);
    assert.deepEqual(transitions, ['started', 'ended'], 'a whole dash consumed in one frame still has balanced events');
});

test('survival stops combat voices, sounds once, and still accepts UI confirmation', async t => {
    const scene = await audioScene(t);
    scene.player.getComponent(PlayerDash).events.emit(PlayerDash.STARTED);
    scene.match.update(60); scene.match.update(60);
    scene.player.getComponent(PlayerDash).events.emit(PlayerDash.STARTED);
    assert.deepEqual(playedCues(), ['dash', 'survived']);
    assert.equal(audioPlays[0].source.state, AudioSource.AudioState.STOPPED);
    GameAudioController.playConfirm();
    assert.deepEqual(playedCues(), ['dash', 'survived', 'confirm']);
});

test('an outcome before browser activation is never replayed later', async t => {
    const scene = await audioScene(t, { unlock: false });
    scene.match.update(60);
    input.emit(Input.EventType.TOUCH_END);
    assert.deepEqual(playedCues(), []);
    scene.player.getComponent(PlayerDash).events.emit(PlayerDash.STARTED);
    assert.deepEqual(playedCues(), []);
    GameAudioController.playConfirm();
    assert.deepEqual(playedCues(), ['confirm']);
});

test('backgrounding stops effects and showing does not replay them', async t => {
    const scene = await audioScene(t);
    scene.player.getComponent(PlayerDash).events.emit(PlayerDash.STARTED);
    game.emit(Game.EVENT_HIDE);
    assert.equal(audioPlays[0].source.state, AudioSource.AudioState.STOPPED);
    scene.player.getComponent(PlayerDash).events.emit(PlayerDash.STARTED);
    assert.deepEqual(playedCues(), ['dash']);
    game.emit(Game.EVENT_SHOW);
    scene.player.getComponent(PlayerDash).events.emit(PlayerDash.STARTED);
    assert.deepEqual(playedCues(), ['dash', 'dash']);
});

test('sound service limits voices, preserves cue gains and balances clip ownership', () => {
    const host = new Node('Audio');
    const sfx = new SoundEffects(host, { voices: 2 });
    const clip = new AudioClip('laser');
    sfx.setClip('shot', clip, 0.3);
    for (let i = 0; i < 10; i++) sfx.play('shot');
    assert.equal(host.getComponents(AudioSource).length, 2);
    sfx.setVolume(0.5);
    for (const source of host.getComponents(AudioSource)) assert.equal(source.volume, 0.15);
    sfx.setMuted(true);
    for (const source of host.getComponents(AudioSource)) assert.equal(source.volume, 0);
    sfx.setMuted(false);
    assert.equal(host.getComponent(AudioSource).volume, 0.15);
    assert.equal(clip.refs, 1);
    assert.throws(() => sfx.setClip('shot', clip, NaN), /gain/);
    sfx.clear(); sfx.clear();
    assert.equal(clip.refs, 0);
    assert.equal(host.getComponents(AudioSource).length, 0);
});

test('scene audio teardown removes subscriptions and releases clips even after child destruction', async t => {
    const scene = await audioScene(t);
    const [enemy] = scene.spawn({ x: 100, y: 0 });
    const clips = GAME_AUDIO_CUES.map(cue => resources.assets.get('sfx/' + cue));
    assert.ok(clips.every(clip => clip.refs === 1));
    enemy.destroyImmediate(); scene.player.destroyImmediate(); scene.floor.destroyImmediate();
    scene.audio.onDestroy();
    assert.ok(clips.every(clip => clip.refs === 0));
    assert.equal(scene.audio.node.getComponents(AudioSource).length, 0);
    assert.equal(input.listeners.filter(l => l.target === scene.audio).length, 0);
    assert.equal((game.events.get(Game.EVENT_HIDE) ?? []).length, 0);
    assert.equal((game.events.get(Game.EVENT_SHOW) ?? []).length, 0);
});

test('result popup confirms only accepted clicks and drops the scene callback on close', () => {
    const popup = new Node('Result').addComponent(MatchResultPopup);
    popup.restartButton = new Node('Restart').addComponent(Button);
    let confirmations = 0;
    popup.onLoad(); popup.onOpen({ onConfirm: () => confirmations++ });
    popup.restartButton.node.emit(Button.EventType.CLICK);
    assert.equal(confirmations, 1);
    popup.onClose();
    popup.restartButton.node.emit(Button.EventType.CLICK);
    assert.equal(confirmations, 1);
    popup.onDestroy();
});

test('pending clips cannot attach to a destroyed host or replay an early cue', async t => {
    const scene = await audioScene(t, { loadClips: false });
    GameAudioController.play('dash');
    scene.audio.onDestroy();
    await flushResources();
    GameAudioController.play('dash');
    assert.deepEqual(playedCues(), []);
    assert.equal(scene.audio.node.getComponents(AudioSource).length, 0);
    for (const cue of GAME_AUDIO_CUES) assert.equal(resources.assets.get('sfx/' + cue).refs, 0);
});

test('gameplay music waits for a gesture, resumes after hiding and stops at match end', async t => {
    const scene = await audioScene(t, { unlock: false });
    const track = scene.audio.node.getComponents(AudioSource).find(source => source.loop);
    assert.ok(track);
    assert.equal(track.state, AudioSource.AudioState.STOPPED);
    scene.audio.enableSound();
    assert.equal(track.state, AudioSource.AudioState.PLAYING);
    game.emit(Game.EVENT_HIDE);
    assert.equal(track.state, AudioSource.AudioState.PAUSED);
    game.emit(Game.EVENT_SHOW);
    assert.equal(track.state, AudioSource.AudioState.PLAYING);
    scene.match.update(60);
    assert.equal(track.clip, null);
    assert.equal(resources.assets.get('music/arena').refs, 0);
});

test('reloaded scenes retain browser activation for music and effects without another gesture', async t => {
    const first = await audioScene(t);
    GameAudioController.playConfirm();
    first.audio.onDestroy();
    const next = await audioScene(t, { unlock: false, freshBrowser: false });
    const music = next.audio.node.getComponents(AudioSource).find(source => source.loop);
    assert.equal(music.state, AudioSource.AudioState.PLAYING);
    GameAudioController.play('dash');
    assert.deepEqual(playedCues(), ['dash']);
});

test('config initialization reports missing scene references and keeps gameplay inactive', async () => {
    for (const key of ['match', 'enemySpawner', 'player']) {
        const scene = configuredScene();
        scene.source[key] = null;
        scene.source.onLoad();
        await flushResources();
        await new Promise(setImmediate);
        assert.equal(scene.source.node.active, false);
        assert.match(loggedErrors.at(-1)[1].message, /missing its/);
    }
});

test('pending config loading cannot reactivate a destroyed scene', async () => {
    const scene = configuredScene();
    scene.source.onLoad();
    scene.source.node.destroyImmediate();
    await flushResources();
    await new Promise(setImmediate);
    assert.equal(scene.source.node.active, false);
});

test('config loading acquires and releases every JSON asset on success and failure', async () => {
    for (const invalid of [false, true]) {
        const scene = configuredScene();
        if (invalid) resources.assets.get('config/player').json.maxHealth = 0;
        scene.source.onLoad();
        await new Promise(setImmediate);
        await flushResources();
        await new Promise(setImmediate);
        for (const name of ['match', 'player', 'enemies']) {
            const asset = resources.assets.get('config/' + name);
            assert.equal(asset.acquired, 1, name);
            assert.equal(asset.refs, 0, name);
        }
    }
});

test('health typed subscriptions can unsubscribe and are cleared on destruction', () => {
    const health = new Node('Actor').addComponent(HealthController);
    health.initialize(20);
    const damage = [];
    const unsubscribe = health.events.on(HealthController.DAMAGED, result => damage.push(result.damageApplied));
    health.takeDamage(1);
    unsubscribe(); unsubscribe();
    health.takeDamage(1);
    health.events.on(HealthController.DAMAGED, result => damage.push(result.damageApplied));
    health.onDestroy();
    health.takeDamage(1);
    assert.deepEqual(damage, [1]);
});

test('audio loading releases bank handles and transfers clip ownership to playback', async t => {
    const scene = await audioScene(t);
    const bank = resources.assets.get('config/sound-bank');
    assert.equal(bank.acquired, 1);
    assert.equal(bank.refs, 0);
    const clips = [...GAME_AUDIO_CUES.map(cue => resources.assets.get('sfx/' + cue)), resources.assets.get('music/arena')];
    for (const clip of clips) {
        assert.equal(clip.acquired, 2, 'loader and playback each acquire a reference');
        assert.equal(clip.refs, 1, 'only playback retains a reference');
    }
    scene.audio.onDestroy();
    for (const clip of clips) assert.equal(clip.refs, 0);
});

test('invalid and missing sound banks report an error without retaining JSON or starting audio', async t => {
    for (const missing of [false, true]) {
        const scene = await audioScene(t, { loadBank: false });
        const bank = resources.assets.get('config/sound-bank');
        if (missing) resources.assets.delete('config/sound-bank');
        else bank.json = [];
        const errors = loggedErrors.length;
        await flushResources();
        assert.equal(loggedErrors.length, errors + 1);
        assert.match(loggedErrors.at(-1)[0], /sound-bank/);
        assert.equal(bank.refs, 0);
        assert.equal(scene.audio.node.getComponents(AudioSource).length, 0);
        scene.audio.onDestroy();
    }
});

test('failed clip loads report their paths while other cues still play', async t => {
    await audioScene(t, { loadClips: false });
    resources.assets.delete('sfx/dash');
    resources.assets.delete('music/arena');
    const errors = loggedErrors.length;
    await flushResources();
    assert.equal(loggedErrors.length, errors + 2);
    assert.ok(loggedErrors.slice(errors).some(entry => entry[0].includes('sfx/dash')));
    assert.ok(loggedErrors.slice(errors).some(entry => entry[0].includes('music/arena')));
    GameAudioController.play('dash');
    GameAudioController.play('confirm');
    assert.deepEqual(playedCues(), ['confirm']);
});

test('music arriving after match completion releases its handle without starting', async t => {
    const scene = await audioScene(t, { loadClips: false });
    scene.match.update(60);
    await flushResources();
    const music = resources.assets.get('music/arena');
    assert.equal(music.acquired, 1);
    assert.equal(music.refs, 0);
    assert.ok(scene.audio.node.getComponents(AudioSource).every(source => !source.loop));
    assert.deepEqual(playedCues(), [], 'a late result cue must not replay');
});

test('destroying the config source disposes pending loads without configuring the old scene', async () => {
    const scene = configuredScene();
    scene.source.onLoad();
    await tick();
    scene.source.node.destroyImmediate();
    scene.source.onDestroy();
    const errors = loggedErrors.length;
    await flushResources();
    assert.equal(scene.source.node.active, false);
    assert.equal(loggedErrors.length, errors);
    for (const name of ['match', 'player', 'enemies']) assert.equal(resources.assets.get('config/' + name).refs, 0);
    assert.throws(() => scene.match.onLoad(), /has no gameplay config/);
});

const { TouchStick } = load('ui/touch/TouchStick.ts');
const { TouchControlsController } = load('ui/touch/TouchControlsController.ts');
// An engine touch, as delivered to the node it landed on. The stick sits at the world origin, so UI and local points match.
const touchEvent = (id, x, y) => ({ getID: () => id, getUILocation: out => Object.assign(out, { x, y }) });
const STICK_HOME = { x: 128, y: 128 };
// A controlled player with the scene's touch controls, loaded and enabled parent first, as Cocos activation would.
function touchScene(t, { touchScreen = true, scene = dashScene(t) } = {}) {
    sys.touchScreen = touchScreen;
    t.after(() => { sys.touchScreen = true; });
    const controls = new Node('TouchControls');
    const stickNode = new Node('Stick'); stickNode.parent = controls;
    stickNode.addComponent(UITransform);
    const base = new Node('Base'); base.parent = stickNode; base.setPosition(STICK_HOME.x, STICK_HOME.y);
    const knob = new Node('Knob'); knob.parent = base;
    const stick = stickNode.addComponent(TouchStick);
    Object.assign(stick, { base, knob, radiusPixels: 64, deadZonePixels: 16 });
    const dashButton = new Node('DashButton'); dashButton.parent = controls;
    const touchControls = controls.addComponent(TouchControlsController);
    Object.assign(touchControls, { player: scene.player, stick, dashButton });
    touchControls.onLoad();
    if (stickNode.active) stick.onLoad();
    touchControls.onEnable();
    if (stickNode.active) stick.onEnable();
    t.after(() => { touchControls.onDisable(); if (stickNode.active) stick.onDisable(); });
    const touch = (type, id, x, y) => stickNode.emit(type, touchEvent(id, x, y));
    const tapDash = () => dashButton.emit(Node.EventType.TOUCH_START, touchEvent(9, 0, 0));
    return { ...scene, stick, stickNode, base, knob, dashButton, touchControls, touch, tapDash };
}
const at = node => [node.position.x, node.position.y];

test('dragging the touch stick walks the player that way, and lifting the thumb stops it', t => {
    const scene = touchScene(t);
    scene.touch(Node.EventType.TOUCH_START, 1, 200, 300);
    assert.deepEqual(at(scene.base), [200, 300], 'the stick moves under the thumb');
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 230, 330);
    assert.deepEqual(at(scene.knob), [30, 30]);
    scene.controller.update(0.5);
    near(scene.player.position.x, 120 / Math.SQRT2);
    near(scene.player.position.y, 120 / Math.SQRT2);
    scene.touch(Node.EventType.TOUCH_END, 1, 230, 330);
    assert.deepEqual([at(scene.base), at(scene.knob)], [[STICK_HOME.x, STICK_HOME.y], [0, 0]]);
    const stoppedX = scene.player.position.x;
    scene.controller.update(0.5);
    assert.equal(scene.player.position.x, stoppedX);
});

test('the stick walks nowhere inside its dead zone and stops the knob at its radius', t => {
    const scene = touchScene(t);
    scene.touch(Node.EventType.TOUCH_START, 1, 200, 200);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 210, 200);
    scene.controller.update(0.5);
    assert.deepEqual(at(scene.player), [0, 0]);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 200, 0);
    assert.deepEqual(at(scene.knob), [0, -64]);
    scene.controller.update(0.5);
    assert.deepEqual(at(scene.player), [0, -120]);
});

test('the stick and the movement keys add up as held keys do', t => {
    const scene = touchScene(t);
    scene.touch(Node.EventType.TOUCH_START, 1, 200, 200);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 200, 240);
    holdKey(KeyCode.KEY_D);
    scene.controller.update(0.5);
    near(scene.player.position.x, 120 / Math.SQRT2);
    near(scene.player.position.y, 120 / Math.SQRT2);
    holdKey(KeyCode.KEY_S);
    scene.controller.update(0.5);
    near(scene.player.position.x, 120 / Math.SQRT2 + 120);
    releaseKey(KeyCode.KEY_D); releaseKey(KeyCode.KEY_S);
});

test('the stick follows its first finger: another finger neither moves it nor lets go of it', t => {
    const scene = touchScene(t);
    scene.touch(Node.EventType.TOUCH_START, 1, 200, 200);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 240, 200);
    scene.touch(Node.EventType.TOUCH_START, 2, 100, 100);
    scene.touch(Node.EventType.TOUCH_MOVE, 2, 60, 100);
    scene.touch(Node.EventType.TOUCH_END, 2, 60, 100);
    assert.deepEqual(at(scene.base), [200, 200]);
    scene.controller.update(0.5);
    assert.deepEqual(at(scene.player), [120, 0]);
});

test('a cancelled touch lets go of the stick', t => {
    const scene = touchScene(t);
    scene.touch(Node.EventType.TOUCH_START, 1, 200, 200);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 160, 200);
    scene.touch(Node.EventType.TOUCH_CANCEL, 1, 160, 200);
    scene.controller.update(0.5);
    assert.deepEqual(at(scene.player), [0, 0]);
    assert.deepEqual(at(scene.base), [STICK_HOME.x, STICK_HOME.y]);
});

test('the dash button dashes where the stick points, and dashes again once the cooldown ends', t => {
    const scene = touchScene(t);
    scene.touch(Node.EventType.TOUCH_START, 1, 200, 200);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 240, 200);
    scene.tapDash();
    scene.controller.update(0.15);
    assert.equal(scene.player.position.x, 144);
    scene.tapDash();
    scene.controller.update(0.1);
    assert.equal(scene.player.position.x, 168, 'a tap during the cooldown is dropped');
    scene.controller.update(0.9);
    scene.tapDash();
    scene.controller.update(0.05);
    assert.equal(scene.health.isInvulnerable, true, "the cooldown is over, so this tap dashes");
});

test('without a touch screen the touch controls are hidden and do nothing', t => {
    const scene = touchScene(t, { touchScreen: false });
    assert.equal(scene.stickNode.active, false);
    assert.equal(scene.dashButton.active, false);
    holdKey(KeyCode.KEY_D);
    scene.tapDash();
    scene.controller.update(0.1);
    releaseKey(KeyCode.KEY_D);
    assert.equal(scene.player.position.x, 24, 'walking only');
});

test('disabling the touch controls lets go of the stick direction', t => {
    const scene = touchScene(t);
    scene.touch(Node.EventType.TOUCH_START, 1, 200, 200);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 240, 200);
    scene.touchControls.onDisable();
    scene.controller.update(0.5);
    assert.deepEqual(at(scene.player), [0, 0]);
    scene.tapDash();
    scene.controller.update(0.15);
    assert.equal(scene.health.isInvulnerable, false, 'the dash button no longer dashes');
});

test('a disabled player ignores the stick until it is enabled and steered again', t => {
    const scene = touchScene(t);
    scene.controller.onDisable();
    scene.touch(Node.EventType.TOUCH_START, 1, 200, 200);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 240, 200);
    scene.controller.onEnable();
    scene.controller.update(0.5);
    assert.deepEqual(at(scene.player), [0, 0]);
    scene.touch(Node.EventType.TOUCH_MOVE, 1, 200, 240);
    scene.controller.update(0.5);
    assert.deepEqual(at(scene.player), [0, 120]);
});

test('the touch stick rejects a missing knob and a dead zone as large as its radius', () => {
    const build = (settings, withKnob = true) => {
        const node = new Node('Stick'); node.addComponent(UITransform);
        const base = new Node('Base'); base.parent = node;
        const knob = new Node('Knob'); if (withKnob) knob.parent = base;
        const stick = node.addComponent(TouchStick);
        Object.assign(stick, { base, knob, radiusPixels: 64, deadZonePixels: 16, ...settings });
        return () => stick.onLoad();
    };
    assert.doesNotThrow(build({}));
    assert.throws(build({}, false), /base child with a knob child/);
    assert.throws(build({ deadZonePixels: 64 }), /dead zone 64/);
    assert.throws(build({ radiusPixels: 0, deadZonePixels: 0 }), /radius 0/);
});

test('the touch controls need the player\'s controller and dash, a stick and a dash button', () => {
    const controls = new Node('TouchControls').addComponent(TouchControlsController);
    controls.player = new Node('Player');
    assert.throws(() => controls.onLoad(), /needs a stick, a dash button and a player with PlayerController and PlayerDash/);
});

for (const control of ['stick', 'dash button']) {
    test(`lifting a finger off the ${control} activates browser audio, though the control keeps the touch from global input`, async t => {
        const scene = touchScene(t, { scene: await audioScene(t, { unlock: false }) });
        const node = control === 'stick' ? scene.stickNode : scene.dashButton;
        node.emit(Node.EventType.TOUCH_START, touchEvent(1, 200, 200));
        GameAudioController.play('dash');
        assert.deepEqual(playedCues(), [], 'a touch start is not a browser activation');
        node.emit(Node.EventType.TOUCH_END, touchEvent(1, 200, 200));
        GameAudioController.play('dash');
        assert.deepEqual(playedCues(), ['dash']);
    });
}
