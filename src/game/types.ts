export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  min: Vec3;
  max: Vec3;
}

export interface OBB {
  center: Vec3;
  halfExtents: Vec3;
  /** Orthonormal basis axes of the OBB in world space */
  axisX: Vec3;
  axisY: Vec3;
  axisZ: Vec3;
}

export interface CylinderCollider {
  baseCenter: Vec3;
  radius: number;
  height: number;
}

export type TargetKind = 'mannequin' | 'robot';

export interface TargetEntity {
  id: string;
  label: string;
  kind: TargetKind;
  position: Vec3;
  radius: number;
  height: number;
  destroyed: boolean;
  destroyedBy?: 'crate' | 'explosion' | 'bullet';
}

export interface RopeEntity {
  id: string;
  top: Vec3;
  bottom: Vec3;
  radius: number;
  cut: boolean;
}

export interface CrateEntity {
  id: string;
  position: Vec3;
  halfExtents: Vec3;
  velocityY: number;
  falling: boolean;
  landed: boolean;
  targetGroundY: number;
}

export interface RicochetPlateEntity {
  id: string;
  obb: OBB;
  /** Primary reflective surface normal (world space, unit length) */
  faceNormal: Vec3;
  restitution: number;
}

export interface BarrelEntity {
  id: string;
  collider: CylinderCollider;
  blastRadius: number;
  exploded: boolean;
}

export interface ObstacleBox {
  id: string;
  aabb: AABB;
}

export interface BulletState {
  active: boolean;
  position: Vec3;
  velocity: Vec3;
  bounces: number;
  maxBounces: number;
  elapsed: number;
  maxFlightTime: number;
  trail: Vec3[];
}

export type ShotEventType =
  | 'fire'
  | 'rope_cut'
  | 'ricochet'
  | 'barrel_explode'
  | 'target_hit'
  | 'crate_crush'
  | 'obstacle_hit'
  | 'ground_hit';

export interface ShotEvent {
  type: ShotEventType;
  position: Vec3;
  normal?: Vec3;
  targetId?: string;
  time: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  sniperPosition: Vec3;
  defaultYaw: number;
  defaultPitch: number;
  wind: Vec3;
  windAccelerationFactor: number;
  gravity: number;
  muzzleSpeed: number;
  rope: RopeEntity;
  crate: CrateEntity;
  plate: RicochetPlateEntity;
  barrel: BarrelEntity;
  targets: TargetEntity[];
  obstacles: ObstacleBox[];
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface ShotOutcome {
  won: boolean;
  targetsDestroyed: number;
  targetsTotal: number;
  ricochets: number;
  ropeCut: boolean;
  barrelExploded: boolean;
  reason: string;
}

// --- Phase 1 PS2 Third-Person World & Player Types ---

export type SolidMaterialKind =
  | 'concrete'
  | 'brick'
  | 'wood'
  | 'metal'
  | 'crate'
  | 'tower';

export interface SolidBox {
  id: string;
  aabb: AABB;
  material: SolidMaterialKind;
  blocksCamera?: boolean;
}

export interface WalkableRamp {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Axis along which height changes */
  axis: 'x' | 'z';
  /** Height at min coordinate of axis */
  yStart: number;
  /** Height at max coordinate of axis */
  yEnd: number;
  material: SolidMaterialKind;
  isStairs?: boolean;
}

export interface MovingPlatform {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  currentY: number;
  thickness: number;
  speed: number;
  direction: 1 | -1;
  waitTimer: number;
}

export interface YardLamp {
  id: string;
  position: Vec3;
  height: number;
  color: number;
}

export interface YardWorldConfig {
  halfSize: number;
  spawnPosition: Vec3;
  spawnYaw: number;
  spawnPitch: number;
  solids: SolidBox[];
  ramps: WalkableRamp[];
  ropeLift: MovingPlatform;
  lamps: YardLamp[];
}

export type PlayerAnimState = 'idle' | 'walk' | 'run' | 'crouch' | 'jump';

export type QualityTier = 'high' | 'medium' | 'low';
