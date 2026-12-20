import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  aimAnglesToDirection,
  intersectSegmentAABB,
  intersectSegmentCylinder,
  stepBullet,
  vec3Add,
  vec3Scale,
} from './ballistics';
import { soundEngine } from './audio';
import {
  buildGadgetViewmodels,
  createC4ChargeMesh,
  createCityEnvironment,
  createCivilianModel,
  createExplosivePropModel,
  createZombieModel,
  groundModelFeetToZero,
  type BurningBarrelHandle,
  type CivilianMeshHandle,
  type ExplosiveMeshHandle,
  type GadgetViewmodelHandles,
  type ZombieMeshHandle,
} from './cityModels';
import { createCityTextures, type CityTextures } from './cityTextures';
import {
  PLAYER_MAX_HP,
  type C4Charge,
  type CityWorldConfig,
  type DamageEvent,
  type MinimapBlip,
  type PendingExplosion,
  type RadioMessage,
  type WeaponId,
} from './cityTypes';
import {
  BARREL_DESTROY_SCORE,
  CIVILIAN_RESCUE_SCORE,
  CRATE_DESTROY_SCORE,
  VEHICLE_DESTROY_SCORE,
  ZOMBIE_KILL_SCORE,
  computeExplosionPlayerDamage,
  computeMinimapBlips,
  createSandboxCity,
  resolveExplosionDamage,
  stepCivilianAI,
  stepRagdollPhysics,
  stepZombieAI,
} from './cityWorld';
import {
  HITMARKER_DURATION,
  HIT_SHAKE_DURATION,
  HIT_SHAKE_MAGNITUDE,
  applyVitalityDamage,
  createVitalityState,
  startStimShot,
  stepVitality,
  type PlayerVitalityState,
} from './playerVitality';
import {
  createBulletModel,
  type PS2SniperViewmodelHandles,
} from './models';
import { RealisticUpgrade, type RealisticFPSRig } from './realisticUpgrade';
import { createPs2BlitMaterial } from './ps2Shader';
import {
  computeAimSwayOffsets,
  createInitialScopeState,
  stepScopeStateMachine,
  type ScopeFireState,
  type ScopeViewMode,
} from './scopeState';
import { createProceduralTextures, type GameTextures } from './textures';
import {
  DEFAULT_TOWN_BOUNDS,
  TOWN_MAX_ACTIVE_ENEMIES,
  classifyTownNode,
  computeProceduralSoldierPose,
  computeYawToward,
  findNearestOpenSpot,
  pickFloorHitY,
  stepTownEnemyMovement,
  type TownBounds2D,
} from './townMap';
import type {
  BulletState,
  GamePhase,
  PlayerAnimState,
  QualityTier,
  ShotOutcome,
  SolidBox,
  Vec3,
} from './types';
import {
  loadCustomViewmodelGLB,
  type CustomViewmodelOptions,
} from './viewmodelLoader';
import {
  PLAYER_EYE_CROUCH,
  PLAYER_EYE_STAND,
  createInitialPlayerState,
  stepPlayerMovement,
  type CollisionWorld,
  type PlayerMovementState,
} from './worldCollision';

export interface HudTelemetry {
  phase: GamePhase;
  ammo: number;
  targetsDestroyed: number;
  targetsTotal: number;
  targetStates: Array<{
    id: string;
    label: string;
    kind: 'mannequin' | 'robot';
    destroyed: boolean;
  }>;
  scopeHeld: boolean;
  viewMode: ScopeViewMode;
  zoomRatio: number;
  breath: number;
  windSpeed: number;
  windDirX: number;
  bulletCamActive: boolean;
  bulletBounced: boolean;
  eventBanner: string | null;
  yaw: number;
  pitch: number;
  crouched: boolean;
  grounded: boolean;
  animState: PlayerAnimState;
  qualityTier: QualityTier;
  internalHeight: number;
  cameraClipped: boolean;
  ps2EffectEnabled: boolean;
  // Open-World Sandbox City Telemetry
  score: number;
  zombiesAlive: number;
  zombiesTotal: number;
  civiliansRescued: number;
  civiliansTotal: number;
  vehiclesDestroyed: number;
  vehiclesTotal: number;
  activeWeapon: WeaponId;
  c4Planted: number;
  minimapBlips: MinimapBlip[];
  radioMessage: RadioMessage | null;
  playerPos: Vec3;
  hitmarker: 'none' | 'hit' | 'headshot';
  // Real Player Health, Auto-Regen, Stim Shot & Damage Feedback Telemetry
  hp: number;
  maxHp: number;
  ghostHp: number;
  damageDirAngle: number;
  damageDirActive: number;
  lowHp: boolean;
  isRegenerating: boolean;
  isHealing: boolean;
  stimProgress: number;
  canStim: boolean;
  flashlightOn: boolean;
}

export interface EngineCallbacks {
  onTelemetry: (t: HudTelemetry) => void;
  onShotComplete: (outcome: ShotOutcome) => void;
}

interface Particle {
  active: boolean;
  age: number;
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  color: THREE.Color;
  gravityScale: number;
}

interface Splinter {
  active: boolean;
  age: number;
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: number;
  color: THREE.Color;
}

interface Shockwave {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
  active: boolean;
}

const MAX_PARTICLES = 240;
const MAX_SPLINTERS = 120;
const MAX_SHOCKWAVES = 6;
const MAX_C4_CHARGES = 6;
const MAX_DUST_MOTES = 180;
const MAX_EMBERS = 96;
const MAX_RAIN_DROPS = 320;
const MAX_ASPECT = 20 / 9;

const QUALITY_HEIGHTS: Record<QualityTier, number> = {
  high: 480,
  medium: 400,
  low: 360,
};

const BASE_FOV = 56;
const SCOPE_FOV = 18;
const MINIMAP_RANGE = 52;
const FLASHLIGHT_SWAY_SMOOTH = 8.0;

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scaleVec = new THREE.Vector3();
const _zForward = new THREE.Vector3(0, 0, 1);
const _negZ = new THREE.Vector3(0, 0, -1);
const _camRight = new THREE.Vector3(1, 0, 0);
const _camUp = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class SniperGameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private viewmodelScene: THREE.Scene;
  private viewmodelCamera: THREE.PerspectiveCamera;
  private viewmodel: RealisticFPSRig | PS2SniperViewmodelHandles;
  private gadgets: GadgetViewmodelHandles;
  private postScene: THREE.Scene;
  private postCamera: THREE.OrthographicCamera;
  private postMaterial: THREE.ShaderMaterial;
  private renderTarget: THREE.WebGLRenderTarget;
  private textures: GameTextures;
  private cityTextures: CityTextures;

  private city: CityWorldConfig;
  private collisionWorld: CollisionWorld;
  private townEdgeMesh: THREE.Group | null = null;
  private townFloorMeshes: THREE.Mesh[] = [];
  private townSolids: SolidBox[] = [];
  private townBaseFloorY = 0;
  private townBounds: TownBounds2D = { ...DEFAULT_TOWN_BOUNDS };
  private townRaycaster = new THREE.Raycaster();
  private townNormalMatrix = new THREE.Matrix3();
  private townTempNormal = new THREE.Vector3();
  private phase: GamePhase = 'title';

  // Quality fallback state (480p -> 400p -> 360p)
  private qualityTier: QualityTier;
  private internalWidth = 640;
  private internalHeight = 360;
  private fpsAccumTime = 0;
  private fpsFrameCount = 0;
  private lowFpsStreak = 0;

  // Player & input state
  private player: PlayerMovementState;
  private moveInputX = 0;
  private moveInputForward = 0;
  private crouchDesired = false;
  private pendingJumpPress = false;
  private pendingFirePress = false;
  private scopeInputHeld = false;
  private wasGrounded = true;
  private landSquash = 0;
  private lastStepSign = 1;
  private animState: PlayerAnimState = 'idle';

  // Camera & Scope/Weapon state (1P Exclusive)
  private ps2EffectEnabled = true;
  private activeWeapon: WeaponId = 'sniper';
  private yaw = 0;
  private pitch = 0;
  private scopeState: ScopeFireState;
  private currentFov = BASE_FOV;
  private sprintBlend = 0;

  // Viewmodel sway, recoil, muzzle flash, bolt-cycle & shell ejection state
  private aimLagX = 0;
  private aimLagY = 0;
  private recoilAmount = 0;
  private boltCycleProgress = -1;
  private shellEjectedThisCycle = false;
  private muzzleFlashTimer = 0;
  private fireCooldown = 0;

  // Sandbox gameplay state
  private score = 0;
  private bullet: BulletState;
  private bulletMesh: THREE.Group;
  private c4Charges: C4Charge[] = [];
  private c4Meshes = new Map<string, { group: THREE.Group; led: THREE.Mesh }>();
  private c4Counter = 0;
  private pendingExplosions: PendingExplosion[] = [];
  private radioMessage: RadioMessage | null = null;
  private radioCounter = 0;
  private lastRadioAlertTime = new Map<string, number>();
  private eventBanner: string | null = null;
  private eventBannerTimer = 0;
  private zombieGroanTimer = 2.8;

  // Player Health, Auto-Regen, Stim Shot, Hitmarker Shake, Vignette & Directional Flinch
  private vitality: PlayerVitalityState = createVitalityState(PLAYER_MAX_HP);
  private simTime = 0;
  private ghostHp = PLAYER_MAX_HP;
  private damageDirAngle = 0;
  private damageDirActive = 0;
  private flinchPitch = 0;
  private flinchRoll = 0;
  private lowHpPulse = 0;
  private isRegenerating = false;
  private stimProgress = 0;
  private stimBoostProgress = 0;
  private stimFovOffset = 0;
  private stimGlow = 0;
  private trauma = 0;
  private flashAmount = 0;
  private blastBlur = 0;
  private damageSplatter = 0;
  private hitmarkerTimer = 0;
  private hitmarkerKind: 'none' | 'hit' | 'headshot' = 'none';
  private hitShakeTimer = 0;
  private strafeRoll = 0;
  private wreckSmokeTimer = 0;
  private muzzleLight!: THREE.PointLight;
  private explosionLight!: THREE.PointLight;
  private explosionLightTimer = 0;
  private flashlightOn = false;
  private flashlightSpot!: THREE.SpotLight;
  private flashlightTarget!: THREE.Object3D;
  private flashlightCone!: THREE.Mesh;
  private flashlightConeMat!: THREE.MeshBasicMaterial;
  private flashlightConeTex!: THREE.CanvasTexture;
  private flashlightQuat = new THREE.Quaternion();
  private flashlightInitialized = false;
  private tracerMesh!: THREE.Mesh;
  private tracerFadeTimer = 0;
  private tracerOrigin = new THREE.Vector3();
  private bulletCamActive = false;
  private bulletCamPhase: 'chase' | 'impact' = 'chase';
  private bulletCamTimer = 0;
  private bulletCamImpactPos = new THREE.Vector3();
  private bulletCamShotDir = new THREE.Vector3(0, 0, -1);
  private slowMoGrade = 0;
  private shotStartPos: Vec3 = { x: 0, y: 0, z: 0 };

  // City scene handles
  private cityRootGroup: THREE.Group | null = null;
  private lampGlows: THREE.Sprite[] = [];
  private burningBarrels: BurningBarrelHandle[] = [];
  private flickerSigns: THREE.Mesh[] = [];
  private godRays: THREE.Mesh[] = [];
  private zombieMeshes = new Map<string, ZombieMeshHandle>();
  private civilianMeshes = new Map<string, CivilianMeshHandle>();
  private explosiveMeshes = new Map<string, ExplosiveMeshHandle>();
  private shockwaves: Shockwave[] = [];
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  // Atmospheric dust motes, rising fire embers & rain streak system
  private particleTex!: THREE.CanvasTexture;
  private dustPoints!: THREE.Points;
  private dustBasePos = new Float32Array(MAX_DUST_MOTES * 3);
  private dustPhases = new Float32Array(MAX_DUST_MOTES);
  private emberPoints!: THREE.Points;
  private emberOriginPos = new Float32Array(MAX_EMBERS * 3);
  private emberPhases = new Float32Array(MAX_EMBERS);
  private emberSpeeds = new Float32Array(MAX_EMBERS);
  private rainLines!: THREE.LineSegments;
  private rainDrops = new Float32Array(MAX_RAIN_DROPS * 3);
  private rainSpeeds = new Float32Array(MAX_RAIN_DROPS);

  // Pooled particles + elongated wood/debris splinters
  private particles: Particle[] = [];
  private particleMesh!: THREE.InstancedMesh;
  private splinters: Splinter[] = [];
  private splinterMesh!: THREE.InstancedMesh;

  // Loop & lifecycle
  private frameId = 0;
  private lastTime = 0;
  private telemetryTimer = 0;
  private titleTime = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private onContextLost: (e: Event) => void;
  private onContextRestored: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.qualityTier = this.isSoftwareGl ? 'low' : 'high';
    this.internalHeight = QUALITY_HEIGHTS[this.qualityTier];

    this.city = createSandboxCity();
    this.collisionWorld = {
      halfSize: this.city.halfSize,
      solids: this.city.solids,
      ramps: this.city.ramps,
      platforms: [],
    };
    this.player = createInitialPlayerState(
      this.city.spawnPosition,
      this.city.spawnYaw,
    );
    this.yaw = this.city.spawnYaw;
    this.pitch = this.city.spawnPitch;
    this.scopeState = createInitialScopeState(999);
    this.bullet = this.createEmptyBullet();

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5),
    );
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = 'w-full h-full block';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    this.container.appendChild(this.renderer.domElement);

    this.onContextLost = (e: Event) => e.preventDefault();
    this.onContextRestored = () => this.handleResize();
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    const rect = this.container.getBoundingClientRect();
    const aspect = this.computeCappedAspect(rect.width || 1280, rect.height || 720);
    this.internalWidth = Math.max(360, Math.round(this.internalHeight * aspect));

    this.renderTarget = new THREE.WebGLRenderTarget(
      this.internalWidth,
      this.internalHeight,
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        generateMipmaps: false,
        depthBuffer: true,
      },
    );

    // Scene & Realistic ACES PBR Renderer + PMREM + Exponential Night Fog + Key/Fill Lights
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, aspect, 0.14, 980);
    this.envRenderTarget = RealisticUpgrade.setupRealisticRenderer(
      this.scene,
      this.renderer,
      this.camera,
      this.isSoftwareGl,
    );

    // Dedicated depth-cleared viewmodel pass (shares RealisticUpgrade PMREM environment for rifle metal & scope glass)
    this.viewmodelScene = new THREE.Scene();
    this.viewmodelScene.environment = this.scene.environment;
    this.viewmodelScene.environmentIntensity = 0.85;
    this.viewmodelCamera = new THREE.PerspectiveCamera(BASE_FOV, aspect, 0.04, 4.0);
    const vmHemi = new THREE.HemisphereLight(0xffe6d0, 0x6b5248, 1.25);
    const vmKey = new THREE.DirectionalLight(0xffe2be, 1.65);
    vmKey.position.set(1.8, 2.8, 3.0);
    const vmRim = new THREE.DirectionalLight(0xffb878, 1.85);
    vmRim.position.set(-2.4, 1.5, -2.2);
    const vmCoolFill = new THREE.DirectionalLight(0x90c4f0, 0.95);
    vmCoolFill.position.set(2.2, 0.8, -0.8);
    this.viewmodelScene.add(vmHemi, vmKey, vmRim, vmCoolFill, this.viewmodelCamera);

    this.viewmodel = RealisticUpgrade.createRealisticFPSRig(this.viewmodelCamera);
    this.viewmodel.rig.visible = false;
    this.gadgets = buildGadgetViewmodels(this.viewmodelCamera);

    if (typeof window !== 'undefined') {
      const vmUrl = new URLSearchParams(window.location.search).get('viewmodel');
      if (vmUrl) {
        this.loadCustomViewmodel(vmUrl).catch(() => {});
      }
    }

    this.setupLighting();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.cityTextures = createCityTextures(maxAniso);

    this.buildPlayerAndEffects();
    this.buildCitySceneObjects();

    this.bulletMesh = createBulletModel();
    this.bulletMesh.visible = false;
    this.scene.add(this.bulletMesh);

    const tracerGeo = new THREE.CylinderGeometry(0.022, 0.048, 1.0, 6);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffe29a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.tracerMesh = new THREE.Mesh(tracerGeo, tracerMat);
    this.tracerMesh.visible = false;
    this.scene.add(this.tracerMesh);

    this.initParticlePools();
    this.initAtmosphericParticles();

    // Unchanged PS2 CRT / 4x4 Bayer dithering / scanline / vignette shader
    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMaterial = createPs2BlitMaterial(this.renderTarget.texture);
    this.postMaterial.uniforms.uAspect.value = aspect;
    this.postMaterial.uniforms.resolution.value.set(
      this.internalWidth,
      this.internalHeight,
    );
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMaterial));

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastTime = performance.now();
    this.pushTelemetry();
    this.tick();
  }

  private computeCappedAspect(w: number, h: number): number {
    const raw = w / Math.max(1, h);
    return Math.min(Math.max(raw, 1.0), MAX_ASPECT);
  }

  private setupLighting(): void {
    // Base night HemisphereLight, warm moon DirectionalLight & cool fill are configured
    // once by RealisticUpgrade.setupRealisticRenderer(). Only dynamic gameplay lights live here.

    // Dynamic muzzle & explosion flash point lights
    this.muzzleLight = new THREE.PointLight(0xffb85c, 0, 18, 1.8);
    this.explosionLight = new THREE.PointLight(0xff8c33, 0, 34, 1.4);
    this.scene.add(this.muzzleLight, this.explosionLight);

    // Tactical weapon-rail flashlight (SpotLight + subtle additive volumetric beam cone)
    this.flashlightSpot = new THREE.SpotLight(0xf2f7ff, 18, 66, Math.PI / 6.8, 0.6, 0.62);
    this.flashlightSpot.castShadow = false;
    this.flashlightSpot.visible = false;
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightSpot.target = this.flashlightTarget;

    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 4;
    beamCanvas.height = 64;
    const bctx = beamCanvas.getContext('2d');
    if (bctx) {
      const grad = bctx.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
      grad.addColorStop(0.14, 'rgba(215, 236, 255, 0.55)');
      grad.addColorStop(0.38, 'rgba(188, 218, 255, 0.28)');
      grad.addColorStop(0.76, 'rgba(160, 200, 255, 0.08)');
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, 4, 64);
    }
    this.flashlightConeTex = new THREE.CanvasTexture(beamCanvas);
    this.flashlightConeTex.colorSpace = THREE.SRGBColorSpace;

    const coneHeight = 20;
    const coneGeo = new THREE.ConeGeometry(2.6, coneHeight, 24, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    coneGeo.translate(0, 0, -coneHeight / 2);
    this.flashlightConeMat = new THREE.MeshBasicMaterial({
      map: this.flashlightConeTex,
      color: 0xdff0ff,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      fog: false,
    });
    this.flashlightCone = new THREE.Mesh(coneGeo, this.flashlightConeMat);
    this.flashlightCone.visible = false;
    this.flashlightCone.frustumCulled = false;

    this.scene.add(this.flashlightSpot, this.flashlightTarget, this.flashlightCone);
  }

  private buildPlayerAndEffects(): void {
    // Pooled expanding fireball shockwave spheres
    const swGeo = new THREE.SphereGeometry(1, 12, 10);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffa833,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(swGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({ mesh, age: 0, maxAge: 0.45, maxScale: 6.5, active: false });
    }
  }

  public getTownFloorY(x: number, z: number): number {
    if (!this.townEdgeMesh) return 0;
    this.townRaycaster.ray.origin.set(x, 40, z);
    this.townRaycaster.ray.direction.set(0, -1, 0);
    const targets =
      this.townFloorMeshes.length > 0 ? this.townFloorMeshes : [this.townEdgeMesh];
    const hits = this.townRaycaster.intersectObjects(targets, this.townFloorMeshes.length === 0);
    if (hits.length > 0) {
      const candidates: Array<{ y: number; normalY: number }> = [];
      for (const hit of hits) {
        let normalY = 1.0;
        if (hit.face) {
          this.townNormalMatrix.getNormalMatrix(hit.object.matrixWorld);
          this.townTempNormal.copy(hit.face.normal).applyMatrix3(this.townNormalMatrix).normalize();
          normalY = this.townTempNormal.y;
        }
        candidates.push({ y: hit.point.y, normalY });
      }
      const picked = pickFloorHitY(candidates, this.townBaseFloorY + 1.15, 0.65);
      if (picked !== null) return picked;
    }
    return this.townBaseFloorY;
  }

  private placeActorsOnTownMap(townSolids: SolidBox[]): void {
    const bounds = this.townBounds;
    const baseFloor = this.townBaseFloorY;

    // 1. Place player on the guaranteed open north taxiway corridor (raw z ≈ 2.5, centered z ≈ -13.5)
    //    facing west down the 60m open tarmac with buildings on the left, open sunset sky ahead,
    //    and zero fences, blast walls, or hangar arches blocking the camera.
    const playerSpot = findNearestOpenSpot(14.0, -13.5, 0.55, baseFloor, townSolids, bounds);
    this.player.position.x = playerSpot.x;
    this.player.position.z = playerSpot.z;
    this.player.position.y = this.getTownFloorY(playerSpot.x, playerSpot.z);
    this.player.velocity.x = 0;
    this.player.velocity.y = 0;
    this.player.velocity.z = 0;
    this.player.grounded = true;
    this.yaw = computeYawToward(playerSpot.x, playerSpot.z, -16.0, -13.5);
    this.pitch = -0.02;

    // 2. Curated open-lane positions for civilians (keeping Maya clearly visible in open view)
    const civAnchors: Record<string, { x: number; z: number }> = {
      'civ-1': { x: 2.0, z: -10.5 },
      'civ-2': { x: 18.0, z: -1.5 }, // MAYA (hostage/alert lane)
      'civ-3': { x: -20.0, z: -11.5 },
      'civ-4': { x: -10.0, z: -12.0 },
      'civ-5': { x: 8.5, z: 6.5 },
      'civ-6': { x: 25.5, z: 6.5 },
      'civ-7': { x: 15.0, z: 10.5 },
    };
    for (const c of this.city.civilians) {
      const pref = civAnchors[c.id] ?? { x: c.position.x, z: c.position.z };
      const spot = findNearestOpenSpot(pref.x, pref.z, 0.48, 0, townSolids, bounds);
      c.position.x = spot.x;
      c.position.z = spot.z;
      c.position.y = this.getTownFloorY(spot.x, spot.z);
      c.homePosition = { ...c.position };
      const ch = this.civilianMeshes.get(c.id);
      if (ch) {
        groundModelFeetToZero(ch.bodyPivot);
        ch.group.position.set(c.position.x, c.position.y, c.position.z);
      }
    }

    const maya = this.city.civilians.find((c) => c.id === 'civ-2');

    // 3. Space explosive props cleanly along outer lanes, never blocking spawn or Maya
    const placedProps: Array<{ x: number; z: number; r: number }> = [];
    const propSolids = [...townSolids];
    for (const prop of this.city.explosives) {
      const isVehicle =
        prop.kind === 'car' ||
        prop.kind === 'taxi' ||
        prop.kind === 'police' ||
        prop.kind === 'truck';
      const propRadius =
        prop.kind === 'truck' ? 2.8 : isVehicle ? 2.2 : 0.85;
      const edgeInset = propRadius + 1.0;

      // Try deterministic spread candidates inside bounds avoiding spawn (8.5m), Maya (4.5m), and other props
      let chosen: { x: number; z: number } | null = null;
      const candidates: Array<{ x: number; z: number }> = [
        {
          x: THREE.MathUtils.clamp(prop.position.x, bounds.minX + edgeInset, bounds.maxX - edgeInset),
          z: THREE.MathUtils.clamp(prop.position.z, bounds.minZ + edgeInset, bounds.maxZ - edgeInset),
        },
      ];
      for (let attempt = 0; attempt < 28; attempt++) {
        const hashA = ((attempt * 19 + prop.id.length * 7) % 37) / 37;
        const hashB = ((attempt * 29 + prop.position.x * 3 + 100) % 31) / 31;
        candidates.push({
          x: bounds.minX + edgeInset + hashA * Math.max(2, bounds.maxX - bounds.minX - edgeInset * 2),
          z: bounds.minZ + edgeInset + hashB * Math.max(2, bounds.maxZ - bounds.minZ - edgeInset * 2),
        });
      }

      for (const cand of candidates) {
        const spot = findNearestOpenSpot(cand.x, cand.z, propRadius, 0, propSolids, bounds);
        if (
          spot.x < bounds.minX + edgeInset * 0.7 ||
          spot.x > bounds.maxX - edgeInset * 0.7 ||
          spot.z < bounds.minZ + edgeInset * 0.7 ||
          spot.z > bounds.maxZ - edgeInset * 0.7
        ) {
          continue;
        }
        const distPlayer = Math.hypot(spot.x - playerSpot.x, spot.z - playerSpot.z);
        if (distPlayer < (isVehicle ? 10.5 : 6.5)) continue;
        if (maya && Math.hypot(spot.x - maya.position.x, spot.z - maya.position.z) < 4.5) continue;
        const overlapsPlaced = placedProps.some(
          (p) => Math.hypot(spot.x - p.x, spot.z - p.z) < p.r + propRadius + 0.9,
        );
        if (overlapsPlaced) continue;
        chosen = spot;
        break;
      }

      const eh = this.explosiveMeshes.get(prop.id);
      if (chosen) {
        prop.position.x = chosen.x;
        prop.position.z = chosen.z;
        prop.position.y = this.getTownFloorY(chosen.x, chosen.z);
        placedProps.push({ x: chosen.x, z: chosen.z, r: propRadius });
        propSolids.push({
          id: `placed-prop-${prop.id}`,
          aabb: {
            min: { x: chosen.x - propRadius, y: prop.position.y, z: chosen.z - propRadius },
            max: { x: chosen.x + propRadius, y: prop.position.y + 1.8, z: chosen.z + propRadius },
          },
          material: 'metal',
          blocksCamera: true,
        });
        if (eh) {
          eh.group.visible = true;
          eh.group.position.set(prop.position.x, prop.position.y, prop.position.z);
        }
      } else {
        // Keep HUD prop count starting at 0/18 while hiding oversized props that would crowd the 72x33m lanes
        prop.position.x = 0;
        prop.position.y = -80;
        prop.position.z = 0;
        if (eh) eh.group.visible = false;
      }
    }

    // 4. Reduce total active enemies from 38 down to 12 max, remove duplicate meshes,
    //    and spread them cleanly across the 72x33m map bounds with feet flush on floorY.
    const keptZombies = this.city.zombies.slice(0, TOWN_MAX_ACTIVE_ENEMIES);
    const keptIds = new Set(keptZombies.map((z) => z.id));
    for (const z of this.city.zombies) {
      if (keptIds.has(z.id)) continue;
      const zh = this.zombieMeshes.get(z.id);
      if (zh) {
        if (this.cityRootGroup) this.cityRootGroup.remove(zh.group);
        this.zombieMeshes.delete(z.id);
      }
    }
    this.city.zombies = keptZombies;

    // Prune civilian threat lists to the reduced 12 active enemy IDs and ensure every
    // civilian starts unrescued (0/7, 0 PTS) with live threat links instead of auto-rescuing on frame 1.
    this.city.civilians.forEach((c, cIdx) => {
      c.rescued = false;
      c.alive = true;
      c.hp = 100;
      c.threatZombieIds = c.threatZombieIds.filter((id) => keptIds.has(id));
      if (c.threatZombieIds.length === 0 && keptZombies.length > 0) {
        const z1 = keptZombies[cIdx % keptZombies.length];
        const z2 = keptZombies[(cIdx + 1) % keptZombies.length];
        c.threatZombieIds = z1.id === z2.id ? [z1.id] : [z1.id, z2.id];
      }
    });

    const spreadAnchors: Array<{ x: number; z: number }> = [
      { x: 2.0, z: -13.5 },
      { x: -6.0, z: -13.0 },
      { x: -14.5, z: -14.0 },
      { x: -23.0, z: -13.0 },
      { x: 24.5, z: -13.5 },
      { x: 18.0, z: -3.5 },
      { x: 13.0, z: 4.0 },
      { x: 22.0, z: 8.5 },
      { x: -18.0, z: -11.0 },
      { x: -26.0, z: -6.0 },
      { x: 4.0, z: 11.0 },
      { x: 19.0, z: 12.0 },
    ];
    const placedEnemies: Array<{ x: number; z: number }> = [];
    this.city.zombies.forEach((z, idx) => {
      const anchor = spreadAnchors[idx % spreadAnchors.length];
      let spot = findNearestOpenSpot(anchor.x, anchor.z, 0.55, baseFloor, townSolids, bounds);
      // Avoid spawning enemies right on top of the player or overlapping each other
      if (
        Math.hypot(spot.x - playerSpot.x, spot.z - playerSpot.z) < 6.0 ||
        placedEnemies.some((p) => Math.hypot(spot.x - p.x, spot.z - p.z) < 3.5)
      ) {
        const angle = (idx / Math.max(1, this.city.zombies.length)) * Math.PI * 2;
        spot = findNearestOpenSpot(
          playerSpot.x + Math.cos(angle) * 14,
          playerSpot.z + Math.sin(angle) * 9,
          0.55,
          baseFloor,
          townSolids,
          bounds,
        );
      }
      placedEnemies.push(spot);
      z.position.x = spot.x;
      z.position.z = spot.z;
      z.position.y = this.getTownFloorY(spot.x, spot.z);
      z.yaw = computeYawToward(z.position.x, z.position.z, playerSpot.x, playerSpot.z);
      z.targetId = null;
      z.moveSpeed = 0;
      z.isRunning = true;
      const zh = this.zombieMeshes.get(z.id);
      if (zh) {
        if (zh.wrapper) groundModelFeetToZero(zh.wrapper);
        groundModelFeetToZero(zh.realisticZombie);
        zh.group.position.set(z.position.x, z.position.y, z.position.z);
        zh.group.rotation.y = z.yaw;
      }
    });
  }

  private buildCitySceneObjects(): void {
    if (this.cityRootGroup) {
      this.scene.remove(this.cityRootGroup);
      this.cityRootGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        }
      });
    }
    this.zombieMeshes.clear();
    this.civilianMeshes.clear();
    this.explosiveMeshes.clear();
    this.c4Meshes.clear();
    this.townFloorMeshes = [];
    this.townEdgeMesh = null;
    this.townBaseFloorY = 0;
    this.townBounds = { ...DEFAULT_TOWN_BOUNDS };

    const root = new THREE.Group();

    // 1. Load town_edge.glb as the ONLY playable Battle Royale map floor
    const loader = new GLTFLoader();
    loader.load(
      '/town_edge.glb',
      (gltf) => {
        const townScene = gltf.scene;
        townScene.updateMatrixWorld(true);
        const fullBox = new THREE.Box3().setFromObject(townScene);
        const center = new THREE.Vector3();
        fullBox.getCenter(center);
        // Center horizontally AND shift vertically so box.min.y sits flush at y = 0
        townScene.position.sub(new THREE.Vector3(center.x, fullBox.min.y, center.z));
        townScene.updateMatrixWorld(true);

        // Identify the GLB scene root holding all top-level map modules
        const moduleContainer =
          townScene.children.length === 1 && townScene.children[0].children.length > 10
            ? townScene.children[0]
            : townScene;

        // First pass: record real ground slab top height after shifting box.min.y to 0
        const slabBox = new THREE.Box3();
        const floorBounds = new THREE.Box3();
        const outdoorSlabTops: number[] = [];
        for (const node of moduleContainer.children) {
          const kind = classifyTownNode(node.name || '');
          if (kind !== 'floor') continue;
          slabBox.setFromObject(node);
          if (!slabBox.isEmpty()) {
            outdoorSlabTops.push(slabBox.max.y);
          }
        }
        if (outdoorSlabTops.length > 0) {
          outdoorSlabTops.sort((a, b) => a - b);
          this.townBaseFloorY = outdoorSlabTops[Math.floor(outdoorSlabTops.length * 0.25)];
        } else {
          this.townBaseFloorY = 0;
        }

        // Second pass: collect walkable floor meshes & real solid obstacle AABBs
        const townSolids: SolidBox[] = [];
        const nodeBox = new THREE.Box3();
        const pushFloorMeshes = (obj: THREE.Object3D) => {
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              this.townFloorMeshes.push(child as THREE.Mesh);
            }
          });
        };

        moduleContainer.children.forEach((node, idx) => {
          const kind = classifyTownNode(node.name || '');
          nodeBox.setFromObject(node);
          if (nodeBox.isEmpty()) return;

          if (kind === 'floor') {
            floorBounds.union(nodeBox);
            pushFloorMeshes(node);
            return;
          }
          if (kind === 'ground_floor_candidate') {
            if (nodeBox.max.y <= 0.65 && nodeBox.min.y >= -1.0) {
              floorBounds.union(nodeBox);
              pushFloorMeshes(node);
            }
            return;
          }
          if (kind === 'solid') {
            const height = nodeBox.max.y - nodeBox.min.y;
            const sizeX = nodeBox.max.x - nodeBox.min.x;
            const sizeZ = nodeBox.max.z - nodeBox.min.z;
            // Skip flat floor scraps, overhead beams/signs above head, or giant multi-block bounds
            if (height < 0.35 || nodeBox.min.y > 2.0) return;
            if (sizeX > 20 && sizeZ > 20) return;
            townSolids.push({
              id: `town-${idx}-${node.name || 'solid'}`,
              aabb: {
                min: { x: nodeBox.min.x, y: nodeBox.min.y, z: nodeBox.min.z },
                max: { x: nodeBox.max.x, y: nodeBox.max.y, z: nodeBox.max.z },
              },
              material: 'concrete',
              blocksCamera: true,
            });
          }
        });

        townScene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.receiveShadow = true;
            obj.castShadow = false;
            const mat = (obj as THREE.Mesh).material;
            if (mat && !Array.isArray(mat) && 'map' in mat && mat.map) {
              const mapTex = mat.map as THREE.Texture;
              mapTex.magFilter = THREE.NearestFilter;
              mapTex.needsUpdate = true;
            }
          }
        });

        if (!floorBounds.isEmpty()) {
          this.townBounds = {
            minX: Math.max(DEFAULT_TOWN_BOUNDS.minX, floorBounds.min.x),
            maxX: Math.min(DEFAULT_TOWN_BOUNDS.maxX, floorBounds.max.x),
            minZ: Math.max(DEFAULT_TOWN_BOUNDS.minZ, floorBounds.min.z),
            maxZ: Math.min(DEFAULT_TOWN_BOUNDS.maxZ, floorBounds.max.z),
          };
        }

        this.townEdgeMesh = townScene;
        root.add(townScene);

        // Swap collision world to real town_edge.glb solids + 72x33m rectangular bounds + raycast floor
        this.townSolids = townSolids;
        this.city.solids = townSolids;
        this.city.ramps = [];
        this.collisionWorld = {
          halfSize: 36,
          solids: townSolids,
          ramps: [],
          platforms: [],
          bounds: this.townBounds,
          getFloorY: (x, z) => this.getTownFloorY(x, z),
        };

        // Ground player, explosives, civilians (incl. Maya), and all zombies/soldiers on real floorY
        this.placeActorsOnTownMap(townSolids);
      },
      undefined,
      () => {
        const env = createCityEnvironment(this.textures, this.cityTextures, this.city);
        root.add(env.group);
      }
    );

    // 2. Keep ONLY the night/sunset sky dome from createCityEnvironment.
    //    Hide the old city ground, buildings, god-rays, and floating sunGlow sprite completely
    //    so there is ONLY ONE playable floor (town_edge.glb) and zero floating sphere artifacts.
    const env = createCityEnvironment(this.textures, this.cityTextures, this.city);
    for (const child of [...env.group.children]) {
      const mesh = child as THREE.Mesh;
      const isSkySphere = mesh.isMesh && mesh.geometry instanceof THREE.SphereGeometry;
      if (isSkySphere) {
        mesh.scale.setScalar(1.45);
        mesh.frustumCulled = false;
        env.group.remove(child);
        root.add(child);
      }
    }
    env.group.visible = false;
    env.group.position.set(0, -160, -420);

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = 0.0055;
    }

    this.lampGlows = [];
    this.burningBarrels = [];
    this.flickerSigns = [];
    this.godRays = [];

    const bounds = this.townBounds;
    for (const prop of this.city.explosives) {
      prop.position.x = THREE.MathUtils.clamp(prop.position.x, bounds.minX + 1.5, bounds.maxX - 1.5);
      prop.position.z = THREE.MathUtils.clamp(prop.position.z, bounds.minZ + 1.5, bounds.maxZ - 1.5);
      prop.position.y = this.townEdgeMesh ? this.getTownFloorY(prop.position.x, prop.position.z) : 0;
      const h = createExplosivePropModel(this.textures, this.cityTextures, prop);
      root.add(h.group);
      this.explosiveMeshes.set(prop.id, h);
    }

    for (const z of this.city.zombies) {
      z.position.x = THREE.MathUtils.clamp(z.position.x, bounds.minX + 1.5, bounds.maxX - 1.5);
      z.position.z = THREE.MathUtils.clamp(z.position.z, bounds.minZ + 1.5, bounds.maxZ - 1.5);
      z.position.y = this.townEdgeMesh ? this.getTownFloorY(z.position.x, z.position.z) : 0;
      const h = createZombieModel(this.textures, this.cityTextures, z);
      root.add(h.group);
      this.zombieMeshes.set(z.id, h);
    }

    for (const c of this.city.civilians) {
      c.position.x = THREE.MathUtils.clamp(c.position.x, bounds.minX + 1.5, bounds.maxX - 1.5);
      c.position.z = THREE.MathUtils.clamp(c.position.z, bounds.minZ + 1.5, bounds.maxZ - 1.5);
      c.position.y = this.townEdgeMesh ? this.getTownFloorY(c.position.x, c.position.z) : 0;
      const h = createCivilianModel(this.textures, this.cityTextures, c);
      root.add(h.group);
      this.civilianMeshes.set(c.id, h);
    }

    this.cityRootGroup = root;
    this.scene.add(root);
  }

  private initParticlePools(): void {
    const pGeo = new THREE.IcosahedronGeometry(0.19, 1);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        age: 0,
        life: 1,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: 1,
        color: new THREE.Color(0xffffff),
        gravityScale: 1,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    const sGeo = new THREE.BoxGeometry(0.08, 0.05, 0.42);
    const sMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.splinterMesh = new THREE.InstancedMesh(sGeo, sMat, MAX_SPLINTERS);
    this.splinterMesh.frustumCulled = false;
    this.scene.add(this.splinterMesh);

    for (let i = 0; i < MAX_SPLINTERS; i++) {
      this.splinters.push({
        active: false,
        age: 0,
        life: 1,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: 1,
        color: new THREE.Color(0xcfa06b),
      });
      _mat4.makeScale(0, 0, 0);
      this.splinterMesh.setMatrixAt(i, _mat4);
      this.splinterMesh.setColorAt(i, new THREE.Color(0xcfa06b));
    }
    this.splinterMesh.instanceMatrix.needsUpdate = true;
    if (this.splinterMesh.instanceColor) this.splinterMesh.instanceColor.needsUpdate = true;
  }

  private initAtmosphericParticles(): void {
    // Soft radial circular sprite texture for golden dust motes & glowing fire embers
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.35, 'rgba(255,244,210,0.8)');
    grad.addColorStop(1.0, 'rgba(255,200,120,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    this.particleTex = new THREE.CanvasTexture(canvas);
    this.particleTex.colorSpace = THREE.SRGBColorSpace;

    // 1. Floating atmospheric golden dust motes drifting across the city
    const dustPositions = new Float32Array(MAX_DUST_MOTES * 3);
    for (let i = 0; i < MAX_DUST_MOTES; i++) {
      const bx = (Math.random() - 0.5) * 76;
      const by = 0.7 + Math.random() * 14.5;
      const bz = (Math.random() - 0.5) * 76;
      this.dustBasePos[i * 3] = bx;
      this.dustBasePos[i * 3 + 1] = by;
      this.dustBasePos[i * 3 + 2] = bz;
      dustPositions[i * 3] = bx;
      dustPositions[i * 3 + 1] = by;
      dustPositions[i * 3 + 2] = bz;
      this.dustPhases[i] = Math.random() * Math.PI * 2;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      map: this.particleTex,
      color: 0xffd9a0,
      size: 0.24,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    // 2. Drifting orange embers rising around burning barrels & Town Square
    const emberPositions = new Float32Array(MAX_EMBERS * 3);
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    const emberMat = new THREE.PointsMaterial({
      map: this.particleTex,
      color: 0xff8c2b,
      size: 0.28,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    this.emberPoints.frustumCulled = false;
    this.scene.add(this.emberPoints);
    this.reseedEmberOrigins();
    // 3. Atmospheric Light Rain Streaks wrapping around the active camera box
    const rainVerts = new Float32Array(MAX_RAIN_DROPS * 2 * 3);
    for (let i = 0; i < MAX_RAIN_DROPS; i++) {
      const rx = (Math.random() - 0.5) * 48;
      const ry = Math.random() * 28;
      const rz = (Math.random() - 0.5) * 48;
      this.rainDrops[i * 3] = rx;
      this.rainDrops[i * 3 + 1] = ry;
      this.rainDrops[i * 3 + 2] = rz;
      this.rainSpeeds[i] = 17.5 + Math.random() * 7.0;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainVerts, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcfe2f5,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }

  private reseedEmberOrigins(): void {
    const posAttr = this.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const barrelCount = this.burningBarrels.length;
    for (let i = 0; i < MAX_EMBERS; i++) {
      let ox: number;
      let oy: number;
      let oz: number;
      if (barrelCount > 0 && i < MAX_EMBERS * 0.72) {
        const b = this.burningBarrels[i % barrelCount].basePos;
        ox = b.x + (Math.random() - 0.5) * 1.1;
        oy = b.y + 0.9;
        oz = b.z + (Math.random() - 0.5) * 1.1;
      } else {
        ox = (Math.random() - 0.5) * 90;
        oy = 0.6 + Math.random() * 2.5;
        oz = (Math.random() - 0.5) * 90;
      }
      this.emberOriginPos[i * 3] = ox;
      this.emberOriginPos[i * 3 + 1] = oy;
      this.emberOriginPos[i * 3 + 2] = oz;
      this.emberPhases[i] = Math.random();
      this.emberSpeeds[i] = 0.22 + Math.random() * 0.28;
      arr[i * 3] = ox;
      arr[i * 3 + 1] = oy;
      arr[i * 3 + 2] = oz;
    }
    posAttr.needsUpdate = true;
  }

  private updateAtmosphericParticles(dt: number): void {
    const t = this.titleTime;
    const windX = this.city.wind.x;
    const camPos = this.camera.position;

    // Gentle swirling dust motes centered near player zone
    const dAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const dArr = dAttr.array as Float32Array;
    for (let i = 0; i < MAX_DUST_MOTES; i++) {
      const ph = this.dustPhases[i];
      const idx = i * 3;
      const bx = this.dustBasePos[idx];
      const by = this.dustBasePos[idx + 1];
      const bz = this.dustBasePos[idx + 2];
      dArr[idx] = bx + Math.sin(t * 0.35 + ph) * 1.6;
      dArr[idx + 1] = by + Math.cos(t * 0.42 + ph * 1.3) * 0.55;
      dArr[idx + 2] = bz + Math.sin(t * 0.28 + ph * 0.7) * 1.6;
    }
    dAttr.needsUpdate = true;

    // Rising orange embers carried slightly by the city wind
    const eAttr = this.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const eArr = eAttr.array as Float32Array;
    for (let i = 0; i < MAX_EMBERS; i++) {
      let ph = this.emberPhases[i] + this.emberSpeeds[i] * dt;
      if (ph >= 1.0) ph -= 1.0;
      this.emberPhases[i] = ph;
      const idx = i * 3;
      const ox = this.emberOriginPos[idx];
      const oy = this.emberOriginPos[idx + 1];
      const oz = this.emberOriginPos[idx + 2];
      eArr[idx] = ox + windX * ph * 1.2 + Math.sin(t * 3.1 + i) * 0.45 * ph;
      eArr[idx + 1] = oy + ph * 7.8;
      eArr[idx + 2] = oz + Math.cos(t * 2.7 + i * 1.7) * 0.45 * ph;
    }
    eAttr.needsUpdate = true;

    // Seamless camera-anchored rain streaks across entire 336x336m city
    const rAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const rArr = rAttr.array as Float32Array;
    const driftX = windX * 0.24;
    const minX = camPos.x - 24;
    const maxX = camPos.x + 24;
    const minZ = camPos.z - 24;
    const maxZ = camPos.z + 24;
    const minY = Math.max(-1, camPos.y - 12);
    const maxY = camPos.y + 18;
    for (let i = 0; i < MAX_RAIN_DROPS; i++) {
      const idx = i * 3;
      const spd = this.rainSpeeds[i];
      let x = this.rainDrops[idx] + driftX * dt;
      let y = this.rainDrops[idx + 1] - spd * dt;
      let z = this.rainDrops[idx + 2] + 0.5 * dt;
      if (y < minY) y = maxY - Math.random() * 4;
      if (x < minX) x += 48;
      else if (x > maxX) x -= 48;
      if (z < minZ) z += 48;
      else if (z > maxZ) z -= 48;
      this.rainDrops[idx] = x;
      this.rainDrops[idx + 1] = y;
      this.rainDrops[idx + 2] = z;

      const vIdx = i * 6;
      rArr[vIdx] = x;
      rArr[vIdx + 1] = y;
      rArr[vIdx + 2] = z;
      rArr[vIdx + 3] = x - driftX * 0.045;
      rArr[vIdx + 4] = y + 0.85;
      rArr[vIdx + 5] = z - 0.04;
    }
    rAttr.needsUpdate = true;

    // Soft breathing drift on volumetric sunset god-rays
    for (let i = 0; i < this.godRays.length; i++) {
      const ray = this.godRays[i];
      const baseOp = (ray.userData.baseOpacity as number) || 0.036;
      const mat = ray.material as THREE.MeshBasicMaterial;
      mat.opacity = baseOp * (0.85 + Math.sin(t * 0.35 + i * 1.4) * 0.15);
    }
  }

  private triggerHitmarker(kind: 'hit' | 'headshot'): void {
    this.hitmarkerKind = kind;
    this.hitmarkerTimer = HITMARKER_DURATION;
    this.hitShakeTimer = HIT_SHAKE_DURATION;
    soundEngine.playHitmarker(kind === 'headshot');
    this.pushTelemetry();
  }

  public useStimShot(): void {
    if (this.phase !== 'playing' || this.bulletCamActive) return;
    if (startStimShot(this.vitality)) {
      this.scopeInputHeld = false;
      this.scopeState.scopeHeld = false;
      this.pushTelemetry();
    }
  }

  private applyDamageEvent(evt: DamageEvent): void {
    if (this.phase !== 'playing' || this.vitality.hp <= 0) return;

    const { hp: nextHp, dead } = applyVitalityDamage(this.vitality, evt.amount, this.simTime);

    // Compute screen-space angle relative to player's facing direction (0 = front/top, PI/2 = right)
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const dotFwd = evt.sourceDirX * fwdX + evt.sourceDirZ * fwdZ;
    const dotRight = evt.sourceDirX * rightX + evt.sourceDirZ * rightZ;
    this.damageDirAngle = Math.atan2(dotRight, dotFwd);
    this.damageDirActive = 1.0;

    // Directional camera flinch + sharp crimson vignette flash
    const intensity = Math.min(1.0, evt.amount / 35);
    this.damageSplatter = Math.min(1.0, this.damageSplatter + 0.55 + intensity * 0.45);
    this.trauma = Math.min(1.0, this.trauma + 0.32 + intensity * 0.42);
    this.blastBlur = Math.max(this.blastBlur, evt.kind === 'explosion' ? 0.78 : 0.34);
    this.flinchPitch = THREE.MathUtils.clamp(this.flinchPitch - dotFwd * (0.09 + intensity * 0.08), -0.22, 0.22);
    this.flinchRoll = THREE.MathUtils.clamp(this.flinchRoll - dotRight * (0.14 + intensity * 0.1), -0.28, 0.28);

    if (evt.kind === 'zombie') soundEngine.playZombieSwipe();
    soundEngine.playPlayerHurt();

    if (nextHp < 30 && !dead) {
      soundEngine.setHeartbeatIntensity(1 - nextHp / 30);
    }

    if (dead) {
      this.handlePlayerDeath(evt.kind);
    } else {
      this.pushTelemetry();
    }
  }

  private handlePlayerDeath(cause: DamageEvent['kind']): void {
    this.vitality.hp = 0;
    this.vitality.isHealing = false;
    this.scopeInputHeld = false;
    this.moveInputX = 0;
    this.moveInputForward = 0;
    this.bulletCamActive = false;
    soundEngine.stopHeartbeat();
    soundEngine.stopAmbientWind();
    soundEngine.playDefeat();
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    const zombiesTotal = this.city.zombies.length;
    const zombiesKilled = zombiesTotal - this.city.zombies.filter((z) => z.alive).length;
    const civiliansRescued = this.city.civilians.filter((c) => c.rescued).length;
    this.phase = 'gameover';
    this.pushTelemetry();
    this.callbacks.onShotComplete({
      won: false,
      targetsDestroyed: zombiesKilled,
      targetsTotal: zombiesTotal,
      ricochets: civiliansRescued,
      ropeCut: false,
      barrelExploded: cause === 'explosion',
      reason:
        cause === 'explosion'
          ? 'Killed by nearby explosion blast. Stay clear of volatile vehicles and C4!'
          : 'Overrun by the infected horde. Keep moving and hold high ground!',
    });
  }

  private spawnBurst(
    origin: Vec3,
    count: number,
    speed: number,
    hexColors: number[],
    life = 0.7,
    scale = 1.0,
    gravityScale = 1.0,
  ): void {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.life = life * (0.7 + Math.random() * 0.65);
      p.pos.set(origin.x, origin.y, origin.z);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spd = speed * (0.4 + Math.random() * 0.85);
      p.vel.set(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.abs(Math.cos(phi)) * spd + 1.8,
        Math.sin(phi) * Math.sin(theta) * spd,
      );
      p.scale = scale * (0.7 + Math.random() * 0.75);
      p.color.setHex(hexColors[spawned % hexColors.length]);
      p.gravityScale = gravityScale;
      spawned++;
    }
  }

  private spawnWoodSplinters(
    origin: Vec3,
    count: number,
    speed = 8.0,
    isMetallicDebris = false,
  ): void {
    const palette = isMetallicDebris
      ? [0x2a2729, 0x5c3724, 0x8a5233, 0xff8b24, 0x3b3536]
      : [0xd9a86c, 0xb87b44, 0x8d5529, 0x453b38];
    let spawned = 0;
    for (let i = 0; i < MAX_SPLINTERS && spawned < count; i++) {
      const s = this.splinters[i];
      if (s.active) continue;
      s.active = true;
      s.age = 0;
      s.life = (isMetallicDebris ? 1.05 : 0.75) + Math.random() * 0.75;
      s.pos.set(
        origin.x + (Math.random() - 0.5) * 0.65,
        origin.y + (Math.random() - 0.5) * 0.55,
        origin.z + (Math.random() - 0.5) * 0.65,
      );
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.9);
      s.vel.set(
        Math.cos(theta) * spd,
        (isMetallicDebris ? 4.8 : 3.2) + Math.random() * (isMetallicDebris ? 7.2 : 5.0),
        Math.sin(theta) * spd,
      );
      s.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      s.angVel.set(
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
      );
      s.scale = (isMetallicDebris ? 1.05 : 0.75) + Math.random() * 0.95;
      s.color.setHex(palette[spawned % palette.length]);
      spawned++;
    }
  }

  private spawnShockwave(center: Vec3, radius: number): void {
    const slot = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.48;
    slot.maxScale = Math.max(3.5, radius * 0.92);
    slot.mesh.position.set(center.x, center.y, center.z);
    slot.mesh.scale.setScalar(0.5);
    slot.mesh.visible = true;
  }

  private createEmptyBullet(): BulletState {
    return {
      active: false,
      position: { ...this.city.spawnPosition },
      velocity: { x: 0, y: 0, z: -1 },
      bounces: 0,
      maxBounces: 0,
      elapsed: 0,
      maxFlightTime: 2.2,
      trail: [],
    };
  }

  private applyRenderTargetSize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = this.computeCappedAspect(w, h);
    if (this.ps2EffectEnabled) {
      this.internalHeight = QUALITY_HEIGHTS[this.qualityTier];
      this.internalWidth = Math.max(360, Math.round(this.internalHeight * aspect));
    } else {
      // Clean ACES realistic mode renders at crisp native container resolution
      const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      const maxH = this.isSoftwareGl ? 720 : 1080;
      const maxW = this.isSoftwareGl ? 1280 : 1920;
      const targetH = Math.min(maxH, Math.max(360, Math.round(h * dpr)));
      const targetW = Math.min(maxW, Math.max(360, Math.round(targetH * aspect)));
      this.internalHeight = targetH;
      this.internalWidth = targetW;
    }

    this.renderer.setSize(w, h, false);
    this.renderTarget.setSize(this.internalWidth, this.internalHeight);
    this.postMaterial.uniforms.uAspect.value = aspect;
    this.postMaterial.uniforms.resolution.value.set(
      this.internalWidth,
      this.internalHeight,
    );
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.viewmodelCamera.aspect = aspect;
    this.viewmodelCamera.updateProjectionMatrix();
  }

  public handleResize(): void {
    this.applyRenderTargetSize();
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase === 'playing') {
      soundEngine.unlock();
      soundEngine.startAmbientWind(Math.hypot(this.city.wind.x, this.city.wind.z));
      soundEngine.startRainAmbience();
      if (this.vitality.hp > 0 && this.vitality.hp < 30) {
        soundEngine.setHeartbeatIntensity(1 - this.vitality.hp / 30);
      }
    } else {
      this.scopeInputHeld = false;
      this.moveInputX = 0;
      this.moveInputForward = 0;
      soundEngine.stopHeartbeat();
      if (phase === 'paused' || phase === 'title' || phase === 'gameover') {
        soundEngine.stopAmbientWind();
      }
    }
    this.pushTelemetry();
  }

  public setMoveInput(moveX: number, moveForward: number): void {
    this.moveInputX = Math.max(-1, Math.min(1, moveX));
    this.moveInputForward = Math.max(-1, Math.min(1, moveForward));
  }

  public adjustAim(deltaYaw: number, deltaPitch: number): void {
    if (this.phase !== 'playing') return;
    const zoomScale =
      this.activeWeapon === 'sniper' && this.scopeState.scopeHeld ? 0.34 : 1.0;
    this.yaw -= deltaYaw * zoomScale;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - deltaPitch * zoomScale,
      -0.78,
      0.72,
    );
    this.aimLagX = THREE.MathUtils.clamp(
      this.aimLagX - deltaYaw * 0.45 * zoomScale,
      -0.06,
      0.06,
    );
    this.aimLagY = THREE.MathUtils.clamp(
      this.aimLagY + deltaPitch * 0.35 * zoomScale,
      -0.045,
      0.045,
    );
  }

  public setWeapon(weapon: WeaponId): void {
    if (this.activeWeapon === weapon) return;
    this.activeWeapon = weapon;
    if (weapon !== 'sniper') {
      this.scopeInputHeld = false;
      this.scopeState.scopeHeld = false;
      this.scopeState.zoomRatio = 0;
      this.scopeState.mode = 'third_person';
    }
    soundEngine.playScopeClick();
    this.pushTelemetry();
  }

  public cycleWeapon(): void {
    const order: WeaponId[] = ['sniper', 'c4'];
    const next = order[(order.indexOf(this.activeWeapon) + 1) % order.length];
    this.setWeapon(next);
  }

  public setPs2Effect(enabled: boolean): void {
    if (this.ps2EffectEnabled !== enabled) {
      this.ps2EffectEnabled = enabled;
      this.applyRenderTargetSize();
      this.pushTelemetry();
    }
  }

  public togglePs2Effect(): void {
    this.setPs2Effect(!this.ps2EffectEnabled);
  }

  public toggleFlashlight(): void {
    soundEngine.unlock();
    this.flashlightOn = !this.flashlightOn;
    soundEngine.playFlashlightClick(this.flashlightOn);
    if (this.flashlightOn) {
      this.flashlightQuat.copy(this.camera.quaternion);
      this.flashlightInitialized = true;
    } else {
      this.flashlightSpot.visible = false;
      this.flashlightCone.visible = false;
    }
    this.pushTelemetry();
  }

  public async loadCustomViewmodel(
    url: string,
    options?: CustomViewmodelOptions,
  ): Promise<boolean> {
    try {
      const nextVm = await loadCustomViewmodelGLB(url, this.viewmodelCamera, options);
      if (this.disposed) {
        this.viewmodelCamera.remove(nextVm.rig);
        return false;
      }
      const prev = this.viewmodel;
      this.viewmodelCamera.remove(prev.rig);
      if ('textures' in prev) prev.textures?.dispose();
      prev.rig.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material?.dispose();
        }
      });
      this.viewmodel = nextVm;
      this.boltCycleProgress = -1;
      this.recoilAmount = 0;
      this.muzzleFlashTimer = 0;
      return true;
    } catch {
      return false;
    }
  }

  public triggerBoltCycle(): void {
    if (this.phase !== 'playing' || this.activeWeapon !== 'sniper' || this.boltCycleProgress >= 0) {
      return;
    }
    soundEngine.playScopeClick();
    this.boltCycleProgress = 0.0;
    this.shellEjectedThisCycle = false;
  }

  public setScopeHeld(held: boolean): void {
    if (this.phase !== 'playing' || (held && this.vitality.isHealing)) {
      this.scopeInputHeld = false;
      return;
    }
    // If C4 is equipped and player taps SCOPE/DETONATE button, detonate planted C4!
    if (this.activeWeapon === 'c4') {
      if (held) this.detonateC4();
      return;
    }
    if (this.activeWeapon !== 'sniper') {
      this.scopeInputHeld = false;
      return;
    }
    if (held && !this.scopeInputHeld) soundEngine.unlock();
    this.scopeInputHeld = held;
  }

  public cancelScope(): void {
    this.scopeInputHeld = false;
  }

  public triggerFire(): void {
    if (this.phase !== 'playing' || this.vitality.isHealing) return;
    soundEngine.unlock();
    this.pendingFirePress = true;
  }

  public detonateC4(): void {
    if (this.phase !== 'playing') return;
    const armed = this.c4Charges.filter((c) => c.armed);
    if (armed.length === 0) return;
    soundEngine.unlock();
    soundEngine.playC4Plant();
    armed.forEach((charge, idx) => {
      charge.armed = false;
      const mesh = this.c4Meshes.get(charge.id);
      if (mesh && this.cityRootGroup) {
        this.cityRootGroup.remove(mesh.group);
        this.c4Meshes.delete(charge.id);
      }
      this.pendingExplosions.push({
        position: { ...charge.position },
        radius: 8.8,
        delay: idx * 0.14,
        sourceKind: 'c4',
      });
    });
    this.c4Charges = [];
    this.setBanner('C4 DETONATED!');
    this.pushTelemetry();
  }

  public setCrouch(crouched: boolean): void {
    if (crouched !== this.crouchDesired) {
      this.crouchDesired = crouched;
      soundEngine.playCrouch(crouched);
    }
  }

  public toggleCrouch(): void {
    this.setCrouch(!this.crouchDesired);
  }

  public triggerJump(): void {
    if (this.phase !== 'playing') return;
    soundEngine.unlock();
    this.pendingJumpPress = true;
  }

  public resetLevel(): void {
    this.city = createSandboxCity();
    this.collisionWorld = {
      halfSize: this.city.halfSize,
      solids: this.city.solids,
      ramps: this.city.ramps,
      platforms: [],
    };
    this.player = createInitialPlayerState(
      this.city.spawnPosition,
      this.city.spawnYaw,
    );
    this.yaw = this.city.spawnYaw;
    this.pitch = this.city.spawnPitch;
    this.scopeState = createInitialScopeState(999);
    this.scopeInputHeld = false;
    this.pendingFirePress = false;
    this.pendingJumpPress = false;
    this.crouchDesired = false;
    this.moveInputX = 0;
    this.moveInputForward = 0;
    this.wasGrounded = true;
    this.landSquash = 0;
    this.animState = 'idle';
    this.currentFov = BASE_FOV;
    this.sprintBlend = 0;
    this.vitality = createVitalityState(PLAYER_MAX_HP);
    this.simTime = 0;
    this.ghostHp = PLAYER_MAX_HP;
    this.damageDirAngle = 0;
    this.damageDirActive = 0;
    this.flinchPitch = 0;
    this.flinchRoll = 0;
    this.lowHpPulse = 0;
    this.isRegenerating = false;
    this.stimProgress = 0;
    this.stimBoostProgress = 0;
    this.stimFovOffset = 0;
    this.stimGlow = 0;
    soundEngine.stopHeartbeat();
    this.trauma = 0;
    this.flashAmount = 0;
    this.blastBlur = 0;
    this.damageSplatter = 0;
    this.hitmarkerTimer = 0;
    this.hitmarkerKind = 'none';
    this.hitShakeTimer = 0;
    this.strafeRoll = 0;
    this.wreckSmokeTimer = 0;
    this.score = 0;
    this.bullet = this.createEmptyBullet();
    this.bulletMesh.visible = false;
    this.tracerMesh.visible = false;
    this.tracerFadeTimer = 0;
    this.bulletCamActive = false;
    this.bulletCamTimer = 0;
    this.slowMoGrade = 0;
    this.explosionLightTimer = 0;
    this.explosionLight.intensity = 0;
    this.muzzleLight.intensity = 0;
    this.flashlightOn = false;
    this.flashlightInitialized = false;
    this.flashlightSpot.visible = false;
    this.flashlightCone.visible = false;
    this.c4Charges = [];
    this.pendingExplosions = [];
    this.radioMessage = null;
    this.lastRadioAlertTime.clear();
    this.eventBanner = null;
    this.eventBannerTimer = 0;
    this.aimLagX = 0;
    this.aimLagY = 0;
    this.recoilAmount = 0;
    this.fireCooldown = 0;
    this.boltCycleProgress = -1;
    this.shellEjectedThisCycle = false;
    this.muzzleFlashTimer = 0;
    this.viewmodel.muzzleFlash.visible = false;
    this.viewmodel.bolt.position.copy(this.viewmodel.restBoltPos);
    this.viewmodel.bolt.rotation.copy(this.viewmodel.restBoltRot);
    this.viewmodel.rightArm.position.copy(this.viewmodel.restRightArmPos);
    this.viewmodel.rightArm.rotation.copy(this.viewmodel.restRightArmRot);
    RealisticUpgrade.clearFX(this.scene);

    _mat4.makeScale(0, 0, 0);
    for (const s of this.shockwaves) {
      s.active = false;
      s.age = 0;
      s.mesh.visible = false;
      s.mesh.scale.set(0.001, 0.001, 0.001);
    }
    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i].active = false;
      this.particles[i].age = 0;
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.splinters.length; i++) {
      this.splinters[i].active = false;
      this.splinters[i].age = 0;
      this.splinterMesh.setMatrixAt(i, _mat4);
    }
    this.splinterMesh.instanceMatrix.needsUpdate = true;

    this.buildCitySceneObjects();
    this.reseedEmberOrigins();
    this.pushTelemetry();
  }

  private getEffectiveAimAngles(): { yaw: number; pitch: number } {
    const sway =
      this.activeWeapon === 'sniper'
        ? computeAimSwayOffsets(this.scopeState)
        : { swayYaw: 0, swayPitch: 0 };
    return {
      yaw: this.yaw + sway.swayYaw,
      pitch: this.pitch + sway.swayPitch,
    };
  }

  private getMuzzleOrigin(): { origin: Vec3; dir: Vec3 } {
    const { yaw: aimYaw, pitch: aimPitch } = this.getEffectiveAimAngles();
    const dir = aimAnglesToDirection(aimYaw, aimPitch);
    const eyeY =
      this.player.position.y +
      THREE.MathUtils.lerp(PLAYER_EYE_STAND, PLAYER_EYE_CROUCH, this.player.crouchBlend);
    return {
      dir,
      origin: {
        x: this.player.position.x + dir.x * 0.65,
        y: eyeY + dir.y * 0.45,
        z: this.player.position.z + dir.z * 0.65,
      },
    };
  }

  private handlePrimaryFire(): void {
    if (this.fireCooldown > 0) return;

    if (this.activeWeapon === 'sniper') {
      const { origin, dir } = this.getMuzzleOrigin();
      this.shotStartPos = { ...origin };
      this.tracerOrigin.set(origin.x, origin.y, origin.z);
      this.tracerFadeTimer = 0.28;
      this.bullet = {
        active: true,
        position: { ...origin },
        velocity: vec3Scale(dir, this.city.muzzleSpeed),
        bounces: 0,
        maxBounces: 0,
        elapsed: 0,
        maxFlightTime: 2.0,
        trail: [{ ...origin }],
      };
      this.bulletMesh.visible = true;
      this.tracerMesh.visible = true;
      this.tracerMesh.position.copy(this.tracerOrigin);
      this.tracerMesh.scale.set(1, 1, 0.1);
      this.muzzleLight.position.set(origin.x + dir.x * 0.8, origin.y + dir.y * 0.5, origin.z + dir.z * 0.8);
      this.muzzleLight.intensity = 15.0;
      this.fireCooldown = 0.62;
      this.trauma = Math.max(this.trauma, 0.34);
      this.flashAmount = 0.3;
      this.blastBlur = Math.max(this.blastBlur, 0.22);
      this.recoilAmount = 1.0;
      this.muzzleFlashTimer = 0.11;
      this.boltCycleProgress = 0.0;
      this.shellEjectedThisCycle = false;
      this.viewmodel.muzzleFlash.visible = true;
      this.viewmodel.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      this.viewmodel.muzzleFlash.scale.setScalar(1.15 + Math.random() * 0.4);
      this.viewmodel.rig.updateMatrixWorld(true);
      this.viewmodel.muzzlePoint.getWorldPosition(_vecA);
      _vecA.applyQuaternion(this.camera.quaternion).add(this.camera.position);
      RealisticUpgrade.spawnMuzzleFlash(this.scene, _vecA, this.camera);
      soundEngine.playRifleShot();
      this.spawnBurst(
        vec3Add(origin, vec3Scale(dir, 0.9)),
        10,
        5.5,
        [0xfff0c2, 0xffaa33, 0x8f7982],
        0.48,
        0.95,
        -0.14,
      );

      // Predict long-range headshot to kick in dramatic slow-motion Bullet-Cam!
      const predicted = this.predictHeadshot(origin, dir);
      if (predicted) {
        this.bulletCamActive = true;
        this.bulletCamPhase = 'chase';
        this.bulletCamTimer = 0;
        this.bulletCamImpactPos.set(predicted.x, predicted.y, predicted.z);
        this.bulletCamShotDir.set(dir.x, dir.y, dir.z).normalize();
        this.scopeInputHeld = false;
        this.pushTelemetry();
      }
      return;
    }

    if (this.activeWeapon === 'c4') {
      this.throwC4Charge();
      this.fireCooldown = 0.32;
    }
  }

  private throwC4Charge(): void {
    const { origin, dir } = this.getMuzzleOrigin();
    const maxDist = 28;
    const endPos = vec3Add(origin, vec3Scale(dir, maxDist));
    let hitPos: Vec3 = {
      x: endPos.x,
      y: Math.max(0.1, endPos.y),
      z: endPos.z,
    };
    let bestT = 1.0;
    let normal: Vec3 = { x: 0, y: 1, z: 0 };

    if (endPos.y <= 0 && origin.y > 0) {
      const tg = origin.y / (origin.y - endPos.y);
      if (tg < bestT) {
        bestT = tg;
        hitPos = {
          x: origin.x + (endPos.x - origin.x) * tg,
          y: 0.08,
          z: origin.z + (endPos.z - origin.z) * tg,
        };
      }
    }

    for (const s of this.city.solids) {
      const hit = intersectSegmentAABB(origin, endPos, s.aabb);
      if (hit && hit.t < bestT) {
        bestT = hit.t;
        hitPos = vec3Add(hit.point, vec3Scale(hit.normal, 0.1));
        normal = hit.normal;
      }
    }

    if (this.c4Charges.length >= MAX_C4_CHARGES) {
      const oldest = this.c4Charges.shift()!;
      const oldMesh = this.c4Meshes.get(oldest.id);
      if (oldMesh && this.cityRootGroup) {
        this.cityRootGroup.remove(oldMesh.group);
        this.c4Meshes.delete(oldest.id);
      }
    }

    const id = `c4-${++this.c4Counter}`;
    const charge: C4Charge = {
      id,
      position: hitPos,
      normal,
      age: 0,
      armed: true,
    };
    this.c4Charges.push(charge);
    const mesh = createC4ChargeMesh();
    mesh.group.position.set(hitPos.x, hitPos.y, hitPos.z);
    if (this.cityRootGroup) this.cityRootGroup.add(mesh.group);
    this.c4Meshes.set(id, mesh);
    soundEngine.playC4Plant();
    this.setBanner(`C4 PLANTED (${this.c4Charges.length})`);
    this.pushTelemetry();
  }

  private predictHeadshot(origin: Vec3, dir: Vec3): Vec3 | null {
    const sim: BulletState = {
      active: true,
      position: { ...origin },
      velocity: vec3Scale(dir, this.city.muzzleSpeed),
      bounces: 0,
      maxBounces: 0,
      elapsed: 0,
      maxFlightTime: 1.4,
      trail: [],
    };
    const subDt = 1 / 90;
    for (let i = 0; i < 120; i++) {
      const { prevPos, nextPos } = stepBullet(
        sim,
        subDt,
        this.city.wind,
        this.city.windAccelerationFactor,
        this.city.gravity,
      );
      for (const s of this.city.solids) {
        if (s.id.startsWith('veh-')) continue;
        if (intersectSegmentAABB(prevPos, nextPos, s.aabb)) return null;
      }
      for (const z of this.city.zombies) {
        if (!z.alive) continue;
        const hit = intersectSegmentCylinder(prevPos, nextPos, {
          baseCenter: z.position,
          radius: 0.52,
          height: 1.82,
        });
        if (hit) {
          const dist = Math.hypot(
            hit.point.x - origin.x,
            hit.point.y - origin.y,
            hit.point.z - origin.z,
          );
          if (hit.point.y >= z.position.y + 1.24 && dist >= 18) {
            return hit.point;
          }
          return null;
        }
      }
      if (nextPos.y <= 0) return null;
    }
    return null;
  }

  private setBanner(text: string): void {
    this.eventBanner = text;
    this.eventBannerTimer = 1.8;
  }

  private pushRadioMessage(
    caller: string,
    text: string,
    kind: RadioMessage['kind'] = 'rescue',
  ): void {
    // Prevent duplicate/overlapping alert spam from clogging the top bar
    if (kind === 'alert') {
      const last = this.lastRadioAlertTime.get(caller) ?? -999;
      if (this.titleTime - last < 8.0) return;
      if (this.radioMessage && this.radioMessage.kind === 'alert') return;
      this.lastRadioAlertTime.set(caller, this.titleTime);
    }
    this.radioMessage = {
      id: ++this.radioCounter,
      caller,
      text,
      timer: kind === 'alert' ? 2.8 : 3.8,
      kind,
    };
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.trackQualityFallback(rawDt);
    this.update(dt);
    this.render();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private trackQualityFallback(rawDt: number): void {
    if (this.isSoftwareGl || this.phase !== 'playing' || this.qualityTier === 'low') {
      return;
    }
    this.fpsAccumTime += Math.min(rawDt, 0.25);
    this.fpsFrameCount += 1;
    if (this.fpsAccumTime >= 1.5) {
      const avgFps = this.fpsFrameCount / this.fpsAccumTime;
      this.fpsAccumTime = 0;
      this.fpsFrameCount = 0;
      if (avgFps < 46) {
        this.lowFpsStreak += 1;
        if (this.lowFpsStreak >= 2) {
          this.lowFpsStreak = 0;
          this.qualityTier = this.qualityTier === 'high' ? 'medium' : 'low';
          this.applyRenderTargetSize();
          this.pushTelemetry();
        }
      } else {
        this.lowFpsStreak = 0;
      }
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(rawDt: number): void {
    const timeScale = this.bulletCamActive
      ? this.bulletCamPhase === 'chase'
        ? 0.22
        : 0.15
      : 1.0;
    const dt = rawDt * timeScale;
    this.titleTime += rawDt;
    this.fireCooldown = Math.max(0, this.fireCooldown - rawDt);
    this.flashAmount = Math.max(0, this.flashAmount - rawDt * 5.8);
    this.blastBlur = Math.max(0, this.blastBlur - rawDt * 2.3);
    this.damageSplatter = Math.max(0, this.damageSplatter - rawDt * 0.72);
    this.damageDirActive = Math.max(0, this.damageDirActive - rawDt * 0.95);
    this.flinchPitch *= Math.exp(-9.5 * rawDt);
    this.flinchRoll *= Math.exp(-9.5 * rawDt);
    if (this.phase === 'playing') {
      this.simTime += rawDt;
      const vRes = stepVitality(this.vitality, this.simTime, rawDt);
      if (vRes.triggerStimSound) {
        soundEngine.playStimHeal();
      }
      this.isRegenerating = vRes.isRegenerating;
      this.stimProgress = vRes.stimProgress;
      this.stimBoostProgress = vRes.stimBoostProgress;
      this.stimFovOffset = vRes.fovOffset;
      this.stimGlow = vRes.stimGlow;
    } else {
      this.isRegenerating = false;
      this.stimFovOffset = 0;
      this.stimGlow = Math.max(0, this.stimGlow - rawDt * 2.5);
    }
    this.ghostHp =
      this.ghostHp > this.vitality.hp
        ? Math.max(this.vitality.hp, this.ghostHp - rawDt * 22.0)
        : this.vitality.hp;
    if (this.phase === 'playing' && this.vitality.hp > 0 && this.vitality.hp < 30) {
      const severity = 1 - this.vitality.hp / 30;
      const beatRate = 4.2 + severity * 3.8;
      this.lowHpPulse = (0.18 + severity * 0.34) * (0.55 + 0.45 * Math.pow(Math.max(0, Math.sin(this.titleTime * beatRate)), 2));
      soundEngine.setHeartbeatIntensity(severity);
    } else {
      this.lowHpPulse = Math.max(0, this.lowHpPulse - rawDt * 1.8);
      if (this.vitality.hp >= 30 || this.phase !== 'playing') soundEngine.stopHeartbeat();
    }
    this.trauma = Math.max(0, this.trauma - rawDt * 1.35);
    this.landSquash = Math.max(0, this.landSquash - rawDt * 5.0);
    if (this.hitShakeTimer > 0) {
      this.hitShakeTimer = Math.max(0, this.hitShakeTimer - rawDt);
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= rawDt;
      if (this.hitmarkerTimer <= 0) {
        this.hitmarkerTimer = 0;
        this.hitmarkerKind = 'none';
        this.pushTelemetry();
      }
    }
    this.slowMoGrade = THREE.MathUtils.damp(
      this.slowMoGrade,
      this.bulletCamActive ? (this.bulletCamPhase === 'impact' ? 0.95 : 0.72) : 0,
      10,
      rawDt,
    );

    if (this.muzzleLight.intensity > 0.05) {
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - rawDt * 115);
    }
    if (this.explosionLightTimer > 0) {
      this.explosionLightTimer = Math.max(0, this.explosionLightTimer - rawDt);
      this.explosionLight.intensity = (this.explosionLightTimer / 0.38) * 18.0;
    } else if (this.explosionLight.intensity > 0) {
      this.explosionLight.intensity = 0;
    }
    if (this.tracerFadeTimer > 0) {
      this.tracerFadeTimer = Math.max(0, this.tracerFadeTimer - rawDt);
      const tMat = this.tracerMesh.material as THREE.MeshBasicMaterial;
      tMat.opacity = Math.min(0.95, (this.tracerFadeTimer / 0.28) * 0.95);
      if (this.tracerFadeTimer <= 0 && !this.bullet.active) {
        this.tracerMesh.visible = false;
      }
    }

    if (this.eventBannerTimer > 0) {
      this.eventBannerTimer -= rawDt;
      if (this.eventBannerTimer <= 0) this.eventBanner = null;
    }
    if (this.radioMessage) {
      this.radioMessage.timer -= rawDt;
      if (this.radioMessage.timer <= 0) this.radioMessage = null;
    }

    if (this.bulletCamActive) {
      this.bulletCamTimer += rawDt;
      if (this.bulletCamPhase === 'impact' && this.bulletCamTimer >= 0.65) {
        this.bulletCamActive = false;
        this.bulletCamTimer = 0;
        this.pushTelemetry();
      } else if (this.bulletCamPhase === 'chase' && (!this.bullet.active || this.bulletCamTimer > 2.2)) {
        this.bulletCamPhase = 'impact';
        this.bulletCamTimer = 0;
      }
    }

    // Distance-cull & animate streetlights & burning fire barrels
    const pX = this.camera.position.x;
    const pZ = this.camera.position.z;
    for (let i = 0; i < this.lampGlows.length; i++) {
      const g = this.lampGlows[i];
      const dx = g.position.x - pX;
      const dz = g.position.z - pZ;
      const vis = dx * dx + dz * dz < 145 * 145;
      g.visible = vis;
      if (!vis) continue;
      const s = 5.2 + Math.sin(this.titleTime * 2.8 + i * 1.1) * 0.28;
      g.scale.set(s, s, 1);
    }
    for (const fb of this.burningBarrels) {
      const dx = fb.basePos.x - pX;
      const dz = fb.basePos.z - pZ;
      const vis = dx * dx + dz * dz < 150 * 150;
      fb.flameA.visible = vis;
      fb.flameB.visible = vis;
      fb.glow.visible = vis;
      if (!vis) continue;
      const flick = Math.sin(this.titleTime * 11 + fb.phase) * 0.14;
      fb.flameA.scale.set(1 + flick * 0.6, 1 + flick, 1 + flick * 0.6);
      fb.flameA.rotation.y += rawDt * 4.5;
      fb.flameB.scale.set(1 - flick * 0.5, 1 + flick * 1.2, 1 - flick * 0.5);
      fb.glow.scale.setScalar(4.4 + flick * 2.6);
    }
    // Subtle buzzing vintage neon flicker on street signs
    for (let i = 0; i < this.flickerSigns.length; i++) {
      const sign = this.flickerSigns[i];
      const mat = sign.material as THREE.MeshBasicMaterial;
      const pulse = Math.sin(this.titleTime * (6.2 + i * 2.1) + i * 1.9);
      const buzz = Math.sin(this.titleTime * 37.0 + i * 5.0);
      const dim = pulse < -0.82 && buzz > 0.2 ? 0.32 : 0.9 + Math.sin(this.titleTime * 2.4 + i) * 0.1;
      mat.color.setRGB(dim, dim, dim);
    }
    // Sculpted car wheels & alternating red/blue police cruiser siren strobes (O(1) lookup)
    for (const prop of this.city.explosives) {
      const h = this.explosiveMeshes.get(prop.id);
      if (h?.realisticCar) {
        RealisticUpgrade.updateCar(h.realisticCar, this.titleTime, rawDt, 0, !prop.destroyed);
      }
    }
    // Rising soft charcoal smoke wisps from destroyed vehicle wrecks
    this.wreckSmokeTimer -= rawDt;
    if (this.wreckSmokeTimer <= 0) {
      this.wreckSmokeTimer = 0.26;
      for (const prop of this.city.explosives) {
        if (!prop.destroyed || prop.kind === 'barrel' || prop.kind === 'crate') continue;
        this.spawnBurst(
          {
            x: prop.position.x + (Math.random() - 0.5) * 0.9,
            y: prop.position.y + 1.05,
            z: prop.position.z + (Math.random() - 0.5) * 0.9,
          },
          1,
          1.15,
          [0x3a3436, 0x4d4644],
          1.9,
          1.45,
          -0.15,
        );
      }
    }
    this.updateAtmosphericParticles(rawDt);

    if (this.phase === 'title') {
      // Sweeping dusk city flyover showcasing Town Square ruined fountain & Clocktower!
      const angle = this.titleTime * 0.16 + 0.42;
      const dist = 26 + Math.sin(this.titleTime * 0.22) * 3.0;
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        Math.sin(angle) * dist,
        12.5 + Math.sin(this.titleTime * 0.35) * 1.2,
        Math.cos(angle) * dist,
      );
      this.camera.lookAt(0, 2.0, -2);
      this.viewmodel.rig.visible = false;
      this.gadgets.c4Rig.visible = false;
      this.gadgets.stimRig.visible = false;
      this.updateNPCVisuals(rawDt);
      this.updateParticles(rawDt);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'gameover') {
      this.updateParticles(dt * 0.35);
      return;
    }

    // 1. Player Movement & City Collision
    const jumpNow = this.pendingJumpPress;
    this.pendingJumpPress = false;
    const speedMult =
      this.activeWeapon === 'sniper' && this.scopeState.scopeHeld ? 0.38 : 1.0;

    stepPlayerMovement(
      this.player,
      {
        moveX: this.moveInputX,
        moveForward: this.moveInputForward,
        cameraYaw: this.yaw,
        crouchDesired: this.crouchDesired,
        jumpPressed: jumpNow,
        speedMultiplier: speedMult,
      },
      this.collisionWorld,
      dt,
    );

    if (this.wasGrounded && !this.player.grounded && this.player.velocity.y > 2.0) {
      soundEngine.playJump();
    } else if (!this.wasGrounded && this.player.grounded) {
      soundEngine.playLand();
      this.landSquash = 1.0;
    }
    this.wasGrounded = this.player.grounded;

    if (this.player.grounded && this.player.moveSpeedRatio > 0.14) {
      const strideFreq = this.player.crouched
        ? 2.4
        : this.player.moveSpeedRatio > 0.68
          ? 2.9
          : 2.3;
      const stepSign = Math.sin(this.player.distanceTraveled * strideFreq) >= 0 ? 1 : -1;
      if (stepSign !== this.lastStepSign) {
        this.lastStepSign = stepSign;
        soundEngine.playFootstep(this.player.moveSpeedRatio > 0.68);
      }
    }

    // 2. Scope/Breath & Fire handling (never locks into gameover in sandbox mode!)
    const prevScopeHeld = this.scopeState.scopeHeld;
    stepScopeStateMachine(this.scopeState, {
      scopeHeld: this.activeWeapon === 'sniper' && this.scopeInputHeld,
      firePressed: false,
      crouched: this.player.crouched,
      grounded: this.player.grounded,
      dt,
    });
    if (this.scopeState.scopeHeld && !prevScopeHeld) {
      soundEngine.playBreathIn();
      soundEngine.playScopeClick();
      this.pushTelemetry();
    } else if (!this.scopeState.scopeHeld && prevScopeHeld) {
      soundEngine.playScopeClick();
      this.pushTelemetry();
    }

    if (this.pendingFirePress) {
      this.pendingFirePress = false;
      this.handlePrimaryFire();
    }

    // 3. Dynamic Sandbox AI: guaranteed real XZ movement on town_edge.glb + melee/rescue alerts
    let zombieHits: DamageEvent[] = [];
    if (this.townEdgeMesh) {
      for (const z of this.city.zombies) {
        if (!z.alive) {
          z.deathTimer = Math.min(1, z.deathTimer + dt * 1.9);
          z.moveSpeed = 0;
          z.isRunning = false;
          continue;
        }
        z.attackCooldown = Math.max(0, z.attackCooldown - dt);
        // Prefer nearby living unrescued civilian (e.g. Maya) within 8m, otherwise chase player
        let targetPos = this.player.position;
        let targetCiv: (typeof this.city.civilians)[number] | null = null;
        let bestCivDist = 8.0;
        for (const c of this.city.civilians) {
          if (!c.alive || c.rescued) continue;
          const d = Math.hypot(c.position.x - z.position.x, c.position.z - z.position.z);
          if (d < bestCivDist) {
            bestCivDist = d;
            targetCiv = c;
            targetPos = c.position;
          }
        }
        stepTownEnemyMovement(z, targetPos, this.townBounds, dt, 1.5);
        // Keep feet grounded cleanly on real town_edge.glb floor surface
        z.position.y = this.getTownFloorY(z.position.x, z.position.z);

        const dist = Math.hypot(targetPos.x - z.position.x, targetPos.z - z.position.z);
        if (dist <= 1.8 && z.attackCooldown <= 0) {
          z.attackCooldown = 1.5;
          z.attackTimer = 1.0;
          if (targetCiv) {
            targetCiv.hp = Math.max(0, targetCiv.hp - 15);
            if (targetCiv.hp <= 0) {
              targetCiv.alive = false;
              targetCiv.panicking = false;
              this.pushRadioMessage('HQ', `${targetCiv.name} IS DOWN!`, 'alert');
              this.setBanner(`${targetCiv.name} LOST`);
            } else if (targetCiv.hp <= 55 && targetCiv.hp + 15 > 55) {
              this.pushRadioMessage(targetCiv.name, `Need help! (${Math.round(targetCiv.hp)} HP)`, 'alert');
            }
          } else {
            const len = Math.max(0.001, dist);
            zombieHits.push({
              amount: 15,
              sourceDirX: (z.position.x - this.player.position.x) / len,
              sourceDirZ: (z.position.z - this.player.position.z) / len,
              kind: 'zombie',
            });
          }
        } else {
          z.attackTimer = Math.max(0, z.attackTimer - dt * 2.4);
        }
      }
      for (const c of this.city.civilians) {
        if (c.alive) c.position.y = this.getTownFloorY(c.position.x, c.position.z);
      }
    } else {
      zombieHits = stepZombieAI(
        this.city.zombies,
        this.city.civilians,
        this.player.position,
        this.collisionWorld,
        dt,
        (civ, _amt, killed) => {
          if (killed) {
            this.pushRadioMessage('HQ', `${civ.name} IS DOWN!`, 'alert');
            this.setBanner(`${civ.name} LOST`);
          } else if (civ.hp <= 55 && civ.hp + 15 > 55) {
            this.pushRadioMessage(civ.name, `Need help! (${Math.round(civ.hp)} HP)`, 'alert');
          }
        },
      );
    }

    const rescuedNow = stepCivilianAI(
      this.city.civilians,
      this.city.zombies,
      this.collisionWorld,
      dt,
    );
    for (const civ of rescuedNow) {
      this.score += CIVILIAN_RESCUE_SCORE;
      soundEngine.playRadioRescue();
      this.pushRadioMessage(civ.name, civ.rescueMessage, 'rescue');
      this.setBanner(`${civ.name} RESCUED! +${CIVILIAN_RESCUE_SCORE}`);
    }

    // Apply zombie melee damage events cleanly through the 100 HP health system
    for (const evt of zombieHits) {
      this.applyDamageEvent(evt);
      if (this.phase !== 'playing') return;
    }

    // Advance airborne ragdoll tumble physics on blasted zombies & civilians
    for (const z of this.city.zombies) {
      if (!z.alive) stepRagdollPhysics(z, dt, this.getTownFloorY(z.position.x, z.position.z));
    }
    for (const c of this.city.civilians) {
      if (!c.alive) stepRagdollPhysics(c, dt, this.getTownFloorY(c.position.x, c.position.z));
    }

    // Periodic distance-attenuated zombie groans for living undead nearby
    this.zombieGroanTimer -= dt;
    if (this.zombieGroanTimer <= 0) {
      this.zombieGroanTimer = 3.4 + Math.random() * 2.8;
      let nearest = Infinity;
      for (const z of this.city.zombies) {
        if (!z.alive) continue;
        const d = Math.hypot(
          z.position.x - this.player.position.x,
          z.position.z - this.player.position.z,
        );
        if (d < nearest) nearest = d;
      }
      if (nearest < 46) {
        soundEngine.playZombieGroan(nearest);
      }
    }

    // 4. Bullets, Rockets, C4 LED blink, and Chain Explosions
    if (this.bullet.active) {
      const subSteps = 3;
      const subDt = dt / subSteps;
      for (let s = 0; s < subSteps && this.bullet.active; s++) {
        this.stepSniperBullet(subDt);
      }
      if (this.bullet.active) {
        this.bulletMesh.position.set(
          this.bullet.position.x,
          this.bullet.position.y,
          this.bullet.position.z,
        );
        _vecA
          .set(this.bullet.velocity.x, this.bullet.velocity.y, this.bullet.velocity.z)
          .normalize();
        _quat.setFromUnitVectors(_zForward, _vecA);
        this.bulletMesh.quaternion.copy(_quat);

        // Stretch glowing additive tracer streak along flight vector behind bullet
        _vecB.set(
          this.bullet.position.x,
          this.bullet.position.y,
          this.bullet.position.z,
        );
        const totalDist = _vecB.distanceTo(this.tracerOrigin);
        const segLen = Math.min(totalDist, 14.0);
        this.tracerMesh.visible = true;
        this.tracerMesh.position
          .copy(_vecB)
          .addScaledVector(_vecA, -segLen * 0.5);
        this.tracerMesh.quaternion.copy(_quat);
        this.tracerMesh.scale.set(1, 1, Math.max(0.2, segLen));
        this.tracerFadeTimer = 0.28;
      } else {
        this.bulletMesh.visible = false;
      }
    }

    this.stepPendingExplosions(dt);

    for (const c4 of this.c4Charges) {
      c4.age += dt;
      const m = this.c4Meshes.get(c4.id);
      if (m) {
        const blink = Math.sin(c4.age * 10) > 0;
        (m.led.material as THREE.MeshBasicMaterial).color.setHex(
          blink ? 0xff2b2b : 0x550808,
        );
      }
    }

    // 5. Visuals, Particles, Shockwaves & Camera
    if (!this.player.grounded) this.animState = 'jump';
    else if (this.player.crouched) this.animState = 'crouch';
    else if (this.player.moveSpeedRatio > 0.68) this.animState = 'run';
    else if (this.player.moveSpeedRatio > 0.08) this.animState = 'walk';
    else this.animState = 'idle';

    this.updateViewmodel(rawDt);
    this.updateNPCVisuals(dt);
    this.updateShockwaves(dt);
    this.updateParticles(dt);
    RealisticUpgrade.updateFX(rawDt, this.scene);
    this.updateCamera(rawDt);

    // Throttled telemetry (~12Hz)
    this.telemetryTimer += rawDt;
    if (this.telemetryTimer >= 0.085) {
      this.telemetryTimer = 0;
      this.pushTelemetry();
    }
  }

  private stepSniperBullet(subDt: number): void {
    const { prevPos, nextPos } = stepBullet(
      this.bullet,
      subDt,
      this.city.wind,
      this.city.windAccelerationFactor,
      this.city.gravity,
    );

    // 1. Check Zombie hits (with long-range Headshot bonus & slow-mo impact)
    for (const z of this.city.zombies) {
      if (!z.alive) continue;
      const hit = intersectSegmentCylinder(prevPos, nextPos, {
        baseCenter: z.position,
        radius: 0.52,
        height: 1.82,
      });
      if (hit) {
        const isHeadshot = hit.point.y >= z.position.y + 1.24;
        const dist = Math.hypot(
          hit.point.x - this.shotStartPos.x,
          hit.point.y - this.shotStartPos.y,
          hit.point.z - this.shotStartPos.z,
        );
        z.alive = false;
        this.score += ZOMBIE_KILL_SCORE + (isHeadshot ? 200 : 0);
        soundEngine.playZombieHit();
        this.triggerHitmarker(isHeadshot ? 'headshot' : 'hit');
        this.spawnBurst(
          hit.point,
          isHeadshot ? 20 : 12,
          isHeadshot ? 7.8 : 6.2,
          [0x7c9460, 0xa82626, 0xd8c3a5, 0xffe0a3],
          0.65,
          isHeadshot ? 1.1 : 0.9,
          0.95,
        );
        RealisticUpgrade.spawnImpact(
          this.scene,
          hit.point,
          { x: -this.bullet.velocity.x, y: 0.4, z: -this.bullet.velocity.z },
          true,
        );
        if (isHeadshot && dist >= 18) {
          this.setBanner(`HEADSHOT! ${Math.round(dist)}m +${ZOMBIE_KILL_SCORE + 200}`);
          this.bulletCamActive = true;
          this.bulletCamPhase = 'impact';
          this.bulletCamTimer = 0;
          this.bulletCamImpactPos.set(hit.point.x, hit.point.y, hit.point.z);
          this.pushTelemetry();
        }
        this.bullet.active = false;
        return;
      }
    }

    // 2. Check Explosive Props (Barrels, Cars, Taxis, Trucks, Crates)
    for (const prop of this.city.explosives) {
      if (prop.destroyed) continue;
      const min: Vec3 = {
        x: prop.position.x - prop.halfExtents.x * (Math.abs(Math.sin(prop.yaw)) > 0.6 ? 1.55 : 1.0),
        y: prop.position.y,
        z: prop.position.z - prop.halfExtents.z * (Math.abs(Math.sin(prop.yaw)) > 0.6 ? 0.65 : 1.0),
      };
      const max: Vec3 = {
        x: prop.position.x + prop.halfExtents.x * (Math.abs(Math.sin(prop.yaw)) > 0.6 ? 1.55 : 1.0),
        y: prop.position.y + prop.halfExtents.y * 2,
        z: prop.position.z + prop.halfExtents.z * (Math.abs(Math.sin(prop.yaw)) > 0.6 ? 0.65 : 1.0),
      };
      const hit = intersectSegmentAABB(prevPos, nextPos, { min, max });
      if (hit) {
        prop.hp -= 1;
        this.triggerHitmarker('hit');
        this.spawnBurst(hit.point, 10, 7.5, [0xfff0c2, 0xffaa33], 0.45, 0.9, 1.0);
        RealisticUpgrade.spawnImpact(this.scene, hit.point, hit.normal ?? { x: 0, y: 1, z: 0 }, false);
        if (prop.hp <= 0) {
          this.destroyExplosiveProp(prop.id);
        } else {
          soundEngine.playRicochet();
          this.setBanner('ARMOR HIT — 1 MORE!');
        }
        this.bullet.active = false;
        return;
      }
    }

    // 3. Check Buildings / Solid City Obstacles
    for (const solid of this.city.solids) {
      if (solid.id.startsWith('veh-')) continue;
      const hit = intersectSegmentAABB(prevPos, nextPos, solid.aabb);
      if (hit) {
        this.spawnBurst(hit.point, 8, 4.5, [0xb9a89d, 0xffdca8], 0.4, 0.75, 1.0);
        RealisticUpgrade.spawnImpact(this.scene, hit.point, hit.normal ?? { x: 0, y: 1, z: 0 }, false);
        this.bullet.active = false;
        return;
      }
    }

    // 4. Ground hit or timeout
    const bulletGroundY = this.townEdgeMesh ? this.getTownFloorY(nextPos.x, nextPos.z) : 0;
    if (nextPos.y <= bulletGroundY && prevPos.y > bulletGroundY) {
      this.spawnBurst(
        { x: nextPos.x, y: bulletGroundY + 0.08, z: nextPos.z },
        8,
        4.2,
        [0x827670, 0xd4a373],
        0.4,
        0.75,
        1.0,
      );
      this.bullet.active = false;
      return;
    }

    if (this.bullet.elapsed >= this.bullet.maxFlightTime) {
      this.bullet.active = false;
    }
  }

  private destroyExplosiveProp(propId: string): void {
    const prop = this.city.explosives.find((p) => p.id === propId);
    if (!prop || prop.destroyed) return;
    prop.destroyed = true;
    prop.hp = 0;

    const handle = this.explosiveMeshes.get(prop.id);
    if (handle) {
      handle.intactGroup.visible = false;
      if (prop.kind === 'barrel' || prop.kind === 'crate') {
        handle.shadow.visible = false;
      } else {
        handle.wreckGroup.visible = true;
      }
    }

    if (prop.kind === 'crate') {
      this.score += CRATE_DESTROY_SCORE;
      soundEngine.playCrateSmash();
      this.spawnWoodSplinters(
        { x: prop.position.x, y: prop.position.y + 0.65, z: prop.position.z },
        18,
        8.5,
      );
      return;
    }

    if (prop.kind === 'barrel') {
      this.score += BARREL_DESTROY_SCORE;
      this.triggerExplosion(
        { x: prop.position.x, y: prop.position.y + 0.75, z: prop.position.z },
        prop.blastRadius,
      );
      return;
    }

    // Vehicles!
    this.score += VEHICLE_DESTROY_SCORE;
    this.setBanner(`${prop.kind.toUpperCase()} DESTROYED!`);
    this.triggerExplosion(
      { x: prop.position.x, y: prop.position.y + 1.0, z: prop.position.z },
      prop.blastRadius,
    );
  }

  private triggerExplosion(center: Vec3, radius: number): void {
    this.spawnShockwave(center, radius);
    const pDist = Math.hypot(
      center.x - this.player.position.x,
      center.y - this.player.position.y,
      center.z - this.player.position.z,
    );
    const prox = Math.max(0, 1 - pDist / (radius * 2.8));
    this.trauma = Math.min(1.0, this.trauma + 0.42 + prox * 0.58);
    this.flashAmount = Math.max(this.flashAmount, 0.25 + prox * 0.34);
    this.blastBlur = Math.max(this.blastBlur, 0.28 + prox * 0.65);
    if (this.phase === 'playing') {
      const blastDmg = computeExplosionPlayerDamage(center, radius, this.player.position);
      if (blastDmg) {
        this.applyDamageEvent(blastDmg);
      }
    }
    this.explosionLight.position.set(center.x, center.y + 1.8, center.z);
    this.explosionLight.intensity = 16.0;
    this.explosionLightTimer = 0.38;
    soundEngine.playExplosion();

    // Bright fiery blast core
    this.spawnBurst(
      center,
      36,
      14.5,
      [0xfff5cc, 0xffb33a, 0xe6482e, 0x5c2e28],
      0.85,
      1.75,
      0.45,
    );
    // Lingering slow-rising charcoal & warm smoke plume
    this.spawnBurst(
      { x: center.x, y: center.y + 0.6, z: center.z },
      16,
      4.8,
      [0x5c5250, 0x706662, 0x423a3c],
      1.85,
      2.15,
      -0.14,
    );
    // Heavy tumbling metallic & charred debris chunks
    this.spawnWoodSplinters(center, 22, 13.5, true);

    const res = resolveExplosionDamage(
      center,
      radius,
      this.city.zombies,
      this.city.explosives,
      this.city.civilians,
    );
    this.score += res.scoreDelta;

    if (res.killedZombieIds.length > 0) {
      soundEngine.playZombieHit();
      this.triggerHitmarker('hit');
      this.setBanner(
        `BLAST! ${res.killedZombieIds.length} ZOMBIE${res.killedZombieIds.length > 1 ? 'S' : ''} DOWN`,
      );
    }
    if (res.killedCivilianIds.length > 0) {
      this.pushRadioMessage(
        'HQ',
        `Watch your fire! ${res.killedCivilianIds.length} civilian caught in the blast!`,
        'alert',
      );
    }

    for (const pid of res.destroyedPropIds) {
      const p = this.city.explosives.find((e) => e.id === pid);
      const h = this.explosiveMeshes.get(pid);
      if (p && h) {
        h.intactGroup.visible = false;
        if (p.kind === 'barrel' || p.kind === 'crate') h.shadow.visible = false;
        else h.wreckGroup.visible = true;
      }
    }

    for (const chain of res.chainedExplosions) {
      this.pendingExplosions.push(chain);
    }
    this.pushTelemetry();
  }

  private stepPendingExplosions(dt: number): void {
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const ex = this.pendingExplosions[i];
      ex.delay -= dt;
      if (ex.delay <= 0) {
        this.pendingExplosions.splice(i, 1);
        this.triggerExplosion(ex.position, ex.radius);
      }
    }
  }

  private updateShockwaves(dt: number): void {
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.age += dt;
      const t = sw.age / sw.maxAge;
      if (t >= 1) {
        sw.active = false;
        sw.mesh.visible = false;
        sw.mesh.scale.set(0.001, 0.001, 0.001);
      } else {
        sw.mesh.scale.setScalar(0.5 + t * sw.maxScale);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.78;
      }
    }
  }

  private updateNPCVisuals(dt: number): void {
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    const cullDistSq = 156 * 156;

    // Distance-cull far explosive props across the massive 336x336m city
    for (const prop of this.city.explosives) {
      const eh = this.explosiveMeshes.get(prop.id);
      if (!eh) continue;
      const dx = prop.position.x - camX;
      const dz = prop.position.z - camZ;
      eh.group.visible = dx * dx + dz * dz < cullDistSq;
    }

    for (const z of this.city.zombies) {
      const h = this.zombieMeshes.get(z.id);
      if (!h) continue;
      const dx = z.position.x - camX;
      const dz = z.position.z - camZ;
      const near = dx * dx + dz * dz < cullDistSq;
      h.group.visible = near;
      if (!near) continue;

      h.group.position.set(z.position.x, z.position.y, z.position.z);
      h.group.rotation.y = z.yaw;

      if (h.wrapper) {
        const pose = computeProceduralSoldierPose({
          alive: z.alive,
          isRunning: z.isRunning,
          moveSpeed: z.moveSpeed,
          maxSpeed: z.speed,
          shamblePhase: z.shamblePhase,
          attackTimer: z.attackTimer,
          deathTimer: z.deathTimer,
          time: this.titleTime,
          variant: z.variant,
        });
        const restY = h.wrapperRestY ?? 0;
        if (!z.alive && z.ragdoll && z.ragdoll.active) {
          h.wrapper.position.y = restY + (z.ragdoll.settled ? 0.16 : 0.35);
          h.wrapper.rotation.set(z.ragdoll.rotX, 0, z.ragdoll.rotZ);
          h.wrapper.scale.set(1, 1, 1);
        } else {
          h.wrapper.position.y = restY + pose.offsetY;
          h.wrapper.rotation.set(pose.rotX, 0, pose.rotZ);
          h.wrapper.scale.set(1, pose.scaleY, 1);
        }
        if (h.mixer) {
          h.mixer.update(dt * (z.isRunning && z.moveSpeed > 0.05 ? 1.6 : 1.0));
        }
      } else {
        RealisticUpgrade.updateZombie(
          h.realisticZombie,
          this.player.position,
          this.titleTime,
          dt,
          {
            alive: z.alive,
            isRunning: z.isRunning,
            moveSpeed: z.moveSpeed,
            maxSpeed: z.speed,
            shamblePhase: z.shamblePhase,
            attackTimer: z.attackTimer,
            variant: z.variant,
            deathTimer: z.deathTimer,
            ragdoll: z.ragdoll,
          },
        );
      }

      if (!z.alive && z.ragdoll && z.ragdoll.active) {
        h.shadow.position.y = Math.max(0.025, 0.025 - z.position.y);
        h.shadow.scale.setScalar(Math.max(0.5, 1.35 - z.position.y * 0.09));
      } else if (!z.alive) {
        const fall = Math.min(1, z.deathTimer);
        const eased = 1 - (1 - fall) * (1 - fall);
        h.shadow.position.y = 0.025;
        h.shadow.scale.setScalar(1 + eased * 0.35);
      } else {
        h.shadow.position.y = 0.025;
        h.shadow.scale.setScalar(1);
      }
    }

    for (const c of this.city.civilians) {
      const h = this.civilianMeshes.get(c.id);
      if (!h) continue;
      const dx = c.position.x - camX;
      const dz = c.position.z - camZ;
      const near = dx * dx + dz * dz < cullDistSq;
      h.group.visible = near;
      if (!near) continue;

      h.group.position.set(c.position.x, c.position.y, c.position.z);
      h.group.rotation.y = c.yaw;
      const wave = Math.sin(c.wavePhase);

      if (!c.alive) {
        h.beacon.visible = false;
        if (c.ragdoll && c.ragdoll.active) {
          h.bodyPivot.rotation.set(c.ragdoll.rotX, 0, c.ragdoll.rotZ);
          h.bodyPivot.position.y = c.ragdoll.settled ? 0.2 : 0.42;
          h.shadow.position.y = Math.max(0.025, 0.025 - c.position.y);
          h.shadow.scale.setScalar(Math.max(0.5, 1.3 - c.position.y * 0.09));
        } else {
          h.bodyPivot.rotation.set(Math.PI * 0.48, 0, 0);
          h.bodyPivot.position.y = 0.12;
        }
        continue;
      }

      h.shadow.position.y = 0.025;
      h.shadow.scale.setScalar(1);

      if (c.rescued) {
        // Rescued celebration: waving both hands overhead + happy bounce!
        h.bodyPivot.rotation.set(0, 0, Math.sin(c.wavePhase * 0.45) * 0.06);
        h.bodyPivot.position.y = Math.abs(Math.sin(c.wavePhase * 0.85)) * 0.12;
        h.armL.rotation.set(0, 0, -2.55 + wave * 0.32);
        h.armR.rotation.set(0, 0, 2.55 - wave * 0.32);
        h.legL.rotation.x = 0;
        h.legR.rotation.x = 0;
        h.beacon.visible = false;
      } else if (c.panicking && c.moveSpeed > 0.25) {
        // Panic sprint synced STRICTLY to actual displacement (no skating!)
        const speedNorm = Math.min(1, c.moveSpeed / 3.1);
        const run = Math.sin(c.gaitPhase) * speedNorm;
        h.bodyPivot.rotation.set(0.18 * speedNorm, 0, run * 0.08);
        h.bodyPivot.position.y = Math.abs(run) * 0.08;
        h.legL.rotation.x = run * 0.72;
        h.legR.rotation.x = -run * 0.72;
        h.armL.rotation.set(-run * 0.95, 0, -0.35);
        h.armR.rotation.set(run * 0.95, 0, 0.35);
        h.beacon.visible = true;
        h.beacon.rotation.y += dt * 3.8;
        h.beacon.position.y = 2.55 + Math.sin(c.wavePhase * 0.9) * 0.16;
      } else {
        // Alert waiting/panic-trapped pose waving for sniper help
        h.bodyPivot.rotation.set(0, 0, 0);
        h.bodyPivot.position.y = 0;
        h.legL.rotation.x = 0;
        h.legR.rotation.x = 0;
        h.armL.rotation.set(0, 0, -2.1 + wave * 0.38);
        h.armR.rotation.set(0, 0, 2.1 - wave * 0.38);
        h.beacon.visible = true;
        h.beacon.rotation.y += dt * 3.0;
        h.beacon.position.y = 2.52 + Math.sin(c.wavePhase * 0.7) * 0.16;
      }
    }
  }

  private updateViewmodel(dt: number): void {
    const vm = this.viewmodel;
    const isPlaying = this.phase === 'playing' && !this.bulletCamActive;
    const showStim = isPlaying && this.vitality.isHealing;
    const showSniper =
      isPlaying &&
      !showStim &&
      this.activeWeapon === 'sniper' &&
      this.scopeState.zoomRatio < 0.72;
    const showC4 = isPlaying && !showStim && this.activeWeapon === 'c4';

    vm.rig.visible = showSniper;
    this.gadgets.c4Rig.visible = showC4;
    this.gadgets.stimRig.visible = showStim;

    if (showStim) {
      // Two-stage CoD-style left-forearm Stim Shot injection animation
      const pTotal = this.stimProgress;
      const raiseT = Math.min(1, pTotal / 0.25);
      const lowerT = pTotal > 0.84 ? (pTotal - 0.84) / 0.16 : 0;
      const raiseEase = Math.sin(raiseT * Math.PI * 0.5) * (1 - lowerT * lowerT);

      // Needle stab dips decisively downward into forearm around 0.28..0.42s
      const stabWindow = Math.max(0, Math.min(1, (this.vitality.stimElapsed - 0.22) / 0.18));
      const stabDip = Math.sin(stabWindow * Math.PI * 0.5);
      const boostPulse = Math.sin(this.stimBoostProgress * Math.PI);

      this.gadgets.stimRig.position.set(
        0,
        -0.18 * (1 - raiseEase) + boostPulse * 0.016,
        0.1 * (1 - raiseEase),
      );
      this.gadgets.stimRig.rotation.set(
        0.12 * (1 - raiseEase) - stabDip * 0.04,
        0,
        -0.08 * (1 - raiseEase) + boostPulse * 0.025,
      );
      this.gadgets.stimSyringe.position.set(
        0.05 - stabDip * 0.058,
        -0.04 - stabDip * 0.054,
        -0.44 + stabDip * 0.02,
      );
      this.gadgets.stimSyringe.rotation.set(
        0.24 + stabDip * 0.12,
        -0.12,
        0.56 + stabDip * 0.1,
      );
      // Plunger depresses & glowing serum drains strictly during the 0.8s rapid-heal phase
      this.gadgets.stimPlunger.position.y = -this.stimBoostProgress * 0.098;
      const liquidScale = Math.max(0.06, 1 - this.stimBoostProgress);
      this.gadgets.stimLiquid.scale.y = liquidScale;
      this.gadgets.stimLiquid.position.y = -0.01 - (1 - liquidScale) * 0.066;
    }

    const lagDecay = Math.exp(-10 * dt);
    this.aimLagX *= lagDecay;
    this.aimLagY *= lagDecay;
    this.recoilAmount = Math.max(0, this.recoilAmount - dt * 5.2);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
    }

    if (showC4) {
      const blink = Math.sin(this.titleTime * 8) > 0 && this.c4Charges.length > 0;
      (this.gadgets.c4Led.material as THREE.MeshBasicMaterial).color.setHex(
        blink ? 0xff2b2b : 0x5c1111,
      );
    }

    // Advance 4-stage bolt-action reload cycle & eject spinning brass shell in world space
    if (this.boltCycleProgress >= 0) {
      this.boltCycleProgress += dt * 1.65;
      if (this.boltCycleProgress >= 0.22 && this.boltCycleProgress < 0.52) {
        const t = (this.boltCycleProgress - 0.22) / 0.3;
        if (!this.shellEjectedThisCycle && t > 0.35) {
          this.shellEjectedThisCycle = true;
          this.spawnShellCasing();
        }
      }
      if (this.boltCycleProgress >= 1.0) {
        this.boltCycleProgress = -1;
        this.shellEjectedThisCycle = false;
      }
    }

    const p = this.player;
    const isMoving = p.grounded && p.moveSpeedRatio > 0.08;
    const isSprinting =
      isMoving && p.moveSpeedRatio > 0.68 && !p.crouched && !this.scopeState.scopeHeld;
    this.sprintBlend = THREE.MathUtils.damp(this.sprintBlend, isSprinting ? 1 : 0, 10, dt);

    const walkPhase = p.distanceTraveled * (isSprinting ? 2.85 : 2.35);
    const bobAmp = isMoving ? (isSprinting ? 0.036 : 0.016) : 0;
    const bobX = Math.cos(walkPhase * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(walkPhase)) * bobAmp * 1.15 - this.landSquash * 0.042;
    const breathX = Math.sin(this.titleTime * 1.25) * 0.0055;
    const breathY = Math.sin(this.titleTime * 2.5) * 0.0046;
    const kick = this.recoilAmount * this.recoilAmount;

    if (showC4) {
      this.gadgets.c4Rig.position.set(
        bobX + breathX,
        bobY + breathY - this.sprintBlend * 0.04,
        kick * 0.08,
      );
      this.gadgets.c4Rig.rotation.set(this.sprintBlend * -0.18, 0, this.sprintBlend * 0.14);
    }

    const ads = THREE.MathUtils.clamp(this.scopeState.zoomRatio / 0.72, 0, 1);

    if ('leftFingers' in vm) {
      RealisticUpgrade.updateFPSRig(
        vm,
        {
          visible: showSniper,
          ads,
          crouched: p.crouched,
          grounded: p.grounded,
          moveSpeedRatio: p.moveSpeedRatio,
          distanceTraveled: p.distanceTraveled,
          sprintBlend: this.sprintBlend,
          landSquash: this.landSquash,
          aimLagX: this.aimLagX,
          aimLagY: this.aimLagY,
          recoilAmount: this.recoilAmount,
          boltCycleProgress: this.boltCycleProgress,
          muzzleFlashActive: showSniper && this.muzzleFlashTimer > 0,
        },
        dt,
        this.titleTime,
      );
    } else if (showSniper) {
      // Fallback animation if a custom GLB viewmodel is loaded via ?viewmodel=
      vm.muzzleFlash.visible = this.muzzleFlashTimer > 0;
      if (this.muzzleFlashTimer > 0) {
        vm.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.45);
      }
      const baseX = THREE.MathUtils.lerp(-0.036, -0.165, ads);
      const baseY = THREE.MathUtils.lerp(p.crouched ? -0.012 : 0.016, 0.068, ads);
      const baseZ = THREE.MathUtils.lerp(-0.095, 0.14, ads);
      const boltTilt =
        this.boltCycleProgress >= 0 ? Math.sin(this.boltCycleProgress * Math.PI) * 0.08 : 0;
      const sprintTuck = this.sprintBlend * (1 - ads);
      vm.rig.position.set(
        baseX +
          (bobX + breathX) * (1 - ads * 0.74) +
          this.aimLagX * (1 - ads * 0.8) -
          sprintTuck * 0.065,
        baseY +
          (bobY + breathY) * (1 - ads * 0.74) +
          this.aimLagY * (1 - ads * 0.8) +
          kick * 0.022 -
          sprintTuck * 0.048,
        baseZ + kick * 0.145 + sprintTuck * 0.03,
      );
      vm.rig.rotation.set(
        kick * 0.17 + this.aimLagY * 0.8 + boltTilt * 0.45 - sprintTuck * 0.16,
        this.aimLagX * 1.1 + sprintTuck * 0.34,
        (p.crouched ? -0.055 : 0) * (1 - ads) + bobX * 1.15 - boltTilt + sprintTuck * 0.24,
      );
    }

    if (!showSniper) return;

    this.viewmodelCamera.fov = THREE.MathUtils.lerp(54, 42, ads);
    this.viewmodelCamera.updateProjectionMatrix();
  }

  private spawnShellCasing(): void {
    this.viewmodel.rig.updateMatrixWorld(true);
    this.viewmodel.shellEjectPoint.getWorldPosition(_vecA);
    _vecA.applyQuaternion(this.camera.quaternion).add(this.camera.position);
    RealisticUpgrade.spawnShell(this.scene, _vecA, this.camera);
  }

  private updateParticles(dt: number): void {
    let pChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      pChanged = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vel.y -= 13.0 * p.gravityScale * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.08) {
        p.pos.y = 0.08;
        p.vel.y *= -0.3;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }
      const s = p.scale * (1 - p.age / p.life);
      _scaleVec.set(s, s, s);
      _quat.identity();
      _mat4.compose(p.pos, _quat, _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (pChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    let sChanged = false;
    for (let i = 0; i < MAX_SPLINTERS; i++) {
      const s = this.splinters[i];
      if (!s.active) continue;
      sChanged = true;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        _mat4.makeScale(0, 0, 0);
        this.splinterMesh.setMatrixAt(i, _mat4);
        continue;
      }
      s.vel.y -= 18.0 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.rot.x += s.angVel.x * dt;
      s.rot.y += s.angVel.y * dt;
      s.rot.z += s.angVel.z * dt;
      if (s.pos.y < 0.06) {
        s.pos.y = 0.06;
        s.vel.y *= -0.3;
        s.vel.x *= 0.62;
        s.vel.z *= 0.62;
        s.angVel.multiplyScalar(0.6);
      }
      const sc = s.scale * (1 - (s.age / s.life) * 0.45);
      _scaleVec.set(sc, sc, sc);
      _quat.setFromEuler(s.rot);
      _mat4.compose(s.pos, _quat, _scaleVec);
      this.splinterMesh.setMatrixAt(i, _mat4);
      this.splinterMesh.setColorAt(i, s.color);
    }
    if (sChanged) {
      this.splinterMesh.instanceMatrix.needsUpdate = true;
      if (this.splinterMesh.instanceColor) this.splinterMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    if (this.bulletCamActive) {
      if (this.bulletCamPhase === 'chase' && this.bullet.active) {
        _vecA
          .set(this.bullet.velocity.x, this.bullet.velocity.y, this.bullet.velocity.z)
          .normalize();
        const rightX = -_vecA.z;
        const rightZ = _vecA.x;
        _vecC.set(
          this.bullet.position.x - _vecA.x * 2.6 + rightX * 0.65,
          Math.max(0.8, this.bullet.position.y - _vecA.y * 2.6 + 0.35),
          this.bullet.position.z - _vecA.z * 2.6 + rightZ * 0.65,
        );
        _vecB.set(
          this.bullet.position.x + _vecA.x * 3.0,
          this.bullet.position.y + _vecA.y * 3.0,
          this.bullet.position.z + _vecA.z * 3.0,
        );
        this.camera.position.lerp(_vecC, 1 - Math.exp(-16 * dt));
        this.camera.lookAt(_vecB);
        this.currentFov = THREE.MathUtils.damp(this.currentFov, 42, 12, dt);
      } else {
        const orbit = this.bulletCamTimer * 1.4;
        _vecC.set(
          this.bulletCamImpactPos.x - this.bulletCamShotDir.x * 3.8 + Math.sin(orbit) * 2.4,
          Math.max(1.2, this.bulletCamImpactPos.y + 1.1),
          this.bulletCamImpactPos.z - this.bulletCamShotDir.z * 3.8 + Math.cos(orbit) * 2.4,
        );
        this.camera.position.lerp(_vecC, 1 - Math.exp(-10 * dt));
        this.camera.lookAt(this.bulletCamImpactPos);
        this.currentFov = THREE.MathUtils.damp(this.currentFov, 36, 10, dt);
      }
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
      return;
    }

    const { yaw: aimYaw, pitch: aimPitch } = this.getEffectiveAimAngles();
    const dir = aimAnglesToDirection(aimYaw, aimPitch);
    const adsFactor = this.activeWeapon === 'sniper' ? this.scopeState.zoomRatio : 0;

    // Procedural breathing motion (idle) + footstep head-bob (walk/sprint)
    const p = this.player;
    const isMoving = p.grounded && p.moveSpeedRatio > 0.08;
    const walkPhase = p.distanceTraveled * (p.moveSpeedRatio > 0.68 ? 2.85 : 2.35);
    const bobStrength = isMoving ? p.moveSpeedRatio * (p.crouched ? 0.55 : 1.0) * (1 - adsFactor * 0.78) : 0;
    const headBobY = Math.abs(Math.sin(walkPhase)) * 0.068 * bobStrength;
    const headBobSide = Math.cos(walkPhase * 0.5) * 0.036 * bobStrength;
    const breathY = Math.sin(this.titleTime * 1.45) * 0.016 * (1 - adsFactor * 0.7);
    const landDip = this.landSquash * 0.14;

    const rightX = -dir.z;
    const rightZ = dir.x;
    const eyeY =
      p.position.y +
      THREE.MathUtils.lerp(PLAYER_EYE_STAND, PLAYER_EYE_CROUCH, p.crouchBlend) +
      headBobY +
      breathY -
      landDip;

    _vecC.set(
      p.position.x + rightX * headBobSide,
      eyeY,
      p.position.z + rightZ * headBobSide,
    );
    _vecB.set(_vecC.x + dir.x * 24, _vecC.y + dir.y * 24, _vecC.z + dir.z * 24);

    if (this.activeWeapon === 'sniper' && this.scopeState.mode === 'scoping') {
      const targetFov = THREE.MathUtils.lerp(BASE_FOV, SCOPE_FOV, this.scopeState.zoomRatio);
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 14, dt);
    } else {
      this.currentFov = THREE.MathUtils.damp(this.currentFov, BASE_FOV, 10, dt);
    }
    this.camera.fov = this.currentFov + this.stimFovOffset;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(_vecC);
    this.camera.lookAt(_vecB);

    // Snappy CoDFeelEffects hitmarker camera micro-shake (0.08s, 0.05 magnitude)
    if (this.hitShakeTimer > 0) {
      this.camera.translateX((Math.random() * 2 - 1) * HIT_SHAKE_MAGNITUDE);
      this.camera.translateY((Math.random() * 2 - 1) * HIT_SHAKE_MAGNITUDE);
    }

    // Smooth camera roll/tilt driven by ACTUAL lateral velocity (plus directional damage flinch)
    const camRightX = Math.cos(this.yaw);
    const camRightZ = -Math.sin(this.yaw);
    const lateralVel = p.velocity.x * camRightX + p.velocity.z * camRightZ;
    const normStrafe = THREE.MathUtils.clamp(lateralVel / 7.2, -1, 1);
    const targetRoll = -normStrafe * 0.042 * (1 - adsFactor * 0.65);
    this.strafeRoll = THREE.MathUtils.damp(this.strafeRoll, targetRoll, 10, dt);
    this.camera.rotation.z += this.strafeRoll + this.flinchRoll;
    this.camera.rotation.x += this.flinchPitch;

    if (this.trauma > 0.001) {
      const shake = this.trauma * this.trauma * 0.16;
      this.camera.rotation.z += (Math.random() * 2 - 1) * shake;
      this.camera.rotation.x += (Math.random() * 2 - 1) * shake * 0.55;
      this.camera.rotation.y += (Math.random() * 2 - 1) * shake * 0.25;
    }

    // TacticalFlashlight: slerp beam smoothly behind camera rotation (swaySmooth = 8.0)
    const showLight = this.phase === 'playing' && !this.bulletCamActive && this.flashlightOn;
    if (showLight) {
      if (!this.flashlightInitialized) {
        this.flashlightQuat.copy(this.camera.quaternion);
        this.flashlightInitialized = true;
      } else {
        this.flashlightQuat.slerp(
          this.camera.quaternion,
          Math.min(1, dt * FLASHLIGHT_SWAY_SMOOTH),
        );
      }
      _camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      _camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      _vecA.copy(_negZ).applyQuaternion(this.camera.quaternion);

      this.flashlightSpot.position
        .copy(this.camera.position)
        .addScaledVector(_camRight, 0.16)
        .addScaledVector(_camUp, -0.06)
        .addScaledVector(_vecA, 0.55);

      _vecA.copy(_negZ).applyQuaternion(this.flashlightQuat);
      this.flashlightTarget.position
        .copy(this.flashlightSpot.position)
        .addScaledVector(_vecA, 24);
      this.flashlightTarget.updateMatrixWorld();

      this.flashlightCone.position.copy(this.flashlightSpot.position);
      this.flashlightCone.quaternion.copy(this.flashlightQuat);
      this.flashlightConeMat.opacity = 0.05 * (1 - adsFactor * 0.85);
      this.flashlightSpot.visible = true;
      this.flashlightCone.visible = this.flashlightConeMat.opacity > 0.01;
    } else {
      this.flashlightSpot.visible = false;
      this.flashlightCone.visible = false;
    }
  }

  private render(): void {
    this.postMaterial.uniforms.time.value = this.titleTime;
    this.postMaterial.uniforms.uPs2Effect.value = this.ps2EffectEnabled ? 1.0 : 0.0;
    this.postMaterial.uniforms.uFlash.value = this.flashAmount;
    this.postMaterial.uniforms.uScopeDim.value =
      this.phase === 'playing' &&
      !this.bulletCamActive &&
      this.activeWeapon === 'sniper' &&
      this.scopeState.mode === 'scoping'
        ? this.scopeState.zoomRatio
        : 0;
    this.postMaterial.uniforms.uSlowMo.value = this.slowMoGrade;
    this.postMaterial.uniforms.uBlastBlur.value = this.blastBlur;
    this.postMaterial.uniforms.uDamageSplatter.value = this.damageSplatter;
    this.postMaterial.uniforms.uBloodOverlay.value = this.vitality.bloodOverlayAlpha;
    this.postMaterial.uniforms.uLowHpPulse.value = this.lowHpPulse;
    this.postMaterial.uniforms.uStimGlow.value = this.stimGlow;

    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);

    if (
      this.viewmodel.rig.visible ||
      this.gadgets.c4Rig.visible ||
      this.gadgets.stimRig.visible
    ) {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodelScene, this.viewmodelCamera);
      this.renderer.autoClear = true;
    }

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }

  private pushTelemetry(): void {
    const zombiesTotal = this.city.zombies.length;
    const zombiesAlive = this.city.zombies.filter((z) => z.alive).length;
    const civiliansTotal = this.city.civilians.length;
    const civiliansRescued = this.city.civilians.filter((c) => c.rescued).length;
    const vehicles = this.city.explosives.filter(
      (e) => e.kind === 'car' || e.kind === 'taxi' || e.kind === 'truck' || e.kind === 'police',
    );
    const vehiclesDestroyed = vehicles.filter((v) => v.destroyed).length;

    const blips = computeMinimapBlips(
      this.player.position,
      this.yaw,
      MINIMAP_RANGE,
      this.city.zombies,
      this.city.civilians,
      this.city.explosives,
      this.c4Charges,
    );

    this.callbacks.onTelemetry({
      phase: this.phase,
      ammo: 999,
      targetsDestroyed: zombiesTotal - zombiesAlive,
      targetsTotal: zombiesTotal,
      targetStates: [],
      scopeHeld: this.activeWeapon === 'sniper' && this.scopeState.scopeHeld,
      viewMode: this.scopeState.mode,
      zoomRatio: this.activeWeapon === 'sniper' ? this.scopeState.zoomRatio : 0,
      breath: this.scopeState.breath,
      windSpeed: Math.abs(this.city.wind.x),
      windDirX: this.city.wind.x >= 0 ? 1 : -1,
      bulletCamActive: this.bulletCamActive,
      bulletBounced: false,
      eventBanner: this.eventBanner,
      yaw: this.yaw,
      pitch: this.pitch,
      crouched: this.player.crouched,
      grounded: this.player.grounded,
      animState: this.animState,
      qualityTier: this.qualityTier,
      internalHeight: this.internalHeight,
      cameraClipped: false,
      ps2EffectEnabled: this.ps2EffectEnabled,
      score: this.score,
      zombiesAlive,
      zombiesTotal,
      civiliansRescued,
      civiliansTotal,
      vehiclesDestroyed,
      vehiclesTotal: vehicles.length,
      activeWeapon: this.activeWeapon,
      c4Planted: this.c4Charges.length,
      minimapBlips: blips,
      radioMessage: this.radioMessage ? { ...this.radioMessage } : null,
      playerPos: { ...this.player.position },
      hitmarker: this.hitmarkerKind,
      hp: Math.round(this.vitality.hp),
      maxHp: this.vitality.maxHp,
      ghostHp: Math.round(this.ghostHp),
      damageDirAngle: this.damageDirAngle,
      damageDirActive: this.damageDirActive,
      lowHp: this.vitality.hp > 0 && this.vitality.hp < 30,
      isRegenerating: this.isRegenerating,
      isHealing: this.vitality.isHealing,
      stimProgress: this.stimProgress,
      canStim:
        this.vitality.hp > 0 &&
        this.vitality.hp < this.vitality.maxHp &&
        !this.vitality.isHealing,
      flashlightOn: this.flashlightOn,
    });
  }

  public dispose(): void {
    this.disposed = true;
    soundEngine.stopHeartbeat();
    soundEngine.stopAmbientWind();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.renderTarget.dispose();
    this.envRenderTarget?.dispose();
    this.postMaterial.dispose();
    this.textures.dispose();
    this.cityTextures.dispose();
    this.particleTex?.dispose();
    this.dustPoints?.geometry.dispose();
    (this.dustPoints?.material as THREE.Material | undefined)?.dispose();
    this.emberPoints?.geometry.dispose();
    (this.emberPoints?.material as THREE.Material | undefined)?.dispose();
    this.rainLines?.geometry.dispose();
    (this.rainLines?.material as THREE.Material | undefined)?.dispose();
    this.flashlightConeTex?.dispose();
    RealisticUpgrade.clearFX(this.scene);
    RealisticUpgrade.disposeTextures();
    if ('textures' in this.viewmodel) this.viewmodel.textures?.dispose();
    const disposeScene = (target: THREE.Scene) => {
      target.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material?.dispose();
        }
      });
    };
    disposeScene(this.scene);
    disposeScene(this.viewmodelScene);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
