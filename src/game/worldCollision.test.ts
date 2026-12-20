import test from 'node:test';
import assert from 'node:assert/strict';
import { createLevel1, createYardWorld } from './level1';
import {
  PLAYER_CROUCH_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_STAND_HEIGHT,
  createInitialPlayerState,
  getRampSurfaceY,
  resolveThirdPersonCamera,
  stepMovingPlatform,
  stepPlayerMovement,
  type CollisionWorld,
} from './worldCollision';

function buildTestWorld(): CollisionWorld {
  const level = createLevel1();
  const yard = createYardWorld(level);
  return {
    halfSize: yard.halfSize,
    solids: yard.solids,
    ramps: yard.ramps,
    platforms: [yard.ropeLift],
  };
}

test('player cannot walk through solid buildings or crates and slides smoothly along walls', () => {
  const world = buildTestWorld();
  // Place player just east of West Warehouse (maxX = -15.5) at ground level
  const state = createInitialPlayerState({ x: -14.8, y: 0, z: 0 }, 0);

  // Push straight west (-X) into warehouse wall for 1 second
  for (let i = 0; i < 60; i++) {
    stepPlayerMovement(
      state,
      {
        moveX: -1,
        moveForward: 0,
        cameraYaw: 0,
        crouchDesired: false,
        jumpPressed: false,
      },
      world,
      1 / 60,
    );
  }

  assert.ok(
    state.position.x >= -15.5 + PLAYER_RADIUS - 0.01,
    `Expected player stopped outside warehouse (-15.5 + R), got x=${state.position.x}`,
  );

  // Now push diagonally (-X and +Z forward->-Z): should slide along Z while staying outside wall
  const startZ = state.position.z;
  for (let i = 0; i < 30; i++) {
    stepPlayerMovement(
      state,
      {
        moveX: -0.7,
        moveForward: 0.7,
        cameraYaw: 0,
        crouchDesired: false,
        jumpPressed: false,
      },
      world,
      1 / 60,
    );
  }
  assert.ok(state.position.x >= -15.5 + PLAYER_RADIUS - 0.01);
  assert.ok(state.position.z < startZ - 1.0, 'Player should slide along Z wall');
});

test('player stays within 60x60m playable yard boundaries', () => {
  const world = buildTestWorld();
  const state = createInitialPlayerState({ x: 28.5, y: 0, z: 0 }, 0);

  for (let i = 0; i < 90; i++) {
    stepPlayerMovement(
      state,
      {
        moveX: 1,
        moveForward: 0,
        cameraYaw: 0,
        crouchDesired: false,
        jumpPressed: false,
      },
      world,
      1 / 60,
    );
  }

  assert.ok(state.position.x <= world.halfSize - PLAYER_RADIUS + 0.001);
});

test('player climbs ramp and stairs onto elevated rooftop vantage point', () => {
  const world = buildTestWorld();
  const ramp = world.ramps.find((r) => r.id === 'south-overlook-ramp')!;
  assert.ok(ramp);
  assert.ok(Math.abs((getRampSurfaceY(ramp, -10.5, 26.0) ?? -1) - 0) < 1e-5);
  assert.ok(Math.abs((getRampSurfaceY(ramp, -3.5, 26.0) ?? -1) - 3.6) < 1e-5);

  // Start at bottom of west ramp (-11.0, 0, 26.5) and walk east (+X) up onto the South Overlook Deck (y=3.6)
  const state = createInitialPlayerState({ x: -11.0, y: 0, z: 26.5 }, 0);
  for (let i = 0; i < 82; i++) {
    stepPlayerMovement(
      state,
      {
        moveX: 1,
        moveForward: 0,
        cameraYaw: 0,
        crouchDesired: false,
        jumpPressed: false,
      },
      world,
      1 / 60,
    );
  }

  assert.ok(
    state.position.x > -3.4 && state.position.x < 3.4,
    `Expected player on overlook deck, got x=${state.position.x}`,
  );
  assert.ok(
    Math.abs(state.position.y - 3.6) < 0.08,
    `Expected player elevated to y=3.6, got y=${state.position.y}`,
  );
  assert.equal(state.grounded, true);

  // Continue east down the concrete stairs back to ground level
  for (let i = 0; i < 95; i++) {
    stepPlayerMovement(
      state,
      {
        moveX: 1,
        moveForward: 0,
        cameraYaw: 0,
        crouchDesired: false,
        jumpPressed: false,
      },
      world,
      1 / 60,
    );
  }

  assert.ok(state.position.x > 9.8, `Expected player past stairs, got x=${state.position.x}`);
  assert.ok(Math.abs(state.position.y) < 0.05, `Expected player back at y=0, got y=${state.position.y}`);
});

test('moving rope-lift carries player smoothly up to elevated height', () => {
  const world = buildTestWorld();
  const lift = world.platforms[0];
  lift.currentY = lift.minY;
  lift.direction = 1;
  lift.waitTimer = 0;

  const state = createInitialPlayerState({ x: 15.7, y: lift.minY, z: 3.2 }, 0);

  for (let i = 0; i < 180; i++) {
    stepMovingPlatform(lift, 1 / 60);
    stepPlayerMovement(
      state,
      {
        moveX: 0,
        moveForward: 0,
        cameraYaw: 0,
        crouchDesired: false,
        jumpPressed: false,
      },
      world,
      1 / 60,
    );
  }

  assert.ok(
    state.position.y > 4.0,
    `Expected rope-lift to carry player above 4.0m, got y=${state.position.y}`,
  );
  assert.equal(state.ridePlatformId, 'east-rope-lift');
});

test('crouch lowers profile and jump elevates player cleanly against gravity', () => {
  const world = buildTestWorld();
  const state = createInitialPlayerState({ x: 0, y: 0, z: 15 }, 0);

  stepPlayerMovement(
    state,
    {
      moveX: 0,
      moveForward: 0,
      cameraYaw: 0,
      crouchDesired: true,
      jumpPressed: false,
    },
    world,
    1 / 60,
  );
  assert.equal(state.crouched, true);
  assert.ok(PLAYER_CROUCH_HEIGHT < PLAYER_STAND_HEIGHT);

  // Stand & jump
  stepPlayerMovement(
    state,
    {
      moveX: 0,
      moveForward: 0,
      cameraYaw: 0,
      crouchDesired: false,
      jumpPressed: true,
    },
    world,
    1 / 60,
  );
  assert.equal(state.grounded, false);
  assert.ok(state.velocity.y > 5.0);
  assert.ok(state.position.y > 0);
});

test('crouch prevents uncrouching underneath a low ceiling overhang', () => {
  const world: CollisionWorld = {
    halfSize: 30,
    solids: [
      {
        id: 'low-ceiling',
        aabb: {
          min: { x: -2, y: 1.4, z: -2 },
          max: { x: 2, y: 2.4, z: 2 },
        },
        material: 'concrete',
      },
    ],
    ramps: [],
    platforms: [],
  };

  const state = createInitialPlayerState({ x: 0, y: 0, z: 0 }, 0);
  state.crouched = true;

  stepPlayerMovement(
    state,
    {
      moveX: 0,
      moveForward: 0,
      cameraYaw: 0,
      crouchDesired: false,
      jumpPressed: false,
    },
    world,
    1 / 60,
  );

  assert.equal(
    state.crouched,
    true,
    'Player must stay crouched when ceiling clearance < standing height',
  );
});

test('third-person camera collision pulls camera forward before clipping into walls or ground', () => {
  const world = buildTestWorld();
  // Stand just south of the concrete bunker pillar (z=10.2..9.2, x=2.05..3.45) looking north (-Z)
  // Wait: camera is BEHIND the player (+Z). Put player just north of West Warehouse wall or south of a wall looking south!
  // Let's place player at (2.75, 0, 8.6) looking south (yaw = Math.PI -> fwd = +Z, camera behind player is -Z through bunker pillar at z=9.2..10.2? No, camera behind player looking south is at -Z, wait:)
  // If cameraYaw = 0 (looking -Z), camera sits behind player at +Z.
  // Place player just in front of South Overlook Wall (z=24.0, y=0..3.6) at (0, 0, 22.8) looking north (-Z -> yaw=0):
  // Desired camera at z = 22.8 + 3.4 = 26.2 would be INSIDE the solid deck (z=24..29, y=0..3.6)!
  const camOpen = resolveThirdPersonCamera(
    { x: 0, y: 0, z: 14.0 },
    false,
    0,
    0,
    world,
    3.4,
  );
  assert.equal(camOpen.clipped, false);
  assert.ok(camOpen.effectiveDistance > 3.0);

  const camBlocked = resolveThirdPersonCamera(
    { x: 0, y: 0, z: 22.8 },
    false,
    0,
    0,
    world,
    3.4,
  );
  assert.equal(camBlocked.clipped, true, 'Camera should detect solid deck behind player');
  assert.ok(
    camBlocked.position.z <= 24.0,
    `Expected camera pulled forward of z=24.0 wall, got z=${camBlocked.position.z}`,
  );
  assert.ok(camBlocked.effectiveDistance < camOpen.effectiveDistance);

  // Looking steeply upward pushes desired camera down toward ground; ensure it stays >= 0.32m above ground
  const camGround = resolveThirdPersonCamera(
    { x: 0, y: 0, z: 14.0 },
    false,
    0,
    0.75,
    world,
    3.4,
  );
  assert.ok(camGround.position.y >= 0.32);
});
