import type {
  AABB,
  BarrelEntity,
  BulletState,
  CrateEntity,
  CylinderCollider,
  LevelConfig,
  OBB,
  RicochetPlateEntity,
  RopeEntity,
  ShotEvent,
  ShotOutcome,
  TargetEntity,
  Vec3,
} from './types';

export function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vec3Sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vec3Scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function vec3Dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vec3Length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function vec3Distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function vec3Normalize(v: Vec3): Vec3 {
  const len = vec3Length(v);
  if (len < 1e-8) return { x: 0, y: 0, z: -1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Convert camera yaw (radians around Y, 0 = looking along -Z)
 * and pitch (radians, + = looking up) to a unit forward vector.
 */
export function aimAnglesToDirection(yaw: number, pitch: number): Vec3 {
  const cosPitch = Math.cos(pitch);
  return vec3Normalize({
    x: -Math.sin(yaw) * cosPitch,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  });
}

/**
 * Convert a forward direction vector back to (yaw, pitch) angles matching aimAnglesToDirection.
 */
export function directionToAimAngles(dir: Vec3): { yaw: number; pitch: number } {
  const n = vec3Normalize(dir);
  const pitch = Math.asin(Math.max(-1, Math.min(1, n.y)));
  const yaw = Math.atan2(-n.x, -n.z);
  return { yaw, pitch };
}

/**
 * Reflect velocity vector across surface normal: v' = (v - 2 * dot(v, n) * n) * restitution
 */
export function reflectVelocity(
  velocity: Vec3,
  normal: Vec3,
  restitution = 1.0,
): Vec3 {
  const n = vec3Normalize(normal);
  const vn = vec3Dot(velocity, n);
  return {
    x: (velocity.x - 2 * vn * n.x) * restitution,
    y: (velocity.y - 2 * vn * n.y) * restitution,
    z: (velocity.z - 2 * vn * n.z) * restitution,
  };
}

/**
 * Integrate one fixed physics step of bullet motion under gravity and crosswind.
 */
export function stepBullet(
  bullet: BulletState,
  dt: number,
  wind: Vec3,
  windAccelerationFactor: number,
  gravity: number,
): { prevPos: Vec3; nextPos: Vec3 } {
  const prevPos = { ...bullet.position };
  const ax = wind.x * windAccelerationFactor;
  const ay = -gravity;
  const az = wind.z * windAccelerationFactor;

  const nextPos: Vec3 = {
    x: prevPos.x + bullet.velocity.x * dt + 0.5 * ax * dt * dt,
    y: prevPos.y + bullet.velocity.y * dt + 0.5 * ay * dt * dt,
    z: prevPos.z + bullet.velocity.z * dt + 0.5 * az * dt * dt,
  };

  bullet.velocity.x += ax * dt;
  bullet.velocity.y += ay * dt;
  bullet.velocity.z += az * dt;
  bullet.position = nextPos;
  bullet.elapsed += dt;

  return { prevPos, nextPos };
}

export interface RayHit {
  t: number;
  point: Vec3;
  normal: Vec3;
}

/**
 * Segment vs AABB slab intersection (t in [0, 1]).
 */
export function intersectSegmentAABB(
  p0: Vec3,
  p1: Vec3,
  box: AABB,
): RayHit | null {
  const dir = vec3Sub(p1, p0);
  let tMin = 0;
  let tMax = 1;
  let hitNormal: Vec3 = { x: 0, y: 1, z: 0 };

  const axes: Array<'x' | 'y' | 'z'> = ['x', 'y', 'z'];
  for (const axis of axes) {
    const o = p0[axis];
    const d = dir[axis];
    const bMin = box.min[axis];
    const bMax = box.max[axis];

    if (Math.abs(d) < 1e-8) {
      if (o < bMin || o > bMax) return null;
    } else {
      let t1 = (bMin - o) / d;
      let t2 = (bMax - o) / d;
      let nSign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        nSign = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNormal = {
          x: axis === 'x' ? nSign : 0,
          y: axis === 'y' ? nSign : 0,
          z: axis === 'z' ? nSign : 0,
        };
      }
      if (t2 < tMax) {
        tMax = t2;
      }
      if (tMin > tMax) return null;
    }
  }

  return {
    t: tMin,
    point: vec3Add(p0, vec3Scale(dir, tMin)),
    normal: hitNormal,
  };
}

/**
 * Segment vs Oriented Bounding Box (OBB) intersection (t in [0, 1]).
 */
export function intersectSegmentOBB(
  p0: Vec3,
  p1: Vec3,
  obb: OBB,
): RayHit | null {
  const rel0 = vec3Sub(p0, obb.center);
  const rel1 = vec3Sub(p1, obb.center);

  const local0: Vec3 = {
    x: vec3Dot(rel0, obb.axisX),
    y: vec3Dot(rel0, obb.axisY),
    z: vec3Dot(rel0, obb.axisZ),
  };
  const local1: Vec3 = {
    x: vec3Dot(rel1, obb.axisX),
    y: vec3Dot(rel1, obb.axisY),
    z: vec3Dot(rel1, obb.axisZ),
  };

  const localHit = intersectSegmentAABB(local0, local1, {
    min: {
      x: -obb.halfExtents.x,
      y: -obb.halfExtents.y,
      z: -obb.halfExtents.z,
    },
    max: { ...obb.halfExtents },
  });

  if (!localHit) return null;

  const worldNormal = vec3Normalize({
    x:
      obb.axisX.x * localHit.normal.x +
      obb.axisY.x * localHit.normal.y +
      obb.axisZ.x * localHit.normal.z,
    y:
      obb.axisX.y * localHit.normal.x +
      obb.axisY.y * localHit.normal.y +
      obb.axisZ.y * localHit.normal.z,
    z:
      obb.axisX.z * localHit.normal.x +
      obb.axisY.z * localHit.normal.y +
      obb.axisZ.z * localHit.normal.z,
  });

  const dir = vec3Sub(p1, p0);
  return {
    t: localHit.t,
    point: vec3Add(p0, vec3Scale(dir, localHit.t)),
    normal: worldNormal,
  };
}

/**
 * Segment vs upright Cylinder intersection (t in [0, 1]).
 */
export function intersectSegmentCylinder(
  p0: Vec3,
  p1: Vec3,
  cyl: CylinderCollider,
): RayHit | null {
  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const ox = p0.x - cyl.baseCenter.x;
  const oz = p0.z - cyl.baseCenter.z;
  const r2 = cyl.radius * cyl.radius;

  const a = dx * dx + dz * dz;
  const b = 2 * (ox * dx + oz * dz);
  const c = ox * ox + oz * oz - r2;

  let bestT = Infinity;
  let bestNormal: Vec3 = { x: 0, y: 1, z: 0 };

  if (a > 1e-8) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      for (const t of [(-b - sqrtDisc) / (2 * a), (-b + sqrtDisc) / (2 * a)]) {
        if (t >= 0 && t <= 1) {
          const y = p0.y + (p1.y - p0.y) * t;
          if (y >= cyl.baseCenter.y && y <= cyl.baseCenter.y + cyl.height) {
            if (t < bestT) {
              bestT = t;
              const hx = p0.x + dx * t - cyl.baseCenter.x;
              const hz = p0.z + dz * t - cyl.baseCenter.z;
              bestNormal = vec3Normalize({ x: hx, y: 0, z: hz });
            }
          }
        }
      }
    }
  }

  // Check top and bottom caps
  const dy = p1.y - p0.y;
  if (Math.abs(dy) > 1e-8) {
    const caps = [
      { y: cyl.baseCenter.y, ny: -1 },
      { y: cyl.baseCenter.y + cyl.height, ny: 1 },
    ];
    for (const cap of caps) {
      const t = (cap.y - p0.y) / dy;
      if (t >= 0 && t <= 1 && t < bestT) {
        const px = p0.x + dx * t - cyl.baseCenter.x;
        const pz = p0.z + dz * t - cyl.baseCenter.z;
        if (px * px + pz * pz <= r2) {
          bestT = t;
          bestNormal = { x: 0, y: cap.ny, z: 0 };
        }
      }
    }
  }

  if (bestT > 1) return null;

  const dir = vec3Sub(p1, p0);
  return {
    t: bestT,
    point: vec3Add(p0, vec3Scale(dir, bestT)),
    normal: bestNormal,
  };
}

/**
 * Closest point distance between segment [p0, p1] and vertical rope segment [top, bottom].
 */
export function intersectSegmentRope(
  p0: Vec3,
  p1: Vec3,
  rope: RopeEntity,
): RayHit | null {
  const minY = Math.min(rope.bottom.y, rope.top.y);
  const height = Math.abs(rope.top.y - rope.bottom.y);
  return intersectSegmentCylinder(p0, p1, {
    baseCenter: { x: rope.bottom.x, y: minY, z: rope.bottom.z },
    radius: rope.radius,
    height,
  });
}

export function checkWinCondition(targets: TargetEntity[]): boolean {
  return targets.length > 0 && targets.every((t) => t.destroyed);
}

export function buildShotOutcome(
  targets: TargetEntity[],
  ricochets: number,
  ropeCut: boolean,
  barrelExploded: boolean,
): ShotOutcome {
  const destroyed = targets.filter((t) => t.destroyed).length;
  const total = targets.length;
  const won = checkWinCondition(targets);

  let reason = 'All targets neutralized in a single shot!';
  if (!won) {
    const remaining = total - destroyed;
    if (destroyed === 0) {
      reason = 'Shot missed the chain reaction. Check wind and bullet drop.';
    } else if (!ropeCut && barrelExploded) {
      reason = `Crate still suspended — ${remaining} target remaining.`;
    } else if (ropeCut && !barrelExploded) {
      reason = `Ricochet missed the explosive barrel — ${remaining} target${remaining > 1 ? 's' : ''} remaining.`;
    } else {
      reason = `${remaining} target${remaining > 1 ? 's' : ''} still standing.`;
    }
  }

  return {
    won,
    targetsDestroyed: destroyed,
    targetsTotal: total,
    ricochets,
    ropeCut,
    barrelExploded,
    reason,
  };
}

export interface HeadlessSimulationResult {
  outcome: ShotOutcome;
  events: ShotEvent[];
  finalBulletPos: Vec3;
}

/**
 * Pure deterministic simulation of a complete shot for unit tests and trajectory preview verification.
 */
export function simulateShotHeadless(
  level: LevelConfig,
  yaw: number,
  pitch: number,
  dt = 1 / 240,
): HeadlessSimulationResult {
  // Clone mutable entities so level stays immutable
  const rope: RopeEntity = {
    ...level.rope,
    top: { ...level.rope.top },
    bottom: { ...level.rope.bottom },
  };
  const crate: CrateEntity = {
    ...level.crate,
    position: { ...level.crate.position },
    halfExtents: { ...level.crate.halfExtents },
  };
  const plate: RicochetPlateEntity = {
    ...level.plate,
    obb: { ...level.plate.obb },
  };
  const barrel: BarrelEntity = {
    ...level.barrel,
    collider: { ...level.barrel.collider },
  };
  const targets: TargetEntity[] = level.targets.map((t) => ({
    ...t,
    position: { ...t.position },
  }));

  const dir = aimAnglesToDirection(yaw, pitch);
  const bullet: BulletState = {
    active: true,
    position: { ...level.sniperPosition },
    velocity: vec3Scale(dir, level.muzzleSpeed),
    bounces: 0,
    maxBounces: 3,
    elapsed: 0,
    maxFlightTime: 2.5,
    trail: [{ ...level.sniperPosition }],
  };

  const events: ShotEvent[] = [
    { type: 'fire', position: { ...bullet.position }, time: 0 },
  ];

  const maxSteps = Math.ceil(3.5 / dt);
  for (let step = 0; step < maxSteps; step++) {
    // 1. Step bullet if active
    if (bullet.active) {
      const { prevPos, nextPos } = stepBullet(
        bullet,
        dt,
        level.wind,
        level.windAccelerationFactor,
        level.gravity,
      );

      // Check Rope (pierceable trigger!)
      if (!rope.cut) {
        const ropeHit = intersectSegmentRope(prevPos, nextPos, rope);
        if (ropeHit) {
          rope.cut = true;
          crate.falling = true;
          events.push({
            type: 'rope_cut',
            position: ropeHit.point,
            time: bullet.elapsed,
          });
        }
      }

      // Find earliest solid collision among plate, barrel, crate, obstacles, targets, ground
      interface SolidHit {
        t: number;
        kind: 'plate' | 'barrel' | 'crate' | 'obstacle' | 'target' | 'ground';
        point: Vec3;
        normal: Vec3;
        id?: string;
      }

      let earliest: SolidHit | null = null;
      const consider = (cand: SolidHit | null) => {
        if (!cand) return;
        if (!earliest || cand.t < earliest.t) earliest = cand;
      };

      const plateHit = intersectSegmentOBB(prevPos, nextPos, plate.obb);
      if (plateHit) {
        consider({
          t: plateHit.t,
          kind: 'plate',
          point: plateHit.point,
          normal: plateHit.normal,
        });
      }

      if (!barrel.exploded) {
        const barrelHit = intersectSegmentCylinder(
          prevPos,
          nextPos,
          barrel.collider,
        );
        if (barrelHit) {
          consider({
            t: barrelHit.t,
            kind: 'barrel',
            point: barrelHit.point,
            normal: barrelHit.normal,
          });
        }
      }

      const crateHit = intersectSegmentAABB(prevPos, nextPos, {
        min: vec3Sub(crate.position, crate.halfExtents),
        max: vec3Add(crate.position, crate.halfExtents),
      });
      if (crateHit) {
        consider({
          t: crateHit.t,
          kind: 'crate',
          point: crateHit.point,
          normal: crateHit.normal,
        });
      }

      for (const obs of level.obstacles) {
        const hit = intersectSegmentAABB(prevPos, nextPos, obs.aabb);
        if (hit) {
          consider({
            t: hit.t,
            kind: 'obstacle',
            point: hit.point,
            normal: hit.normal,
            id: obs.id,
          });
        }
      }

      for (const tgt of targets) {
        if (tgt.destroyed) continue;
        const hit = intersectSegmentCylinder(prevPos, nextPos, {
          baseCenter: tgt.position,
          radius: tgt.radius,
          height: tgt.height,
        });
        if (hit) {
          consider({
            t: hit.t,
            kind: 'target',
            point: hit.point,
            normal: hit.normal,
            id: tgt.id,
          });
        }
      }

      if (nextPos.y <= 0 && prevPos.y > 0) {
        const tGround = prevPos.y / (prevPos.y - nextPos.y);
        consider({
          t: tGround,
          kind: 'ground',
          point: {
            x: prevPos.x + (nextPos.x - prevPos.x) * tGround,
            y: 0,
            z: prevPos.z + (nextPos.z - prevPos.z) * tGround,
          },
          normal: { x: 0, y: 1, z: 0 },
        });
      }

      if (earliest) {
        const hit = earliest as SolidHit;
        if (hit.kind === 'plate' && bullet.bounces < bullet.maxBounces) {
          bullet.bounces += 1;
          bullet.velocity = reflectVelocity(
            bullet.velocity,
            hit.normal,
            plate.restitution,
          );
          // Push slightly away from surface to prevent self-intersection next tick
          bullet.position = vec3Add(hit.point, vec3Scale(hit.normal, 0.04));
          events.push({
            type: 'ricochet',
            position: hit.point,
            normal: hit.normal,
            time: bullet.elapsed,
          });
        } else if (hit.kind === 'barrel') {
          barrel.exploded = true;
          bullet.active = false;
          bullet.position = hit.point;
          const barrelCenter: Vec3 = {
            x: barrel.collider.baseCenter.x,
            y: barrel.collider.baseCenter.y + barrel.collider.height * 0.5,
            z: barrel.collider.baseCenter.z,
          };
          events.push({
            type: 'barrel_explode',
            position: barrelCenter,
            time: bullet.elapsed,
          });
          for (const tgt of targets) {
            if (tgt.destroyed) continue;
            const tgtCenter: Vec3 = {
              x: tgt.position.x,
              y: tgt.position.y + tgt.height * 0.5,
              z: tgt.position.z,
            };
            if (vec3Distance(barrelCenter, tgtCenter) <= barrel.blastRadius) {
              tgt.destroyed = true;
              tgt.destroyedBy = 'explosion';
              events.push({
                type: 'target_hit',
                position: tgtCenter,
                targetId: tgt.id,
                time: bullet.elapsed,
              });
            }
          }
        } else if (hit.kind === 'target' && hit.id) {
          const tgt = targets.find((t) => t.id === hit.id);
          if (tgt) {
            tgt.destroyed = true;
            tgt.destroyedBy = 'bullet';
          }
          bullet.active = false;
          bullet.position = hit.point;
          events.push({
            type: 'target_hit',
            position: hit.point,
            targetId: hit.id,
            time: bullet.elapsed,
          });
        } else {
          bullet.active = false;
          bullet.position = hit.point;
          events.push({
            type: hit.kind === 'ground' ? 'ground_hit' : 'obstacle_hit',
            position: hit.point,
            normal: hit.normal,
            time: bullet.elapsed,
          });
        }
      }

      if (bullet.elapsed >= bullet.maxFlightTime) {
        bullet.active = false;
      }
    }

    // 2. Step falling crate if rope was cut
    if (crate.falling && !crate.landed) {
      crate.velocityY -= 20.0 * dt;
      crate.position.y += crate.velocityY * dt;
      const crateBottom = crate.position.y - crate.halfExtents.y;

      // Check crushing targets underneath
      for (const tgt of targets) {
        if (tgt.destroyed) continue;
        const horizDist = Math.hypot(
          crate.position.x - tgt.position.x,
          crate.position.z - tgt.position.z,
        );
        if (
          horizDist <= crate.halfExtents.x + tgt.radius * 0.6 &&
          crateBottom <= tgt.position.y + tgt.height
        ) {
          tgt.destroyed = true;
          tgt.destroyedBy = 'crate';
          events.push({
            type: 'crate_crush',
            position: { ...tgt.position },
            targetId: tgt.id,
            time: step * dt,
          });
        }
      }

      if (crateBottom <= crate.targetGroundY) {
        crate.position.y = crate.targetGroundY + crate.halfExtents.y;
        crate.velocityY = 0;
        crate.landed = true;
        crate.falling = false;
      }
    }

    if (!bullet.active && (!crate.falling || crate.landed)) {
      break;
    }
  }

  return {
    outcome: buildShotOutcome(
      targets,
      bullet.bounces,
      rope.cut,
      barrel.exploded,
    ),
    events,
    finalBulletPos: bullet.position,
  };
}
