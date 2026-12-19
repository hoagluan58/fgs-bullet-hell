const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
// Use the compiler bundled with the installed editor, without adding a project dependency.
const ts = require(process.env.COCOS_TYPESCRIPT_PATH || 'typescript');

class Node {
    constructor(name = '') {
        this.name = name; this.components = []; this.children = []; this.events = new Map();
        this.position = { x: 0, y: 0, z: 0 }; this._active = true; this.valid = true;
    }
    get activeInHierarchy() { return this.active && (!this.parent || this.parent.activeInHierarchy); }
    get active() { return this._active; }
    set active(value) {
        if (value === this._active) return;
        this._active = value;
        for (const c of this.components) {
            if (value) c.onEnable?.(); else c.onDisable?.();
        }
    }
    get parent() { return this._parent; }
    set parent(value) { this.removeFromParent(); this._parent = value; value?.children.push(this); }
    addComponent(Type) { const c = new Type(); c.node = this; this.components.push(c); return c; }
    getComponent(Type) { return this.components.find(c => c instanceof Type) ?? null; }
    getComponents(Type) { return this.components.filter(c => c instanceof Type); }
    setPosition(x, y, z = 0) { this.position = { x, y, z }; }
    setSiblingIndex() {}
    getWorldPosition(out) {
        const parent = this.parent?.getWorldPosition({}) ?? { x: 0, y: 0, z: 0 };
        return Object.assign(out, { x: this.position.x + parent.x, y: this.position.y + parent.y, z: 0 });
    }
    removeFromParent() {
        if (this._parent) this._parent.children.splice(this._parent.children.indexOf(this), 1);
        this._parent = null;
    }
    destroy() { this.valid = false; this.destroyCalls = (this.destroyCalls ?? 0) + 1; }
    on(event, callback, target) {
        const bucket = this.events.get(event) ?? []; bucket.push({ callback, target }); this.events.set(event, bucket);
    }
    off(event, callback, target) {
        this.events.set(event, (this.events.get(event) ?? []).filter(c => c.callback !== callback || c.target !== target));
    }
    emit(event) { for (const c of [...(this.events.get(event) ?? [])]) c.callback.call(c.target); }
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
    width = 896; height = 480; anchorX = 0.5; anchorY = 0.5;
    convertToNodeSpaceAR(position, out) {
        const world = this.node.getWorldPosition({});
        return Object.assign(out, { x: position.x - world.x, y: position.y - world.y, z: 0 });
    }
}
class Color { constructor(r = 255, g = 255, b = 255, a = 255) { Object.assign(this, { r, g, b, a }); } }
class Sprite extends Component { color = new Color(); }
// Global keyboard input; tests emit key events through it.
const input = {
    listeners: [],
    on(type, callback, target) { this.listeners.push({ type, callback, target }); },
    off(type, callback, target) {
        this.listeners = this.listeners.filter(l => l.type !== type || l.callback !== callback || l.target !== target);
    },
    emit(type, keyCode) { for (const l of [...this.listeners]) if (l.type === type) l.callback.call(l.target, { keyCode }); },
};
const Input = { EventType: { KEY_DOWN: 'keydown', KEY_UP: 'keyup' } };
const KeyCode = { KEY_A: 65, KEY_D: 68, KEY_E: 69, KEY_S: 83, KEY_W: 87, SPACE: 32 };
// Records scene loads; a test finishes a load by calling its onLaunched callback.
const director = {
    scene: { name: 'game' }, loads: [],
    getScene() { return this.scene; },
    loadScene(name, onLaunched) { this.loads.push({ name, onLaunched }); return true; },
};
const loggedErrors = [];
const cc = {
    Component, Node, UITransform, Prefab: class {}, Vec3: class {}, Color, Sprite, input, Input, KeyCode, Enum: values => values,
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
const { EnemySpawnController } = load('enemy/EnemySpawnController.ts');
const { PlayerAutoShoot } = load('player/PlayerAutoShoot.ts');
const { PlayerController } = load('player/PlayerController.ts');
const { PlayerView } = load('player/PlayerView.ts');
const { PlayerDash } = load('player/abilities/PlayerDash.ts');
const { MatchController } = load('match/MatchController.ts');
const bounds = { left: -448, right: 448, bottom: -240, top: 240 };
function target() {
    const node = new Node('Player');
    const health = node.addComponent(HealthController); health.initialize(100);
    const snapshot = { position: { x: 0, y: 0 }, radius: 24, health };
    const shots = [];
    const context = { bounds, halted: false, getTarget: () => health.isDead || !node.valid ? null : snapshot,
        fireProjectile: (position, direction) => shots.push({ position: { ...position }, direction: { ...direction } }) };
    return { node, health, snapshot, shots, context };
}
function enemy(context, behaviors) {
    const node = new Node('Enemy');
    node.addComponent(HealthController);
    node.addComponent(CombatBody).radiusPixels = 16;
    const actor = node.addComponent(EnemyController); actor.initialize(context);
    for (const Type of behaviors) node.addComponent(Type);
    for (const component of node.components) component.onLoad?.();
    return node;
}

test('chaser moves, applies contact damage on cooldown, and stops after player death', () => {
    const player = target();
    const node = enemy(player.context, [ChaseMovement, ContactDamage]); node.setPosition(50, 0);
    node.getComponent(ChaseMovement).update(0.2);
    assert.equal(node.position.x, 30);
    const contact = node.getComponent(ContactDamage);
    contact.lateUpdate(0); contact.lateUpdate(0.5);
    assert.equal(player.health.currentHealth, 90);
    contact.lateUpdate(0.5);
    assert.equal(player.health.currentHealth, 80);
    player.health.takeDamage(80);
    node.getComponent(ChaseMovement).update(1); contact.lateUpdate(1);
    assert.equal(node.position.x, 30);
    assert.equal(player.health.currentHealth, 0);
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
    assert.equal(node.destroyCalls, 1);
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

test('projectile controller applies a swept hit once and removes the projectile immediately', () => {
    const player = target();
    const container = new Node('Projectiles');
    const node = new Node('Bullet'); node.parent = container;
    node.addComponent(CombatBody).radiusPixels = 4;
    const flight = node.addComponent(ProjectileController);
    flight.initialize({ x: -100, y: 0 }, { x: 1, y: 0 }, { bounds, halted: false, getTargets: () => [player.snapshot] });
    flight.lateUpdate(1);
    assert.equal(player.health.currentHealth, 90);
    assert.equal(container.children.length, 0);
    assert.equal(node.active, false);
    // Cocos won't update a deactivated node again; the flight model also prevents repeated hits.
    assert.equal(node.destroyCalls, 1);
});

test('combat provider converts world position to floor space and rejects dead or destroyed targets', () => {
    const floor = new Node('Floor'); floor.setPosition(400, 200);
    floor.addComponent(UITransform);
    const spawner = floor.addComponent(EnemySpawnController);
    const player = target(); player.node.parent = floor; player.node.setPosition(30, 40);
    player.node.addComponent(CombatBody).radiusPixels = 24;
    player.node.addComponent(PlayerAutoShoot).onLoad();
    const bulletRoot = new Node('BulletPrefab');
    bulletRoot.addComponent(ProjectileController); bulletRoot.addComponent(CombatBody);
    const combat = floor.addComponent(CombatController);
    combat.player = player.node; combat.bulletPrefab = { data: bulletRoot, create: () => {
        const node = new Node('Bullet'); node.addComponent(CombatBody).radiusPixels = 4;
        node.addComponent(ProjectileController); return node;
    } };
    combat.start();
    assert.deepEqual(combat.getTarget().position, { x: 30, y: 40 });
    assert.equal(combat.getTarget().radius, 24);
    combat.fireProjectile({ x: -100, y: 40 }, { x: 1, y: 0 });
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
        return { name, data: create(), create };
    }
    spawner.enemyPrefabs = [prefab('Chaser'), prefab('Shooter')]; spawner.maxEnemies = 2;
    spawner.onLoad(); spawner.initialize(player.context); spawner.update(100);
    const enemies = floor.children.find(child => child.name === 'Enemies');
    assert.equal(enemies.children.length, 2);
    const first = enemies.children[0];
    assert.equal(first.getComponent(EnemyController).combatContext, player.context);
    for (const component of first.components) component.onLoad?.();
    spawner.update(10);
    first.getComponent(HealthController).takeDamage(30);
    assert.equal(enemies.children.length, 1);
    spawner.update(0); assert.equal(enemies.children.length, 1);
    spawner.update(1); assert.equal(enemies.children.length, 2);
});

function arena(maxEnemies, { controlled = false, dashKey = KeyCode.SPACE } = {}) {
    const floor = new Node('Floor'); floor.setPosition(400, 200);
    floor.addComponent(UITransform);
    const spawner = floor.addComponent(EnemySpawnController);
    const createEnemy = () => {
        const node = new Node('Enemy');
        const size = node.addComponent(UITransform); size.width = 32; size.height = 32;
        node.addComponent(CombatBody).radiusPixels = 16;
        node.addComponent(HealthController); node.addComponent(EnemyController);
        return node;
    };
    spawner.enemyPrefabs = [{ name: 'Enemy', data: createEnemy(), create: createEnemy }];
    spawner.maxEnemies = maxEnemies;
    const player = new Node('Player'); player.parent = floor;
    const health = player.addComponent(HealthController);
    player.addComponent(CombatBody).radiusPixels = 24;
    const autoShoot = player.addComponent(PlayerAutoShoot); autoShoot.onLoad();
    let controller = null;
    let dash = null;
    if (controlled) {
        // Loads and enables the player as Cocos activation would; the controller initializes health.
        const size = player.addComponent(UITransform); size.width = 48; size.height = 48;
        player.addComponent(Sprite);
        player.addComponent(PlayerView).onLoad();
        controller = player.addComponent(PlayerController);
        dash = player.addComponent(PlayerDash); dash.key = dashKey;
        controller.onLoad(); dash.onLoad();
        controller.onEnable(); dash.onEnable();
    } else {
        health.initialize(100);
    }
    const combat = floor.addComponent(CombatController);
    const bullet = () => {
        const node = new Node('Bullet'); node.addComponent(CombatBody).radiusPixels = 4;
        node.addComponent(ProjectileController); return node;
    };
    combat.player = player; combat.bulletPrefab = { data: bullet(), create: bullet };
    spawner.onLoad();
    const container = name => floor.children.find(child => child.name === name)?.children ?? [];
    // Spawns every free slot, loads the new enemies as Cocos activation would, and places them.
    const spawn = (...positions) => {
        const before = container('Enemies').length;
        spawner.update(100);
        const added = container('Enemies').slice(before);
        assert.equal(added.length, positions.length);
        added.forEach((node, i) => {
            for (const component of node.components) component.onLoad?.();
            node.setPosition(positions[i].x, positions[i].y);
        });
        return added;
    };
    return { floor, spawner, player, health, autoShoot, combat, controller, dash, spawn,
        enemies: () => container('Enemies'), bullets: () => container('Projectiles') };
}
const hp = node => node.getComponent(HealthController).currentHealth;
const flyAll = (scene, seconds) => {
    for (const bullet of [...scene.bullets()]) bullet.getComponent(ProjectileController).lateUpdate(seconds);
};

test('spawner reports only active, living, loaded enemies with copied floor-local positions', () => {
    const scene = arena(4);
    scene.combat.start();
    scene.spawner.update(100);
    const [living, inactive, destroyed, unloaded] = scene.enemies();
    for (const node of [living, inactive, destroyed]) for (const component of node.components) component.onLoad?.();
    living.setPosition(10, 20); inactive.active = false; destroyed.destroy();
    const targets = scene.spawner.getLivingTargets();
    assert.equal(targets.length, 1);
    assert.deepEqual(targets[0].position, { x: 10, y: 20 });
    assert.equal(targets[0].radius, 16);
    assert.equal(targets[0].health, living.getComponent(HealthController));
    living.setPosition(99, 99);
    assert.deepEqual(targets[0].position, { x: 10, y: 20 });
    assert.ok(unloaded.getComponent(EnemyController).isDead);
    living.getComponent(HealthController).takeDamage(30);
    assert.deepEqual(scene.spawner.getLivingTargets(), []);
    assert.equal(scene.enemies().length, 3);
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
    scene.combat.fireProjectile({ x: -200, y: 0 }, { x: 1, y: 0 });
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
    scene.combat.fireProjectile({ x: 410, y: 0 }, { x: 1, y: 0 });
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
    scene.combat.fireProjectile({ x: -100, y: 0 }, { x: 1, y: 0 });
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
    for (const Type of behaviors) node.addComponent(Type).onLoad();
    return node;
};

test('halted combat reports no target, creates no projectiles, and tolerates a second halt', () => {
    const scene = arena(1);
    scene.combat.start();
    assert.equal(scene.combat.halted, false);
    scene.combat.halt(); scene.combat.halt();
    assert.equal(scene.combat.halted, true);
    assert.equal(scene.combat.getTarget(), null);
    scene.combat.fireProjectile({ x: -100, y: 0 }, { x: 1, y: 0 });
    assert.equal(scene.bullets().length, 0);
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
    scene.combat.fireProjectile({ x: -100, y: 0 }, { x: 1, y: 0 });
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
    match.survivalSeconds = survivalSeconds; match.combat = scene.combat; match.player = scene.player;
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
        Object.assign(match, { combat, player, survivalSeconds });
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
