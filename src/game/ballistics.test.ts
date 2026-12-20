import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aimAnglesToDirection,
  buildShotOutcome,
  checkWinCondition,
  directionToAimAngles,
  intersectSegmentOBB,
  reflectVelocity,
  simulateShotHeadless,
  stepBullet,
} from './ballistics';
import { createLevel1 } from './level1';
import type { BulletState } from './types';

test('bullet drop and crosswind drift behave physically in stepBullet', () => {
  const bullet: BulletState = {
    active: true,
    position: { x: 0, y: 5, z: 0 },
    velocity: { x: 0, y: 0, z: -50 },
    bounces: 0,
    maxBounces: 2,
    elapsed: 0,
    maxFlightTime: 3,
    trail: [],
  };

  const dt = 0.5;
  stepBullet(bullet, dt, { x: 2.0, y: 0, z: 0 }, 1.0, 10.0);

  // x = 0.5 * 2.0 * 0.5^2 = 0.25
  assert.ok(Math.abs(bullet.position.x - 0.25) < 1e-6);
  // y = 5 - 0.5 * 10.0 * 0.5^2 = 3.75
  assert.ok(Math.abs(bullet.position.y - 3.75) < 1e-6);
  assert.ok(Math.abs(bullet.position.z - -25.0) < 1e-6);
  assert.ok(Math.abs(bullet.velocity.y - -5.0) < 1e-6);
  assert.ok(Math.abs(bullet.velocity.x - 1.0) < 1e-6);
});

test('ricochet reflection reflects velocity symmetrically across surface normal', () => {
  const reflected = reflectVelocity(
    { x: 10, y: 0, z: -10 },
    { x: 0, y: 0, z: 1 },
    1.0,
  );
  assert.ok(Math.abs(reflected.x - 10) < 1e-6);
  assert.ok(Math.abs(reflected.y - 0) < 1e-6);
  assert.ok(Math.abs(reflected.z - 10) < 1e-6);

  const damped = reflectVelocity(
    { x: 0, y: -10, z: 0 },
    { x: 0, y: 1, z: 0 },
    0.9,
  );
  assert.ok(Math.abs(damped.y - 9.0) < 1e-6);
});

test('OBB segment intersection detects angled ricochet plate accurately', () => {
  const level = createLevel1();
  const hit = intersectSegmentOBB(
    { x: -6.35, y: 4.35, z: -10.0 },
    { x: -6.35, y: 4.35, z: -16.0 },
    level.plate.obb,
  );
  assert.ok(hit !== null);
  assert.ok(hit.t > 0 && hit.t < 1);
  assert.ok(hit.normal.z > 0.7);
});

test('checkWinCondition requires all targets destroyed', () => {
  const level = createLevel1();
  assert.equal(checkWinCondition(level.targets), false);

  level.targets[0].destroyed = true;
  level.targets[1].destroyed = true;
  assert.equal(checkWinCondition(level.targets), false);

  level.targets[2].destroyed = true;
  assert.equal(checkWinCondition(level.targets), true);
});

test('Level 1 puzzle is solvable in ONE SHOT via rope -> ricochet plate -> barrel chain reaction', () => {
  const level = createLevel1();
  // Compensated aim vector through the rope toward the ricochet plate
  const aimDir = { x: -3.73, y: 0.4, z: -22.0 };
  const { yaw, pitch } = directionToAimAngles(aimDir);

  // Sanity check round-trip
  const checkDir = aimAnglesToDirection(yaw, pitch);
  assert.ok(Math.abs(checkDir.z - -22.0 / Math.hypot(-3.73, 0.4, -22.0)) < 1e-5);

  const sim = simulateShotHeadless(level, yaw, pitch);
  const eventTypes = sim.events.map((e) => e.type);

  assert.ok(eventTypes.includes('rope_cut'), 'Shot should sever the rope');
  assert.ok(eventTypes.includes('crate_crush'), 'Falling crate should crush mannequin-1');
  assert.ok(eventTypes.includes('ricochet'), 'Bullet should ricochet off metal plate');
  assert.ok(eventTypes.includes('barrel_explode'), 'Ricochet should detonate barrel');
  assert.equal(sim.outcome.won, true, `Expected win, got: ${sim.outcome.reason}`);
  assert.equal(sim.outcome.targetsDestroyed, 3);
  assert.equal(sim.outcome.ricochets, 1);
});

test('direct shot at barrel is blocked by concrete bunker pillar (defeat)', () => {
  const level = createLevel1();
  const directToBarrel = {
    x: level.barrel.collider.baseCenter.x - level.sniperPosition.x,
    y: level.barrel.collider.baseCenter.y + 0.9 - level.sniperPosition.y,
    z: level.barrel.collider.baseCenter.z - level.sniperPosition.z,
  };
  const { yaw, pitch } = directionToAimAngles(directToBarrel);
  const sim = simulateShotHeadless(level, yaw, pitch);

  assert.equal(sim.outcome.won, false);
  assert.equal(sim.outcome.barrelExploded, false);
  assert.ok(sim.events.some((e) => e.type === 'obstacle_hit'));
});

test('shooting off into the sky results in defeat outcome', () => {
  const level = createLevel1();
  const sim = simulateShotHeadless(level, 0.5, 0.4);
  assert.equal(sim.outcome.won, false);
  assert.equal(sim.outcome.targetsDestroyed, 0);

  const outcome = buildShotOutcome(level.targets, 0, false, false);
  assert.equal(outcome.won, false);
});
