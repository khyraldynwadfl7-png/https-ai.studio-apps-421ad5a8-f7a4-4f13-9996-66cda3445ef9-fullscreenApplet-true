import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BARREL_DESTROY_SCORE,
  CIVILIAN_CASUALTY_PENALTY,
  CIVILIAN_RESCUE_SCORE,
  VEHICLE_DESTROY_SCORE,
  ZOMBIE_ATTACK_COOLDOWN,
  ZOMBIE_ATTACK_RANGE,
  ZOMBIE_KILL_SCORE,
  ZOMBIE_MELEE_DAMAGE,
  ZOMBIE_SEARCH_INTERVAL,
  applyPlayerDamage,
  computeExplosionPlayerDamage,
  computeMinimapBlips,
  createSandboxCity,
  findNearestZombieTarget,
  resolveExplosionDamage,
  stepCivilianAI,
  stepRagdollPhysics,
  stepZombieAI,
} from './cityWorld';
import { createInitialPlayerState, stepPlayerMovement, type CollisionWorld } from './worldCollision';

function buildCityCollision(): { city: ReturnType<typeof createSandboxCity>; world: CollisionWorld } {
  const city = createSandboxCity();
  return {
    city,
    world: {
      halfSize: city.halfSize,
      solids: city.solids,
      ramps: city.ramps,
      platforms: [],
    },
  };
}

test('sandbox city builds 4x larger open-world grid with overpass, multi-story buildings, vehicles, barrels, zombies, and civilians', () => {
  const { city } = buildCityCollision();
  assert.ok(city.halfSize >= 160, `Expected 4x larger city (>=320x320m), got halfSize=${city.halfSize}`);
  assert.ok(city.overpasses.length >= 1, 'Expected elevated highway overpass');
  assert.ok(
    city.buildings.some((b) => b.isEnterable && b.isMultiStory && Boolean(b.midFloorY)),
    'Expected multi-story enterable buildings with midFloorY',
  );
  assert.ok(city.buildings.length >= 28);
  assert.ok(city.ramps.length >= 8);
  assert.ok(city.burningBarrels.length >= 14);
  assert.ok(city.lamps.length >= 20);
  assert.ok(city.zombies.length >= 34);
  assert.ok(city.civilians.length >= 6);
  assert.ok(city.explosives.filter((e) => e.kind === 'barrel').length >= 22);
  assert.ok(
    city.explosives.filter(
      (e) => e.kind === 'car' || e.kind === 'taxi' || e.kind === 'truck' || e.kind === 'police',
    ).length >= 16,
  );
  const policeCars = city.explosives.filter((e) => e.kind === 'police');
  assert.ok(policeCars.length >= 4, `Expected >=4 tactical police cruisers, got ${policeCars.length}`);
  assert.ok(
    policeCars.every(
      (p) =>
        p.hp === 2 &&
        p.blastRadius > 8 &&
        p.solidId !== undefined &&
        city.solids.some((s) => s.id === p.solidId),
    ),
    'Expected every tactical police cruiser to have armor HP=2, blastRadius > 8, and a solid collision box',
  );
});

test('player can walk up south ramp onto SW rooftop sniper deck', () => {
  const { world } = buildCityCollision();
  const state = createInitialPlayerState({ x: -22.0, y: 0, z: 39.5 }, 0);
  // Walk north (-Z) up sw-overlook-ramp-south (z: 38 -> 26.5, y: 0 -> 4.8)
  for (let i = 0; i < 160; i++) {
    stepPlayerMovement(
      state,
      { moveX: 0, moveForward: 1, cameraYaw: 0, crouchDesired: false, jumpPressed: false },
      world,
      1 / 60,
    );
  }
  assert.ok(state.position.y > 4.6, `Expected rooftop elevation ~4.8m, got y=${state.position.y}`);
  assert.equal(state.grounded, true);
});

test('zombies chase nearby civilians and flee-safe rescue triggers radio message and score', () => {
  const { city, world } = buildCityCollision();
  const civ = city.civilians[0];
  const threatId = civ.threatZombieIds[0];
  const z = city.zombies.find((zm) => zm.id === threatId)!;
  const startDist = Math.hypot(z.position.x - civ.position.x, z.position.z - civ.position.z);

  for (let i = 0; i < 30; i++) {
    stepZombieAI(city.zombies, city.civilians, city.spawnPosition, world, 1 / 60);
  }
  const afterDist = Math.hypot(z.position.x - civ.position.x, z.position.z - civ.position.z);
  assert.ok(
    afterDist < startDist || z.state === 'chase_civilian',
    'Expected zombie to pursue nearby civilian',
  );

  // Eliminate all threat zombies assigned to civilian 0 -> rescue!
  for (const tid of civ.threatZombieIds) {
    const zm = city.zombies.find((item) => item.id === tid);
    if (zm) zm.alive = false;
  }
  const rescued = stepCivilianAI(city.civilians, city.zombies, world, 1 / 60);
  assert.equal(rescued.length, 1);
  assert.equal(rescued[0].id, civ.id);
  assert.equal(civ.rescued, true);
  assert.ok(civ.rescueMessage.length > 5);
  assert.equal(CIVILIAN_RESCUE_SCORE, 250);
});

test('explosion damage chains across nearby barrels, vehicles, and zombies', () => {
  const { city } = buildCityCollision();
  const barrel = city.explosives.find((e) => e.id === 'barrel-0')!;
  const car = city.explosives.find((e) => e.id === 'car-2')!;
  const nearZombie = city.zombies[0];
  // Guarantee proximity for deterministic chain test
  car.position = { x: barrel.position.x + 2.2, y: 0, z: barrel.position.z };
  nearZombie.position = { x: barrel.position.x + 1.1, y: 0, z: barrel.position.z + 1.0 };

  const res = resolveExplosionDamage(
    barrel.position,
    6.5,
    city.zombies,
    city.explosives,
  );
  assert.ok(res.killedZombieIds.includes(nearZombie.id));
  assert.ok(res.destroyedPropIds.includes(barrel.id));
  assert.ok(res.destroyedPropIds.includes(car.id));
  assert.ok(res.chainedExplosions.length >= 2);
  assert.ok(res.scoreDelta >= ZOMBIE_KILL_SCORE + BARREL_DESTROY_SCORE + VEHICLE_DESTROY_SCORE);
});

test('minimap radar projects ahead entities to top (-y) and classifies blip kinds', () => {
  const { city } = buildCityCollision();
  const blips = computeMinimapBlips(
    { x: 0, y: 0, z: 0 },
    0, // facing -Z
    50,
    [
      {
        ...city.zombies[0],
        position: { x: 0, y: 0, z: -20 },
        alive: true,
      },
    ],
    [
      {
        ...city.civilians[0],
        position: { x: 15, y: 0, z: 0 },
        alive: true,
        rescued: false,
      },
    ],
    [
      {
        ...city.explosives[0],
        kind: 'barrel',
        position: { x: -10, y: 0, z: 0 },
        destroyed: false,
      },
    ],
    [{ position: { x: 0, y: 0, z: -10 }, armed: true }],
  );

  const zBlip = blips.find((b) => b.kind === 'zombie')!;
  const cBlip = blips.find((b) => b.kind === 'civilian')!;
  const eBlip = blips.find((b) => b.kind === 'explosive')!;
  const c4Blip = blips.find((b) => b.kind === 'c4')!;

  assert.ok(Math.abs(zBlip.x) < 0.01 && zBlip.y < -0.35, 'Ahead zombie should map to radar top (-y)');
  assert.ok(cBlip.x > 0.25 && Math.abs(cBlip.y) < 0.01, 'Right civilian should map to radar right (+x)');
  assert.ok(eBlip.x < -0.15, 'Left barrel should map to radar left (-x)');
  assert.ok(c4Blip.y < -0.15, 'Ahead C4 should map to radar top (-y)');
});

test('explosion splash damage kills and launches outward BOTH zombies and civilians with ragdoll physics', () => {
  const { city } = buildCityCollision();
  const z = city.zombies[0];
  const civ = city.civilians[0];
  const center = { x: 0, y: 0.4, z: 0 };
  z.position = { x: 3.0, y: 0, z: 0 };
  z.alive = true;
  civ.position = { x: -2.5, y: 0, z: 1.5 };
  civ.alive = true;

  const res = resolveExplosionDamage(center, 8.0, [z], [], [civ]);
  assert.deepEqual(res.killedZombieIds, [z.id]);
  assert.deepEqual(res.killedCivilianIds, [civ.id]);
  assert.equal(z.alive, false);
  assert.equal(civ.alive, false);
  assert.equal(res.scoreDelta, ZOMBIE_KILL_SCORE - CIVILIAN_CASUALTY_PENALTY);
  assert.ok(z.ragdoll?.active && z.ragdoll.vx > 0 && z.ragdoll.vy > 0, 'Zombie must launch outward & upward');
  assert.ok(civ.ragdoll?.active && civ.ragdoll.vx < 0 && civ.ragdoll.vy > 0, 'Civilian must launch outward & upward');

  // Step ragdoll physics forward and verify airborne arc, tumble, and eventual settle on ground
  for (let i = 0; i < 6; i++) stepRagdollPhysics(z, 1 / 60, 0);
  assert.ok(z.position.y > 0.3 && z.position.x > 3.5, 'Zombie must fly outward through the air');
  assert.ok(Math.abs(z.ragdoll!.rotX) > 0.2, 'Zombie must tumble while launched');
  for (let i = 0; i < 200; i++) stepRagdollPhysics(z, 1 / 60, 0);
  assert.equal(z.position.y, 0);
  assert.equal(z.ragdoll!.settled, true);
});

test('enterable CoD2 corner houses have open doorways and city includes sandbag barricades', () => {
  const { city, world } = buildCityCollision();
  const enterables = city.buildings.filter((b) => b.isEnterable);
  assert.ok(enterables.length >= 2, 'Expected at least 2 enterable war-torn houses');
  assert.ok(city.sandbags.length >= 6, 'Expected stacked sandbag barricades');
  assert.ok(
    city.buildings.some((b) => b.hasPitchedRoof && b.hasBalconies),
    'Expected European pitched roofs and balconies',
  );

  // Walk player straight south (+Z) through open north doorway of se-deck house (x=16.5, z=23 -> 30)
  const state = createInitialPlayerState({ x: 16.5, y: 0, z: 23.0 }, Math.PI);
  for (let i = 0; i < 120; i++) {
    stepPlayerMovement(
      state,
      { moveX: 0, moveForward: 1, cameraYaw: Math.PI, crouchDesired: false, jumpPressed: false },
      world,
      1 / 60,
    );
  }
  assert.ok(
    state.position.z > 27.5,
    `Expected player to walk inside se-deck doorway past z=25, got z=${state.position.z}`,
  );
});

test('town square includes ruined stone fountain and climbable tall clocktower landmark', () => {
  const { city, world } = buildCityCollision();
  assert.ok(city.fountain, 'Expected Town Square fountain landmark');
  assert.equal(city.fountain.position.x, 0);
  assert.equal(city.fountain.position.z, 0);
  assert.ok(
    city.solids.some((s) => s.id === 'fountain-basin'),
    'Expected solid collision for fountain basin',
  );

  const tower = city.buildings.find((b) => b.isClocktower);
  assert.ok(tower, 'Expected iconic clocktower building');
  const stairs = city.ramps.find((r) => r.id === 'clocktower-stairs');
  assert.ok(stairs, 'Expected climbable clocktower-stairs ramp');
  assert.ok(stairs.yStart >= 10, `Expected tall clocktower overlook >=10m, got ${stairs.yStart}`);

  // Walk player north (-Z) up clocktower-stairs from street to belfry deck
  const state = createInitialPlayerState({ x: 7.1, y: 0, z: -22.2 }, 0);
  for (let i = 0; i < 165; i++) {
    stepPlayerMovement(
      state,
      { moveX: 0, moveForward: 1, cameraYaw: 0, crouchDesired: false, jumpPressed: false },
      world,
      1 / 60,
    );
  }
  assert.ok(
    state.position.y > 9.5,
    `Expected player to climb clocktower stairs near y=10.6m, got y=${state.position.y}`,
  );
  assert.equal(state.grounded, true);
});

test('player can climb mid-avenue overpass stairs onto elevated highway deck', () => {
  const { world } = buildCityCollision();
  // overpass-stairs-center: x [-11.5, -7.5], z [-52.0, -31.5], yStart=7.4 at -52, yEnd=0 at -31.5
  const state = createInitialPlayerState({ x: -9.5, y: 0, z: -29.8 }, 0);
  for (let i = 0; i < 290; i++) {
    stepPlayerMovement(
      state,
      { moveX: 0, moveForward: 1, cameraYaw: 0, crouchDesired: false, jumpPressed: false },
      world,
      1 / 60,
    );
  }
  assert.ok(
    state.position.y > 6.8,
    `Expected player on elevated highway deck (~7.4m), got y=${state.position.y}`,
  );
  assert.equal(state.grounded, true);
});

test('zombie gait phase only advances with actual displacement (never runs in place)', () => {
  const { city } = buildCityCollision();
  const z = city.zombies[0];
  z.alive = true;
  z.position = { x: 0, y: 0, z: 0 };
  z.yaw = 0;
  z.shamblePhase = 1.0;
  z.moveSpeed = 0;

  // Box the zombie flush with its 0.46m collision radius on all 4 sides so it cannot move
  const boxWorld: CollisionWorld = {
    halfSize: 50,
    ramps: [],
    platforms: [],
    solids: [
      { id: 'w-n', aabb: { min: { x: -2, y: 0, z: -0.54 }, max: { x: 2, y: 4, z: -0.46 } }, material: 'concrete', blocksCamera: true },
      { id: 'w-s', aabb: { min: { x: -2, y: 0, z: 0.46 }, max: { x: 2, y: 4, z: 0.54 } }, material: 'concrete', blocksCamera: true },
      { id: 'w-w', aabb: { min: { x: -0.54, y: 0, z: -2 }, max: { x: -0.46, y: 4, z: 2 } }, material: 'concrete', blocksCamera: true },
      { id: 'w-e', aabb: { min: { x: 0.46, y: 0, z: -2 }, max: { x: 0.54, y: 4, z: 2 } }, material: 'concrete', blocksCamera: true },
    ],
  };

  stepZombieAI([z], [], { x: 0, y: 0, z: -10 }, boxWorld, 1 / 60);
  const settledPhase = z.shamblePhase;
  for (let i = 0; i < 10; i++) {
    stepZombieAI([z], [], { x: 0, y: 0, z: -10 }, boxWorld, 1 / 60);
  }
  assert.ok(z.moveSpeed < 0.01, `Blocked zombie should not have running moveSpeed, got ${z.moveSpeed}`);
  assert.ok(
    Math.abs(z.shamblePhase - settledPhase) < 0.001,
    `Blocked zombie shamblePhase must not advance in place, got ${z.shamblePhase} vs ${settledPhase}`,
  );
});

test('zombie steers smoothly around solid wall without NaN or clipping inside', () => {
  const { city } = buildCityCollision();
  const z = city.zombies[0];
  z.alive = true;
  z.position = { x: 0, y: 0, z: 4 };
  z.yaw = 0;

  const wallWorld: CollisionWorld = {
    halfSize: 50,
    ramps: [],
    platforms: [],
    solids: [
      { id: 'blocker', aabb: { min: { x: -1.8, y: 0, z: -0.5 }, max: { x: 1.8, y: 4, z: 0.5 } }, material: 'concrete', blocksCamera: true },
    ],
  };

  for (let i = 0; i < 180; i++) {
    stepZombieAI([z], [], { x: 0, y: 0, z: -8 }, wallWorld, 1 / 60);
    assert.ok(Number.isFinite(z.position.x) && Number.isFinite(z.position.z) && Number.isFinite(z.yaw));
    const insideWall =
      z.position.x > -1.7 && z.position.x < 1.7 && z.position.z > -0.4 && z.position.z < 0.4;
    assert.equal(insideWall, false, 'Zombie must never clip inside obstacle');
  }
  assert.ok(Math.abs(z.position.x) > 0.3 || z.position.z < 0, 'Zombie should steer laterally around wall');
});

test('zombie melee emits DamageEvent in range with cooldown preventing per-frame spam', () => {
  const { city } = buildCityCollision();
  const z = city.zombies[0];
  z.alive = true;
  z.attackCooldown = 0;
  z.position = { x: 0, y: 0, z: 1.4 };
  const playerPos = { x: 0, y: 0, z: 0 };

  const openWorld: CollisionWorld = { halfSize: 50, solids: [], ramps: [], platforms: [] };
  const firstEvents = stepZombieAI([z], [], playerPos, openWorld, 1 / 60);
  assert.equal(firstEvents.length, 1);
  assert.equal(firstEvents[0].kind, 'zombie');
  assert.equal(firstEvents[0].amount, ZOMBIE_MELEE_DAMAGE);
  assert.equal(z.state, 'attack');

  // Immediate next frame should respect melee cooldown
  const secondEvents = stepZombieAI([z], [], playerPos, openWorld, 1 / 60);
  assert.equal(secondEvents.length, 0);
});

test('computeExplosionPlayerDamage scales with distance and applyPlayerDamage clamps to [0..maxHp]', () => {
  const close = computeExplosionPlayerDamage({ x: 1, y: 0.5, z: 0 }, 7.0, { x: 0, y: 0, z: 0 });
  const far = computeExplosionPlayerDamage({ x: 6, y: 0.5, z: 0 }, 7.0, { x: 0, y: 0, z: 0 });
  const miss = computeExplosionPlayerDamage({ x: 30, y: 0.5, z: 0 }, 7.0, { x: 0, y: 0, z: 0 });

  assert.ok(close && close.kind === 'explosion' && close.amount > 0);
  assert.ok(far && far.amount < close.amount, 'Closer blast must deal more damage than distant blast');
  assert.equal(miss, null);

  assert.deepEqual(applyPlayerDamage(100, 30), { hp: 70, dead: false });
  assert.deepEqual(applyPlayerDamage(20, 50), { hp: 0, dead: true });
  assert.deepEqual(applyPlayerDamage(80, -10), { hp: 80, dead: false });
});

test('ZombieAI matches Unity spec: 0.5s search interval, nearest civilian/player, 1.8m range, 15 dmg, 1.5s cooldown, and civilian death', () => {
  const { city } = buildCityCollision();
  const openWorld: CollisionWorld = { halfSize: 50, solids: [], ramps: [], platforms: [] };
  const z = city.zombies[0];
  const civ = city.civilians[0];
  z.alive = true;
  z.position = { x: 0, y: 0, z: 0 };
  z.targetId = null;
  z.searchTimer = 0;
  z.attackCooldown = 0;

  civ.alive = true;
  civ.rescued = false;
  civ.hp = 30;
  civ.maxHp = 100;
  civ.position = { x: 0, y: 0, z: 1.2 }; // inside 1.8m attack range

  const farPlayer = { x: 0, y: 0, z: 12 };
  const nearest = findNearestZombieTarget(z, [civ], farPlayer);
  assert.deepEqual(nearest, { targetId: civ.id, kind: 'civilian' });

  // Before 0.5s -> keeps target once acquired; at 1.2m (<=1.8m) stops running and attacks civilian for 15 dmg
  let dmgCalls = 0;
  let killedFlag = false;
  stepZombieAI([z], [civ], farPlayer, openWorld, 1 / 60, (_c, amt, killed) => {
    dmgCalls++;
    assert.equal(amt, ZOMBIE_MELEE_DAMAGE);
    killedFlag = killed;
  });
  assert.equal(ZOMBIE_ATTACK_RANGE, 1.8);
  assert.equal(ZOMBIE_MELEE_DAMAGE, 15);
  assert.equal(ZOMBIE_ATTACK_COOLDOWN, 1.5);
  assert.equal(ZOMBIE_SEARCH_INTERVAL, 0.5);
  assert.equal(z.isRunning, false, 'Zombie must stop running when within attackRange');
  assert.equal(z.state, 'attack');
  assert.equal(dmgCalls, 1);
  assert.equal(civ.hp, 15);
  assert.equal(killedFlag, false);

  // During 1.5s cooldown -> does NOT deal damage again immediately
  stepZombieAI([z], [civ], farPlayer, openWorld, 0.05, () => {
    dmgCalls++;
  });
  assert.equal(dmgCalls, 1);

  // Advance past 1.5s cooldown -> second attack deals 15 dmg and kills civilian!
  z.attackCooldown = 0;
  stepZombieAI([z], [civ], farPlayer, openWorld, 1 / 60, (_c, amt, killed) => {
    dmgCalls++;
    assert.equal(amt, 15);
    killedFlag = killed;
  });
  assert.equal(dmgCalls, 2);
  assert.equal(civ.hp, 0);
  assert.equal(civ.alive, false);
  assert.equal(killedFlag, true);
});

