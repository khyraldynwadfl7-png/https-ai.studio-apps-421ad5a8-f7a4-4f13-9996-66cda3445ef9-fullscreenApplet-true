import { vec3Normalize } from './ballistics';
import type { LevelConfig, OBB, Vec3, YardWorldConfig } from './types';

function createYawedPlateOBB(
  center: Vec3,
  width: number,
  height: number,
  thickness: number,
  faceNormal: Vec3,
): OBB {
  const axisZ = vec3Normalize(faceNormal);
  const up: Vec3 = { x: 0, y: 1, z: 0 };
  const axisX = vec3Normalize({
    x: up.y * axisZ.z - up.z * axisZ.y,
    y: up.z * axisZ.x - up.x * axisZ.z,
    z: up.x * axisZ.y - up.y * axisZ.x,
  });
  const axisY = vec3Normalize({
    x: axisZ.y * axisX.z - axisZ.z * axisX.y,
    y: axisZ.z * axisX.x - axisZ.x * axisX.z,
    z: axisZ.x * axisX.y - axisZ.y * axisX.x,
  });

  return {
    center,
    halfExtents: {
      x: width * 0.5,
      y: height * 0.5,
      z: thickness * 0.5,
    },
    axisX,
    axisY,
    axisZ,
  };
}

export function createLevel1(): LevelConfig {
  // Vertical yawed ricochet plate aimed from (-6.35, -14.0) toward barrel at (5.2, -4.5)
  const plateNormal = vec3Normalize({ x: 0.491, y: 0.0, z: 0.871 });
  const plateCenter: Vec3 = { x: -6.35, y: 4.35, z: -14.0 };

  return {
    id: 1,
    name: 'Sunset Yard',
    subtitle: 'Cut the rope · Bank off steel · Detonate the barrel',
    sniperPosition: { x: 0.0, y: 5.2, z: 26.0 },
    defaultYaw: 0.04,
    defaultPitch: -0.035,
    wind: { x: 2.8, y: 0.0, z: 0.0 },
    windAccelerationFactor: 1.15,
    gravity: 11.0,
    muzzleSpeed: 78.0,
    rope: {
      id: 'gantry-rope',
      top: { x: -3.6, y: 7.4, z: 4.0 },
      bottom: { x: -3.6, y: 4.45, z: 4.0 },
      radius: 0.34,
      cut: false,
    },
    crate: {
      id: 'heavy-crate',
      position: { x: -3.6, y: 3.55, z: 4.0 },
      halfExtents: { x: 0.9, y: 0.9, z: 0.9 },
      velocityY: 0,
      falling: false,
      landed: false,
      targetGroundY: 0.0,
    },
    plate: {
      id: 'ricochet-plate',
      obb: createYawedPlateOBB(plateCenter, 3.8, 3.4, 0.3, plateNormal),
      faceNormal: plateNormal,
      restitution: 0.96,
    },
    barrel: {
      id: 'fuel-barrel',
      collider: {
        baseCenter: { x: 5.2, y: 2.2, z: -4.5 },
        radius: 0.65,
        height: 1.8,
      },
      blastRadius: 3.9,
      exploded: false,
    },
    targets: [
      {
        id: 'mannequin-1',
        label: 'Timber Dummy A',
        kind: 'mannequin',
        position: { x: -3.6, y: 0.0, z: 4.0 },
        radius: 0.45,
        height: 1.9,
        destroyed: false,
      },
      {
        id: 'robot-1',
        label: 'Scout Bot',
        kind: 'robot',
        position: { x: 7.4, y: 2.2, z: -3.5 },
        radius: 0.55,
        height: 1.45,
        destroyed: false,
      },
      {
        id: 'mannequin-2',
        label: 'Timber Dummy B',
        kind: 'mannequin',
        position: { x: 3.4, y: 2.2, z: -7.1 },
        radius: 0.45,
        height: 1.9,
        destroyed: false,
      },
    ],
    obstacles: [
      // Concrete bunker pillar blocking direct sniper shots to the barrel
      {
        id: 'bunker-pillar',
        aabb: {
          min: { x: 2.05, y: 0.0, z: 9.2 },
          max: { x: 3.45, y: 4.75, z: 10.2 },
        },
      },
      // Loading platform supporting barrel + robot + mannequin-2
      {
        id: 'loading-platform',
        aabb: {
          min: { x: 2.2, y: 0.0, z: -8.0 },
          max: { x: 8.5, y: 2.2, z: -1.8 },
        },
      },
      // Crane support column behind crate
      {
        id: 'crane-column',
        aabb: {
          min: { x: -6.4, y: 0.0, z: 3.4 },
          max: { x: -5.2, y: 7.8, z: 4.6 },
        },
      },
    ],
  };
}

/**
 * Builds the 60x60 m playable open Sunset Yard collision world, keeping all
 * puzzle sightlines clear while adding buildings, towers, crates, ramps,
 * stairs, and a working rope-lift.
 */
export function createYardWorld(level: LevelConfig): YardWorldConfig {
  return {
    halfSize: 30,
    // Spawn on South Overlook Deck (y=3.6 -> eye height ~5.16m, matching sniperPosition)
    spawnPosition: { x: 0.0, y: 3.6, z: 26.0 },
    spawnYaw: level.defaultYaw,
    spawnPitch: level.defaultPitch,
    solids: [
      // Puzzle obstacles (keep synced with level.obstacles)
      ...level.obstacles.map((obs) => ({
        id: obs.id,
        aabb: obs.aabb,
        material: (obs.id === 'crane-column' ? 'metal' : 'concrete') as
          | 'metal'
          | 'concrete',
      })),

      // South Sniper Overlook Deck
      {
        id: 'south-overlook-deck',
        aabb: {
          min: { x: -3.5, y: 0.0, z: 24.0 },
          max: { x: 3.5, y: 3.6, z: 29.0 },
        },
        material: 'concrete',
      },

      // West Warehouse Building (walkable rooftop at y=4.2)
      {
        id: 'west-warehouse',
        aabb: {
          min: { x: -25.0, y: 0.0, z: -8.0 },
          max: { x: -15.5, y: 4.2, z: 8.0 },
        },
        material: 'brick',
      },
      // West Warehouse rooftop cover crate
      {
        id: 'west-roof-crate',
        aabb: {
          min: { x: -18.2, y: 4.2, z: -2.0 },
          max: { x: -16.4, y: 5.3, z: 0.2 },
        },
        material: 'crate',
      },

      // North-West Watchtower (rooftop at y=6.0)
      {
        id: 'nw-watchtower',
        aabb: {
          min: { x: -22.5, y: 0.0, z: -25.5 },
          max: { x: -15.5, y: 6.0, z: -18.5 },
        },
        material: 'tower',
      },

      // North Utility Bunker (rooftop at y=3.2)
      {
        id: 'north-bunker',
        aabb: {
          min: { x: -7.5, y: 0.0, z: -27.5 },
          max: { x: 4.5, y: 3.2, z: -21.5 },
        },
        material: 'concrete',
      },
      {
        id: 'north-cargo-crate',
        aabb: {
          min: { x: 5.0, y: 0.0, z: -24.5 },
          max: { x: 7.4, y: 1.8, z: -22.0 },
        },
        material: 'crate',
      },

      // East Tower (accessible via working Rope-Lift at x=14..17.4, z=1.5..5.0)
      {
        id: 'east-tower',
        aabb: {
          min: { x: 17.5, y: 0.0, z: -1.0 },
          max: { x: 25.0, y: 4.6, z: 7.5 },
        },
        material: 'tower',
      },
      {
        id: 'east-tower-crate',
        aabb: {
          min: { x: 21.5, y: 4.6, z: 4.5 },
          max: { x: 23.8, y: 5.7, z: 6.8 },
        },
        material: 'crate',
      },

      // Southeast Supply Shed (rooftop at y=2.8)
      {
        id: 'se-supply-shed',
        aabb: {
          min: { x: 14.5, y: 0.0, z: 12.0 },
          max: { x: 22.5, y: 2.8, z: 18.5 },
        },
        material: 'wood',
      },

      // Yard cover crates & low barriers
      {
        id: 'sw-crate-tall',
        aabb: {
          min: { x: -13.0, y: 0.0, z: 12.0 },
          max: { x: -9.8, y: 1.6, z: 15.2 },
        },
        material: 'crate',
      },
      {
        id: 'sw-crate-step',
        aabb: {
          min: { x: -12.6, y: 0.0, z: 15.2 },
          max: { x: -10.4, y: 0.85, z: 17.2 },
        },
        material: 'crate',
      },
      {
        id: 'mid-west-cover',
        aabb: {
          min: { x: -13.2, y: 0.0, z: -1.8 },
          max: { x: -10.4, y: 1.25, z: 1.6 },
        },
        material: 'concrete',
      },

      // Ricochet plate rear anchor pad (behind front reflective plane)
      {
        id: 'plate-anchor-base',
        aabb: {
          min: { x: -8.2, y: 0.0, z: -16.4 },
          max: { x: -4.5, y: 2.4, z: -14.6 },
        },
        material: 'metal',
      },
    ],
    ramps: [
      // West ramp up to South Overlook Deck
      {
        id: 'south-overlook-ramp',
        minX: -10.5,
        maxX: -3.5,
        minZ: 24.4,
        maxZ: 28.6,
        axis: 'x',
        yStart: 0.0,
        yEnd: 3.6,
        material: 'wood',
      },
      // East stairs down from South Overlook Deck
      {
        id: 'south-overlook-stairs',
        minX: 3.5,
        maxX: 9.8,
        minZ: 24.4,
        maxZ: 28.6,
        axis: 'x',
        yStart: 3.6,
        yEnd: 0.0,
        material: 'concrete',
        isStairs: true,
      },
      // South exterior stairs up to West Warehouse rooftop
      {
        id: 'west-warehouse-stairs',
        minX: -24.5,
        maxX: -16.0,
        minZ: 8.0,
        maxZ: 11.4,
        axis: 'x',
        yStart: 0.0,
        yEnd: 4.2,
        material: 'metal',
        isStairs: true,
      },
      // Ramp up to North-West Watchtower
      {
        id: 'nw-watchtower-ramp',
        minX: -21.8,
        maxX: -18.2,
        minZ: -18.5,
        maxZ: -8.5,
        axis: 'z',
        yStart: 6.0,
        yEnd: 0.0,
        material: 'wood',
      },
      // East ramp onto Loading Platform
      {
        id: 'loading-platform-ramp',
        minX: 8.5,
        maxX: 13.6,
        minZ: -7.5,
        maxZ: -2.3,
        axis: 'x',
        yStart: 2.2,
        yEnd: 0.0,
        material: 'concrete',
      },
      // Ramp onto Southeast Supply Shed
      {
        id: 'se-shed-ramp',
        minX: 9.8,
        maxX: 14.5,
        minZ: 13.2,
        maxZ: 17.4,
        axis: 'x',
        yStart: 0.0,
        yEnd: 2.8,
        material: 'wood',
      },
    ],
    ropeLift: {
      id: 'east-rope-lift',
      minX: 14.0,
      maxX: 17.4,
      minZ: 1.5,
      maxZ: 5.0,
      minY: 0.25,
      maxY: 4.6,
      currentY: 0.25,
      thickness: 0.28,
      speed: 1.65,
      direction: 1,
      waitTimer: 1.0,
    },
    lamps: [
      { id: 'lamp-south-w', position: { x: -4.0, y: 3.6, z: 24.2 }, height: 2.6, color: 0xffb35c },
      { id: 'lamp-south-e', position: { x: 4.0, y: 3.6, z: 24.2 }, height: 2.6, color: 0xffb35c },
      { id: 'lamp-west-wh', position: { x: -15.3, y: 0.0, z: 2.0 }, height: 4.6, color: 0xffc66e },
      { id: 'lamp-east-lift', position: { x: 17.3, y: 4.6, z: 0.2 }, height: 2.6, color: 0xffb35c },
      { id: 'lamp-north-bunker', position: { x: 0.0, y: 3.2, z: -21.5 }, height: 2.5, color: 0xffa64d },
      { id: 'lamp-loading', position: { x: 8.3, y: 2.2, z: -2.0 }, height: 2.6, color: 0xffc66e },
    ],
  };
}
