import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TOWN_BOUNDS,
  TOWN_MAX_ACTIVE_ENEMIES,
  clampToTownBounds,
  classifyTownNode,
  computeProceduralSoldierPose,
  computeYawToward,
  findNearestOpenSpot,
  isTownSpotBlocked,
  pickFloorHitY,
  stepTownEnemyMovement,
} from './townMap';
import { createSandboxCity, stepCivilianAI, stepZombieAI } from './cityWorld';
import type { SolidBox } from './types';
import type { CollisionWorld } from './worldCollision';

test('classifyTownNode separates walkable ground slabs from crates, roofs, awnings, and solids', () => {
  assert.equal(classifyTownNode('000-taxiway-slab'), 'floor');
  assert.equal(classifyTownNode('017-runway-slab/2'), 'floor');
  assert.equal(classifyTownNode('024-pavement-slab'), 'floor');
  assert.equal(classifyTownNode('040-floor-slab'), 'ground_floor_candidate');

  assert.equal(classifyTownNode('030-wall-bay-roller-door'), 'solid');
  assert.equal(classifyTownNode('180-munitions-crate'), 'solid');
  assert.equal(classifyTownNode('182-supply-crate'), 'solid');
  assert.equal(classifyTownNode('175-jersey-barrier'), 'solid');
  assert.equal(classifyTownNode('195-suv-four-door'), 'solid');

  assert.equal(classifyTownNode('029-shop-bay-awning'), 'ignore');
  assert.equal(classifyTownNode('095-roof-slab-parapet'), 'ignore');
  assert.equal(classifyTownNode('096-rooftop-ac-unit'), 'ignore');
  assert.equal(classifyTownNode('121-fuel-canopy-bay'), 'ignore');
  assert.equal(classifyTownNode('225-operator-parachute-drop'), 'ignore');
  assert.equal(classifyTownNode('210-loot-assault-rifle-rare'), 'ignore');
});

test('pickFloorHitY rejects walls, roofs, and crates above maxFloorY', () => {
  const hits = [
    { y: 11.4, normalY: 1.0 }, // building roof
    { y: 2.1, normalY: 1.0 }, // tall crate top
    { y: 0.4, normalY: 0.1 }, // vertical curb side
    { y: 0.18, normalY: 1.0 }, // pavement top
    { y: 0.0, normalY: 1.0 }, // taxiway base
  ];
  assert.equal(pickFloorHitY(hits, 1.15), 0.18);
  assert.equal(pickFloorHitY([{ y: 5.0, normalY: 1.0 }], 1.15), null);
  assert.equal(pickFloorHitY([{ y: 0.0, normalY: 0.2 }], 1.15), null);
});

test('clampToTownBounds clamps strictly inside rectangular 72x33m arena', () => {
  const p = { x: 120, z: -85 };
  clampToTownBounds(p, DEFAULT_TOWN_BOUNDS, 0.8);
  assert.equal(p.x, 35.2);
  assert.equal(p.z, -15.7);

  const q = { x: -45, z: 22 };
  clampToTownBounds(q, DEFAULT_TOWN_BOUNDS, 1.0);
  assert.equal(q.x, -35);
  assert.equal(q.z, 15.5);
});

test('findNearestOpenSpot ejects spawns out of solid crates/walls inside bounds', () => {
  const crate: SolidBox = {
    id: 'crate-block',
    aabb: {
      min: { x: -2, y: 0, z: -2 },
      max: { x: 2, y: 1.5, z: 2 },
    },
    material: 'wood',
    blocksCamera: true,
  };
  const spot = findNearestOpenSpot(0, 0, 0.5, 0, [crate], DEFAULT_TOWN_BOUNDS);
  assert.equal(isTownSpotBlocked(spot.x, spot.z, 0, 0.5, [crate], DEFAULT_TOWN_BOUNDS), false);
  assert.ok(Math.hypot(spot.x, spot.z) >= 2.4);
});

test('computeProceduralSoldierPose keeps feet above floor while walking and falls flat on death', () => {
  const walking = computeProceduralSoldierPose({
    alive: true,
    isRunning: true,
    moveSpeed: 2.2,
    maxSpeed: 2.5,
    shamblePhase: Math.PI * 0.5,
    attackTimer: 0,
    deathTimer: 0,
    time: 1.0,
    variant: 1,
  });
  assert.ok(walking.offsetY > 0, 'Walking soldier should lift feet off ground, never sink');
  assert.ok(walking.rotX > 0, 'Chasing soldier should lean forward');

  const idle = computeProceduralSoldierPose({
    alive: true,
    isRunning: false,
    moveSpeed: 0,
    maxSpeed: 2.5,
    shamblePhase: 1.2,
    attackTimer: 0,
    deathTimer: 0,
    time: 0.5,
    variant: 0,
  });
  assert.equal(idle.offsetY, 0);

  const dead = computeProceduralSoldierPose({
    alive: false,
    isRunning: false,
    moveSpeed: 0,
    maxSpeed: 2.5,
    shamblePhase: 0,
    attackTimer: 0,
    deathTimer: 1,
    time: 2.0,
    variant: 0,
  });
  assert.ok(Math.abs(dead.rotX) > 1.3, 'Dead soldier must collapse flat');
});

test('enemies patrol and chase clamped inside 72x33m bounds and Maya alert/rescue works', () => {
  const city = createSandboxCity();
  const bounds = { ...DEFAULT_TOWN_BOUNDS };
  const townWorld: CollisionWorld = {
    halfSize: 36,
    solids: [
      {
        id: 'town-crate',
        aabb: { min: { x: 10, y: 0, z: -2 }, max: { x: 12, y: 1.6, z: 2 } },
        material: 'wood',
        blocksCamera: true,
      },
    ],
    ramps: [],
    platforms: [],
    bounds,
  };

  const maya = city.civilians.find((c) => c.name === 'MAYA')!;
  assert.ok(maya, 'Maya civilian must exist');
  maya.position = { x: 14, y: 0, z: -6 };
  maya.homePosition = { ...maya.position };
  maya.alive = true;
  maya.rescued = false;
  maya.hp = 100;

  // Put Maya's threat zombies right around her inside the 72x33m bounds
  const mayaThreats = city.zombies.filter((z) => maya.threatZombieIds.includes(z.id));
  mayaThreats.forEach((z, i) => {
    z.position = { x: 14 + (i === 0 ? 1.2 : 5 + i), y: 0, z: -6 };
    z.attackCooldown = 0;
    z.searchTimer = 1;
    z.targetId = null;
  });

  // Also test roaming zombie near far edge stays clamped inside 72x33m
  const roamer = city.zombies[0];
  roamer.position = { x: 34.8, y: 0, z: 15.2 };
  roamer.yaw = -Math.PI * 0.75; // pointing out of bounds

  let mayaDamagedCount = 0;
  for (let i = 0; i < 60; i++) {
    stepZombieAI(
      [roamer, ...mayaThreats],
      [maya],
      { x: -12, y: 0, z: -12 },
      townWorld,
      1 / 60,
      (civ) => {
        if (civ.id === maya.id) mayaDamagedCount++;
      },
    );
    assert.ok(roamer.position.x >= bounds.minX && roamer.position.x <= bounds.maxX);
    assert.ok(roamer.position.z >= bounds.minZ && roamer.position.z <= bounds.maxZ);
  }
  assert.ok(mayaDamagedCount >= 1, 'Maya should take melee damage from approaching threats');
  assert.ok(maya.hp < 100);

  // Rescue Maya once all threats are cleared
  for (const z of mayaThreats) z.alive = false;
  const rescued = stepCivilianAI([maya], city.zombies, townWorld, 1 / 60);
  assert.equal(rescued.length, 1);
  assert.equal(rescued[0].name, 'MAYA');
  assert.equal(maya.rescued, true);
});

test('computeYawToward aligns Three.js forward vector (-sin(yaw), -cos(yaw)) directly at target', () => {
  const cases: Array<[number, number, number, number]> = [
    [24, -12, 10, 2],
    [-10, -11.5, 14, 2],
    [0, 0, 0, -10],
    [0, 0, 10, 0],
    [0, 0, 0, 10],
  ];
  for (const [fx, fz, tx, tz] of cases) {
    const yaw = computeYawToward(fx, fz, tx, tz);
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const len = Math.hypot(tx - fx, tz - fz);
    const expX = (tx - fx) / len;
    const expZ = (tz - fz) / len;
    assert.ok(Math.abs(fwdX - expX) < 1e-6, `Expected fwdX ${expX}, got ${fwdX}`);
    assert.ok(Math.abs(fwdZ - expZ) < 1e-6, `Expected fwdZ ${expZ}, got ${fwdZ}`);
  }
});

test('stepTownEnemyMovement closes distance in XZ every frame, stops at 1.5m, and clamps inside bounds', () => {
  assert.ok(TOWN_MAX_ACTIVE_ENEMIES >= 10 && TOWN_MAX_ACTIVE_ENEMIES <= 12);
  const enemy = {
    alive: true,
    position: { x: 20, y: 0, z: 0 },
    yaw: 0,
    speed: 3.0,
    moveSpeed: 0,
    isRunning: false,
    shamblePhase: 0,
  };
  const moved1 = stepTownEnemyMovement(enemy, { x: 0, y: 0, z: 0 }, DEFAULT_TOWN_BOUNDS, 0.05, 1.5);
  assert.ok(moved1 > 0.1);
  assert.ok(enemy.position.x < 20);
  assert.ok(enemy.shamblePhase > 0);
  assert.equal(enemy.isRunning, true);
  // Facing toward -X (yaw ~ +PI/2 so -sin(yaw) = -1)
  assert.ok(-Math.sin(enemy.yaw) < -0.99);

  // Move until reaching melee stop radius (1.5m)
  for (let i = 0; i < 200; i++) {
    stepTownEnemyMovement(enemy, { x: 0, y: 0, z: 0 }, DEFAULT_TOWN_BOUNDS, 0.05, 1.5);
  }
  const finalDist = Math.hypot(enemy.position.x, enemy.position.z);
  assert.ok(finalDist >= 1.49 && finalDist <= 1.55);
  assert.equal(enemy.isRunning, false);
});
