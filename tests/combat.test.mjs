import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Cocos uses extensionless TypeScript imports; resolve them for Node's native TS runner.
registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts')) {
        const url = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(url)) return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
} });

const { circlesOverlap, segmentHitsCircle, segmentCircleEntry, directionTo } = await import('../assets/scripts/combat/CombatGeometry.ts');
const { ChaseModel } = await import('../assets/scripts/enemy/ChaseModel.ts');
const { ContactDamageModel } = await import('../assets/scripts/enemy/ContactDamageModel.ts');
const { ShotTimer } = await import('../assets/scripts/enemy/ShotTimer.ts');
const { ProjectileModel } = await import('../assets/scripts/projectile/ProjectileModel.ts');
const { RandomEnemyTypeSpawnRule } = await import('../assets/scripts/enemy/RandomEnemyTypeSpawnRule.ts');
const bounds = { left: -100, right: 100, bottom: -100, top: 100 };
const origin = { x: 0, y: 0 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('circle contact includes touching edges but excludes separated bodies', () => {
    assert.equal(circlesOverlap(origin, 16, { x: 40, y: 0 }, 24), true);
    assert.equal(circlesOverlap(origin, 16, { x: 40.1, y: 0 }, 24), false);
});

test('swept hits cover crossings, tangents, initial overlap and zero-length segments', () => {
    assert.equal(segmentHitsCircle({ x: -80, y: 0 }, { x: 80, y: 0 }, origin, 10), true);
    assert.equal(segmentHitsCircle({ x: -80, y: 10 }, { x: 80, y: 10 }, origin, 10), true);
    assert.equal(segmentHitsCircle({ x: -80, y: 11 }, { x: 80, y: 11 }, origin, 10), false);
    assert.equal(segmentHitsCircle(origin, origin, origin, 10), true);
    assert.equal(segmentHitsCircle({ x: 20, y: 0 }, { x: 20, y: 0 }, origin, 10), false);
    assert.equal(directionTo(origin, origin), null);
});

test('chasing has constant cardinal and diagonal speed without mutating positions', () => {
    const model = new ChaseModel(60);
    const cardinal = model.move(origin, { x: 90, y: 0 }, 0.5, bounds, 16, 0);
    const diagonal = model.move(origin, { x: 90, y: 90 }, 0.5, bounds, 16, 0);
    near(Math.hypot(cardinal.x, cardinal.y), 30);
    near(Math.hypot(diagonal.x, diagonal.y), 30);
    assert.deepEqual(origin, { x: 0, y: 0 });
});

test('chasing is independent of update frequency and cannot overshoot the target or walls', () => {
    const model = new ChaseModel(60);
    let position = origin;
    for (let i = 0; i < 30; i++) position = model.move(position, { x: 90, y: 90 }, 1 / 60, bounds, 16, 0);
    const expected = model.move(origin, { x: 90, y: 90 }, 0.5, bounds, 16, 0);
    near(position.x, expected.x); near(position.y, expected.y);
    assert.deepEqual(model.move(origin, { x: 1, y: 0 }, 10, bounds, 16, 0), { x: 1, y: 0 });
    assert.deepEqual(model.move(origin, { x: 500, y: 500 }, 100, bounds, 16, 0), { x: 84, y: 84 });
    assert.deepEqual(model.move(origin, origin, 1, bounds, 16, 0), origin);
    for (const dt of [-1, NaN, Infinity]) assert.deepEqual(model.move(origin, { x: 50, y: 0 }, dt, bounds, 16, 0), origin);
    for (const speed of [-1, NaN, Infinity]) assert.throws(() => new ChaseModel(speed), /speed/);
});

test('chasing stops at the stop distance from the target instead of reaching its center', () => {
    const model = new ChaseModel(60);
    assert.deepEqual(model.move(origin, { x: 90, y: 0 }, 10, bounds, 16, 40), { x: 50, y: 0 });
    const diagonal = model.move(origin, { x: 60, y: 80 }, 10, bounds, 16, 40);
    near(Math.hypot(60 - diagonal.x, 80 - diagonal.y), 40);
    assert.deepEqual(model.move(origin, { x: 90, y: 0 }, 0.5, bounds, 16, 40), { x: 30, y: 0 }, 'full speed while far');
});

test('a chaser already within the stop distance holds still rather than backing away', () => {
    const model = new ChaseModel(60);
    assert.deepEqual(model.move(origin, { x: 40, y: 0 }, 1, bounds, 16, 40), origin);
    assert.deepEqual(model.move(origin, { x: 10, y: 0 }, 1, bounds, 16, 40), origin);
});

test('an invalid chase stop distance fails early', () => {
    const model = new ChaseModel(60);
    for (const stop of [-1, NaN, Infinity]) assert.throws(() => model.move(origin, { x: 90, y: 0 }, 1, bounds, 16, stop), /stop distance/);
});

test('contact damage hits immediately and repeats only after its cooldown', () => {
    const contact = new ContactDamageModel(10, 1);
    assert.equal(contact.update(0, true), 10);
    assert.equal(contact.update(0.25, true), 0);
    assert.equal(contact.update(0.5, true), 0);
    assert.equal(contact.update(0.25, true), 10);
    assert.equal(contact.update(100, true), 10);
});

test('leaving and re-entering contact cannot bypass cooldown; each attacker has its own timer', () => {
    const contact = new ContactDamageModel(10, 1);
    contact.update(0, true);
    assert.equal(contact.update(0.1, false), 0);
    assert.equal(contact.update(0.1, true), 0);
    assert.equal(new ContactDamageModel(10, 1).update(0, true), 10);
    contact.update(1, false);
    assert.equal(contact.update(0, true), 10);
    for (const dt of [-1, NaN, Infinity]) assert.equal(contact.update(dt, true), 0);
    assert.throws(() => new ContactDamageModel(-1, 1), /damage/i);
    assert.throws(() => new ContactDamageModel(10, 0), /interval/i);
});

test('contact cooldown accepts fractional frames that add up to its interval', () => {
    const contact = new ContactDamageModel(10, 1);
    contact.update(0, true);
    for (let i = 0; i < 9; i++) assert.equal(contact.update(0.1, true), 0);
    assert.equal(contact.update(0.1, true), 10);
});

test('shooting waits for its first interval, preserves remainder and drops missed shots', () => {
    const timer = new ShotTimer(1);
    assert.equal(timer.update(0, true), false);
    assert.equal(timer.update(0.75, true), false);
    assert.equal(timer.update(0.5, true), true);
    assert.equal(timer.update(0.75, true), true);
    assert.equal(timer.update(10.25, true), true);
    assert.equal(timer.update(0, true), false);
    assert.equal(timer.update(0.75, true), true);
});

test('shooting resets while no target exists and handles fractional intervals consistently', () => {
    const timer = new ShotTimer(1);
    timer.update(0.9, true);
    assert.equal(timer.update(10, false), false);
    assert.equal(timer.update(0.9, true), false);
    assert.equal(timer.update(0.1, true), true);
    for (const dt of [-1, NaN, Infinity]) assert.equal(timer.update(dt, true), false);
    for (const interval of [0, -1, NaN, Infinity]) assert.throws(() => new ShotTimer(interval), /interval/i);
});

test('shot charge rises across the interval and restarts from the carried remainder after a shot', () => {
    const timer = new ShotTimer(2);
    assert.equal(timer.progress, 0);
    timer.update(0.5, true);
    near(timer.progress, 0.25);
    timer.update(1, true);
    near(timer.progress, 0.75);
    assert.equal(timer.update(1, true), true);
    near(timer.progress, 0.25);
});

test('shot charge drops to zero when the target is lost and ignores invalid frame times', () => {
    const timer = new ShotTimer(1);
    timer.update(0.6, true);
    for (const dt of [-1, NaN, Infinity]) timer.update(dt, true);
    near(timer.progress, 0.6);
    timer.update(0.1, false);
    assert.equal(timer.progress, 0);
});

const bullet = (position = origin, direction = { x: 1, y: 0 }, lifetime = 5) =>
    new ProjectileModel(position, direction, 100, 4, lifetime, bounds);

test('a bullet reports a copy of its normalized launch direction', () => {
    const projectile = bullet(origin, { x: 0, y: -3 });
    const direction = projectile.direction;
    assert.deepEqual(direction, { x: 0, y: -1 });
    direction.y = 5;
    assert.deepEqual(projectile.direction, { x: 0, y: -1 });
});

test('bullets copy and normalize launch direction and travel straight', () => {
    const direction = { x: 2, y: 0 };
    const projectile = bullet(origin, direction);
    direction.y = 10;
    projectile.step(0.25, []);
    assert.deepEqual(projectile.position, { x: 25, y: 0 });
    projectile.step(0.25, [{ position: { x: 0, y: 70 }, radius: 10 }]);
    assert.deepEqual(projectile.position, { x: 50, y: 0 });
});

test('a reported bullet position is a snapshot that later steps do not change', () => {
    const projectile = bullet();
    projectile.step(0.1, []);
    const earlier = projectile.position;
    projectile.step(0.1, []);
    assert.deepEqual(earlier, { x: 10, y: 0 });
    near(projectile.position.x, 20);
    earlier.x = 999;
    near(projectile.position.x, 20);
});

test('a bullet reports its coordinates individually, matching its position', () => {
    const projectile = bullet({ x: -80, y: 0 }, { x: 3, y: 4 });
    assert.deepEqual({ x: projectile.x, y: projectile.y }, { x: -80, y: 0 });
    projectile.step(0.5, []);
    near(projectile.x, -50);
    near(projectile.y, 40);
    assert.deepEqual({ x: projectile.x, y: projectile.y }, projectile.position);
});

test('steps without a hit share frozen results that callers cannot change', () => {
    const projectile = bullet();
    const flying = projectile.step(0.1, []);
    assert.ok(Object.isFrozen(flying));
    assert.equal(projectile.step(0.1, []), flying);
    const done = bullet(origin, { x: 1, y: 0 }, 0.1).step(1, []);
    assert.ok(Object.isFrozen(done));
    assert.deepEqual(done, { hitIndex: null, finished: true });
});

test('fast bullets hit a crossed target once and cannot damage again', () => {
    const projectile = bullet({ x: -80, y: 0 });
    const target = { position: origin, radius: 24 };
    assert.deepEqual(projectile.step(2, [target]), { hitIndex: 0, finished: true });
    assert.deepEqual(projectile.step(2, [target]), { hitIndex: null, finished: true });
});

test('bullets expire at lifetime or wall before testing targets beyond those limits', () => {
    const short = bullet(origin, { x: 1, y: 0 }, 0.1);
    assert.deepEqual(short.step(1, [{ position: { x: 60, y: 0 }, radius: 10 }]), { hitIndex: null, finished: true });
    near(short.position.x, 10);
    const wall = bullet();
    assert.deepEqual(wall.step(10, [{ position: { x: 150, y: 0 }, radius: 10 }]), { hitIndex: null, finished: true });
    near(wall.position.x, 96);
});

test('bullets continue without a living target and reject invalid launch configuration', () => {
    const projectile = bullet();
    assert.deepEqual(projectile.step(0.1, []), { hitIndex: null, finished: false });
    for (const dt of [-1, NaN, Infinity]) {
        projectile.step(dt, []);
        near(projectile.position.x, 10);
    }
    assert.throws(() => bullet(origin, origin), /direction/i);
    assert.throws(() => bullet(origin, { x: 1, y: 0 }, 0), /lifetime/i);
});

test('projectile lifetime expires when fractional frames reach its configured duration', () => {
    const projectile = new ProjectileModel(origin, { x: 1, y: 0 }, 1, 4, 5, bounds);
    let result;
    for (let i = 0; i < 300; i++) result = projectile.step(1 / 60, []);
    assert.equal(result.finished, true);
    near(projectile.position.x, 5);
});

test('segment entry reports the first contact fraction, initial overlap and tangency', () => {
    near(segmentCircleEntry({ x: -80, y: 0 }, { x: 80, y: 0 }, origin, 10), 70 / 160);
    near(segmentCircleEntry({ x: 80, y: 0 }, { x: -80, y: 0 }, origin, 10), 70 / 160);
    near(segmentCircleEntry({ x: -80, y: 10 }, { x: 80, y: 10 }, origin, 10), 0.5);
    assert.equal(segmentCircleEntry({ x: 5, y: 0 }, { x: 80, y: 0 }, origin, 10), 0);
    assert.equal(segmentCircleEntry({ x: 10, y: 0 }, { x: 80, y: 0 }, origin, 10), 0);
    assert.equal(segmentCircleEntry(origin, origin, origin, 10), 0);
    assert.equal(segmentCircleEntry({ x: -80, y: 11 }, { x: 80, y: 11 }, origin, 10), null);
    assert.equal(segmentCircleEntry({ x: 20, y: 0 }, { x: 80, y: 0 }, origin, 10), null);
    assert.equal(segmentCircleEntry({ x: -80, y: 0 }, { x: -20, y: 0 }, origin, 10), null);
});

test('diagonal segments touching a circle exactly at its radius count as hits', () => {
    // The line 3x + 4y = 25 is 5 from the origin; its closest point (3, 4) is the segment's midpoint.
    assert.equal(segmentHitsCircle({ x: -37, y: 34 }, { x: 43, y: -26 }, origin, 5), true);
    near(segmentCircleEntry({ x: -37, y: 34 }, { x: 43, y: -26 }, origin, 5), 0.5);
    assert.equal(segmentHitsCircle({ x: -37, y: 34 }, { x: 43, y: -26 }, origin, 4.999), false);
    // Here the closest point is the start, (3, 4), because the segment leads away.
    assert.equal(segmentCircleEntry({ x: 3, y: 4 }, { x: 30, y: 40 }, origin, 5), 0);
    assert.equal(segmentCircleEntry({ x: 3, y: 4 }, { x: 30, y: 40 }, origin, 4.999), null);
});

// The Math.hypot nearest-distance test used before collision switched to squared distances.
function hypotSegmentHitsCircle(from, to, center, radius) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared > 0 ? ((center.x - from.x) * dx + (center.y - from.y) * dy) / lengthSquared : 0;
    const t = Math.max(0, Math.min(1, projection));
    return Math.hypot(from.x + t * dx - center.x, from.y + t * dy - center.y) <= radius;
}

function hypotSegmentCircleEntry(from, to, center, radius) {
    if (!hypotSegmentHitsCircle(from, to, center, radius)) return null;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const fx = from.x - center.x;
    const fy = from.y - center.y;
    const startOutside = fx * fx + fy * fy - radius * radius;
    const lengthSquared = dx * dx + dy * dy;
    if (startOutside <= 0 || lengthSquared === 0) return 0;
    const halfB = fx * dx + fy * dy;
    const discriminant = Math.max(0, halfB * halfB - lengthSquared * startOutside);
    return Math.max(0, Math.min(1, (-halfB - Math.sqrt(discriminant)) / lengthSquared));
}

test('swept collision matches the previous hypot results on 1,000 seeded arena-sized cases', () => {
    let seed = 20261218;
    const random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
    const point = () => ({ x: -480 + random() * 960, y: -270 + random() * 540 });
    let hits = 0;
    for (let trial = 0; trial < 1000; trial++) {
        const from = point();
        // Mostly frame-sized steps, with some long and zero-length segments.
        const reach = trial % 10 === 0 ? 0 : trial % 10 === 1 ? 900 : 1 + random() * 40;
        const angle = random() * Math.PI * 2;
        const to = { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach };
        const center = { x: from.x - 60 + random() * 120, y: from.y - 60 + random() * 120 };
        const radius = 4 + random() * 40;
        const expected = hypotSegmentCircleEntry(from, to, center, radius);
        const actual = segmentCircleEntry(from, to, center, radius);
        assert.equal(segmentHitsCircle(from, to, center, radius), hypotSegmentHitsCircle(from, to, center, radius), `trial ${trial}`);
        assert.equal(actual === null, expected === null, `trial ${trial}`);
        if (expected !== null) {
            hits++;
            assert.ok(Math.abs(actual - expected) <= 1e-9, `trial ${trial}: ${actual} != ${expected}`);
        }
    }
    // Guards the generator: both outcomes must be well represented for the comparison to mean anything.
    assert.ok(hits > 200 && hits < 800, `hits ${hits}`);
});

test('bullets hit the earliest candidate along their path regardless of candidate order', () => {
    const far = { position: { x: 60, y: 0 }, radius: 10 };
    const nearer = { position: { x: 30, y: 0 }, radius: 10 };
    for (const [candidates, expected] of [[[far, nearer], 1], [[nearer, far], 0]]) {
        const projectile = bullet();
        assert.deepEqual(projectile.step(1, candidates), { hitIndex: expected, finished: true });
        near(projectile.position.x, 16);
    }
});

test('a bystander crossing the path intercepts a shot aimed at another candidate', () => {
    const projectile = bullet({ x: -80, y: 0 });
    const aimed = { position: { x: 80, y: 0 }, radius: 10 };
    const bystander = { position: { x: 0, y: 5 }, radius: 10 };
    assert.deepEqual(projectile.step(0.5, [aimed, bystander]), { hitIndex: null, finished: false });
    assert.deepEqual(projectile.step(2, [aimed, bystander]), { hitIndex: 1, finished: true });
});

test('equal contact times keep the first candidate and initial overlap beats later contact', () => {
    const above = { position: { x: 30, y: 5 }, radius: 10 };
    const below = { position: { x: 30, y: -5 }, radius: 10 };
    assert.equal(bullet().step(1, [below, above]).hitIndex, 0);
    assert.equal(bullet().step(1, [above, below]).hitIndex, 0);
    const later = { position: { x: 40, y: 0 }, radius: 10 };
    const overlapping = { position: { x: 5, y: 0 }, radius: 4 };
    assert.equal(bullet().step(1, [later, overlapping]).hitIndex, 1);
    assert.equal(bullet().step(1, [{ position: { x: 0, y: 14 }, radius: 10 }]).hitIndex, 0);
});

test('a wall or lifetime ends flight before candidates beyond them can be hit', () => {
    const beyondLifetime = { position: { x: 40, y: 0 }, radius: 10 };
    const short = bullet(origin, { x: 1, y: 0 }, 0.2);
    assert.deepEqual(short.step(1, [beyondLifetime, { position: { x: 150, y: 0 }, radius: 10 }]), { hitIndex: null, finished: true });
    const fast = new ProjectileModel({ x: -90, y: 0 }, { x: 1, y: 0 }, 100000, 4, 5, bounds);
    assert.deepEqual(fast.step(1, [{ position: { x: 90, y: 0 }, radius: 10 }]), { hitIndex: 0, finished: true });
});

test('enemy selection chooses each type before placing it within its own footprint', () => {
    const samples = [0, 0, 0, 0.99, 0.99, 0.99];
    const rule = new RandomEnemyTypeSpawnRule([{ width: 32, height: 32 }, { width: 80, height: 60 }], () => samples.shift());
    assert.deepEqual(rule.pickPosition(bounds), { x: -84, y: -84, prefabIndex: 0 });
    const second = rule.pickPosition(bounds);
    assert.equal(second.prefabIndex, 1);
    assert.ok(second.x <= 60 && second.y <= 70);
    assert.throws(() => new RandomEnemyTypeSpawnRule([]), /prefab/i);
});
