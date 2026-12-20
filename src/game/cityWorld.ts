import type {
  BurningBarrel,
  CityBuilding,
  CityDistrictId,
  CityStreetlamp,
  CityWorldConfig,
  CivilianEntity,
  DamageEvent,
  ExplosiveProp,
  HighwayOverpass,
  MinimapBlip,
  PendingExplosion,
  RagdollState,
  SandbagBarricade,
  TownSquareFountain,
  ZombieEntity,
} from './cityTypes';
import type { SolidBox, Vec3, WalkableRamp } from './types';
import type { CollisionWorld } from './worldCollision';

// 4x larger city area (336x336m vs previous 168x168m)
export const CITY_HALF_SIZE = 168;
export const ROAD_WIDTH = 14;
export const SIDEWALK_WIDTH = 2.6;
export const AVENUE_CENTERS = [-108, -54, 0, 54, 108];

export const CIVILIAN_RESCUE_SCORE = 250;
export const CIVILIAN_CASUALTY_PENALTY = 100;
export const ZOMBIE_KILL_SCORE = 100;
export const VEHICLE_DESTROY_SCORE = 150;
export const BARREL_DESTROY_SCORE = 50;
export const CRATE_DESTROY_SCORE = 25;
export const ZOMBIE_MELEE_DAMAGE = 15;
export const ZOMBIE_ATTACK_RANGE = 1.8;
export const ZOMBIE_ATTACK_COOLDOWN = 1.5;
export const ZOMBIE_SEARCH_INTERVAL = 0.5;
export const CIVILIAN_MAX_HP = 100;

function makeBox(
  id: string,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  material: SolidBox['material'] = 'concrete',
  blocksCamera = true,
): SolidBox {
  return {
    id,
    aabb: {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
    },
    material,
    blocksCamera,
  };
}

function addBuilding(
  buildings: CityBuilding[],
  solids: SolidBox[],
  id: string,
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  style: CityBuilding['style'],
  rooftopAccessible = false,
  opts?: { hasPitchedRoof?: boolean; hasBalconies?: boolean },
): void {
  const minX = cx - w * 0.5;
  const maxX = cx + w * 0.5;
  const minZ = cz - d * 0.5;
  const maxZ = cz + d * 0.5;
  buildings.push({
    id,
    aabb: {
      min: { x: minX, y: 0, z: minZ },
      max: { x: maxX, y: h, z: maxZ },
    },
    style,
    hasRooftopProps: !rooftopAccessible && h >= 8 && !opts?.hasPitchedRoof,
    rooftopAccessible,
    rooftopY: h,
    hasPitchedRoof: opts?.hasPitchedRoof ?? (!rooftopAccessible && h >= 14),
    hasBalconies: opts?.hasBalconies ?? (!rooftopAccessible && h >= 14),
  });
  solids.push(
    makeBox(
      `bld-${id}`,
      minX,
      0,
      minZ,
      maxX,
      h,
      maxZ,
      style === 'brick' ? 'brick' : 'concrete',
      true,
    ),
  );
}

/**
 * Adds a hollow enterable house or multi-story building with open doorway archway,
 * solid perimeter walls, optional second-floor interior slab, and sniper rooftop deck.
 */
function addEnterableHouse(
  buildings: CityBuilding[],
  solids: SolidBox[],
  id: string,
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  style: CityBuilding['style'],
  doorwayFace: 'north' | 'south' | 'east' | 'west',
  opts?: { isMultiStory?: boolean; midFloorY?: number },
): void {
  const minX = cx - w * 0.5;
  const maxX = cx + w * 0.5;
  const minZ = cz - d * 0.5;
  const maxZ = cz + d * 0.5;
  const t = 0.65;
  const doorW = 3.4;
  const doorH = 2.95;

  buildings.push({
    id,
    aabb: {
      min: { x: minX, y: 0, z: minZ },
      max: { x: maxX, y: h, z: maxZ },
    },
    style,
    hasRooftopProps: false,
    rooftopAccessible: true,
    rooftopY: h,
    hasPitchedRoof: false,
    hasBalconies: Boolean(opts?.isMultiStory),
    isEnterable: true,
    isMultiStory: Boolean(opts?.isMultiStory),
    midFloorY: opts?.midFloorY,
    doorwayFace,
  });

  const addWall = (
    suffix: string,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ) => {
    solids.push(
      makeBox(
        `wall-${id}-${suffix}`,
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        style === 'brick' ? 'brick' : 'concrete',
        true,
      ),
    );
  };

  if (doorwayFace === 'north') {
    const sideW = (w - doorW) * 0.5;
    addWall('nL', minX, 0, minZ, minX + sideW, h, minZ + t);
    addWall('nR', maxX - sideW, 0, minZ, maxX, h, minZ + t);
    addWall('nTop', minX + sideW, doorH, minZ, maxX - sideW, h, minZ + t);
  } else {
    addWall('n', minX, 0, minZ, maxX, h, minZ + t);
  }

  if (doorwayFace === 'south') {
    const sideW = (w - doorW) * 0.5;
    addWall('sL', minX, 0, maxZ - t, minX + sideW, h, maxZ);
    addWall('sR', maxX - sideW, 0, maxZ - t, maxX, h, maxZ);
    addWall('sTop', minX + sideW, doorH, maxZ - t, maxX - sideW, h, maxZ);
  } else {
    addWall('s', minX, 0, maxZ - t, maxX, h, maxZ);
  }

  if (doorwayFace === 'west') {
    const sideD = (d - doorW) * 0.5;
    addWall('wT', minX, 0, minZ + t, minX + t, h, minZ + sideD);
    addWall('wB', minX, 0, maxZ - sideD, minX + t, h, maxZ - t);
    addWall('wTop', minX, doorH, minZ + sideD, minX + t, h, maxZ - sideD);
  } else {
    addWall('w', minX, 0, minZ + t, minX + t, h, maxZ - t);
  }

  if (doorwayFace === 'east') {
    const sideD = (d - doorW) * 0.5;
    addWall('eT', maxX - t, 0, minZ + t, maxX, h, minZ + sideD);
    addWall('eB', maxX - t, 0, maxZ - sideD, maxX, h, maxZ - t);
    addWall('eTop', maxX - t, doorH, minZ + sideD, maxX, h, maxZ - sideD);
  } else {
    addWall('e', maxX - t, 0, minZ + t, maxX, h, maxZ - t);
  }

  // Optional 2nd-floor interior ledge with stairwell opening along back side
  if (opts?.isMultiStory && opts.midFloorY) {
    addWall(
      'mid',
      minX + t,
      opts.midFloorY - 0.28,
      minZ + t,
      maxX - t,
      opts.midFloorY,
      maxZ - d * 0.42,
    );
  }

  // Solid rooftop ceiling floor slab (walkable sniper vantage point!)
  addWall('roof', minX, h - 0.36, minZ, maxX, h, maxZ);
}

/**
 * Generates the 4x-expanded 336x336m seamless open-world city featuring:
 * - Grand Central Plaza with ruined stone fountain & clocktower
 * - Elevated East-West Highway Overpass with climbable access ramps
 * - Long avenues, narrow flanking alleyways, and multi-story enterable buildings with sniper rooftops
 */
export function createSandboxCity(): CityWorldConfig {
  const buildings: CityBuilding[] = [];
  const overpasses: HighwayOverpass[] = [];
  const solids: SolidBox[] = [];
  const ramps: WalkableRamp[] = [];
  const lamps: CityStreetlamp[] = [];
  const burningBarrels: BurningBarrel[] = [];
  const sandbags: SandbagBarricade[] = [];
  const explosives: ExplosiveProp[] = [];
  const zombies: ZombieEntity[] = [];
  const civilians: CivilianEntity[] = [];

  // -------------------------------------------------------------------------
  // 1. FOUR CORE DOWNTOWN BLOCKS (surrounding Central Plaza at 0,0)
  // -------------------------------------------------------------------------

  // SW Block — Player Spawn Overlook Sniper Deck + Apartment Wing
  addBuilding(buildings, solids, 'sw-overlook', -19.5, 19.5, 14, 14, 4.8, 'overlook', true);
  addBuilding(buildings, solids, 'sw-apartment', -34.5, 30.5, 11.5, 17, 15.5, 'terracotta', false);
  ramps.push({
    id: 'sw-overlook-ramp-south',
    minX: -24.5,
    maxX: -19.5,
    minZ: 26.5,
    maxZ: 38.0,
    axis: 'z',
    yStart: 4.8,
    yEnd: 0,
    material: 'concrete',
  });
  ramps.push({
    id: 'sw-overlook-stairs-east',
    minX: -12.5,
    maxX: -9.5,
    minZ: 14.5,
    maxZ: 25.5,
    axis: 'z',
    yStart: 0,
    yEnd: 4.8,
    material: 'concrete',
    isStairs: true,
  });

  // SE Block — Market Plaza + Enterable Corner House with Sniper Roof
  addBuilding(buildings, solids, 'se-apartment', 33, 28, 14, 21, 17.5, 'brick', false, {
    hasPitchedRoof: true,
    hasBalconies: true,
  });
  addEnterableHouse(buildings, solids, 'se-deck', 16.5, 31, 11.5, 12.5, 4.2, 'brick', 'north');
  ramps.push({
    id: 'se-deck-ramp',
    minX: 11.5,
    maxX: 16.0,
    minZ: 14.5,
    maxZ: 25.0,
    axis: 'z',
    yStart: 0,
    yEnd: 4.2,
    material: 'wood',
    isStairs: true,
  });

  // NW Block — Outbreak Apartment Complex + Enterable Ruined Bunker House
  addBuilding(buildings, solids, 'nw-tower', -32, -28.5, 16, 18, 21.5, 'brutalist', false, {
    hasPitchedRoof: true,
    hasBalconies: true,
  });
  addEnterableHouse(buildings, solids, 'nw-wing', -16, -32, 11.5, 11.5, 5.2, 'terracotta', 'south');
  ramps.push({
    id: 'nw-wing-ramp',
    minX: -18.5,
    maxX: -13.5,
    minZ: -26.5,
    maxZ: -14.5,
    axis: 'z',
    yStart: 5.2,
    yEnd: 0,
    material: 'concrete',
    isStairs: true,
  });

  // NE Block — Industrial Depot Highrise + Sniper Loading Roof
  addBuilding(buildings, solids, 'ne-highrise', 31.5, -28.5, 17, 17, 23.5, 'terracotta', false, {
    hasPitchedRoof: true,
    hasBalconies: true,
  });
  addBuilding(buildings, solids, 'ne-depot-roof', 15.5, -20.5, 10, 14, 4.4, 'overlook', true);
  ramps.push({
    id: 'ne-depot-ramp',
    minX: 10.5,
    maxX: 15.0,
    minZ: -13.5,
    maxZ: -9.8,
    axis: 'x',
    yStart: 0,
    yEnd: 4.4,
    material: 'metal',
    isStairs: true,
  });

  // Iconic Tall European Clock/Watchtower commanding the North Avenue & Central Plaza!
  const clockCx = 2.0;
  const clockCz = -39.5;
  const clockW = 7.2;
  const clockD = 7.2;
  const clockH = 10.6;
  buildings.push({
    id: 'clocktower',
    aabb: {
      min: { x: clockCx - clockW * 0.5, y: 0, z: clockCz - clockD * 0.5 },
      max: { x: clockCx + clockW * 0.5, y: clockH, z: clockCz + clockD * 0.5 },
    },
    style: 'brutalist',
    hasRooftopProps: false,
    rooftopAccessible: true,
    rooftopY: clockH,
    isClocktower: true,
  });
  solids.push(
    makeBox(
      'bld-clocktower',
      clockCx - clockW * 0.5,
      0,
      clockCz - clockD * 0.5,
      clockCx + clockW * 0.5,
      clockH,
      clockCz + clockD * 0.5,
      'concrete',
      true,
    ),
  );
  ramps.push({
    id: 'clocktower-stairs',
    minX: clockCx + clockW * 0.5,
    maxX: clockCx + clockW * 0.5 + 3.0,
    minZ: clockCz - 3.6,
    maxZ: clockCz + 16.5,
    axis: 'z',
    yStart: 10.6,
    yEnd: 0,
    material: 'concrete',
    isStairs: true,
  });

  // Central Plaza Ruined Stone Fountain
  const fountain: TownSquareFountain = {
    position: { x: 0, y: 0, z: 0 },
    outerRadius: 2.8,
  };
  solids.push(
    makeBox('fountain-basin', -2.4, 0, -2.4, 2.4, 0.9, 2.4, 'concrete', false),
    makeBox('fountain-pillar', -0.75, 0, -0.75, 0.75, 2.6, 0.75, 'concrete', true),
  );

  // -------------------------------------------------------------------------
  // 2. MASSIVE ELEVATED HIGHWAY OVERPASS (spanning E-W at z = -56, y = 7.4m)
  // -------------------------------------------------------------------------
  const overpass: HighwayOverpass = {
    id: 'main-overpass',
    minX: -152,
    maxX: 152,
    minZ: -64,
    maxZ: -52,
    deckY: 7.4,
    thickness: 0.95,
    pillarXPositions: [-126, -86, -46, -16, 16, 46, 86, 126],
  };
  overpasses.push(overpass);

  // Walkable overpass deck slab (hollow underneath so player & NPCs move freely under it!)
  solids.push(
    makeBox(
      'overpass-deck',
      overpass.minX,
      overpass.deckY - overpass.thickness,
      overpass.minZ,
      overpass.maxX,
      overpass.deckY,
      overpass.maxZ,
      'concrete',
      true,
    ),
  );
  // Concrete low guard rails along overpass edges (cover height 1.05m so sniper peeks cleanly!)
  solids.push(
    makeBox(
      'overpass-rail-n',
      overpass.minX,
      overpass.deckY,
      overpass.minZ,
      overpass.maxX,
      overpass.deckY + 1.05,
      overpass.minZ + 0.55,
      'concrete',
      false,
    ),
    makeBox(
      'overpass-rail-s',
      overpass.minX,
      overpass.deckY,
      overpass.maxZ - 0.55,
      overpass.maxX,
      overpass.deckY + 1.05,
      overpass.maxZ,
      'concrete',
      false,
    ),
  );
  // Support pillars
  for (const px of overpass.pillarXPositions) {
    solids.push(
      makeBox(`op-pillar-${px}-n`, px - 1.25, 0, overpass.minZ + 1.4, px + 1.25, overpass.deckY - overpass.thickness, overpass.minZ + 3.6, 'concrete', true),
      makeBox(`op-pillar-${px}-s`, px - 1.25, 0, overpass.maxZ - 3.6, px + 1.25, overpass.deckY - overpass.thickness, overpass.maxZ - 1.4, 'concrete', true),
    );
  }
  // West & East climbable highway access ramps
  ramps.push({
    id: 'overpass-ramp-west',
    minX: -162,
    maxX: -140,
    minZ: -61.5,
    maxZ: -54.5,
    axis: 'x',
    yStart: 0,
    yEnd: overpass.deckY,
    material: 'concrete',
  });
  ramps.push({
    id: 'overpass-ramp-east',
    minX: 140,
    maxX: 162,
    minZ: -61.5,
    maxZ: -54.5,
    axis: 'x',
    yStart: overpass.deckY,
    yEnd: 0,
    material: 'concrete',
  });
  // Mid-avenue stair access directly from Central North Avenue up to Overpass!
  ramps.push({
    id: 'overpass-stairs-center',
    minX: -11.5,
    maxX: -7.5,
    minZ: -52.0,
    maxZ: -31.5,
    axis: 'z',
    yStart: overpass.deckY,
    yEnd: 0,
    material: 'metal',
    isStairs: true,
  });

  // -------------------------------------------------------------------------
  // 3. MULTI-STORY ENTERABLE BUILDINGS WITH SNIPER ROOFTOPS (East & West Avenues)
  // -------------------------------------------------------------------------
  addEnterableHouse(buildings, solids, 'east-plaza-hall', 76, 18, 16, 18, 8.8, 'brick', 'west', {
    isMultiStory: true,
    midFloorY: 4.3,
  });
  ramps.push({
    id: 'east-plaza-stairs-outer',
    minX: 84.0,
    maxX: 87.2,
    minZ: 9.0,
    maxZ: 28.0,
    axis: 'z',
    yStart: 8.8,
    yEnd: 0,
    material: 'concrete',
    isStairs: true,
  });

  addEnterableHouse(buildings, solids, 'west-command', -76, 18, 16, 18, 9.2, 'brutalist', 'east', {
    isMultiStory: true,
    midFloorY: 4.5,
  });
  ramps.push({
    id: 'west-command-stairs-outer',
    minX: -87.2,
    maxX: -84.0,
    minZ: 9.0,
    maxZ: 29.0,
    axis: 'z',
    yStart: 9.2,
    yEnd: 0,
    material: 'concrete',
    isStairs: true,
  });

  addEnterableHouse(buildings, solids, 'south-bunker', 22, 82, 15, 14, 7.6, 'terracotta', 'north', {
    isMultiStory: true,
    midFloorY: 3.8,
  });
  ramps.push({
    id: 'south-bunker-stairs',
    minX: 11.2,
    maxX: 14.5,
    minZ: 75.0,
    maxZ: 92.0,
    axis: 'z',
    yStart: 7.6,
    yEnd: 0,
    material: 'metal',
    isStairs: true,
  });

  // -------------------------------------------------------------------------
  // 4. EXPANDED CITY DISTRICTS, ALLEYWAYS & SKYLINE (336x336m full urban sprawl)
  // -------------------------------------------------------------------------
  const districtSpecs: Array<[string, number, number, number, number, number, CityBuilding['style'], boolean?]> = [
    // Mid-ring apartment blocks creating tight tactical alleyways
    ['mid-w1', -76, -24, 18, 20, 22, 'brick'],
    ['mid-w2', -76, 42, 16, 16, 16, 'terracotta'],
    ['mid-w3', -76, 82, 20, 22, 25, 'brutalist'],
    ['mid-w4', -32, 82, 20, 18, 20, 'brick'],
    ['mid-w5', -32, 128, 22, 20, 27, 'terracotta'],

    ['mid-e1', 76, -24, 18, 20, 24, 'brutalist'],
    ['mid-e2', 76, 42, 16, 16, 19, 'terracotta'],
    ['mid-e3', 76, 82, 20, 22, 23, 'brick'],
    ['mid-e4', 28, 128, 22, 20, 26, 'brutalist'],
    ['mid-e5', -2, 88, 16, 14, 14, 'terracotta'],

    // North Quarter beyond the Highway Overpass (z < -72)
    ['north-1', -82, -88, 22, 20, 26, 'brutalist'],
    ['north-2', -32, -88, 24, 20, 30, 'terracotta'],
    ['north-3', 28, -88, 24, 20, 28, 'brick'],
    ['north-4', 82, -88, 22, 20, 24, 'brutalist'],
    ['north-5', -82, -132, 24, 22, 34, 'brick'],
    ['north-6', -28, -132, 26, 22, 38, 'brutalist'],
    ['north-7', 28, -132, 26, 22, 32, 'terracotta'],
    ['north-8', 82, -132, 24, 22, 29, 'brick'],

    // Far West & East Skyline Avenues (|x| > 118)
    ['far-w1', -132, -18, 22, 26, 27, 'terracotta'],
    ['far-w2', -132, 32, 22, 26, 23, 'brick'],
    ['far-w3', -132, 82, 22, 26, 29, 'brutalist'],
    ['far-w4', -132, 130, 22, 22, 24, 'terracotta'],

    ['far-e1', 132, -18, 22, 26, 30, 'brutalist'],
    ['far-e2', 132, 32, 22, 26, 22, 'terracotta'],
    ['far-e3', 132, 82, 22, 26, 28, 'brick'],
    ['far-e4', 132, 130, 22, 22, 25, 'brutalist'],

    // South Boulevard Horizon Skyline
    ['far-s1', -82, 134, 24, 22, 22, 'brick'],
    ['far-s2', 82, 134, 24, 22, 25, 'terracotta'],
  ];
  for (const [id, cx, cz, w, d, h, style, accessible] of districtSpecs) {
    addBuilding(buildings, solids, id, cx, cz, w, d, h, style, Boolean(accessible));
  }

  // Narrow alleyway concrete side walls (between mid-ring buildings for gritty urban flanking)
  solids.push(
    makeBox('alley-wall-w1', -58.5, 0, 8, -57.5, 2.8, 19, 'brick', true),
    makeBox('alley-wall-e1', 57.5, 0, 8, 58.5, 2.8, 19, 'brick', true),
  );

  // Low concrete street barricades & sandbag emplacements
  const barricadeCoords: Array<[string, number, number, number, number]> = [
    ['barricade-1', -4.5, -13, 3.8, 0.8],
    ['barricade-2', 11.5, 4.5, 0.8, 3.8],
    ['barricade-3', -12.0, -5.0, 0.8, 3.6],
    ['barricade-4', 22.0, -45.5, 4.2, 0.8],
    ['barricade-5', 56.0, -4.0, 4.0, 0.8],
    ['barricade-6', -56.0, -4.0, 4.0, 0.8],
    ['barricade-7', 0.0, 52.0, 4.6, 0.8],
    ['barricade-8', 0.0, -78.0, 4.6, 0.8],
  ];
  for (const [id, bx, bz, bw, bd] of barricadeCoords) {
    solids.push(
      makeBox(id, bx - bw * 0.5, 0, bz - bd * 0.5, bx + bw * 0.5, 1.15, bz + bd * 0.5, 'concrete', false),
    );
  }

  const sandbagSpecs: Array<[string, number, number, number, number, number, number]> = [
    ['sb-int-1', -7.2, 0, -9.2, 0.25, 3.6, 3],
    ['sb-int-2', 8.2, 0, -8.8, -0.35, 3.4, 3],
    ['sb-int-3', -7.8, 0, 8.6, 0.1, 3.2, 3],
    ['sb-roof-sw', -13.6, 4.8, 13.3, 0, 4.4, 2],
    ['sb-roof-sw2', -12.9, 4.8, 15.6, Math.PI * 0.5, 3.0, 2],
    ['sb-se-door', 13.8, 0, 23.2, 0, 2.4, 2],
    ['sb-nw-door', -13.4, 0, -24.4, 0, 2.4, 2],
    ['sb-depot', 11.2, 4.4, -14.8, Math.PI * 0.5, 3.4, 2],
    ['sb-overpass-1', -8.0, 7.4, -55.0, 0, 3.8, 2],
    ['sb-overpass-2', 18.0, 7.4, -55.0, 0.2, 3.8, 2],
    ['sb-plaza-east', 66.0, 0, 17.5, Math.PI * 0.5, 3.6, 3],
    ['sb-plaza-west', -66.0, 0, 17.5, Math.PI * 0.5, 3.6, 3],
  ];
  for (const [id, x, y, z, yaw, length, layers] of sandbagSpecs) {
    sandbags.push({ id, position: { x, y, z }, yaw, length, layers });
    const halfL = length * 0.5;
    const isZ = Math.abs(Math.sin(yaw)) > 0.6;
    const hx = isZ ? 0.45 : halfL;
    const hz = isZ ? halfL : 0.45;
    const bagH = layers * 0.3;
    solids.push(
      makeBox(`solid-${id}`, x - hx, y, z - hz, x + hx, y + bagH, z + hz, 'concrete', false),
    );
  }

  // -------------------------------------------------------------------------
  // 5. STREETLAMPS (along grand avenues & highway overpass)
  // -------------------------------------------------------------------------
  let lampIdx = 0;
  for (const z of [-92, -38, -11, 11, 38, 92]) {
    if (z !== 11) {
      lamps.push({ id: `lamp-${lampIdx++}`, position: { x: -8.6, y: 0, z }, height: 6.4, facingYaw: Math.PI / 2 });
    }
    lamps.push({ id: `lamp-${lampIdx++}`, position: { x: 8.6, y: 0, z }, height: 6.4, facingYaw: -Math.PI / 2 });
  }
  for (const x of [-92, -62, -34, -22, 22, 34, 62, 92]) {
    lamps.push({ id: `lamp-${lampIdx++}`, position: { x, y: 0, z: -8.6 }, height: 6.4, facingYaw: 0 });
    lamps.push({ id: `lamp-${lampIdx++}`, position: { x, y: 0, z: 8.6 }, height: 6.4, facingYaw: Math.PI });
  }

  // -------------------------------------------------------------------------
  // 6. BURNING FIRE BARRELS (warm flickering dusk contrast)
  // -------------------------------------------------------------------------
  const fireCoords: Array<[number, number]> = [
    [-8.5, -10.5],
    [9.2, -9.8],
    [-9.2, 9.8],
    [13.5, 11.2],
    [-22.5, -11.5],
    [26.0, -4.5],
    [-2.5, -36.0],
    [4.5, 36.5],
    [41.5, 12.0],
    [-41.5, -12.0],
    [58.0, 22.0],
    [-58.0, 22.0],
    [12.0, -76.0],
    [-12.0, -76.0],
    [0.0, 62.0],
    [104.0, -2.0],
    [-104.0, -2.0],
  ];
  fireCoords.forEach(([x, z], i) => {
    burningBarrels.push({ id: `fire-barrel-${i}`, position: { x, y: 0, z } });
  });

  // -------------------------------------------------------------------------
  // 7. ABANDONED VEHICLES (explode into charred smoking wrecks!)
  // -------------------------------------------------------------------------
  const vehicleSpecs: Array<[string, ExplosiveProp['kind'], number, number, number, number?]> = [
    ['police-1', 'police', -5.4, -4.8, 0.25],
    ['taxi-1', 'taxi', 5.4, 6.2, -0.4],
    ['truck-1', 'truck', 18.0, 2.5, Math.PI * 0.5],
    ['car-2', 'car', -19.5, 2.2, Math.PI * 0.48],
    ['taxi-2', 'taxi', -26.5, -4.0, Math.PI * 0.5],
    ['truck-2', 'truck', -4.2, -24.0, 0.08],
    ['police-2', 'police', -5.2, -31.5, 0.25],
    ['car-4', 'car', 24.5, 12.5, Math.PI * 0.06],
    ['taxi-3', 'taxi', 25.0, -14.0, Math.PI * 0.42],
    ['truck-3', 'truck', -43.0, -24.0, 0.0],
    ['police-3', 'police', 44.5, 24.0, 0.15],
    ['taxi-4', 'taxi', 62.0, 2.0, Math.PI * 0.45],
    ['car-6', 'car', -64.0, -1.5, Math.PI * 0.52],
    ['truck-4', 'truck', 2.0, 58.0, 0.1],
    ['police-4', 'police', -3.5, -82.0, -0.2],
    ['taxi-5', 'taxi', 16.0, -98.0, Math.PI * 0.5],
    // Highway overpass abandoned wreck pileup!
    ['police-op1', 'police', -32.0, -57.5, Math.PI * 0.48, overpass.deckY],
    ['truck-op1', 'truck', 28.0, -58.5, Math.PI * 0.52, overpass.deckY],
  ];
  for (const [id, kind, x, z, yaw, yLevel = 0] of vehicleSpecs) {
    const isTruck = kind === 'truck';
    const isPolice = kind === 'police';
    const halfExtents: Vec3 = isTruck
      ? { x: 1.45, y: 1.35, z: 3.1 }
      : isPolice
        ? { x: 1.12, y: 0.92, z: 2.32 }
        : { x: 1.05, y: 0.78, z: 2.15 };
    const solidId = `veh-${id}`;
    const aligned = Math.abs(Math.sin(yaw)) > 0.6;
    const hx = aligned ? halfExtents.z : halfExtents.x;
    const hz = aligned ? halfExtents.x : halfExtents.z;
    solids.push(
      makeBox(solidId, x - hx, yLevel, z - hz, x + hx, yLevel + halfExtents.y * 2, z + hz, 'metal', false),
    );
    explosives.push({
      id,
      kind,
      position: { x, y: yLevel, z },
      yaw,
      halfExtents,
      hp: isTruck || isPolice ? 2 : 1,
      maxHp: isTruck || isPolice ? 2 : 1,
      blastRadius: isTruck ? 10.0 : isPolice ? 8.6 : 7.8,
      destroyed: false,
      solidId,
    });
  }

  // -------------------------------------------------------------------------
  // 8. EXPLOSIVE RED BARRELS (chain-reaction clusters across downtown & highway)
  // -------------------------------------------------------------------------
  const barrelCoords: Array<[number, number, number?]> = [
    [-1.2, -5.2],
    [1.6, -4.4],
    [5.8, 5.2],
    [14.2, 2.5],
    [18.5, 14.5],
    [20.2, 14.8],
    [22.4, 13.0],
    [-18.0, -14.2],
    [-21.2, -14.6],
    [-25.5, -6.5],
    [21.0, -14.5],
    [19.5, -16.8],
    [5.2, -23.0],
    [-6.2, 19.5],
    [6.5, 22.0],
    [-40.5, -23.0],
    [41.5, 22.5],
    [-4.5, -35.0],
    [59.0, 12.0],
    [61.5, 13.5],
    [-59.5, 14.0],
    [4.0, 62.0],
    [-3.5, -78.0],
    [24.0, -58.0, overpass.deckY],
    [-28.0, -56.0, overpass.deckY],
    [18.0, 72.0],
  ];
  barrelCoords.forEach(([x, z, y = 0], i) => {
    explosives.push({
      id: `barrel-${i}`,
      kind: 'barrel',
      position: { x, y, z },
      yaw: 0,
      halfExtents: { x: 0.48, y: 0.68, z: 0.48 },
      hp: 1,
      maxHp: 1,
      blastRadius: 6.4,
      destroyed: false,
    });
  });

  // -------------------------------------------------------------------------
  // 9. DESTRUCTIBLE WOODEN SUPPLY CRATES
  // -------------------------------------------------------------------------
  const crateCoords: Array<[number, number, number]> = [
    [-2.8, 0, -2.0],
    [16.5, 0, 14.2],
    [18.0, 0, 16.0],
    [21.5, 0, 15.8],
    [-16.2, 0, -13.0],
    [-14.5, 0, -14.4],
    [22.5, 0, -11.5],
    [2.5, 0, -19.5],
    [-5.5, 0, 15.0],
    [-22.2, 4.8, 19.2],
    [-23.0, 4.8, 22.0],
    [15.0, 4.2, 29.0],
    [-15.0, 5.2, -31.0],
    [14.5, 4.4, -18.5],
    [76.0, 8.8, 18.0],
    [-76.0, 9.2, 18.0],
    [0.0, overpass.deckY, -58.0],
  ];
  crateCoords.forEach(([x, y, z], i) => {
    explosives.push({
      id: `crate-${i}`,
      kind: 'crate',
      position: { x, y, z },
      yaw: (i * 0.47) % Math.PI,
      halfExtents: { x: 0.65, y: 0.65, z: 0.65 },
      hp: 1,
      maxHp: 1,
      blastRadius: 0,
      destroyed: false,
    });
  });

  // -------------------------------------------------------------------------
  // 10. ZOMBIE OUTBREAK ZONES (38 zombies roaming downtown, alleys, plaza & highway)
  // -------------------------------------------------------------------------
  const zombieSpecs: Array<[CityDistrictId, number, number, 0 | 1 | 2, number?]> = [
    // Main Intersection Outbreak (straight ahead from spawn!)
    ['intersection', -3.5, -1.0, 0],
    ['intersection', 2.4, -2.5, 1],
    ['intersection', 0.8, 3.8, 2],
    ['intersection', -5.2, 4.2, 0],
    ['intersection', 5.0, -7.2, 1],
    ['intersection', -1.8, -8.8, 2],
    // SE Market Plaza Horde (chasing Maya)
    ['se_market', 16.0, 11.5, 0],
    ['se_market', 19.2, 10.2, 1],
    ['se_market', 22.0, 16.5, 2],
    ['se_market', 13.5, 19.0, 1],
    // NW Outbreak Apartments (chasing Omar)
    ['nw_apartments', -19.5, -12.0, 2],
    ['nw_apartments', -24.0, -10.5, 0],
    ['nw_apartments', -16.8, -7.5, 1],
    ['nw_apartments', -29.0, -14.0, 0],
    // NE Industrial Depot (chasing Elena)
    ['ne_depot', 19.5, -11.0, 1],
    ['ne_depot', 23.0, -16.0, 2],
    ['ne_depot', 16.2, -5.2, 0],
    ['ne_depot', 26.0, -9.2, 1],
    // North Avenue & Side Streets (chasing Kenji)
    ['intersection', 1.8, -28.0, 0],
    ['intersection', -2.2, -30.5, 2],
    ['intersection', -39.5, -18.5, 1],
    ['intersection', 39.5, 19.5, 0],
    // East Alley & Plaza Hall
    ['alley_east', 54.0, 4.0, 0],
    ['alley_east', 61.0, 15.0, 1],
    ['alley_east', 63.0, 24.0, 2],
    ['alley_east', 56.0, -18.0, 0],
    // West Alley & Command Hall
    ['alley_west', -54.0, 4.0, 2],
    ['alley_west', -61.0, 15.0, 0],
    ['alley_west', -63.0, 24.0, 1],
    ['alley_west', -56.0, -18.0, 2],
    // South Boulevard
    ['south_boulevard', 4.0, 54.0, 1],
    ['south_boulevard', -6.0, 62.0, 0],
    ['south_boulevard', 16.0, 66.0, 2],
    // North Quarter beyond Overpass
    ['north_quarter', -6.0, -76.0, 0],
    ['north_quarter', 8.0, -82.0, 1],
    ['north_quarter', 2.0, -94.0, 2],
    // Elevated Highway Overpass Horde!
    ['highway', -18.0, -58.0, 0, overpass.deckY],
    ['highway', 12.0, -57.5, 1, overpass.deckY],
  ];
  zombieSpecs.forEach(([district, x, z, variant, y = 0], i) => {
    zombies.push({
      id: `zombie-${i}`,
      district,
      position: { x, y, z },
      yaw: (i * 1.1) % (Math.PI * 2),
      hp: 1,
      maxHp: 1,
      speed: 2.1 + (i % 3) * 0.45,
      variant,
      alive: true,
      shamblePhase: i * 1.37,
      moveSpeed: 0,
      steerAngle: 0,
      attackTimer: 0,
      attackCooldown: 0,
      searchTimer: (i % 5) * 0.1 + 0.1, // staggered 0.5s scan across zombies
      isRunning: false,
      deathTimer: 0,
      state: 'roam',
      targetId: null,
    });
  });

  // -------------------------------------------------------------------------
  // 11. CIVILIAN RESCUE MISSIONS (7 distinct districts across the expanded city!)
  // -------------------------------------------------------------------------
  const civSpecs: Array<{
    id: string;
    name: string;
    district: CityDistrictId;
    x: number;
    z: number;
    y?: number;
    color: number;
    threats: string[];
    msg: string;
  }> = [
    {
      id: 'civ-1',
      name: 'MARCUS',
      district: 'intersection',
      x: 4.2,
      z: 1.5,
      color: 0x3b82f6,
      threats: ['zombie-0', 'zombie-1', 'zombie-2', 'zombie-3'],
      msg: 'Thanks sniper! Main plaza is finally clear!',
    },
    {
      id: 'civ-2',
      name: 'MAYA',
      district: 'se_market',
      x: 20.0,
      z: 19.5,
      color: 0x22d3ee,
      threats: ['zombie-6', 'zombie-7', 'zombie-8', 'zombie-9'],
      msg: 'Thought I was done for at the market! Owe you one!',
    },
    {
      id: 'civ-3',
      name: 'OMAR',
      district: 'nw_apartments',
      x: -23.5,
      z: -3.0,
      color: 0x60a5fa,
      threats: ['zombie-10', 'zombie-11', 'zombie-12', 'zombie-13'],
      msg: 'Nice shooting from up there! Moving to safe zone!',
    },
    {
      id: 'civ-4',
      name: 'ELENA',
      district: 'ne_depot',
      x: 21.5,
      z: -4.2,
      color: 0x38bdf8,
      threats: ['zombie-14', 'zombie-15', 'zombie-16', 'zombie-17'],
      msg: 'Depot alley is clear! Appreciate the backup!',
    },
    {
      id: 'civ-5',
      name: 'KENJI',
      district: 'intersection',
      x: -0.5,
      z: -21.5,
      color: 0x2dd4bf,
      threats: ['zombie-18', 'zombie-19'],
      msg: 'You saved my life on North Avenue! Stay sharp!',
    },
    {
      id: 'civ-6',
      name: 'SOPHIA',
      district: 'alley_east',
      x: 68.0,
      z: 18.0,
      color: 0x6366f1,
      threats: ['zombie-22', 'zombie-23', 'zombie-24'],
      msg: 'East Plaza Hall is safe! Great overwatch!',
    },
    {
      id: 'civ-7',
      name: 'DAVID',
      district: 'highway',
      x: 0.0,
      z: -59.5,
      y: overpass.deckY,
      color: 0x0ea5e9,
      threats: ['zombie-36', 'zombie-37'],
      msg: 'Highway overpass secured! Clear shot across the whole city!',
    },
  ];
  for (const c of civSpecs) {
    civilians.push({
      id: c.id,
      name: c.name,
      district: c.district,
      position: { x: c.x, y: c.y ?? 0, z: c.z },
      yaw: 0,
      homePosition: { x: c.x, y: c.y ?? 0, z: c.z },
      threatZombieIds: c.threats,
      rescued: false,
      alive: true,
      hp: CIVILIAN_MAX_HP,
      maxHp: CIVILIAN_MAX_HP,
      panicking: false,
      shirtColor: c.color,
      wavePhase: 0,
      gaitPhase: 0,
      moveSpeed: 0,
      steerAngle: 0,
      deathTimer: 0,
      rescueMessage: c.msg,
    });
  }

  return {
    halfSize: CITY_HALF_SIZE,
    roadWidth: ROAD_WIDTH,
    sidewalkWidth: SIDEWALK_WIDTH,
    avenueCenters: AVENUE_CENTERS,
    spawnPosition: { x: -16.2, y: 4.8, z: 16.5 },
    spawnYaw: -0.78,
    spawnPitch: -0.14,
    wind: { x: 2.8, y: 0.0, z: 0.0 },
    windAccelerationFactor: 1.0,
    gravity: 11.0,
    muzzleSpeed: 96.0,
    buildings,
    overpasses,
    solids,
    ramps,
    platforms: [],
    lamps,
    burningBarrels,
    sandbags,
    fountain,
    explosives,
    zombies,
    civilians,
  };
}

/** Shortest-angle signed difference wrapped into [-PI, PI]. */
function wrapAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** Tests whether an NPC circle at (x, z, y) overlaps any solid obstacle at torso height. */
function isPointBlocked(
  x: number,
  z: number,
  y: number,
  radius: number,
  world: CollisionWorld,
): boolean {
  const pad = radius + 0.5;
  const minX = (world.bounds ? world.bounds.minX : -world.halfSize) + pad;
  const maxX = (world.bounds ? world.bounds.maxX : world.halfSize) - pad;
  const minZ = (world.bounds ? world.bounds.minZ : -world.halfSize) + pad;
  const maxZ = (world.bounds ? world.bounds.maxZ : world.halfSize) - pad;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return true;
  for (const solid of world.solids) {
    if (solid.aabb.max.y <= y + 0.3 || solid.aabb.min.y >= y + 1.8) continue;
    const cx = Math.max(solid.aabb.min.x, Math.min(solid.aabb.max.x, x));
    const cz = Math.max(solid.aabb.min.z, Math.min(solid.aabb.max.z, z));
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

/**
 * Multi-ray feeler obstacle avoidance: steers smoothly around buildings and cars
 * instead of getting stuck face-first against walls.
 */
function computeAvoidanceYaw(
  pos: Vec3,
  desiredYaw: number,
  radius: number,
  world: CollisionWorld,
): number {
  const lookDist = 2.4;
  const candidateOffsets = [0, 0.55, -0.55, 1.05, -1.05, 1.55, -1.55];
  for (const off of candidateOffsets) {
    const testYaw = desiredYaw + off;
    const fx = -Math.sin(testYaw);
    const fz = -Math.cos(testYaw);
    const midBlocked = isPointBlocked(
      pos.x + fx * (lookDist * 0.52),
      pos.z + fz * (lookDist * 0.52),
      pos.y,
      radius,
      world,
    );
    const farBlocked = isPointBlocked(
      pos.x + fx * lookDist,
      pos.z + fz * lookDist,
      pos.y,
      radius,
      world,
    );
    if (!midBlocked && !farBlocked) {
      return testYaw;
    }
  }
  return desiredYaw + Math.PI * 0.65;
}

/** Solid AABB push-out for NPCs (zombies/civilians) so they don't clip through buildings or vehicles. */
function resolveNpcCollision(
  pos: Vec3,
  radius: number,
  world: CollisionWorld,
): void {
  const pad = radius + 0.5;
  const minX = (world.bounds ? world.bounds.minX : -world.halfSize) + pad;
  const maxX = (world.bounds ? world.bounds.maxX : world.halfSize) - pad;
  const minZ = (world.bounds ? world.bounds.minZ : -world.halfSize) + pad;
  const maxZ = (world.bounds ? world.bounds.maxZ : world.halfSize) - pad;
  pos.x = Math.max(minX, Math.min(maxX, pos.x));
  pos.z = Math.max(minZ, Math.min(maxZ, pos.z));

  for (const solid of world.solids) {
    if (solid.aabb.max.y <= pos.y + 0.3 || solid.aabb.min.y >= pos.y + 1.8) {
      continue;
    }
    const closestX = Math.max(solid.aabb.min.x, Math.min(solid.aabb.max.x, pos.x));
    const closestZ = Math.max(solid.aabb.min.z, Math.min(solid.aabb.max.z, pos.z));
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        pos.x += radius;
      }
    }
  }
}

/** Finds the strictly closest living unrescued civilian OR player (mirrors Unity FindNearestTarget). */
export function findNearestZombieTarget(
  z: ZombieEntity,
  civilians: CivilianEntity[],
  playerPos: Vec3,
): { targetId: string; kind: 'civilian' | 'player' } | null {
  let closestDist = Infinity;
  let best: { targetId: string; kind: 'civilian' | 'player' } | null = null;

  for (const c of civilians) {
    if (!c.alive || c.rescued) continue;
    if (Math.abs(c.position.y - z.position.y) > 2.5) continue;
    const d = Math.hypot(c.position.x - z.position.x, c.position.z - z.position.z);
    if (d < 34 && d < closestDist) {
      closestDist = d;
      best = { targetId: c.id, kind: 'civilian' };
    }
  }

  const pElevOk = Math.abs(playerPos.y - z.position.y) <= 3.2;
  if (pElevOk) {
    const dPlayer = Math.hypot(playerPos.x - z.position.x, playerPos.z - z.position.z);
    if (dPlayer < 36 && dPlayer < closestDist) {
      best = { targetId: 'player', kind: 'player' };
    }
  }

  return best;
}

/**
 * Pure simulation step for zombies matching Unity ZombieAI:
 * - Searches nearest civilian or player every 0.5s (lightweight performance on 4x city!)
 * - Chases target (`isRunning = true`) when distance > 1.8m with smooth obstacle avoidance
 * - Stops (`isRunning = false`) and attacks when distance <= 1.8m with 1.5s cooldown & 15 dmg
 * - Sends real TakeDamage(15) to BOTH Player (DamageEvent) and Civilians (hp / death!)
 * - Syncs leg/arm gait strictly to actual post-collision displacement (never runs in place!)
 */
export function stepZombieAI(
  zombies: ZombieEntity[],
  civilians: CivilianEntity[],
  playerPos: Vec3,
  world: CollisionWorld,
  dt: number,
  onCivilianDamaged?: (civ: CivilianEntity, amount: number, killed: boolean) => void,
): DamageEvent[] {
  const damageEvents: DamageEvent[] = [];
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);

  for (const z of zombies) {
    if (!z.alive) {
      z.deathTimer = Math.min(1, z.deathTimer + safeDt * 1.9);
      z.moveSpeed = 0;
      z.isRunning = false;
      continue;
    }

    z.attackCooldown = Math.max(0, z.attackCooldown - safeDt);
    z.searchTimer += safeDt;
    const prevX = z.position.x;
    const prevZ = z.position.z;

    // 1. Search for nearest civilian OR player every 0.5s (or immediately if current target vanished)
    const resolveTarget = (): { pos: Vec3; kind: 'civilian' | 'player'; civ?: CivilianEntity } | null => {
      if (!z.targetId) return null;
      if (z.targetId === 'player') {
        if (Math.abs(playerPos.y - z.position.y) > 3.2) return null;
        return { pos: playerPos, kind: 'player' };
      }
      const civ = civilians.find((c) => c.id === z.targetId);
      if (!civ || !civ.alive || civ.rescued || Math.abs(civ.position.y - z.position.y) > 2.5) {
        return null;
      }
      return { pos: civ.position, kind: 'civilian', civ };
    };

    let resolved = resolveTarget();
    if (z.searchTimer >= ZOMBIE_SEARCH_INTERVAL || !resolved) {
      z.searchTimer = 0;
      const found = findNearestZombieTarget(z, civilians, playerPos);
      z.targetId = found ? found.targetId : null;
      resolved = resolveTarget();
    }

    if (resolved) {
      const target = resolved.pos;
      const dx = target.x - z.position.x;
      const dz = target.z - z.position.z;
      const dist = Math.hypot(dx, dz);
      const rawDesiredYaw = Math.atan2(-dx, -dz);

      if (dist > ZOMBIE_ATTACK_RANGE) {
        // agent.isStopped = false; anim.SetBool("IsRunning", true);
        z.isRunning = true;
        z.state = resolved.kind === 'player' ? 'chase_player' : 'chase_civilian';
        const steeredYaw = computeAvoidanceYaw(z.position, rawDesiredYaw, 0.52, world);
        const turnRate = 1 - Math.exp(-7.5 * safeDt);
        z.yaw += wrapAngleDiff(steeredYaw, z.yaw) * turnRate;
        const move = Math.min(z.speed * safeDt, dist - ZOMBIE_ATTACK_RANGE);
        z.position.x -= Math.sin(z.yaw) * move;
        z.position.z -= Math.cos(z.yaw) * move;
        z.attackTimer = Math.max(0, z.attackTimer - safeDt * 3.5);
      } else {
        // agent.isStopped = true; anim.SetBool("IsRunning", false); AttackTarget();
        z.isRunning = false;
        z.state = 'attack';
        z.yaw += wrapAngleDiff(rawDesiredYaw, z.yaw) * (1 - Math.exp(-10 * safeDt));
        if (z.attackCooldown <= 0) {
          z.attackCooldown = ZOMBIE_ATTACK_COOLDOWN;
          z.attackTimer = 1.0;
          if (resolved.kind === 'player') {
            const len = Math.max(0.001, dist);
            damageEvents.push({
              amount: ZOMBIE_MELEE_DAMAGE,
              sourceDirX: (z.position.x - playerPos.x) / len,
              sourceDirZ: (z.position.z - playerPos.z) / len,
              kind: 'zombie',
            });
          } else if (resolved.civ) {
            const civ = resolved.civ;
            civ.hp = Math.max(0, civ.hp - ZOMBIE_MELEE_DAMAGE);
            const killed = civ.hp <= 0;
            if (killed) {
              civ.alive = false;
              civ.panicking = false;
              civ.moveSpeed = 0;
              z.targetId = null;
            }
            onCivilianDamaged?.(civ, ZOMBIE_MELEE_DAMAGE, killed);
          }
        } else {
          z.attackTimer = Math.max(0, z.attackTimer - safeDt * 2.4);
        }
      }
    } else {
      // Patrol inside arena bounds with smooth obstacle avoidance and edge turnaround
      z.state = 'roam';
      z.isRunning = true;
      const bMinX = world.bounds ? world.bounds.minX : -world.halfSize;
      const bMaxX = world.bounds ? world.bounds.maxX : world.halfSize;
      const bMinZ = world.bounds ? world.bounds.minZ : -world.halfSize;
      const bMaxZ = world.bounds ? world.bounds.maxZ : world.halfSize;
      const nearEdge =
        z.position.x < bMinX + 3.0 ||
        z.position.x > bMaxX - 3.0 ||
        z.position.z < bMinZ + 2.5 ||
        z.position.z > bMaxZ - 2.5;
      const baseYaw = nearEdge
        ? Math.atan2(z.position.x, z.position.z) // turn back toward center of map
        : z.yaw + Math.sin(z.shamblePhase * 0.35 + z.variant * 2.1) * safeDt * 0.55;
      const steeredYaw = computeAvoidanceYaw(z.position, baseYaw, 0.52, world);
      z.yaw += wrapAngleDiff(steeredYaw, z.yaw) * (1 - Math.exp(-4.5 * safeDt));
      const roamSpeed = z.speed * 0.48;
      z.position.x -= Math.sin(z.yaw) * roamSpeed * safeDt;
      z.position.z -= Math.cos(z.yaw) * roamSpeed * safeDt;
      z.attackTimer = Math.max(0, z.attackTimer - safeDt * 3.0);
    }

    resolveNpcCollision(z.position, 0.46, world);

    // Sync animation strictly to ACTUAL displacement after wall/car collision!
    const moved = Math.hypot(z.position.x - prevX, z.position.z - prevZ);
    z.moveSpeed = moved / safeDt;
    if (moved > 0.0005 && z.isRunning) {
      z.shamblePhase += moved * 2.85;
    }
  }

  return damageEvents;
}

/**
 * Pure simulation step for civilians:
 * - Flees from closest living zombie using obstacle avoidance steering
 * - Syncs leg/arm run cycle STRICTLY to actual displacement (no skating!)
 * - Marks civilian RESCUED once all threat zombies are dead
 */
export function stepCivilianAI(
  civilians: CivilianEntity[],
  zombies: ZombieEntity[],
  world: CollisionWorld,
  dt: number,
): CivilianEntity[] {
  const newlyRescued: CivilianEntity[] = [];
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);

  for (const c of civilians) {
    if (!c.alive) {
      c.moveSpeed = 0;
      continue;
    }
    c.wavePhase += safeDt * (c.rescued ? 3.5 : 5.8);

    if (c.rescued) {
      c.moveSpeed = 0;
      continue;
    }

    const aliveThreats = c.threatZombieIds.filter((tid) => {
      const z = zombies.find((zm) => zm.id === tid);
      return z && z.alive;
    });
    if (aliveThreats.length === 0) {
      c.rescued = true;
      c.panicking = false;
      c.moveSpeed = 0;
      newlyRescued.push(c);
      continue;
    }

    let closestZ: ZombieEntity | null = null;
    let closestD = 13.0;
    for (const z of zombies) {
      if (!z.alive || Math.abs(z.position.y - c.position.y) > 2.5) continue;
      const d = Math.hypot(z.position.x - c.position.x, z.position.z - c.position.z);
      if (d < closestD) {
        closestD = d;
        closestZ = z;
      }
    }

    const prevX = c.position.x;
    const prevZ = c.position.z;

    if (closestZ) {
      c.panicking = true;
      let fx = c.position.x - closestZ.position.x;
      let fz = c.position.z - closestZ.position.z;
      const fLen = Math.hypot(fx, fz) || 1;
      fx /= fLen;
      fz /= fLen;
      const hx = c.homePosition.x - c.position.x;
      const hz = c.homePosition.z - c.position.z;
      const hDist = Math.hypot(hx, hz);
      if (hDist > 10.5) {
        fx += (hx / hDist) * 1.15;
        fz += (hz / hDist) * 1.15;
        const nLen = Math.hypot(fx, fz) || 1;
        fx /= nLen;
        fz /= nLen;
      }
      const rawYaw = Math.atan2(-fx, -fz);
      const steeredYaw = computeAvoidanceYaw(c.position, rawYaw, 0.48, world);
      c.yaw += wrapAngleDiff(steeredYaw, c.yaw) * (1 - Math.exp(-8.5 * safeDt));
      c.position.x -= Math.sin(c.yaw) * 3.1 * safeDt;
      c.position.z -= Math.cos(c.yaw) * 3.1 * safeDt;
      resolveNpcCollision(c.position, 0.42, world);
    } else {
      c.panicking = false;
    }

    const moved = Math.hypot(c.position.x - prevX, c.position.z - prevZ);
    c.moveSpeed = moved / safeDt;
    if (moved > 0.0005) {
      c.gaitPhase += moved * 3.1;
    }
  }

  return newlyRescued;
}

/** Pure explosion damage calculator for the player based on distance falloff. */
export function computeExplosionPlayerDamage(
  center: Vec3,
  radius: number,
  playerPos: Vec3,
): DamageEvent | null {
  const effectiveRange = radius * 1.38;
  const dist = Math.hypot(
    center.x - playerPos.x,
    center.y - (playerPos.y + 1.0),
    center.z - playerPos.z,
  );
  if (dist >= effectiveRange) return null;
  const falloff = Math.max(0, 1 - dist / effectiveRange);
  const amount = Math.round(12 + falloff * 62);
  const hDist = Math.max(0.001, Math.hypot(center.x - playerPos.x, center.z - playerPos.z));
  return {
    amount,
    sourceDirX: (center.x - playerPos.x) / hDist,
    sourceDirZ: (center.z - playerPos.z) / hDist,
    kind: 'explosion',
  };
}

/** Pure player HP updater clamped to [0..maxHp]. */
export function applyPlayerDamage(
  currentHp: number,
  amount: number,
  maxHp = 100,
): { hp: number; dead: boolean } {
  const next = Math.max(0, Math.min(maxHp, currentHp - Math.max(0, amount)));
  return { hp: next, dead: next <= 0 };
}

export function createExplosionRagdoll(
  entityPos: Vec3,
  blastCenter: Vec3,
  blastRadius: number,
  seed = 0,
): RagdollState {
  let dx = entityPos.x - blastCenter.x;
  let dz = entityPos.z - blastCenter.z;
  let hDist = Math.hypot(dx, dz);
  if (hDist < 0.05) {
    dx = Math.cos(seed * 2.13);
    dz = Math.sin(seed * 2.13);
    hDist = 1;
  }
  const nx = dx / hDist;
  const nz = dz / hDist;
  const falloff = Math.max(0.35, 1 - hDist / Math.max(1, blastRadius * 1.15));
  const horizSpeed = 10.5 + falloff * 11.5;
  const upSpeed = 6.2 + falloff * 6.8;
  return {
    active: true,
    vx: nx * horizSpeed,
    vy: upSpeed,
    vz: nz * horizSpeed,
    rotX: 0,
    rotZ: 0,
    rotVx: (nx >= 0 ? 1 : -1) * (6.5 + falloff * 6.0),
    rotVz: (nz >= 0 ? -1 : 1) * (5.2 + falloff * 4.5),
    bounces: 0,
    settled: false,
  };
}

export function stepRagdollPhysics(
  entity: { position: Vec3; deathTimer: number; ragdoll?: RagdollState },
  dt: number,
  groundY = 0,
): void {
  const r = entity.ragdoll;
  if (!r || !r.active || r.settled) {
    entity.deathTimer = Math.min(1, entity.deathTimer + dt * 2.2);
    return;
  }

  r.vy -= 21.0 * dt;
  entity.position.x += r.vx * dt;
  entity.position.y += r.vy * dt;
  entity.position.z += r.vz * dt;
  r.rotX += r.rotVx * dt;
  r.rotZ += r.rotVz * dt;
  entity.deathTimer = Math.min(1, entity.deathTimer + dt * 2.8);

  if (entity.position.y <= groundY) {
    entity.position.y = groundY;
    if (Math.abs(r.vy) > 2.2 && r.bounces < 2) {
      r.vy = -r.vy * 0.34;
      r.vx *= 0.56;
      r.vz *= 0.56;
      r.rotVx *= 0.5;
      r.rotVz *= 0.5;
      r.bounces += 1;
    } else {
      r.vx = 0;
      r.vy = 0;
      r.vz = 0;
      r.rotVx = 0;
      r.rotVz = 0;
      r.rotX = Math.PI * 0.48;
      r.rotZ = Math.max(-0.55, Math.min(0.55, r.rotZ));
      r.settled = true;
    }
  }
}

export interface ExplosionResolution {
  killedZombieIds: string[];
  killedCivilianIds: string[];
  destroyedPropIds: string[];
  chainedExplosions: PendingExplosion[];
  scoreDelta: number;
}

function distanceToNpc(center: Vec3, npcPos: Vec3, height = 1.8): number {
  const clampedY = Math.max(npcPos.y, Math.min(npcPos.y + height, center.y));
  return Math.hypot(
    npcPos.x - center.x,
    clampedY - center.y,
    npcPos.z - center.z,
  );
}

export function resolveExplosionDamage(
  center: Vec3,
  radius: number,
  zombies: ZombieEntity[],
  explosives: ExplosiveProp[],
  civilians: CivilianEntity[] = [],
): ExplosionResolution {
  const killedZombieIds: string[] = [];
  const killedCivilianIds: string[] = [];
  const destroyedPropIds: string[] = [];
  const chainedExplosions: PendingExplosion[] = [];
  let scoreDelta = 0;

  zombies.forEach((z, idx) => {
    const dist = distanceToNpc(center, z.position, 1.8);
    if (dist <= radius) {
      if (z.alive) {
        z.alive = false;
        killedZombieIds.push(z.id);
        scoreDelta += ZOMBIE_KILL_SCORE;
      }
      z.ragdoll = createExplosionRagdoll(z.position, center, radius, idx + 1);
    }
  });

  civilians.forEach((c, idx) => {
    const dist = distanceToNpc(center, c.position, 1.75);
    if (dist <= radius) {
      if (c.alive) {
        c.alive = false;
        c.panicking = false;
        killedCivilianIds.push(c.id);
        scoreDelta -= CIVILIAN_CASUALTY_PENALTY;
      }
      c.ragdoll = createExplosionRagdoll(c.position, center, radius, idx + 7);
    }
  });

  for (const prop of explosives) {
    if (prop.destroyed) continue;
    const clampedX = Math.max(
      prop.position.x - prop.halfExtents.x,
      Math.min(prop.position.x + prop.halfExtents.x, center.x),
    );
    const clampedY = Math.max(
      prop.position.y,
      Math.min(prop.position.y + prop.halfExtents.y * 2, center.y),
    );
    const clampedZ = Math.max(
      prop.position.z - prop.halfExtents.z,
      Math.min(prop.position.z + prop.halfExtents.z, center.z),
    );
    const dist = Math.hypot(
      clampedX - center.x,
      clampedY - center.y,
      clampedZ - center.z,
    );
    if (dist <= radius) {
      prop.hp = 0;
      prop.destroyed = true;
      destroyedPropIds.push(prop.id);

      if (prop.kind === 'crate') {
        scoreDelta += CRATE_DESTROY_SCORE;
      } else if (prop.kind === 'barrel') {
        scoreDelta += BARREL_DESTROY_SCORE;
        chainedExplosions.push({
          position: {
            x: prop.position.x,
            y: prop.position.y + 0.7,
            z: prop.position.z,
          },
          radius: prop.blastRadius,
          delay: 0.14 + Math.min(0.25, dist * 0.03),
          sourceKind: 'barrel',
        });
      } else {
        scoreDelta += VEHICLE_DESTROY_SCORE;
        chainedExplosions.push({
          position: {
            x: prop.position.x,
            y: prop.position.y + 0.9,
            z: prop.position.z,
          },
          radius: prop.blastRadius,
          delay: 0.22 + Math.min(0.3, dist * 0.03),
          sourceKind: 'vehicle',
        });
      }
    }
  }

  return {
    killedZombieIds,
    killedCivilianIds,
    destroyedPropIds,
    chainedExplosions,
    scoreDelta,
  };
}

export function computeMinimapBlips(
  playerPos: Vec3,
  playerYaw: number,
  range: number,
  zombies: ZombieEntity[],
  civilians: CivilianEntity[],
  explosives: ExplosiveProp[],
  c4Charges: Array<{ position: Vec3; armed: boolean }>,
): MinimapBlip[] {
  const blips: MinimapBlip[] = [];
  const cos = Math.cos(playerYaw);
  const sin = Math.sin(playerYaw);
  const invRange = 1 / Math.max(1, range);

  const project = (p: Vec3): { x: number; y: number } | null => {
    const dx = p.x - playerPos.x;
    const dz = p.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range * 1.08) return null;
    const rx = dx * cos - dz * sin;
    const ry = dx * sin + dz * cos;
    const nx = rx * invRange;
    const ny = ry * invRange;
    const nLen = Math.hypot(nx, ny);
    if (nLen > 0.94) {
      return { x: (nx / nLen) * 0.94, y: (ny / nLen) * 0.94 };
    }
    return { x: nx, y: ny };
  };

  for (const prop of explosives) {
    if (prop.destroyed || prop.kind === 'crate') continue;
    const pt = project(prop.position);
    if (pt) blips.push({ ...pt, kind: 'explosive' });
  }

  for (const c4 of c4Charges) {
    if (!c4.armed) continue;
    const pt = project(c4.position);
    if (pt) blips.push({ ...pt, kind: 'c4' });
  }

  for (const c of civilians) {
    if (!c.alive || c.rescued) continue;
    const pt = project(c.position);
    if (pt) blips.push({ ...pt, kind: 'civilian' });
  }

  for (const z of zombies) {
    if (!z.alive) continue;
    const pt = project(z.position);
    if (pt) blips.push({ ...pt, kind: 'zombie' });
  }

  return blips;
}
