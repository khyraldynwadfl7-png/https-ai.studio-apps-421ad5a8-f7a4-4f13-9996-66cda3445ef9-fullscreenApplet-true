import type { AABB, SolidBox, Vec3 } from './types';

export interface TownBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Playable Battle Royale arena dimensions (72m × 33m centered on origin). */
export const TOWN_MAP_WIDTH = 72;
export const TOWN_MAP_DEPTH = 33;
export const TOWN_MAP_HALF_X = TOWN_MAP_WIDTH * 0.5; // 36
export const TOWN_MAP_HALF_Z = TOWN_MAP_DEPTH * 0.5; // 16.5

export const DEFAULT_TOWN_BOUNDS: TownBounds2D = {
  minX: -TOWN_MAP_HALF_X,
  maxX: TOWN_MAP_HALF_X,
  minZ: -TOWN_MAP_HALF_Z,
  maxZ: TOWN_MAP_HALF_Z,
};

export interface FloorRaycastHit {
  y: number;
  normalY: number;
}

export type TownNodeKind = 'floor' | 'ground_floor_candidate' | 'solid' | 'ignore';

/**
 * Classifies top-level nodes inside `town_edge.glb` so raycast grounding only snaps
 * to real walkable street/pavement/ground-floor slabs (never crates, ledges, awnings,
 * or roofs) and collision builds real solid AABBs for walls, props, and vehicles.
 */
export function classifyTownNode(rawName: string): TownNodeKind {
  const name = rawName.toLowerCase().replace(/^\d+-/, '').replace(/\/\d+.*$/, '');
  if (!name) return 'ignore';

  // Primary outdoor walkable ground surfaces (always valid floor targets).
  if (
    name.startsWith('taxiway-slab') ||
    name.startsWith('runway-slab') ||
    name.startsWith('pavement-slab')
  ) {
    return 'floor';
  }

  // Interior floor slabs are valid floors ONLY when near base ground height (checked via Box3).
  if (name === 'floor-slab') {
    return 'ground_floor_candidate';
  }

  // Overhead roofs, canopies, arches, decorative clutter, loot, signs, and static operator props.
  if (
    name.startsWith('roof-') ||
    name.startsWith('rooftop-') ||
    name.startsWith('balcony-bay') ||
    name.startsWith('shop-bay-awning') ||
    name.startsWith('floor-slab-stairwell') ||
    name.startsWith('stair-flight') ||
    name.startsWith('fuel-canopy-bay') ||
    name.startsWith('hangar-arch-bay') ||
    name.startsWith('operator-') ||
    name.startsWith('loot-') ||
    name.startsWith('loadout-drop-case') ||
    name.startsWith('ammo-box') ||
    name.startsWith('medkit') ||
    name.startsWith('plate-carrier-vest') ||
    name.startsWith('duffel-bag') ||
    name.startsWith('backpack-large') ||
    name.startsWith('traffic-cone') ||
    name.startsWith('runway-light-stalk') ||
    name.startsWith('road-sign-post') ||
    name.startsWith('windsock-pole') ||
    name.startsWith('radar-dish-mast') ||
    name.startsWith('street-lamp')
  ) {
    return 'ignore';
  }

  // Solid obstacles (walls, columns, buildings, fences, barriers, crates, vehicles, drums).
  if (
    name.startsWith('wall-bay') ||
    name.startsWith('corner-column') ||
    name.startsWith('blast-wall') ||
    name.startsWith('hangar-end-wall') ||
    name.startsWith('control-tower-') ||
    name.startsWith('fuel-pump-island') ||
    name.startsWith('buy-station') ||
    name.startsWith('fence-') ||
    name.startsWith('jersey-barrier') ||
    name.startsWith('sandbag-emplacement') ||
    name.startsWith('munitions-crate') ||
    name.startsWith('supply-crate') ||
    name.startsWith('pallet-stack') ||
    name.startsWith('tyre-stack') ||
    name.startsWith('oil-drum') ||
    name.startsWith('dumpster') ||
    name.startsWith('wheelie-bin') ||
    name.startsWith('bus-shelter') ||
    name.startsWith('supply-drop-landed') ||
    name.startsWith('water-tank-frame') ||
    name.startsWith('utility-helicopter') ||
    name.startsWith('aircraft-tug') ||
    name.startsWith('fuel-bowser-trailer') ||
    name.startsWith('cargo-truck-canvas') ||
    name.startsWith('quad-bike') ||
    name.startsWith('suv-four-door') ||
    name.startsWith('abandoned-sedan') ||
    name.startsWith('burnt-car-shell') ||
    name.startsWith('technical-pickup')
  ) {
    return 'solid';
  }

  return 'ignore';
}

/**
 * Selects the real ground floor Y from downward raycast hits.
 * Rejects steep faces (walls/sides) and elevated surfaces above `maxFloorY`
 * so nobody stands on crates, ledges, awnings, or rooftops.
 */
export function pickFloorHitY(
  hits: FloorRaycastHit[],
  maxFloorY = 1.15,
  minNormalY = 0.65,
): number | null {
  let bestY: number | null = null;
  for (const hit of hits) {
    if (!Number.isFinite(hit.y) || !Number.isFinite(hit.normalY)) continue;
    if (hit.normalY < minNormalY) continue;
    if (hit.y > maxFloorY) continue;
    if (bestY === null || hit.y > bestY) {
      bestY = hit.y;
    }
  }
  return bestY;
}

/** Clamps horizontal (x, z) inside the rectangular 72×33m map bounds with an optional inset. */
export function clampToTownBounds(
  pos: { x: number; z: number },
  bounds: TownBounds2D = DEFAULT_TOWN_BOUNDS,
  margin = 0.6,
): void {
  const minX = bounds.minX + margin;
  const maxX = bounds.maxX - margin;
  const minZ = bounds.minZ + margin;
  const maxZ = bounds.maxZ - margin;
  pos.x = Math.max(minX, Math.min(maxX, pos.x));
  pos.z = Math.max(minZ, Math.min(maxZ, pos.z));
}

function overlapsCircleAABB(cx: number, cz: number, radius: number, aabb: AABB): boolean {
  const closestX = Math.max(aabb.min.x, Math.min(aabb.max.x, cx));
  const closestZ = Math.max(aabb.min.z, Math.min(aabb.max.z, cz));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  return dx * dx + dz * dz < radius * radius;
}

/** Returns true if a cylinder at (x, z, footY..footY+1.8) intersects any solid obstacle or leaves bounds. */
export function isTownSpotBlocked(
  x: number,
  z: number,
  footY: number,
  radius: number,
  solids: SolidBox[],
  bounds: TownBounds2D = DEFAULT_TOWN_BOUNDS,
  margin = 0.75,
): boolean {
  if (
    x < bounds.minX + margin ||
    x > bounds.maxX - margin ||
    z < bounds.minZ + margin ||
    z > bounds.maxZ - margin
  ) {
    return true;
  }
  for (const solid of solids) {
    if (solid.aabb.max.y <= footY + 0.28 || solid.aabb.min.y >= footY + 1.8) continue;
    if (overlapsCircleAABB(x, z, radius, solid.aabb)) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the nearest unobstructed open floor point inside the 72×33m map bounds.
 * Searches concentric rings around `(preferredX, preferredZ)` so spawned actors
 * never start clipped inside walls, crates, vehicles, or outside map bounds.
 */
export function findNearestOpenSpot(
  preferredX: number,
  preferredZ: number,
  radius: number,
  footY: number,
  solids: SolidBox[],
  bounds: TownBounds2D = DEFAULT_TOWN_BOUNDS,
): { x: number; z: number } {
  const p = { x: preferredX, z: preferredZ };
  clampToTownBounds(p, bounds, Math.max(0.85, radius + 0.4));

  if (!isTownSpotBlocked(p.x, p.z, footY, radius, solids, bounds)) {
    return p;
  }

  for (let ring = 1; ring <= 14; ring++) {
    const dist = ring * 1.1;
    const steps = 12 + ring * 4;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const cx = p.x + Math.cos(a) * dist;
      const cz = p.z + Math.sin(a) * dist;
      if (!isTownSpotBlocked(cx, cz, footY, radius, solids, bounds)) {
        return { x: cx, z: cz };
      }
    }
  }

  // Fallback to open center of taxiway corridor
  return { x: 0, z: 0 };
}

/**
 * Curated open-lane combat formation inside the 72×33m Battle Royale town map.
 * Used as fallback anchor positions when snapping existing sandbox spawns inside town_edge.glb.
 */
export function computeTownActorAnchor(
  preferred: Vec3,
  radius: number,
  solids: SolidBox[],
  bounds: TownBounds2D = DEFAULT_TOWN_BOUNDS,
): { x: number; z: number } {
  return findNearestOpenSpot(preferred.x, preferred.z, radius, 0, solids, bounds);
}

/**
 * Computes Three.js camera yaw (`rotation.y`, forward = `(-sin(yaw), 0, -cos(yaw))`)
 * to look directly from `(fromX, fromZ)` toward `(targetX, targetZ)`.
 */
export const TOWN_MAX_ACTIVE_ENEMIES = 12;

export function computeYawToward(
  fromX: number,
  fromZ: number,
  targetX: number,
  targetZ: number,
): number {
  const dx = targetX - fromX;
  const dz = targetZ - fromZ;
  if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) return 0;
  return Math.atan2(-dx, -dz);
}

/**
 * Forces direct XZ chase movement every frame regardless of GLB animation clips,
 * rotating the enemy toward its target (`-sin(yaw), -cos(yaw)`), clamping inside
 * the 72×33m map bounds, and advancing walk bob/sway phase from real distance moved.
 */
export function stepTownEnemyMovement(
  enemy: {
    alive: boolean;
    position: Vec3;
    yaw: number;
    speed: number;
    moveSpeed: number;
    isRunning: boolean;
    shamblePhase: number;
  },
  target: Vec3,
  bounds: TownBounds2D,
  dt: number,
  stopDist = 1.5,
): number {
  if (!enemy.alive) {
    enemy.moveSpeed = 0;
    enemy.isRunning = false;
    return 0;
  }
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
  const dx = target.x - enemy.position.x;
  const dz = target.z - enemy.position.z;
  const dist = Math.hypot(dx, dz);
  const prevX = enemy.position.x;
  const prevZ = enemy.position.z;

  if (dist > stopDist) {
    const step = Math.min(enemy.speed * safeDt, dist - stopDist);
    enemy.position.x += (dx / dist) * step;
    enemy.position.z += (dz / dist) * step;
    enemy.yaw = Math.atan2(-dx, -dz);
    enemy.isRunning = true;
  } else {
    enemy.yaw = Math.atan2(-dx, -dz);
    enemy.isRunning = false;
  }

  clampToTownBounds(enemy.position, bounds, 0.8);
  const moved = Math.hypot(enemy.position.x - prevX, enemy.position.z - prevZ);
  enemy.moveSpeed = moved / safeDt;
  if (moved > 0.0001 && enemy.isRunning) {
    enemy.shamblePhase += moved * 3.1;
  }
  return moved;
}

export interface SoldierProceduralPose {
  offsetY: number;
  rotX: number;
  rotZ: number;
  scaleY: number;
}

/**
 * Procedural walk/patrol/chase/attack/death pose for static soldier/zombie GLBs
 * that lack skeletal AnimationClips. Guarantees `offsetY >= 0` while alive so feet
 * never sink below `floorY`, and tilts flat cleanly when killed.
 */
export function computeProceduralSoldierPose(input: {
  alive: boolean;
  isRunning: boolean;
  moveSpeed: number;
  maxSpeed: number;
  shamblePhase: number;
  attackTimer: number;
  deathTimer: number;
  time: number;
  variant: number;
}): SoldierProceduralPose {
  if (!input.alive) {
    const fall = Math.min(1, Math.max(0, input.deathTimer));
    const eased = 1 - (1 - fall) * (1 - fall);
    return {
      offsetY: eased * 0.14,
      rotX: -eased * (Math.PI * 0.48),
      rotZ: Math.sin(input.variant * 2.1) * eased * 0.18,
      scaleY: 1,
    };
  }

  const speedNorm =
    input.isRunning && input.moveSpeed > 0.04
      ? Math.min(1, input.moveSpeed / Math.max(0.25, input.maxSpeed))
      : 0;
  const atk = Math.max(0, Math.min(1, input.attackTimer));
  const stepWave = Math.sin(input.shamblePhase);
  const idleBreath = Math.sin(input.time * 2.4 + input.variant * 1.7);

  // Strict non-negative hop so boots lift off ground and land right on floorY
  const bounce = Math.abs(stepWave) * 0.085 * speedNorm;
  // Forward lean when chasing/patrolling + sharp lunge when swiping in melee range
  const forwardLean = 0.09 * speedNorm + atk * 0.36;
  // Rhythmic side-to-side stride sway + subtle idle shift
  const swayZ = stepWave * 0.065 * speedNorm + idleBreath * 0.014 * (1 - speedNorm);
  // Subtle squash-and-stretch impact on each footfall
  const scaleY = 1 + (Math.abs(stepWave) - 0.5) * 0.03 * speedNorm + idleBreath * 0.01 * (1 - speedNorm);

  return {
    offsetY: bounce,
    rotX: forwardLean,
    rotZ: swayZ,
    scaleY,
  };
}
