import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const prefabUuid = path => readJson(`../assets/prefabs/${path}.prefab.meta`).uuid;
const scriptType = path => {
    const hex = readJson(`../assets/scripts/${path}.ts.meta`).uuid.replaceAll('-', '');
    return hex.slice(0, 5) + Buffer.from(hex.slice(5) + '0', 'hex').toString('base64').slice(0, 18);
};
// The editor saves an unmodified prefab instance without a name, so find the node linked to Player.prefab.
const scenePlayer = scene => {
    const playerPrefabUuid = readJson('../assets/prefabs/Player.prefab.meta').uuid;
    return scene.find(entry => entry.__type__ === 'cc.Node'
        && scene[entry._prefab?.__id__]?.asset?.__uuid__ === playerPrefabUuid);
};

for (const [name, scripts] of [
    ['Player', ['player/PlayerController', 'player/PlayerView', 'combat/HealthController', 'combat/CombatBody', 'player/PlayerAutoShoot', 'player/abilities/PlayerDash',
        'fx/SpriteTint', 'fx/HitFlash', 'player/visuals/PlayerDashVisual', 'player/visuals/PlayerDeathEffect']],
    ['ChaserEnemy', ['enemy/EnemyController', 'combat/HealthController', 'combat/CombatBody', 'enemy/behaviors/ChaseMovement', 'enemy/behaviors/ContactDamage',
        'fx/HitFlash', 'fx/PopScale', 'enemy/visuals/EnemyEffects', 'enemy/visuals/ChaserVisual']],
    ['ShooterEnemy', ['enemy/EnemyController', 'combat/HealthController', 'combat/CombatBody', 'enemy/behaviors/SingleShotAttack',
        'fx/HitFlash', 'fx/PopScale', 'enemy/visuals/EnemyEffects', 'enemy/visuals/ShooterVisual']],
]) {
    test(`${name} prefab has its complete actor components`, () => {
        const prefab = readJson(`../assets/prefabs/${name}.prefab`);
        const root = prefab[prefab[0].data.__id__];
        assert.equal(prefab[0].__type__, 'cc.Prefab');
        assert.equal(root._name, name);
        assert.equal(root._active, true);
        assert.equal(root._parent, null);
        const components = root._components.map(ref => prefab[ref.__id__]);
        for (const type of ['cc.UITransform', ...scripts.map(scriptType)]) {
            assert.equal(components.filter(component => component.__type__ === type && component._enabled).length, 1);
        }
        const info = prefab[root._prefab.__id__];
        assert.equal(prefab[info.root.__id__], root);
        assert.equal(prefab[info.asset.__id__], prefab[0]);
        for (const component of components) {
            assert.equal(prefab[component.node.__id__], root);
            assert.equal(prefab[component.__prefab.__id__].__type__, 'cc.CompPrefabInfo');
        }
    });
}

test('player prefab fires the player bullet', () => {
    const prefab = readJson('../assets/prefabs/Player.prefab');
    const autoShoot = prefab.find(entry => entry.__type__ === scriptType('player/PlayerAutoShoot'));
    assert.equal(autoShoot.projectilePrefab?.__uuid__, prefabUuid('PlayerBullet'));
});

test('shooter prefab fires the enemy bullet', () => {
    const prefab = readJson('../assets/prefabs/ShooterEnemy.prefab');
    const attack = prefab.find(entry => entry.__type__ === scriptType('enemy/behaviors/SingleShotAttack'));
    assert.equal(attack.projectilePrefab?.__uuid__, prefabUuid('EnemyBullet'));
});

test('player prefab keeps its dash key and dash opacity, which are input and art rather than gameplay config', () => {
    const prefab = readJson('../assets/prefabs/Player.prefab');
    const dash = prefab.find(entry => entry.__type__ === scriptType('player/abilities/PlayerDash'));
    const SPACE_KEY_CODE = 32;
    assert.equal(dash.key, SPACE_KEY_CODE);
    assert.equal(prefab.find(entry => entry.__type__ === scriptType('player/visuals/PlayerDashVisual')).dashOpacity, 128);
});

test('player prefab configures its hidden dash shield and feedback effects', () => {
    const prefab = readJson('../assets/prefabs/Player.prefab');
    const find = script => prefab.find(entry => entry.__type__ === scriptType(script));
    const dashVisual = find('player/visuals/PlayerDashVisual');
    const shield = prefab[dashVisual.shield.__id__];
    assert.equal(shield._name, 'DashShield');
    assert.equal(shield._active, false, 'the shield shows only while dashing');
    assert.equal(prefab[shield._parent.__id__], prefab[prefab[0].data.__id__]);
    assert.equal(dashVisual.burstEffect.__uuid__, prefabUuid('fx/DashBurst'));
    assert.equal(dashVisual.afterimageEffect.__uuid__, prefabUuid('fx/DashGhost'));
    assert.equal(dashVisual.afterimageIntervalSeconds, 0.03);
    assert.equal(find('player/visuals/PlayerDeathEffect').effect.__uuid__, prefabUuid('fx/PlayerExplosion'));
    const flash = find('fx/HitFlash');
    assert.equal(flash.durationSeconds, 0.12);
    assert.deepEqual(flash.color, { __type__: 'cc.Color', r: 255, g: 80, b: 80, a: 255 });
    const view = find('player/PlayerView');
    assert.deepEqual(Object.keys(view).filter(key => !key.startsWith('_') && !['node', '__type__'].includes(key)), [],
        'PlayerView only positions the player; feedback settings belong to the visual components');
});

test('game scene links its player instance and enemy spawner to the actor prefabs', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const player = scenePlayer(scene);
    assert.ok(player);
    const info = scene[player._prefab.__id__];
    assert.equal(info.asset.__uuid__, readJson('../assets/prefabs/Player.prefab.meta').uuid);
    assert.equal(scene[info.root.__id__], player);
    assert.equal(scene[info.instance.__id__].__type__, 'cc.PrefabInstance');
    const sceneRoot = scene.find(entry => entry.__type__ === 'cc.Scene');
    const scenePrefabInfo = scene[sceneRoot._prefab?.__id__];
    assert.ok(scenePrefabInfo?.nestedPrefabInstanceRoots?.some(ref => scene[ref.__id__] === player),
        'Cocos scene loading must expand the linked player prefab before component initialization');
    const prefab = readJson('../assets/prefabs/Player.prefab');
    assert.equal(info.fileId, prefab[prefab[prefab[0].data.__id__]._prefab.__id__].fileId);
    const spawner = scene.find(entry => entry.__type__ === scriptType('enemy/EnemySpawnController'));
    assert.deepEqual(spawner.enemyPrefabs.map(ref => ref.__uuid__),
        ['ChaserEnemy', 'ShooterEnemy'].map(name => readJson(`../assets/prefabs/${name}.prefab.meta`).uuid));
    const combat = scene.find(entry => entry.__type__ === scriptType('combat/CombatController'));
    assert.equal(scene[combat.player.__id__], player);
    // Attacks own their projectiles, so the scene holds no bullet references an editor save could clear.
    assert.deepEqual(Object.keys(combat).filter(key => /bullet|projectile/i.test(key)), []);
    assert.equal(scene[combat.node.__id__], scene[spawner.node.__id__]);
});

test('game scene runs the match on World, wired to the floor combat and the player', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const matches = scene.filter(entry => entry.__type__ === scriptType('match/MatchController'));
    assert.equal(matches.length, 1);
    const [match] = matches;
    const world = scene[match.node.__id__];
    assert.equal(world._name, 'World');
    assert.ok(world._components.some(ref => scene[ref.__id__] === match));
    assert.equal(match._enabled, true);
    assert.equal(scene[match.combat.__id__].__type__, scriptType('combat/CombatController'));
    const player = scenePlayer(scene);
    assert.ok(player);
    assert.equal(scene[match.player.__id__], player);
});

// Enemy art sits on a Visual child that turns and scales; the root, and so the hit radius, stays still.
const enemyVisuals = name => {
    const prefab = readJson(`../assets/prefabs/${name}.prefab`);
    const root = prefab[prefab[0].data.__id__];
    const components = componentsOf(prefab, root);
    const find = script => components.find(component => component.__type__ === scriptType(script));
    const visual = prefab[root._children[0].__id__];
    const children = Object.fromEntries(visual._children.map(ref => [prefab[ref.__id__]._name, prefab[ref.__id__]]));
    return { prefab, root, find, visual, children };
};
const textureUuid = name => readJson(`../assets/textures/${name}.png.meta`).uuid;
const QUARTER_TURN_DEGREES = 90;

for (const [name, ship] of [['ChaserEnemy', 'ChaserShip'], ['ShooterEnemy', 'ShooterShip']]) {
    test(`${name} draws its ship on a turned Body child, flashes and pops it on hits, and plays its arrival and death`, () => {
        const { prefab, root, find, visual, children } = enemyVisuals(name);
        assert.equal(visual._name, 'Visual');
        assert.ok(!componentsOf(prefab, root).some(component => ['cc.Sprite', 'cc.Graphics'].includes(component.__type__)),
            'art belongs on the Visual child');
        assert.deepEqual([root._euler.z, root._lscale.x], [0, 1], 'the root stays unrotated and unscaled');
        const body = children.Body;
        assert.equal(body._euler.z, QUARTER_TURN_DEGREES, 'the ship, drawn nose-down, is turned to face +x');
        const bodyComponents = componentsOf(prefab, body);
        const sprite = bodyComponents.find(component => component.__type__ === 'cc.Sprite');
        assert.equal(sprite._spriteFrame.__uuid__, `${textureUuid(`gameplay/enemy/${ship}`)}@f9941`);
        const tint = bodyComponents.find(component => component.__type__ === scriptType('fx/SpriteTint'));
        assert.equal(prefab[find('fx/HitFlash').tint.__id__], tint);
        assert.equal(prefab[find('fx/PopScale').target.__id__], visual);
        const effects = find('enemy/visuals/EnemyEffects');
        assert.equal(effects.arrivalEffect.__uuid__, prefabUuid('fx/EnemyArrival'));
        assert.equal(effects.deathEffect.__uuid__, prefabUuid('fx/EnemyExplosion'));
        for (const entry of prefab.filter(item => item.__type__ === 'cc.Node')) {
            assert.equal(prefab[prefab[entry._prefab.__id__].root.__id__], root);
        }
    });
}

test('chaser turns its art to its heading and burns a thruster behind it', () => {
    const { prefab, find, visual, children } = enemyVisuals('ChaserEnemy');
    const view = find('enemy/visuals/ChaserVisual');
    assert.equal(prefab[view.art.__id__], visual);
    assert.equal(prefab[view.thruster.__id__], children.Thruster);
    assert.ok(children.Thruster._lpos.x < 0, 'the thruster sits behind the nose');
    assert.equal(children.Thruster._active, false, 'it burns only while moving');
});

test('shooter has no movement or contact damage, and telegraphs its shots', () => {
    const { prefab, find, visual, children } = enemyVisuals('ShooterEnemy');
    for (const script of ['enemy/behaviors/ChaseMovement', 'enemy/behaviors/ContactDamage']) assert.equal(find(script), undefined);
    const view = find('enemy/visuals/ShooterVisual');
    assert.equal(prefab[view.art.__id__], visual);
    for (const part of ['body', 'charge', 'muzzle']) assert.equal(prefab[view[part].__id__], children[part[0].toUpperCase() + part.slice(1)]);
    for (const part of ['Charge', 'Muzzle']) {
        assert.ok(children[part]._lpos.x > 0, `${part} sits at the nose`);
        assert.equal(children[part]._active, false);
    }
});

for (const [name, spark] of [['PlayerBullet', 'PlayerBulletSpark'], ['EnemyBullet', 'EnemyBulletSpark']]) {
    test(`${name} prefab contains its hit body and a root view that turns its Visual child`, () => {
        const prefab = readJson(`../assets/prefabs/${name}.prefab`);
        const root = prefab[prefab[0].data.__id__];
        assert.equal(root._name, name);
        const components = root._components.map(ref => prefab[ref.__id__]);
        const flight = components.find(component => component.__type__ === scriptType('projectile/ProjectileController'));
        assert.ok(flight?._enabled);
        assert.equal(components.find(component => component.__type__ === scriptType('combat/CombatBody')).radiusPixels, 4);
        assert.ok(!components.some(component => component.__type__ === 'cc.Sprite'), 'art belongs on the Visual child');
        const visual = prefab[root._children[0].__id__];
        assert.equal(visual._name, 'Visual');
        const view = components.find(component => component.__type__ === scriptType('projectile/ProjectileView'));
        assert.equal(prefab[view.art.__id__], visual);
        assert.equal(view.launchEffect.__uuid__, prefabUuid(`fx/${spark}`));
        assert.equal(view.impactEffect.__uuid__, prefabUuid(`fx/${spark}`));
        assert.equal(prefab.filter(entry => entry.__type__ === scriptType('projectile/ProjectileView')).length, 1);
        assert.ok(prefab.some(entry => entry.__type__ === 'cc.Sprite' && entry._spriteFrame?.__uuid__));
    });
}

test('effect prefabs fade out and remove themselves', () => {
    for (const name of ['PlayerBulletSpark', 'EnemyBulletSpark', 'DashBurst', 'DashGhost', 'PlayerExplosion', 'EnemyArrival', 'EnemyExplosion']) {
        const prefab = readJson(`../assets/prefabs/fx/${name}.prefab`);
        const root = prefab[prefab[0].data.__id__];
        assert.equal(root._name, name);
        const components = root._components.map(ref => prefab[ref.__id__]);
        assert.equal(components.filter(component => component.__type__ === 'cc.UIOpacity').length, 1, name);
        const fade = components.find(component => component.__type__ === scriptType('fx/FadeOutEffect'));
        assert.ok(fade?._enabled && fade.durationSeconds > 0, `${name} needs an enabled FadeOutEffect`);
    }
});

test('dash afterimage prefab has a root sprite for the player frame', () => {
    const prefab = readJson('../assets/prefabs/fx/DashGhost.prefab');
    const root = prefab[prefab[0].data.__id__];
    assert.ok(root._components.some(ref => prefab[ref.__id__].__type__ === 'cc.Sprite'));
});

const componentsOf = (file, node) => node._components.map(ref => file[ref.__id__]);
const nodeNamed = (file, name) => file.find(entry => entry.__type__ === 'cc.Node' && entry._name === name);

test('game scene HUD feeds its view from the match and the player', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const hud = nodeNamed(scene, 'HUD');
    const components = componentsOf(scene, hud);
    const controllers = components.filter(component => component.__type__ === scriptType('ui/hud/HudController'));
    assert.equal(controllers.length, 1);
    const [controller] = controllers;
    assert.equal(controller._enabled, true);
    assert.equal(scene[controller.match.__id__].__type__, scriptType('match/MatchController'));
    assert.equal(scene[controller.player.__id__], scenePlayer(scene));
    const view = scene[controller.view.__id__];
    assert.equal(view.__type__, scriptType('ui/hud/HudView'));
    assert.ok(components.includes(view));
    assert.equal(scene[view.healthBar.__id__].__type__, 'cc.ProgressBar');
    assert.equal(scene[view.healthLabel.__id__].__type__, 'cc.Label');
    assert.equal(scene[view.timeLeftLabel.__id__].__type__, 'cc.Label');
    const dial = scene[view.dashDial.__id__];
    const FILLED = 3; const RADIAL = 2;
    assert.deepEqual([dial.__type__, dial._type, dial._fillType], ['cc.Sprite', FILLED, RADIAL]);
});

test('game scene keeps its own UI apart from the world, with the match result shown through the UI router', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const canvas = nodeNamed(scene, 'Canvas');
    assert.deepEqual(canvas._children.map(ref => scene[ref.__id__]._name), ['Camera', 'World', 'UI']);
    assert.deepEqual(nodeNamed(scene, 'UI')._children.map(ref => scene[ref.__id__]._name), ['HUD', 'TouchControls', 'MatchResult', 'DebugButton']);
    const results = componentsOf(scene, nodeNamed(scene, 'MatchResult'));
    assert.deepEqual(results.map(component => component.__type__), [scriptType('ui/popups/MatchResultController')]);
    assert.equal(scene[results[0].match.__id__].__type__, scriptType('match/MatchController'));
});

test('game scene draws touch controls over the HUD: a stick on the left half and a dash button, wired to the player', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const controls = nodeNamed(scene, 'TouchControls');
    const controllers = componentsOf(scene, controls)
        .filter(component => component.__type__ === scriptType('ui/touch/TouchControlsController'));
    assert.equal(controllers.length, 1);
    const [controller] = controllers;
    assert.equal(controller._enabled, true);
    assert.equal(scene[controller.player.__id__], scenePlayer(scene));

    const stick = scene[controller.stick.__id__];
    assert.equal(stick.__type__, scriptType('ui/touch/TouchStick'));
    const stickNode = scene[stick.node.__id__];
    const base = scene[stick.base.__id__];
    assert.deepEqual([stickNode, base].map(node => scene[node._parent.__id__]), [controls, stickNode]);
    assert.equal(scene[scene[stick.knob.__id__]._parent.__id__], base);
    assert.ok(stick.radiusPixels > 0 && stick.deadZonePixels >= 0 && stick.deadZonePixels < stick.radiusPixels);
    const stickArea = componentsOf(scene, stickNode).find(component => component.__type__ === 'cc.Widget');
    const STRETCH = 45;
    assert.deepEqual([stickArea._alignFlags, stickArea._right, stickArea._isAbsRight], [STRETCH, 0.5, false],
        'the stick takes the left half of the screen');

    const button = scene[controller.dashButton.__id__];
    assert.equal(scene[button._parent.__id__], controls);
    assert.ok(componentsOf(scene, button).some(component => component.__type__ === 'cc.UITransform'),
        'touches land on the button through its UITransform');
});

test('game scene has a DEBUG button in the top-right corner that toggles the stats panel', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const button = nodeNamed(scene, 'DebugButton');
    assert.equal(scene[button._parent.__id__], nodeNamed(scene, 'UI'));
    const components = componentsOf(scene, button);
    const of = type => components.filter(component => component.__type__ === type);
    assert.equal(of(scriptType('ui/debug/DebugStatsButton')).filter(component => component._enabled).length, 1);
    assert.equal(of('cc.UITransform').length, 1, 'touches and clicks land on the button through its UITransform');
    const [widget] = of('cc.Widget');
    const TOP = 1; const RIGHT = 32;
    assert.equal(widget._alignFlags, TOP | RIGHT);
    const [label] = of('cc.Label');
    assert.equal(label._string, 'DEBUG');
});

const UI_3D_LAYER = 1 << 23;

test('game scene places the UI root prefab at its root, so the root can persist', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const sceneRoot = scene.find(entry => entry.__type__ === 'cc.Scene');
    const prefabUuid = readJson('../assets/prefabs/UIRoot.prefab.meta').uuid;
    const instances = sceneRoot._children.map(ref => scene[ref.__id__])
        .filter(node => node._prefab && scene[node._prefab.__id__].asset?.__uuid__ === prefabUuid);
    assert.equal(instances.length, 1);
    assert.ok(!readJson('../assets/scenes/boot.scene').some(entry => entry.__type__ === scriptType('ui/core/UIRoot')),
        'boot loads game at once, so the root comes with game');
});

test('UI root prefab is a canvas whose own camera draws only the UI layer, over each scene', () => {
    const prefab = readJson('../assets/prefabs/UIRoot.prefab');
    const uiRoot = prefab[prefab[0].data.__id__];
    assert.equal(uiRoot._name, 'UIRoot');
    const components = componentsOf(prefab, uiRoot);
    const canvas = components.find(component => component.__type__ === 'cc.Canvas');
    const camera = prefab[canvas._cameraComponent.__id__];
    const gameCamera = readJson('../assets/scenes/game.scene').find(entry => entry.__type__ === 'cc.Camera');
    const DEPTH_ONLY = 6;
    assert.ok(camera._priority > gameCamera._priority);
    assert.equal(camera._clearFlags, DEPTH_ONLY);
    assert.equal(camera._visibility, UI_3D_LAYER);
    assert.equal(gameCamera._visibility & UI_3D_LAYER, 0, 'the game camera must not draw the UI root');
    const root = components.find(component => component.__type__ === scriptType('ui/core/UIRoot'));
    const layers = [root.screenLayer, root.popupLayer, root.overlayLayer].map(ref => prefab[ref.__id__]);
    assert.deepEqual(layers.map(layer => layer._name), ['Screen', 'Popup', 'Overlay']);
    const order = uiRoot._children.map(ref => prefab[ref.__id__]);
    assert.ok(order.indexOf(layers[0]) < order.indexOf(layers[1]) && order.indexOf(layers[1]) < order.indexOf(layers[2]),
        'layers draw bottom to top');
    for (const node of [uiRoot, ...layers]) assert.equal(node._layer, UI_3D_LAYER, node._name);
    for (const entry of prefab.filter(item => item.__type__ === 'cc.Node')) {
        assert.equal(prefab[prefab[entry._prefab.__id__].root.__id__], uiRoot);
    }
});

for (const [name, title] of [['SurvivedPopup', 'SURVIVED'], ['GameOverPopup', 'GAME OVER']]) {
    test(`${name} prefab blocks input below it and wires its restart button`, () => {
        const prefab = readJson(`../assets/resources/ui/${name}.prefab`);
        const root = prefab[prefab[0].data.__id__];
        assert.equal(root._name, name);
        const components = componentsOf(prefab, root);
        assert.ok(components.some(component => component.__type__ === 'cc.BlockInputEvents'));
        // A renderer's alpha fades its children in Cocos 3, so the dimming sprite sits on a sibling behind the panel.
        assert.ok(!components.some(component => component.__type__ === 'cc.Sprite'));
        assert.deepEqual(root._children.map(ref => prefab[ref.__id__]._name), ['Dim', 'Panel']);
        const dim = componentsOf(prefab, nodeNamed(prefab, 'Dim')).find(component => component.__type__ === 'cc.Sprite');
        assert.ok(dim._color.a < 255);
        const popup = components.find(component => component.__type__ === scriptType('ui/popups/MatchResultPopup'));
        const button = prefab[popup.restartButton.__id__];
        assert.equal(button.__type__, 'cc.Button');
        assert.equal(prefab[button.node.__id__]._name, 'RestartButton');
        const titleLabel = componentsOf(prefab, nodeNamed(prefab, 'Title')).find(component => component.__type__ === 'cc.Label');
        assert.equal(titleLabel._string, title);
        for (const entry of prefab.filter(item => item.__type__ === 'cc.Node')) {
            assert.equal(prefab[prefab[entry._prefab.__id__].root.__id__], root);
        }
    });
}

// Values that moved to the gameplay config files in assets/resources/config, by the component that used to serialize them.
const MOVED_TO_GAMEPLAY_CONFIG = {
    'player/PlayerController': ['speedPixelsPerSecond', 'maxHealth'],
    'player/PlayerAutoShoot': ['rangePixels', 'intervalSeconds'],
    'player/abilities/PlayerDash': ['speedPixelsPerSecond', 'durationSeconds', 'cooldownSeconds'],
    'enemy/EnemyController': ['maxHealth'],
    'enemy/behaviors/ChaseMovement': ['speedPixelsPerSecond'],
    'enemy/behaviors/ContactDamage': ['damage', 'intervalSeconds'],
    'enemy/behaviors/SingleShotAttack': ['intervalSeconds'],
    'projectile/ProjectileController': ['speedPixelsPerSecond', 'damage', 'lifetimeSeconds'],
    'match/MatchController': ['survivalSeconds'],
    'enemy/EnemySpawnController': ['intervalSeconds', 'maxEnemies'],
};

test('no prefab or scene serializes a value that moved to the gameplay config', () => {
    const files = ['Player', 'ChaserEnemy', 'ShooterEnemy', 'PlayerBullet', 'EnemyBullet']
        .map(name => `../assets/prefabs/${name}.prefab`).concat('../assets/scenes/game.scene');
    for (const file of files) {
        const entries = readJson(file);
        for (const [script, fields] of Object.entries(MOVED_TO_GAMEPLAY_CONFIG)) {
            for (const entry of entries.filter(candidate => candidate.__type__ === scriptType(script))) {
                assert.deepEqual(fields.filter(field => field in entry), [], `${file} ${script}`);
            }
        }
    }
});

test('game scene configures gameplay from the match, player and enemies files on World, wired to the match, spawner and player', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const sources = scene.filter(entry => entry.__type__ === scriptType('config/GameplayConfigSource'));
    assert.equal(sources.length, 1);
    const [source] = sources;
    assert.equal(source._enabled, true);
    const world = scene[source.node.__id__];
    assert.equal(world._name, 'World');
    assert.ok(world._components.some(ref => scene[ref.__id__] === source));
    for (const name of ['match', 'player', 'enemies']) {
        assert.equal(source[`${name}Config`], undefined, name);
        assert.ok(readJson(`../assets/resources/config/${name}.json.meta`).uuid);
    }
    assert.equal(scene[source.match.__id__].__type__, scriptType('match/MatchController'));
    assert.equal(scene[source.enemySpawner.__id__].__type__, scriptType('enemy/EnemySpawnController'));
    assert.equal(scene[source.powerUpSpawner.__id__].__type__, scriptType('powerup/PowerUpSpawnController'));
    assert.equal(scene[source.player.__id__], scenePlayer(scene));
});

test('power-up prefab is a gold star with a hit circle that the player can pick up', () => {
    const prefab = readJson('../assets/prefabs/PowerUp.prefab');
    const root = prefab[prefab[0].data.__id__];
    assert.equal(root._name, 'PowerUp');
    assert.equal(root._parent, null);
    const components = componentsOf(prefab, root);
    for (const type of ['cc.UITransform', 'cc.Sprite', scriptType('combat/CombatBody'), scriptType('powerup/PowerUpPickup')]) {
        assert.equal(components.filter(component => component.__type__ === type && component._enabled).length, 1, type);
    }
    const sprite = components.find(component => component.__type__ === 'cc.Sprite');
    assert.equal(sprite._spriteFrame.__uuid__, `${textureUuid('gameplay/powerup/PowerUp')}@f9941`);
    assert.equal(components.find(component => component.__type__ === scriptType('combat/CombatBody')).radiusPixels, 12);
    const info = prefab[root._prefab.__id__];
    assert.equal(prefab[info.root.__id__], root);
    for (const component of components) {
        assert.equal(prefab[component.node.__id__], root);
        assert.equal(prefab[component.__prefab.__id__].__type__, 'cc.CompPrefabInfo');
    }
});

test('game scene places power-ups from the floor, loading after the enemy spawner so pickups draw beneath enemies', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const spawners = scene.filter(entry => entry.__type__ === scriptType('powerup/PowerUpSpawnController'));
    assert.equal(spawners.length, 1);
    const [spawner] = spawners;
    assert.equal(spawner._enabled, true);
    assert.equal(spawner.pickupPrefab.__uuid__, prefabUuid('PowerUp'));
    const floor = scene[spawner.node.__id__];
    const types = componentsOf(scene, floor).map(component => component.__type__);
    assert.ok(types.includes(scriptType('combat/CombatController')));
    assert.ok(types.indexOf(scriptType('enemy/EnemySpawnController')) < types.indexOf(scriptType('powerup/PowerUpSpawnController')));
});

test('the gameplay config has an entry for each enemy prefab the scene spawns, with a section for each behaviour it has', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const config = readJson('../assets/resources/config/enemies.json');
    const spawner = scene.find(entry => entry.__type__ === scriptType('enemy/EnemySpawnController'));
    const behaviors = {
        chase: 'enemy/behaviors/ChaseMovement',
        contactDamage: 'enemy/behaviors/ContactDamage',
        singleShot: 'enemy/behaviors/SingleShotAttack',
    };
    for (const name of ['ChaserEnemy', 'ShooterEnemy']) {
        assert.ok(spawner.enemyPrefabs.some(ref => ref.__uuid__ === prefabUuid(name)), `the scene spawns ${name}`);
        const entry = config.prefabs[name];
        assert.ok(entry, `enemies.json has prefabs.${name}`);
        const prefab = readJson(`../assets/prefabs/${name}.prefab`);
        for (const [section, script] of Object.entries(behaviors)) {
            const hasBehavior = prefab.some(component => component.__type__ === scriptType(script));
            assert.equal(section in entry, hasBehavior, `enemies.prefabs.${name}.${section}`);
        }
    }
    assert.equal(spawner.enemyPrefabs.length, 2);
});

// Label.CacheMode: BITMAP renders the whole text once and can join the dynamic atlas; CHAR shares a glyph atlas,
// so text that changes during play only draws glyphs it has not drawn before.
const LABEL_CACHE = { NONE: 0, BITMAP: 1, CHAR: 2 };
const labelCacheModes = path => Object.fromEntries(readJson(path)
    .filter(entry => entry.__type__ === 'cc.Label').map(label => [label._string, label._cacheMode]));

test('HUD text that changes during play caches glyphs, and fixed HUD text caches as one image', () => {
    assert.deepEqual(labelCacheModes('../assets/scenes/game.scene'),
        { '100 / 100': LABEL_CACHE.CHAR, DASH: LABEL_CACHE.BITMAP, '1:00': LABEL_CACHE.CHAR, DEBUG: LABEL_CACHE.BITMAP });
});

test('the sound bank resolves every gameplay cue without scene clip references', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const audio = scene.find(entry => entry.__type__ === scriptType('audio/GameAudioController'));
    assert.ok(audio?._enabled);
    assert.equal(scene[audio.combat.__id__].__type__, scriptType('combat/CombatController'));
    assert.equal(scene[audio.match.__id__].__type__, scriptType('match/MatchController'));
    for (const cue of ['playerShot', 'enemyShot', 'dash', 'playerHurt', 'enemyHurt', 'enemyDestroyed', 'survived', 'defeated', 'confirm']) {
        assert.equal(audio[cue], undefined);
        const path = readJson('../assets/resources/config/sound-bank.json')[cue];
        const bytes = readFileSync(new URL(`../assets/resources/${path}.ogg`, import.meta.url));
        assert.equal(bytes.subarray(0, 4).toString(), 'OggS', cue);
    }
    const result = scene.find(entry => entry.__type__ === scriptType('ui/popups/MatchResultController'));
    assert.equal(result.audio, undefined);
    assert.equal(scene.some(entry => entry._name === 'AudioControls'), false, 'no HUD audio settings');
});

for (const popup of ['GameOverPopup', 'SurvivedPopup']) {
    test(`${popup} text never changes, so every label caches as one image`, () => {
        const modes = Object.values(labelCacheModes(`../assets/resources/ui/${popup}.prefab`));
        assert.deepEqual(modes, [LABEL_CACHE.BITMAP, LABEL_CACHE.BITMAP, LABEL_CACHE.BITMAP]);
    });
}
