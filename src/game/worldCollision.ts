import { intersectSegmentAABB } from './ballistics';
import type {
  AABB,
  MovingPlatform,
  SolidBox,
  Vec3,
  WalkableRamp,
} from './types';

export const PLAYER_RADIUS = 0.42;
export const PLAYER_STAND_HEIGHT = 1.78;
export const PLAYER_CROUCH_HEIGHT = 1.16;
export const PLAYER_EYE_STAND = 1.56;
export const PLAYER_EYE_CROUCH = 0.98;
export const STEP_UP_HEIGHT = 0.46;
export const PLAYER_GRAVITY = 24.0;
export const PLAYER_JUMP_SPEED = 8.6;
export const WALK_SPEED = 4.2;
export const RUN_SPEED = 7.4;
export const CROUCH_SPEED = 2.6;

export interface PlayerMovementState {
  position: Vec3;
  velocity: Vec3;
  facingYaw: number;
  grounded: boolean;
  crouched: boolean;
  crouchBlend: number; // 0 = standing, 1 = crouched (smoothly damped)
  coyoteTimer: number;
  jumpBufferTimer: number;
  ridePlatformId: string | null;
  moveSpeedRatio: number; // 0 = idle, ~0.5 = walk, 1 = run
  distanceTraveled: number;
}

export interface PlayerMoveInput {
  /** Local joystick/WASD horizontal input: x = right (-1..1), y = forward (-1..1, +1 is forward) */
  moveX: number;
  moveForward: number;
  /** Camera yaw around Y (0 = looking along -Z) */
  cameraYaw: number;
  crouchDesired: boolean;
  jumpPressed: boolean;
  /** Optional speed cap multiplier (e.g. when scoping) */
  speedMultiplier?: number;
}

export interface CollisionWorld {
  halfSize: number;
  solids: SolidBox[];
  ramps: WalkableRamp[];
  platforms: MovingPlatform[];
  /** Optional rectangular world bounds (e.g. 72x33m Battle Royale arena). */
  bounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Optional real-mesh downward raycast floor sampler. */
  getFloorY?: (x: number, z: number) => number;
}

export function createInitialPlayerState(spawn: Vec3, yaw: number): PlayerMovementState {
  return {
    position: { ...spawn },
    velocity: { x: 0, y: 0, z: 0 },
    facingYaw: yaw,
    grounded: true,
    crouched: false,
    crouchBlend: 0,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    ridePlatformId: null,
    moveSpeedRatio: 0,
    distanceTraveled: 0,
  };
}

export function getRampSurfaceY(ramp: WalkableRamp, x: number, z: number): number | null {
  if (x < ramp.minX || x > ramp.maxX || z < ramp.minZ || z > ramp.maxZ) {
    return null;
  }
  const t =
    ramp.axis === 'x'
      ? (x - ramp.minX) / Math.max(1e-5, ramp.maxX - ramp.minX)
      : (z - ramp.minZ) / Math.max(1e-5, ramp.maxZ - ramp.minZ);
  const clamped = Math.max(0, Math.min(1, t));
  return ramp.yStart + (ramp.yEnd - ramp.yStart) * clamped;
}

export function stepMovingPlatform(platform: MovingPlatform, dt: number): number {
  const prevY = platform.currentY;
  if (platform.waitTimer > 0) {
    platform.waitTimer = Math.max(0, platform.waitTimer - dt);
    return 0;
  }
  platform.currentY += platform.direction * platform.speed * dt;
  if (platform.currentY >= platform.maxY) {
    platform.currentY = platform.maxY;
    platform.direction = -1;
    platform.waitTimer = 1.4;
  } else if (platform.currentY <= platform.minY) {
    platform.currentY = platform.minY;
    platform.direction = 1;
    platform.waitTimer = 1.4;
  }
  return platform.currentY - prevY;
}

function overlapsCircleAABB2D(
  cx: number,
  cz: number,
  radius: number,
  aabb: AABB,
): boolean {
  const closestX = Math.max(aabb.min.x, Math.min(cx, aabb.max.x));
  const closestZ = Math.max(aabb.min.z, Math.min(cz, aabb.max.z));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  return dx * dx + dz * dz < radius * radius - 1e-6;
}

function pushOutCircleAABB2D(
  cx: number,
  cz: number,
  radius: number,
  aabb: AABB,
): { x: number; z: number } {
  const closestX = Math.max(aabb.min.x, Math.min(cx, aabb.max.x));
  const closestZ = Math.max(aabb.min.z, Math.min(cz, aabb.max.z));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x: cx, z: cz };
  }

  // Circle center is inside the AABB
  if (distSq < 1e-8) {
    const leftPen = cx - aabb.min.x;
    const rightPen = aabb.max.x - cx;
    const backPen = cz - aabb.min.z;
    const frontPen = aabb.max.z - cz;
    const minPen = Math.min(leftPen, rightPen, backPen, frontPen);
    if (minPen === leftPen) return { x: aabb.min.x - radius, z: cz };
    if (minPen === rightPen) return { x: aabb.max.x + radius, z: cz };
    if (minPen === backPen) return { x: cx, z: aabb.min.z - radius };
    return { x: cx, z: aabb.max.z + radius };
  }

  const dist = Math.sqrt(distSq);
  const push = radius - dist;
  return {
    x: cx + (dx / dist) * push,
    z: cz + (dz / dist) * push,
  };
}

function hasHeadroomToStand(
  pos: Vec3,
  world: CollisionWorld,
): boolean {
  for (const solid of world.solids) {
    if (!overlapsCircleAABB2D(pos.x, pos.z, PLAYER_RADIUS * 0.92, solid.aabb)) {
      continue;
    }
    // Solid bottom sits between crouch top and stand top
    if (
      solid.aabb.min.y >= pos.y + PLAYER_CROUCH_HEIGHT - 0.05 &&
      solid.aabb.min.y < pos.y + PLAYER_STAND_HEIGHT
    ) {
      return false;
    }
  }
  return true;
}

function findSupportFloorY(
  x: number,
  z: number,
  footY: number,
  maxStepUp: number,
  world: CollisionWorld,
): { y: number; platformId: string | null } {
  let bestY = world.getFloorY ? world.getFloorY(x, z) : 0;
  let platformId: string | null = null;

  // Solid tops (using slight circle overlap so player doesn't snag on corners)
  for (const solid of world.solids) {
    if (overlapsCircleAABB2D(x, z, PLAYER_RADIUS * 0.85, solid.aabb)) {
      const topY = solid.aabb.max.y;
      if (topY <= footY + maxStepUp && topY > bestY) {
        bestY = topY;
      }
    }
  }

  // Ramps & stairs
  for (const ramp of world.ramps) {
    // Allow slight radius overhang onto ramp edges
    const clampedX = Math.max(ramp.minX, Math.min(x, ramp.maxX));
    const clampedZ = Math.max(ramp.minZ, Math.min(z, ramp.maxZ));
    if (
      Math.hypot(x - clampedX, z - clampedZ) <= PLAYER_RADIUS * 0.75
    ) {
      const rY = getRampSurfaceY(ramp, clampedX, clampedZ);
      if (rY !== null && rY <= footY + maxStepUp + 0.25 && rY > bestY) {
        bestY = rY;
      }
    }
  }

  // Moving platforms (rope-lift)
  for (const plat of world.platforms) {
    if (
      x >= plat.minX - PLAYER_RADIUS * 0.5 &&
      x <= plat.maxX + PLAYER_RADIUS * 0.5 &&
      z >= plat.minZ - PLAYER_RADIUS * 0.5 &&
      z <= plat.maxZ + PLAYER_RADIUS * 0.5
    ) {
      if (plat.currentY <= footY + maxStepUp + 0.35 && plat.currentY > bestY) {
        bestY = plat.currentY;
        platformId = plat.id;
      }
    }
  }

  return { y: bestY, platformId };
}

/**
 * Samples the highest floor, ramp, rooftop, or moving platform directly beneath (x, z).
 * Used to keep the player's blob shadow grounded on the surface they stand or jump over.
 */
export function sampleSupportY(
  x: number,
  z: number,
  footY: number,
  world: CollisionWorld,
): number {
  return findSupportFloorY(x, z, footY, 0.25, world).y;
}

export function stepPlayerMovement(
  state: PlayerMovementState,
  input: PlayerMoveInput,
  world: CollisionWorld,
  dt: number,
): void {
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);

  // Carry player with moving rope-lift platform if standing on it
  if (state.grounded && state.ridePlatformId) {
    const plat = world.platforms.find((p) => p.id === state.ridePlatformId);
    if (plat) {
      state.position.y = plat.currentY;
    }
  }

  // Crouch state (prevent uncrouching under low overhang)
  if (input.crouchDesired) {
    state.crouched = true;
  } else if (state.crouched && hasHeadroomToStand(state.position, world)) {
    state.crouched = false;
  }

  const playerHeight = state.crouched ? PLAYER_CROUCH_HEIGHT : PLAYER_STAND_HEIGHT;

  // Input vector in camera-relative XZ world coordinates
  // cameraYaw = 0 looks along -Z, +X is right
  const rawMag = Math.hypot(input.moveX, input.moveForward);
  const clampedMag = Math.min(1, rawMag);
  let wishX = 0;
  let wishZ = 0;
  if (rawMag > 1e-4) {
    const nx = input.moveX / rawMag;
    const nf = input.moveForward / rawMag;
    const sinY = Math.sin(input.cameraYaw);
    const cosY = Math.cos(input.cameraYaw);
    // forward = (-sinY, -cosY), right = (cosY, -sinY)
    wishX = nx * cosY - nf * sinY;
    wishZ = -nx * sinY - nf * cosY;
  }

  // Smoothly interpolate crouch blend for fluid camera/posture transitions
  const crouchTarget = state.crouched ? 1 : 0;
  state.crouchBlend += (crouchTarget - state.crouchBlend) * (1 - Math.exp(-14.0 * safeDt));

  const maxSpeed = state.crouched
    ? CROUCH_SPEED
    : clampedMag > 0.62
      ? RUN_SPEED
      : WALK_SPEED;
  const targetSpeed = maxSpeed * clampedMag * (input.speedMultiplier ?? 1);

  const hasWish = clampedMag > 0.04;
  // Crisp acceleration on input, silky friction damping when releasing keys, agile mid-air drift
  const accel = state.grounded ? (hasWish ? 13.5 : 10.5) : (hasWish ? 5.2 : 1.8);
  const blend = 1 - Math.exp(-accel * safeDt);
  state.velocity.x += (wishX * targetSpeed - state.velocity.x) * blend;
  state.velocity.z += (wishZ * targetSpeed - state.velocity.z) * blend;

  // Snap microscopic residual drift to clean zero
  if (!hasWish && state.grounded && Math.hypot(state.velocity.x, state.velocity.z) < 0.03) {
    state.velocity.x = 0;
    state.velocity.z = 0;
  }

  const horizSpeed = Math.hypot(state.velocity.x, state.velocity.z);
  state.moveSpeedRatio = Math.min(1, horizSpeed / RUN_SPEED);

  // Rotate character toward movement direction when moving, else keep yaw
  if (horizSpeed > 0.35) {
    const targetFacing = Math.atan2(-state.velocity.x, -state.velocity.z);
    let diff = targetFacing - state.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.facingYaw += diff * (1 - Math.exp(-12 * safeDt));
  }

  // Jump buffering & coyote time
  if (input.jumpPressed) {
    state.jumpBufferTimer = 0.12;
  } else {
    state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - safeDt);
  }

  if (state.grounded) {
    state.coyoteTimer = 0.1;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - safeDt);
  }

  if (state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
    state.velocity.y = PLAYER_JUMP_SPEED;
    state.grounded = false;
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
    state.ridePlatformId = null;
  }

  // Apply gravity
  state.velocity.y -= PLAYER_GRAVITY * safeDt;

  // Proposed horizontal move
  let nextX = state.position.x + state.velocity.x * safeDt;
  let nextZ = state.position.z + state.velocity.z * safeDt;

  // Clamp inside playable rectangular bounds (or square halfSize fallback)
  const minXLimit = (world.bounds ? world.bounds.minX : -world.halfSize) + PLAYER_RADIUS;
  const maxXLimit = (world.bounds ? world.bounds.maxX : world.halfSize) - PLAYER_RADIUS;
  const minZLimit = (world.bounds ? world.bounds.minZ : -world.halfSize) + PLAYER_RADIUS;
  const maxZLimit = (world.bounds ? world.bounds.maxZ : world.halfSize) - PLAYER_RADIUS;
  if (nextX < minXLimit) {
    nextX = minXLimit;
    state.velocity.x = Math.max(0, state.velocity.x);
  } else if (nextX > maxXLimit) {
    nextX = maxXLimit;
    state.velocity.x = Math.min(0, state.velocity.x);
  }
  if (nextZ < minZLimit) {
    nextZ = minZLimit;
    state.velocity.z = Math.max(0, state.velocity.z);
  } else if (nextZ > maxZLimit) {
    nextZ = maxZLimit;
    state.velocity.z = Math.min(0, state.velocity.z);
  }

  // Iterative horizontal circle-vs-AABB resolution (2 passes for crisp corners)
  const stepLimit = state.grounded ? STEP_UP_HEIGHT : 0.12;
  for (let pass = 0; pass < 2; pass++) {
    for (const solid of world.solids) {
      // Skip solids strictly above head or step-up-able below feet
      if (solid.aabb.min.y >= state.position.y + playerHeight - 0.05) continue;
      if (solid.aabb.max.y <= state.position.y + stepLimit) continue;

      if (overlapsCircleAABB2D(nextX, nextZ, PLAYER_RADIUS, solid.aabb)) {
        const pushed = pushOutCircleAABB2D(
          nextX,
          nextZ,
          PLAYER_RADIUS,
          solid.aabb,
        );
        // Zero velocity component pushing into wall
        const pushDx = pushed.x - nextX;
        const pushDz = pushed.z - nextZ;
        const pLen = Math.hypot(pushDx, pushDz);
        if (pLen > 1e-6) {
          const nx = pushDx / pLen;
          const nz = pushDz / pLen;
          const vn = state.velocity.x * nx + state.velocity.z * nz;
          if (vn < 0) {
            state.velocity.x -= vn * nx;
            state.velocity.z -= vn * nz;
          }
        }
        nextX = pushed.x;
        nextZ = pushed.z;
      }
    }
  }

  // Track ground distance for gait sync
  const actualHorizMove = Math.hypot(
    nextX - state.position.x,
    nextZ - state.position.z,
  );
  if (state.grounded) {
    state.distanceTraveled += actualHorizMove;
  }

  state.position.x = nextX;
  state.position.z = nextZ;

  // Vertical integration & floor/ceiling resolution
  let nextY = state.position.y + state.velocity.y * safeDt;

  // Ceiling collision when rising
  if (state.velocity.y > 0) {
    for (const solid of world.solids) {
      if (!overlapsCircleAABB2D(nextX, nextZ, PLAYER_RADIUS * 0.9, solid.aabb)) {
        continue;
      }
      if (
        state.position.y + playerHeight <= solid.aabb.min.y + 0.08 &&
        nextY + playerHeight > solid.aabb.min.y
      ) {
        nextY = solid.aabb.min.y - playerHeight;
        state.velocity.y = 0;
      }
    }
  }

  // Floor / ramp / platform support check
  const support = findSupportFloorY(
    nextX,
    nextZ,
    state.position.y,
    state.grounded ? STEP_UP_HEIGHT : 0.08,
    world,
  );

  if (state.velocity.y <= 0 && nextY <= support.y + 0.02) {
    nextY = support.y;
    state.velocity.y = 0;
    state.grounded = true;
    state.ridePlatformId = support.platformId;
  } else if (
    state.grounded &&
    state.velocity.y <= 0 &&
    state.position.y - support.y <= 0.35
  ) {
    // Snap down smoothly when walking down ramps/stairs
    nextY = support.y;
    state.velocity.y = 0;
    state.grounded = true;
    state.ridePlatformId = support.platformId;
  } else {
    state.grounded = false;
    state.ridePlatformId = null;
  }

  state.position.y = world.getFloorY ? nextY : Math.max(0, nextY);
}

export interface ThirdPersonCameraResult {
  position: Vec3;
  lookAt: Vec3;
  clipped: boolean;
  effectiveDistance: number;
}

/**
 * Computes an over-the-shoulder third-person camera position and pulls it forward
 * if any world solid or the ground blocks the line from the character shoulder pivot.
 */
export function resolveThirdPersonCamera(
  playerPos: Vec3,
  crouched: boolean,
  cameraYaw: number,
  cameraPitch: number,
  world: CollisionWorld,
  desiredDistance = 3.4,
  shoulderRightOffset = 0.62,
  minDistance = 0.65,
): ThirdPersonCameraResult {
  const pivotY = playerPos.y + (crouched ? 1.05 : 1.52);
  const sinY = Math.sin(cameraYaw);
  const cosY = Math.cos(cameraYaw);
  const cosP = Math.cos(cameraPitch);
  const sinP = Math.sin(cameraPitch);

  // Forward look direction (matches aimAnglesToDirection)
  const fwd: Vec3 = {
    x: -sinY * cosP,
    y: sinP,
    z: -cosY * cosP,
  };
  const right: Vec3 = {
    x: cosY,
    y: 0,
    z: -sinY,
  };

  // Shoulder anchor slightly right of character spine (never inside a wall if pushed slightly)
  const pivot: Vec3 = {
    x: playerPos.x + right.x * shoulderRightOffset * 0.65,
    y: pivotY,
    z: playerPos.z + right.z * shoulderRightOffset * 0.65,
  };

  const idealPos: Vec3 = {
    x: playerPos.x + right.x * shoulderRightOffset - fwd.x * desiredDistance,
    y: pivotY - fwd.y * desiredDistance + 0.14,
    z: playerPos.z + right.z * shoulderRightOffset - fwd.z * desiredDistance,
  };

  let earliestT = 1.0;
  let clipped = false;

  // Test segment from center-head anchor to ideal camera against camera-blocking solids
  const headAnchor: Vec3 = {
    x: playerPos.x,
    y: pivotY,
    z: playerPos.z,
  };

  for (const solid of world.solids) {
    if (solid.blocksCamera === false) continue;
    const hit = intersectSegmentAABB(headAnchor, idealPos, solid.aabb);
    if (hit && hit.t > 0.02 && hit.t < earliestT) {
      earliestT = hit.t;
      clipped = true;
    }
  }

  // Also ensure camera stays above ground + 0.35m
  if (idealPos.y < 0.35 && headAnchor.y > 0.35) {
    const tGround = (headAnchor.y - 0.35) / (headAnchor.y - idealPos.y);
    if (tGround < earliestT) {
      earliestT = tGround;
      clipped = true;
    }
  }

  const safetyT = clipped ? Math.max(0.05, earliestT - 0.08) : 1.0;
  const dx = idealPos.x - headAnchor.x;
  const dy = idealPos.y - headAnchor.y;
  const dz = idealPos.z - headAnchor.z;
  const rawDist = Math.hypot(dx, dy, dz);
  const clampedT =
    rawDist > 1e-5
      ? Math.max(Math.min(minDistance / rawDist, 1), safetyT)
      : 1.0;

  const finalPos: Vec3 = {
    x: headAnchor.x + dx * clampedT,
    y: Math.max(0.32, headAnchor.y + dy * clampedT),
    z: headAnchor.z + dz * clampedT,
  };

  const lookAt: Vec3 = {
    x: pivot.x + fwd.x * 24,
    y: pivot.y + fwd.y * 24,
    z: pivot.z + fwd.z * 24,
  };

  return {
    position: finalPos,
    lookAt,
    clipped,
    effectiveDistance: Math.hypot(
      finalPos.x - headAnchor.x,
      finalPos.y - headAnchor.y,
      finalPos.z - headAnchor.z,
    ),
  };
}
