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
class Component { getComponent(Type) { return this.node.getComponent(Type); } }
class UITransform extends Component {
    width = 896; height = 480; anchorX = 0.5; anchorY = 0.5;
    convertToNodeSpaceAR(position, out) {
        const world = this.node.getWorldPosition({});
        return Object.assign(out, { x: position.x - world.x, y: position.y - world.y, z: 0 });
    }
}
const cc = {
    Component, Node, UITransform, Prefab: class {}, Vec3: class {},
    isValid: node => node.valid,
    instantiate: prefab => prefab.create(),
    _decorator: { ccclass: () => Type => Type, property: () => () => {}, requireComponent: () => Type => Type },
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
const bounds = { left: -448, right: 448, bottom: -240, top: 240 };
function target() {
    const node = new Node('Player');
    const health = node.addComponent(HealthController); health.initialize(100);
    const snapshot = { position: { x: 0, y: 0 }, radius: 24, health };
    const shots = [];
    const context = { bounds, getTarget: () => health.isDead || !node.valid ? null : snapshot,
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
    flight.initialize({ x: -100, y: 0 }, { x: 1, y: 0 }, player.context);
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
