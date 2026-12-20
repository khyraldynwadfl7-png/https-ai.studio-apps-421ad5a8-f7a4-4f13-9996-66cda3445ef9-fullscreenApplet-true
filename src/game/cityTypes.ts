import type { AABB, MovingPlatform, SolidBox, Vec3, WalkableRamp } from './types';

export type WeaponId = 'sniper' | 'c4';

export type CityDistrictId =
  | 'intersection'
  | 'sw_overlook'
  | 'se_market'
  | 'nw_apartments'
  | 'ne_depot'
  | 'highway'
  | 'north_quarter'
  | 'south_boulevard'
  | 'alley_west'
  | 'alley_east';

export const PLAYER_MAX_HP = 100;

export interface RagdollState {
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotZ: number;
  rotVx: number;
  rotVz: number;
  bounces: number;
  settled: boolean;
}

export interface CityBuilding {
  id: string;
  aabb: AABB;
  style: 'terracotta' | 'brutalist' | 'brick' | 'overlook';
  hasRooftopProps?: boolean;
  rooftopAccessible?: boolean;
  rooftopY?: number;
  hasPitchedRoof?: boolean;
  hasBalconies?: boolean;
  isEnterable?: boolean;
  isMultiStory?: boolean;
  midFloorY?: number;
  doorwayFace?: 'north' | 'south' | 'east' | 'west';
  isClocktower?: boolean;
}

export interface HighwayOverpass {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  deckY: number;
  thickness: number;
  pillarXPositions: number[];
}

export interface TownSquareFountain {
  position: Vec3;
  outerRadius: number;
}

export interface SandbagBarricade {
  id: string;
  position: Vec3;
  yaw: number;
  length: number;
  layers: number;
}

export interface CityRoadSegment {
  x: number;
  z: number;
  width: number;
  length: number;
  axis: 'x' | 'z';
}

export interface CityStreetlamp {
  id: string;
  position: Vec3;
  height: number;
  facingYaw: number;
}

export interface BurningBarrel {
  id: string;
  position: Vec3;
}

export type ExplosivePropKind = 'barrel' | 'car' | 'taxi' | 'truck' | 'police' | 'crate';

export interface ExplosiveProp {
  id: string;
  kind: ExplosivePropKind;
  position: Vec3;
  yaw: number;
  halfExtents: Vec3;
  hp: number;
  maxHp: number;
  blastRadius: number;
  destroyed: boolean;
  solidId?: string;
}

export interface ZombieEntity {
  id: string;
  district: CityDistrictId;
  position: Vec3;
  yaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  variant: 0 | 1 | 2;
  alive: boolean;
  shamblePhase: number;
  moveSpeed: number;
  steerAngle: number;
  attackTimer: number;
  attackCooldown: number;
  searchTimer: number;
  isRunning: boolean;
  deathTimer: number;
  state: 'roam' | 'chase_player' | 'chase_civilian' | 'attack';
  targetId: string | null;
  ragdoll?: RagdollState;
}

export interface CivilianEntity {
  id: string;
  name: string;
  district: CityDistrictId;
  position: Vec3;
  yaw: number;
  homePosition: Vec3;
  threatZombieIds: string[];
  rescued: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  panicking: boolean;
  shirtColor: number;
  wavePhase: number;
  gaitPhase: number;
  moveSpeed: number;
  steerAngle: number;
  deathTimer: number;
  rescueMessage: string;
  ragdoll?: RagdollState;
}

export interface C4Charge {
  id: string;
  position: Vec3;
  normal: Vec3;
  age: number;
  armed: boolean;
  attachedPropId?: string;
}

export interface PendingExplosion {
  position: Vec3;
  radius: number;
  delay: number;
  sourceKind: 'c4' | 'barrel' | 'vehicle';
}

export interface RocketProjectile {
  id: string;
  position: Vec3;
  velocity: Vec3;
  age: number;
  maxAge: number;
  active: boolean;
}

export interface RadioMessage {
  id: number;
  caller: string;
  text: string;
  timer: number;
  kind: 'rescue' | 'alert' | 'demo';
}

export interface MinimapBlip {
  x: number; // normalized radar coords [-1..1]
  y: number; // normalized radar coords [-1..1] (up = player forward)
  kind: 'zombie' | 'civilian' | 'explosive' | 'c4';
  rescued?: boolean;
}

export interface DamageEvent {
  amount: number;
  sourceDirX: number; // normalized horizontal direction FROM player TO attacker/blast
  sourceDirZ: number;
  kind: 'zombie' | 'explosion';
}

export interface CityWorldConfig {
  halfSize: number;
  roadWidth: number;
  sidewalkWidth: number;
  avenueCenters: number[];
  spawnPosition: Vec3;
  spawnYaw: number;
  spawnPitch: number;
  wind: Vec3;
  windAccelerationFactor: number;
  gravity: number;
  muzzleSpeed: number;
  buildings: CityBuilding[];
  overpasses: HighwayOverpass[];
  solids: SolidBox[];
  ramps: WalkableRamp[];
  platforms: MovingPlatform[];
  lamps: CityStreetlamp[];
  burningBarrels: BurningBarrel[];
  sandbags: SandbagBarricade[];
  fountain: TownSquareFountain;
  explosives: ExplosiveProp[];
  zombies: ZombieEntity[];
  civilians: CivilianEntity[];
}
