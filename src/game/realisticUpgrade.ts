// ============================================================================
// ONE SHOT SNIPER — REALISTIC UPGRADE MODULE (Three.js / TypeScript)
// Complete PBR procedural textures, ACES lighting, sculpted cars, anatomical
// zombies, realistic Kar98k + human hands, bolt-action, shells, muzzle FX.
// ============================================================================

import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

export interface RealisticTextureBank {
  wood: PBRTextureSet;
  gunmetal: PBRTextureSet;
  glove: PBRTextureSet;
  sleeve: PBRTextureSet;
  skin: PBRTextureSet;
  zombieSkin: PBRTextureSet;
  carPaint: PBRTextureSet;
  asphalt: PBRTextureSet;
  glowSpriteTex: THREE.CanvasTexture;
}

export type RealisticCarType = 'sedan' | 'taxi' | 'police' | 'suv';

export interface RealisticCarOptions {
  type?: RealisticCarType;
  color?: number;
}

export interface FingerChain {
  root: THREE.Group;
  j2: THREE.Group;
  j3: THREE.Group;
}

export interface RealisticZombieState {
  alive: boolean;
  isRunning: boolean;
  moveSpeed: number;
  maxSpeed: number;
  shamblePhase: number;
  attackTimer: number;
  variant: number;
  deathTimer: number;
  ragdoll?: {
    active: boolean;
    rotX: number;
    rotZ: number;
    settled: boolean;
  };
}

export interface RealisticFPSRig {
  rig: THREE.Group;
  rifle: THREE.Group;
  bolt: THREE.Group;
  boltHandle: THREE.Group;
  scopeGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftFingers: FingerChain[];
  rightFingers: FingerChain[];
  muzzlePoint: THREE.Object3D;
  shellEjectPoint: THREE.Object3D;
  muzzleFlash: THREE.Group;
  restBoltPos: THREE.Vector3;
  restBoltRot: THREE.Euler;
  restRightArmPos: THREE.Vector3;
  restRightArmRot: THREE.Euler;
}

export interface FPSRigState {
  visible: boolean;
  ads: number; // 0..1
  crouched: boolean;
  grounded: boolean;
  moveSpeedRatio: number;
  distanceTraveled: number;
  sprintBlend: number;
  landSquash: number;
  aimLagX: number;
  aimLagY: number;
  recoilAmount: number;
  boltCycleProgress: number; // -1 when idle, 0..1 during cycle
  muzzleFlashActive: boolean;
}

interface ActiveMuzzleFX {
  group: THREE.Group;
  light: THREE.PointLight;
  age: number;
  life: number;
}

interface ActiveShellFX {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  age: number;
  life: number;
  bounces: number;
}

interface ActiveImpactParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
  gravity: number;
  startScale: number;
}

// ----------------------------------------------------------------------------
// 1. PROCEDURAL PBR TEXTURE GENERATOR (Albedo + Normal + Roughness)
// ----------------------------------------------------------------------------
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function createPBRSet(
  size: number,
  baseColorFn: (u: number, v: number, x: number, y: number) => [number, number, number],
  normalHeightFn: (u: number, v: number, x: number, y: number) => number,
  roughFn: (u: number, v: number, x: number, y: number) => number,
  repeat = 1,
): PBRTextureSet {
  const albedoC = makeCanvas(size);
  const roughC = makeCanvas(size);
  const normC = makeCanvas(size);
  const aCtx = albedoC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const nCtx = normC.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const nImg = nCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const idx = (y * size + x) * 4;
      const pIdx = y * size + x;
      const col = baseColorFn(u, v, x, y);
      aImg.data[idx] = Math.max(0, Math.min(255, col[0]));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, col[1]));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, col[2]));
      aImg.data[idx + 3] = 255;

      const r = Math.max(0, Math.min(255, roughFn(u, v, x, y) * 255));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = r;
      rImg.data[idx + 3] = 255;

      heights[pIdx] = normalHeightFn(u, v, x, y);
    }
  }

  const strength = 3.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pIdx = y * size + x;
      const idx = pIdx * 4;
      const hL = heights[y * size + ((x - 1 + size) % size)];
      const hR = heights[y * size + ((x + 1) % size)];
      const hU = heights[((y - 1 + size) % size) * size + x];
      const hD = heights[((y + 1) % size) * size + x];
      let nx = (hL - hR) * strength;
      let ny = (hU - hD) * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      nImg.data[idx] = (nx * 0.5 + 0.5) * 255;
      nImg.data[idx + 1] = (ny * 0.5 + 0.5) * 255;
      nImg.data[idx + 2] = (nz * 0.5 + 0.5) * 255;
      nImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);

  const makeTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 4;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  return {
    map: makeTex(albedoC, true),
    roughnessMap: makeTex(roughC, false),
    normalMap: makeTex(normC, false),
  };
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const c = makeCanvas(64);
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.32, 'rgba(255,244,210,0.7)');
  grad.addColorStop(0.7, 'rgba(255,190,110,0.22)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let cachedTex: RealisticTextureBank | null = null;

function getTex(): RealisticTextureBank {
  if (cachedTex) return cachedTex;
  cachedTex = {
    wood: createPBRSet(
      256,
      (u, v) => {
        const grain = Math.sin(v * 42 + Math.sin(u * 12) * 2.2) * 14;
        const r = 92 + grain;
        const g = 48 + grain * 0.55;
        const b = 22 + grain * 0.3;
        const n = (hash2(u * 120, v * 30) - 0.5) * 10;
        return [r + n, g + n * 0.6, b + n * 0.4];
      },
      (u, v) => 0.5 + 0.35 * Math.sin(v * 50 + Math.sin(u * 10) * 3),
      (u, v) => 0.42 + 0.18 * Math.sin(v * 35),
      1,
    ),
    gunmetal: createPBRSet(
      256,
      (u, v) => {
        const scratch = hash2(u * 180, v * 180) * 24;
        const wear = Math.max(0, Math.sin(u * 20 + v * 12) - 0.65) * 48;
        return [68 + scratch + wear, 74 + scratch + wear, 84 + scratch + wear];
      },
      (u, v) =>
        0.5 + (hash2(u * 90, v * 90) - 0.5) * 0.15 + (Math.sin(v * 40) > 0.94 ? 0.2 : 0),
      (u, v) => 0.30 + hash2(u * 50, v * 50) * 0.22,
      1,
    ),
    glove: createPBRSet(
      128,
      (u, v) => {
        const grain = (hash2(u * 90, v * 90) - 0.5) * 16;
        const stitch = Math.abs(((v * 8) % 1) - 0.5) < 0.045 ? 24 : 0;
        return [32 + grain + stitch, 31 + grain + stitch, 29 + grain + stitch];
      },
      (u, v) => 0.5 + (hash2(u * 60, v * 60) - 0.5) * 0.4,
      (u, v) => 0.68 + hash2(u * 40, v * 40) * 0.2,
      1,
    ),
    sleeve: createPBRSet(
      128,
      (u, v) => {
        const fold = Math.sin(v * 26 + Math.sin(u * 14) * 2) * 14;
        return [52 + fold, 62 + fold, 40 + fold * 0.8];
      },
      (u, v) => 0.5 + 0.4 * Math.sin(v * 28 + Math.sin(u * 12) * 2),
      () => 0.85,
      1,
    ),
    skin: createPBRSet(
      128,
      (u, v) => {
        const n = (hash2(u * 70, v * 70) - 0.5) * 14;
        const vein = Math.sin(u * 12 + v * 9) > 0.82 ? -12 : 0;
        return [186 + n + vein, 122 + n * 0.8 + vein, 90 + n * 0.6 + vein * 0.5];
      },
      (u, v) => 0.5 + (hash2(u * 45, v * 45) - 0.5) * 0.25,
      (u, v) => 0.62 + hash2(u * 30, v * 30) * 0.15,
      1,
    ),
    zombieSkin: createPBRSet(
      128,
      (u, v) => {
        const rot = Math.sin(u * 18 + v * 12) * 16;
        const vein = hash2(u * 40, v * 40) > 0.72 ? 28 : 0;
        return [96 + rot * 0.5, 114 + rot + vein * 0.4, 84 + rot * 0.7];
      },
      (u, v) => 0.5 + (hash2(u * 55, v * 55) - 0.5) * 0.55,
      (u, v) => 0.58 + hash2(u * 45, v * 45) * 0.3,
      1,
    ),
    carPaint: createPBRSet(
      128,
      (u, v) => {
        const d = (hash2(u * 150, v * 150) - 0.5) * 8;
        return [205 + d, 205 + d, 205 + d];
      },
      (u, v) => 0.5 + (hash2(u * 80, v * 80) - 0.5) * 0.06,
      (u, v) => 0.22 + hash2(u * 30, v * 30) * 0.12,
      1,
    ),
    asphalt: createPBRSet(
      128,
      (u, v) => {
        const g = 28 + hash2(u * 120, v * 120) * 26;
        return [g, g * 0.96, g * 0.9];
      },
      (u, v) => 0.5 + (hash2(u * 90, v * 90) - 0.5) * 0.8,
      (u, v) => 0.78 + hash2(u * 50, v * 50) * 0.18,
      8,
    ),
    glowSpriteTex: createSoftGlowTexture(),
  };
  return cachedTex;
}

function makePBRMat(
  tex: PBRTextureSet,
  extra: {
    metalness?: number;
    roughness?: number;
    color?: number;
    fog?: boolean;
    transparent?: boolean;
    opacity?: number;
    normalScale?: number;
    envMapIntensity?: number;
  } = {},
): THREE.MeshStandardMaterial {
  const ns = extra.normalScale ?? 0.8;
  return new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(ns, ns),
    roughnessMap: tex.roughnessMap,
    metalness: extra.metalness ?? 0.25,
    roughness: extra.roughness ?? 0.75,
    color: extra.color ?? 0xffffff,
    fog: extra.fog ?? true,
    transparent: extra.transparent ?? false,
    opacity: extra.opacity ?? 1,
    envMapIntensity: extra.envMapIntensity ?? 1.0,
  });
}

// ----------------------------------------------------------------------------
// 2. RENDERER / LIGHTING / ENVIRONMENT REALISTIC SETUP
// ----------------------------------------------------------------------------
function setupRealisticRenderer(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera?: THREE.PerspectiveCamera,
  isSoftwareGl = false,
): THREE.WebGLRenderTarget | null {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  let envRT: THREE.WebGLRenderTarget | null = null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x4a2a36);
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(6, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffb870 }),
    );
    sun.position.set(-10, 12, -18);
    envScene.add(sun);
    const coolSky = new THREE.Mesh(
      new THREE.SphereGeometry(6, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x82a6ff }),
    );
    coolSky.position.set(14, 12, 16);
    envScene.add(coolSky);
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(30, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x5c3c56, side: THREE.BackSide }),
    );
    envScene.add(sky);
    envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.8;
    sun.geometry.dispose();
    (sun.material as THREE.Material).dispose();
    coolSky.geometry.dispose();
    (coolSky.material as THREE.Material).dispose();
    sky.geometry.dispose();
    (sky.material as THREE.Material).dispose();
    pmrem.dispose();
  } catch {
    // Fallback if PMREM unsupported
  }

  scene.background = new THREE.Color(0x2a1412);
  scene.fog = new THREE.FogExp2(0x361a16, 0.011);

  const hemi = new THREE.HemisphereLight(0x886892, 0x341c14, 0.82);
  hemi.position.set(0, 30, 0);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0xffc084, 2.2);
  moon.position.set(-22, 30, -16);
  moon.castShadow = true;
  const shadowSize = isSoftwareGl ? 1024 : 2048;
  moon.shadow.mapSize.set(shadowSize, shadowSize);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 110;
  moon.shadow.camera.left = -42;
  moon.shadow.camera.right = 42;
  moon.shadow.camera.top = 42;
  moon.shadow.camera.bottom = -42;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.02;
  scene.add(moon);

  const fill = new THREE.DirectionalLight(0x5b7cff, 0.35);
  fill.position.set(18, 12, 16);
  scene.add(fill);

  if (camera) {
    camera.near = 0.08;
    camera.far = 260;
    camera.updateProjectionMatrix();
  }

  return envRT;
}

// ----------------------------------------------------------------------------
// 3. REALISTIC SCULPTED CAR (Extrude profile + 5-spoke wheels + lights + sirens)
// ----------------------------------------------------------------------------
function createTaperedBox(
  w: number,
  h: number,
  d: number,
  topX = 0.8,
  topZ = 0.72,
): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) {
      p.setX(i, p.getX(i) * topX);
      p.setZ(i, p.getZ(i) * topZ);
    }
  }
  g.computeVertexNormals();
  return g;
}

function createRealisticCar({ type = 'sedan', color = 0x9b2019 }: RealisticCarOptions = {}): THREE.Group {
  const TEX = getTex();
  const car = new THREE.Group();
  const paintColor =
    type === 'taxi' ? 0xd9a021 : type === 'police' ? 0x2a3546 : color;
  const matPaint = makePBRMat(TEX.carPaint, {
    color: paintColor,
    metalness: type === 'police' ? 0.56 : 0.68,
    roughness: 0.28,
    envMapIntensity: 1.25,
  });
  const matChrome = new THREE.MeshStandardMaterial({
    color: 0xc8cdd4,
    metalness: 0.95,
    roughness: 0.18,
    envMapIntensity: 1.25,
  });
  const matDark = new THREE.MeshStandardMaterial({
    color: 0x15161a,
    metalness: 0.35,
    roughness: 0.72,
  });
  const matTire = new THREE.MeshStandardMaterial({
    color: 0x101012,
    roughness: 0.92,
    metalness: 0.02,
  });
  const matGlass = new THREE.MeshStandardMaterial({
    color: 0x16222c,
    metalness: 0.9,
    roughness: 0.06,
    transparent: true,
    opacity: 0.78,
    envMapIntensity: 1.45,
  });
  const matHead = new THREE.MeshStandardMaterial({
    color: 0xffe7b0,
    emissive: 0xffd27a,
    emissiveIntensity: 2.4,
    roughness: 0.15,
  });
  const matTail = new THREE.MeshStandardMaterial({
    color: 0xff2215,
    emissive: 0xff1a0d,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });

  // Sculpted side profile extruded along X then rotated so length lies on Z
  const sedanProfile: Array<[number, number]> = [
    [-2.15, 0.34],
    [-2.18, 0.68],
    [-1.65, 0.8],
    [-0.95, 0.86],
    [-0.55, 1.36],
    [0.65, 1.4],
    [1.15, 0.9],
    [1.85, 0.84],
    [2.12, 0.66],
    [2.1, 0.34],
  ];
  const suvProfile: Array<[number, number]> = [
    [-2.15, 0.42],
    [-2.15, 0.85],
    [-1.85, 1.05],
    [-1.15, 1.08],
    [-0.82, 1.72],
    [1.35, 1.74],
    [1.78, 1.12],
    [2.12, 1.0],
    [2.12, 0.42],
  ];
  const pts = type === 'suv' ? suvProfile : sedanProfile;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  const bodyW = type === 'suv' ? 2.02 : 1.88;
  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: bodyW,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
    steps: 1,
  });
  bodyGeo.translate(0, 0, -bodyW / 2);
  bodyGeo.rotateY(Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, matPaint);
  body.castShadow = true;
  body.receiveShadow = true;
  car.add(body);

  // Cabin glass wrap + roof cap
  const cabinH = type === 'suv' ? 0.66 : 0.52;
  const cabinZ = type === 'suv' ? 0.26 : 0.12;
  const glassMesh = new THREE.Mesh(
    createTaperedBox(bodyW * 0.88, cabinH, type === 'suv' ? 2.2 : 1.55, 0.86, 0.74),
    matGlass,
  );
  glassMesh.position.set(0, type === 'suv' ? 1.38 : 1.11, cabinZ);
  car.add(glassMesh);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.78, 0.06, type === 'suv' ? 1.8 : 1.12),
    matPaint,
  );
  roof.position.set(0, type === 'suv' ? 1.72 : 1.37, cabinZ);
  roof.castShadow = true;
  car.add(roof);

  // Chrome bumpers + grille
  for (const z of [-2.18, 2.18]) {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 1.02, 0.18, 0.16), matChrome);
    bumper.position.set(0, 0.44, z);
    car.add(bumper);
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.22, 0.05), matDark);
  grille.position.set(0, 0.62, -2.2);
  car.add(grille);

  // Emissive headlights + taillights + subtle halo sprites
  for (const x of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), matHead);
    hl.position.set(x, 0.66, -2.18);
    car.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.08), matTail);
    tl.position.set(x, 0.68, 2.16);
    car.add(tl);

    if (type === 'police' || type === 'taxi') {
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: TEX.glowSpriteTex,
          color: 0xffdf99,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      glow.position.set(x, 0.66, -2.35);
      glow.scale.set(1.5, 1.5, 1);
      car.add(glow);
    }
  }

  // Side mirrors
  for (const x of [-1.02, 1.02]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.12), matPaint);
    mirror.position.set(x, 1.02, -0.52);
    car.add(mirror);
  }

  // 4 articulated wheels with 5 spokes, chrome rims, brake discs, and fender arches
  const wheelCoords: Array<[number, number, number]> = [
    [-bodyW / 2 + 0.04, 0.36, -1.32],
    [bodyW / 2 - 0.04, 0.36, -1.32],
    [-bodyW / 2 + 0.04, 0.36, 1.36],
    [bodyW / 2 - 0.04, 0.36, 1.36],
  ];
  const wheels: THREE.Group[] = [];
  const r = type === 'suv' ? 0.4 : 0.35;
  const tireGeo = new THREE.CylinderGeometry(r, r, 0.24, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(r * 0.58, r * 0.58, 0.26, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(r * 0.42, r * 0.42, 0.275, 10);
  discGeo.rotateZ(Math.PI / 2);
  const archGeo = new THREE.TorusGeometry(r + 0.06, 0.05, 6, 12, Math.PI);

  for (const [wx, wy, wz] of wheelCoords) {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, matTire);
    tire.castShadow = true;
    wGroup.add(tire);
    const rim = new THREE.Mesh(rimGeo, matChrome);
    wGroup.add(rim);
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.05, r * 1.08), matDark);
      spoke.rotation.x = (s / 5) * Math.PI;
      wGroup.add(spoke);
    }
    const disc = new THREE.Mesh(discGeo, matDark);
    wGroup.add(disc);
    const arch = new THREE.Mesh(archGeo, matDark);
    arch.rotation.y = Math.PI / 2;
    arch.position.set(wx + (wx > 0 ? -0.03 : 0.03), wy + 0.08, wz);
    car.add(arch);
    wGroup.position.set(wx, wy, wz);
    car.add(wGroup);
    wheels.push(wGroup);
  }

  // Taxi glowing sign / Police flashing lightbar
  let sirenRed: THREE.Mesh | undefined;
  let sirenBlue: THREE.Mesh | undefined;
  let sirenGlowRed: THREE.Sprite | undefined;
  let sirenGlowBlue: THREE.Sprite | undefined;

  if (type === 'taxi') {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.16, 0.22),
      new THREE.MeshStandardMaterial({
        color: 0xffd447,
        emissive: 0xffb700,
        emissiveIntensity: 2.0,
      }),
    );
    sign.position.set(0, 1.48, cabinZ);
    car.add(sign);
  }

  if (type === 'police') {
    const matDoor = new THREE.MeshStandardMaterial({
      color: 0xdce2ea,
      metalness: 0.25,
      roughness: 0.35,
    });
    for (const sx of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 1.48), matDoor);
      door.position.set(sx * (bodyW / 2 + 0.06), 0.62, 0.1);
      car.add(door);
    }

    sirenRed = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.12, 0.2),
      new THREE.MeshStandardMaterial({
        color: 0xff2020,
        emissive: 0xff0000,
        emissiveIntensity: 3.2,
      }),
    );
    sirenRed.position.set(-0.22, 1.46, cabinZ);
    sirenBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.12, 0.2),
      new THREE.MeshStandardMaterial({
        color: 0x2266ff,
        emissive: 0x0044ff,
        emissiveIntensity: 3.2,
      }),
    );
    sirenBlue.position.set(0.22, 1.46, cabinZ);

    sirenGlowRed = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: TEX.glowSpriteTex,
        color: 0xff2424,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    sirenGlowRed.position.set(-0.22, 1.56, cabinZ);
    sirenGlowRed.scale.set(4.0, 4.0, 1);

    sirenGlowBlue = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: TEX.glowSpriteTex,
        color: 0x1e80ff,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    sirenGlowBlue.position.set(0.22, 1.56, cabinZ);
    sirenGlowBlue.scale.set(4.0, 4.0, 1);

    car.add(sirenRed, sirenBlue, sirenGlowRed, sirenGlowBlue);
  }

  car.userData = {
    type,
    wheels,
    radius: r,
    sirenRed,
    sirenBlue,
    sirenGlowRed,
    sirenGlowBlue,
    sirenPhase: 0,
  };
  return car;
}

function updateCar(car: THREE.Group, time: number, dt: number, speed = 0, alive = true): void {
  const ud = car.userData as {
    wheels?: THREE.Group[];
    radius?: number;
    sirenRed?: THREE.Mesh;
    sirenBlue?: THREE.Mesh;
    sirenGlowRed?: THREE.Sprite;
    sirenGlowBlue?: THREE.Sprite;
    sirenPhase?: number;
  };
  if (speed !== 0 && ud.wheels && ud.radius) {
    const spin = (speed * dt) / ud.radius;
    for (const w of ud.wheels) {
      w.rotation.x -= spin;
    }
  }
  if (ud.sirenRed && ud.sirenBlue) {
    if (!alive) {
      if (ud.sirenGlowRed) ud.sirenGlowRed.visible = false;
      if (ud.sirenGlowBlue) ud.sirenGlowBlue.visible = false;
      return;
    }
    const redOn = Math.sin(time * 8.5 + (ud.sirenPhase ?? 0)) > 0;
    const redMat = ud.sirenRed.material as THREE.MeshStandardMaterial;
    const blueMat = ud.sirenBlue.material as THREE.MeshStandardMaterial;
    redMat.emissiveIntensity = redOn ? 4.2 : 0.35;
    blueMat.emissiveIntensity = redOn ? 0.35 : 4.2;
    if (ud.sirenGlowRed) {
      ud.sirenGlowRed.visible = redOn;
      ud.sirenGlowRed.scale.setScalar(redOn ? 4.4 : 0.1);
    }
    if (ud.sirenGlowBlue) {
      ud.sirenGlowBlue.visible = !redOn;
      ud.sirenGlowBlue.scale.setScalar(!redOn ? 4.4 : 0.1);
    }
  }
}

// ----------------------------------------------------------------------------
// 4. REALISTIC ANATOMICAL ZOMBIE (Articulated fingers, jaw, exposed ribs, gore)
// ----------------------------------------------------------------------------
function createFingerChain(
  mat: THREE.Material,
  matTip: THREE.Material,
  len: number,
  rad: number,
): FingerChain {
  const root = new THREE.Group();
  const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(rad, len * 0.42, 3, 6), mat);
  seg1.rotation.x = Math.PI / 2;
  seg1.position.z = -len * 0.24;
  root.add(seg1);

  const j2 = new THREE.Group();
  j2.position.z = -len * 0.46;
  const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(rad * 0.9, len * 0.36, 3, 6), mat);
  seg2.rotation.x = Math.PI / 2;
  seg2.position.z = -len * 0.2;
  j2.add(seg2);

  const j3 = new THREE.Group();
  j3.position.z = -len * 0.38;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.85, len * 0.34, 6), matTip);
  tip.rotation.x = -Math.PI / 2;
  tip.position.z = -len * 0.16;
  j3.add(tip);

  j2.add(j3);
  root.add(j2);
  return { root, j2, j3 };
}

function createRealisticZombie(variant = 0): THREE.Group {
  const TEX = getTex();
  const shirtPalette = [0x4a3b32, 0x3b444d, 0x523434];
  const skinPalette = [0x9ba68a, 0x899b7c, 0x99957d];
  const matSkin = makePBRMat(TEX.zombieSkin, {
    metalness: 0.02,
    roughness: 0.82,
    color: skinPalette[variant % skinPalette.length],
  });
  const matShirt = makePBRMat(TEX.sleeve, {
    metalness: 0.0,
    roughness: 0.92,
    color: shirtPalette[variant % shirtPalette.length],
  });
  const matPants = makePBRMat(TEX.sleeve, {
    metalness: 0.0,
    roughness: 0.95,
    color: 0x23262c,
  });
  const matBlood = new THREE.MeshStandardMaterial({
    color: 0x6b0808,
    roughness: 0.35,
    metalness: 0.1,
  });
  const matEye = new THREE.MeshStandardMaterial({
    color: 0xff5518,
    emissive: 0xff3c00,
    emissiveIntensity: 3.2,
  });
  const matTeeth = new THREE.MeshStandardMaterial({ color: 0xd6c9a3, roughness: 0.6 });
  const matHair = new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.95 });
  const matBone = new THREE.MeshStandardMaterial({ color: 0xd9d0ba, roughness: 0.65 });
  const matBoot = new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.88 });

  const root = new THREE.Group();

  // Pelvis
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.26), matPants);
  pelvis.position.y = 0.78;
  pelvis.castShadow = true;
  root.add(pelvis);

  // Hunched Spine / Torso
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.86, 0);
  torsoGroup.rotation.x = 0.3;
  root.add(torsoGroup);

  const torso = new THREE.Mesh(createTaperedBox(0.56, 0.68, 0.3, 1.12, 1.0), matShirt);
  torso.position.y = 0.34;
  torso.castShadow = true;
  torsoGroup.add(torso);

  // Exposed ribs / torn flesh
  for (let i = 0; i < 3; i++) {
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(0.14 - i * 0.015, 0.016, 5, 8, Math.PI),
      matBone,
    );
    rib.rotation.y = Math.PI / 2;
    rib.rotation.z = Math.PI / 2;
    rib.position.set(-0.11, 0.26 + i * 0.09, -0.14);
    torsoGroup.add(rib);
  }
  const gore = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.08), matBlood);
  gore.position.set(-0.1, 0.34, -0.135);
  torsoGroup.add(gore);

  // Neck + Tapered Head + Articulated Jaw
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, -0.02);
  torsoGroup.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.12, 8), matSkin);
  neck.position.y = 0.03;
  headPivot.add(neck);

  const head = new THREE.Mesh(createTaperedBox(0.3, 0.32, 0.3, 0.88, 0.9), matSkin);
  head.position.y = 0.24;
  head.castShadow = true;
  headPivot.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.315, 0.1, 0.31), matHair);
  hair.position.set(0, 0.37, 0.01);
  headPivot.add(hair);

  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.045, 0.08), matSkin);
  brow.position.set(0, 0.27, -0.14);
  headPivot.add(brow);

  const eyeGlows: THREE.Sprite[] = [];
  for (const x of [-0.072, 0.072]) {
    const socket = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.04), matBlood);
    socket.position.set(x, 0.225, -0.145);
    headPivot.add(socket);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), matEye);
    eye.position.set(x, 0.225, -0.162);
    headPivot.add(eye);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: TEX.glowSpriteTex,
        color: 0xff5a1f,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.position.set(x, 0.225, -0.19);
    glow.scale.set(0.18, 0.18, 1);
    headPivot.add(glow);
    eyeGlows.push(glow);
  }

  // Articulated jaw with teeth & blood smear
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.13, -0.02);
  headPivot.add(jawPivot);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.22), matSkin);
  jaw.position.set(0, -0.02, -0.06);
  jawPivot.add(jaw);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.04), matTeeth);
  teeth.position.set(0, 0.028, -0.145);
  jawPivot.add(teeth);
  const mouthBlood = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.02), matBlood);
  mouthBlood.position.set(0, -0.04, -0.168);
  jawPivot.add(mouthBlood);

  // Articulated arms + forearms + clawed 4-finger hands
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.34, 0.56, 0);
    torsoGroup.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.24, 4, 7), matShirt);
    upperArm.rotation.x = Math.PI / 2;
    upperArm.position.set(0, -0.02, -0.16);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.02, -0.32);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.22, 4, 7), matSkin);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, 0, -0.15);
    forearm.castShadow = true;
    elbow.add(forearm);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.11), matSkin);
    palm.position.set(0, 0, -0.3);
    elbow.add(palm);

    const fingers: FingerChain[] = [];
    for (let f = 0; f < 4; f++) {
      const chain = createFingerChain(matSkin, matBlood, 0.11, 0.015);
      chain.root.position.set((f - 1.5) * 0.024, 0.008, -0.34);
      elbow.add(chain.root);
      fingers.push(chain);
    }

    return { shoulder, elbow, fingers };
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // Articulated legs + shins + combat boots
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.14, 0.72, 0);
    root.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.092, 0.24, 4, 7), matPants);
    thigh.position.y = -0.18;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.36, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.24, 4, 7), matPants);
    shin.position.y = -0.17;
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.26), matBoot);
    boot.position.set(0, -0.34, -0.05);
    boot.castShadow = true;
    knee.add(boot);

    return { hip, knee };
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  root.userData = {
    torsoGroup,
    headPivot,
    jawPivot,
    armL,
    armR,
    legL,
    legR,
    eyeGlows,
    baseY: 0,
  };
  return root;
}

function updateZombie(
  zombie: THREE.Group,
  _playerPos: { x: number; y: number; z: number },
  time: number,
  _dt: number,
  state: RealisticZombieState,
): void {
  const ud = zombie.userData as {
    torsoGroup: THREE.Group;
    headPivot: THREE.Group;
    jawPivot: THREE.Group;
    armL: { shoulder: THREE.Group; elbow: THREE.Group; fingers: FingerChain[] };
    armR: { shoulder: THREE.Group; elbow: THREE.Group; fingers: FingerChain[] };
    legL: { hip: THREE.Group; knee: THREE.Group };
    legR: { hip: THREE.Group; knee: THREE.Group };
    eyeGlows: THREE.Sprite[];
  };
  if (!ud?.torsoGroup) return;

  if (!state.alive) {
    for (const g of ud.eyeGlows) g.visible = false;
    if (state.ragdoll && state.ragdoll.active) {
      ud.torsoGroup.rotation.set(state.ragdoll.rotX, 0, state.ragdoll.rotZ);
      ud.torsoGroup.position.y = state.ragdoll.settled ? 0.34 : 0.65;
      ud.legL.hip.rotation.x = -0.35;
      ud.legR.hip.rotation.x = 0.42;
      ud.armL.shoulder.rotation.x = 0.65;
      ud.armR.shoulder.rotation.x = -0.45;
    } else {
      const fall = Math.min(1, state.deathTimer);
      const eased = 1 - (1 - fall) * (1 - fall);
      ud.torsoGroup.rotation.set(0.3 + eased * (Math.PI * 0.44), 0, 0);
      ud.torsoGroup.position.y = 0.86 - eased * 0.56;
      ud.legL.hip.rotation.x = eased * 0.25;
      ud.legR.hip.rotation.x = eased * -0.15;
    }
    return;
  }

  for (const g of ud.eyeGlows) g.visible = true;

  // Sync leg/arm gait strictly to actual movement speed so zombies never run in place
  const speedNorm = state.isRunning
    ? Math.min(1, state.moveSpeed / Math.max(0.2, state.maxSpeed))
    : 0;
  const sh = Math.sin(state.shamblePhase);
  const cosSh = Math.cos(state.shamblePhase);
  const idleSway = Math.sin(time * 2.1 + state.variant * 1.9) * (1 - speedNorm);
  const atk = Math.max(0, state.attackTimer);

  ud.legL.hip.rotation.x = sh * 0.58 * speedNorm;
  ud.legR.hip.rotation.x = -sh * 0.58 * speedNorm;
  ud.legL.knee.rotation.x = Math.max(0, -cosSh) * 0.42 * speedNorm;
  ud.legR.knee.rotation.x = Math.max(0, cosSh) * 0.42 * speedNorm;

  ud.armL.shoulder.rotation.x = 0.22 + Math.sin(state.shamblePhase * 0.85) * 0.28 * speedNorm + atk * 0.72;
  ud.armR.shoulder.rotation.x = 0.14 - Math.sin(state.shamblePhase * 0.85) * 0.28 * speedNorm + atk * 0.92;
  ud.armL.shoulder.rotation.z = -atk * 0.22;
  ud.armR.shoulder.rotation.z = atk * 0.22;
  ud.armL.elbow.rotation.x = 0.18 + atk * 0.35;
  ud.armR.elbow.rotation.x = 0.14 + atk * 0.42;

  const clawCurl = 0.25 + atk * 0.65 + Math.sin(time * 4 + state.variant) * 0.1;
  for (const chain of [...ud.armL.fingers, ...ud.armR.fingers]) {
    chain.j2.rotation.x = -clawCurl * 0.75;
    chain.j3.rotation.x = -clawCurl * 0.9;
  }

  ud.torsoGroup.position.y = 0.86 + Math.abs(sh) * 0.055 * speedNorm;
  ud.torsoGroup.rotation.set(
    0.3 + atk * 0.28,
    Math.sin(state.shamblePhase * 0.5) * 0.08 * speedNorm,
    Math.sin(state.shamblePhase * 0.5) * 0.12 * speedNorm + idleSway * 0.06,
  );
  ud.headPivot.rotation.set(
    -0.14 + Math.sin(time * 2.8 + state.variant) * 0.06 - atk * 0.22,
    Math.sin(time * 1.4 + state.variant) * 0.14,
    0,
  );
  ud.jawPivot.rotation.x = 0.14 + Math.abs(Math.sin(time * 5.2 + state.variant)) * 0.16 + atk * 0.46;
}

// ----------------------------------------------------------------------------
// 5. REALISTIC KAR98K / SPRINGFIELD SNIPER + HUMAN HANDS FPS RIG
// ----------------------------------------------------------------------------
function buildHumanArm(
  side: -1 | 1,
  matSleeve: THREE.Material,
  matSkin: THREE.Material,
  matGlove: THREE.Material,
): { arm: THREE.Group; fingers: FingerChain[] } {
  const arm = new THREE.Group();

  // Olive military jacket sleeve
  const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.28, 5, 10), matSleeve);
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.set(0, 0, 0.16);
  arm.add(sleeve);

  // Exposed forearm muscle
  const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.12, 5, 10), matSkin);
  forearm.rotation.x = Math.PI / 2;
  forearm.position.set(0, 0.002, 0.01);
  arm.add(forearm);

  // Fingerless tactical leather glove palm + knuckle armor pad
  const glovePalm = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.056, 0.092), matGlove);
  glovePalm.position.set(0, 0.006, -0.065);
  arm.add(glovePalm);
  const knucklePad = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.02, 0.028), matGlove);
  knucklePad.position.set(0, 0.036, -0.094);
  arm.add(knucklePad);

  // Articulated exposed skin fingers wrapping forward
  const fingers: FingerChain[] = [];
  for (let i = 0; i < 4; i++) {
    const chain = createFingerChain(matSkin, matSkin, 0.068, 0.0105);
    chain.root.position.set((i - 1.5) * 0.021, 0.012, -0.105);
    chain.root.rotation.x = side === -1 ? -0.35 : -0.5;
    chain.j2.rotation.x = side === -1 ? -0.65 : -0.9;
    chain.j3.rotation.x = side === -1 ? -0.45 : -0.6;
    arm.add(chain.root);
    fingers.push(chain);
  }
  const thumb = createFingerChain(matSkin, matSkin, 0.058, 0.012);
  thumb.root.position.set(side * -0.048, 0.014, -0.065);
  thumb.root.rotation.y = side * 0.65;
  thumb.root.rotation.x = -0.25;
  arm.add(thumb.root);
  fingers.push(thumb);

  return { arm, fingers };
}

function createRealisticFPSRig(camera: THREE.PerspectiveCamera): RealisticFPSRig {
  const TEX = getTex();
  const matWood = makePBRMat(TEX.wood, { metalness: 0.08, roughness: 0.56, normalScale: 0.9, fog: false });
  const matMetal = makePBRMat(TEX.gunmetal, {
    metalness: 0.72,
    roughness: 0.34,
    envMapIntensity: 1.45,
    normalScale: 0.75,
    fog: false,
  });
  const matBrass = new THREE.MeshStandardMaterial({
    color: 0xd9ac56,
    metalness: 0.85,
    roughness: 0.25,
    envMapIntensity: 1.45,
    fog: false,
  });
  const matLens = new THREE.MeshStandardMaterial({
    color: 0x3894c4,
    emissive: 0x103854,
    emissiveIntensity: 0.55,
    metalness: 0.92,
    roughness: 0.06,
    envMapIntensity: 1.9,
    fog: false,
  });
  const matSleeve = makePBRMat(TEX.sleeve, { metalness: 0.02, roughness: 0.88, fog: false });
  const matSkin = makePBRMat(TEX.skin, { metalness: 0.02, roughness: 0.62, fog: false });
  const matGlove = makePBRMat(TEX.glove, { metalness: 0.14, roughness: 0.72, fog: false });

  const rig = new THREE.Group();
  const rifle = new THREE.Group();
  rifle.position.set(0.19, -0.19, -0.50);
  rig.add(rifle);

  // Walnut Kar98k / Springfield full-length stock
  const buttstock = new THREE.Mesh(createTaperedBox(0.056, 0.135, 0.36, 0.88, 1.0), matWood);
  buttstock.position.set(0, -0.048, 0.32);
  buttstock.rotation.x = 0.06;
  rifle.add(buttstock);

  const buttplate = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.138, 0.02), matMetal);
  buttplate.position.set(0, -0.058, 0.5);
  rifle.add(buttplate);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.095, 0.13), matWood);
  grip.position.set(0, -0.056, 0.14);
  grip.rotation.x = -0.32;
  rifle.add(grip);

  const bodyStock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.072, 0.68), matWood);
  bodyStock.position.set(0, -0.012, -0.22);
  rifle.add(bodyStock);

  const upperHandguard = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.026, 0.42), matWood);
  upperHandguard.position.set(0, 0.032, -0.28);
  rifle.add(upperHandguard);

  // Barrel bands & sling swivel
  for (const bz of [-0.26, -0.49]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.078, 0.03), matMetal);
    band.position.set(0, -0.004, bz);
    rifle.add(band);
  }

  // Receiver & machined barrel
  const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.24, 12), matMetal);
  receiver.rotation.x = Math.PI / 2;
  receiver.position.set(0, 0.042, 0.02);
  rifle.add(receiver);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.72, 12), matMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.042, -0.44);
  rifle.add(barrel);

  const muzzleCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.032, 12), matMetal);
  muzzleCrown.rotation.x = Math.PI / 2;
  muzzleCrown.position.set(0, 0.042, -0.8);
  rifle.add(muzzleCrown);

  // Front hooded sight blade
  const sightPost = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.034, 0.022), matMetal);
  sightPost.position.set(0, 0.062, -0.76);
  rifle.add(sightPost);
  const sightHood = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 6, 12, Math.PI), matMetal);
  sightHood.position.set(0, 0.056, -0.76);
  rifle.add(sightHood);

  // Animated Bolt-action assembly + bent handle
  const bolt = new THREE.Group();
  bolt.position.set(0, 0.042, 0.02);
  const boltBody = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.19, 10), matBrass);
  boltBody.rotation.x = Math.PI / 2;
  bolt.add(boltBody);

  const boltHandle = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.068, 8), matMetal);
  stem.rotation.z = Math.PI / 2;
  stem.position.set(0.032, -0.004, 0.045);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), matMetal);
  knob.position.set(0.064, -0.012, 0.045);
  boltHandle.add(stem, knob);
  bolt.add(boltHandle);
  rifle.add(bolt);

  // Detailed telescopic sniper scope + mounts + coated reflective lens
  const scopeGroup = new THREE.Group();
  scopeGroup.position.set(0, 0.105, -0.03);
  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 14), matMetal);
  scopeTube.rotation.x = Math.PI / 2;
  scopeGroup.add(scopeTube);

  const eyeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.025, 0.095, 14), matMetal);
  eyeBell.rotation.x = Math.PI / 2;
  eyeBell.position.z = 0.2;
  scopeGroup.add(eyeBell);

  const frontBell = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.09, 14), matMetal);
  frontBell.rotation.x = Math.PI / 2;
  frontBell.position.z = -0.19;
  scopeGroup.add(frontBell);

  const rearLens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 14), matLens);
  rearLens.position.z = 0.249;
  scopeGroup.add(rearLens);

  const topTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.032, 10), matBrass);
  topTurret.position.set(0, 0.03, 0.02);
  scopeGroup.add(topTurret);
  const sideTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.03, 10), matBrass);
  sideTurret.rotation.z = Math.PI / 2;
  sideTurret.position.set(0.028, 0, 0.02);
  scopeGroup.add(sideTurret);

  for (const rz of [-0.08, 0.08]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 12), matMetal);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = rz;
    const riser = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.045, 0.02), matMetal);
    riser.position.set(0, -0.04, rz);
    scopeGroup.add(ring, riser);
  }
  rifle.add(scopeGroup);

  // Muzzle & Shell eject world anchors
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.042, -0.84);
  rifle.add(muzzlePoint);

  const shellEjectPoint = new THREE.Object3D();
  shellEjectPoint.position.set(0.045, 0.06, 0.03);
  rifle.add(shellEjectPoint);

  // Layered soft viewmodel muzzle flash attached at muzzlePoint
  const muzzleFlash = new THREE.Group();
  muzzleFlash.visible = false;
  muzzleFlash.position.copy(muzzlePoint.position);
  const fSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: TEX.glowSpriteTex,
      color: 0xffd27a,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  fSprite.scale.set(0.45, 0.45, 1);
  const fCore = new THREE.Mesh(
    new THREE.ConeGeometry(0.065, 0.28, 8),
    new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  fCore.rotation.x = -Math.PI / 2;
  fCore.position.z = -0.11;
  muzzleFlash.add(fSprite, fCore);
  rifle.add(muzzleFlash);

  // Human Left & Right Arms + Articulated Fingerless-Glove Hands (tucked firmly onto forend & grip)
  const left = buildHumanArm(-1, matSleeve, matSkin, matGlove);
  left.arm.position.set(-0.072, -0.056, -0.23);
  left.arm.rotation.set(0.14, -0.38, 0.2);
  rifle.add(left.arm);

  const right = buildHumanArm(1, matSleeve, matSkin, matGlove);
  right.arm.position.set(0.064, -0.082, 0.17);
  right.arm.rotation.set(0.22, 0.16, -0.14);
  rifle.add(right.arm);

  camera.add(rig);

  return {
    rig,
    rifle,
    bolt,
    boltHandle,
    scopeGroup,
    leftArm: left.arm,
    rightArm: right.arm,
    leftFingers: left.fingers,
    rightFingers: right.fingers,
    muzzlePoint,
    shellEjectPoint,
    muzzleFlash,
    restBoltPos: bolt.position.clone(),
    restBoltRot: bolt.rotation.clone(),
    restRightArmPos: right.arm.position.clone(),
    restRightArmRot: right.arm.rotation.clone(),
  };
}

function updateFPSRig(
  rig: RealisticFPSRig,
  state: FPSRigState,
  _dt: number,
  time: number,
): void {
  rig.rig.visible = state.visible;
  if (!state.visible) return;

  const isMoving = state.grounded && state.moveSpeedRatio > 0.08;
  const walkPhase = state.distanceTraveled * (state.sprintBlend > 0.5 ? 2.85 : 2.35);
  const bobAmp = isMoving ? (state.sprintBlend > 0.5 ? 0.032 : 0.015) : 0;
  const bobX = Math.cos(walkPhase * 0.5) * bobAmp;
  const bobY = Math.abs(Math.sin(walkPhase)) * bobAmp * 1.15 - state.landSquash * 0.038;
  const breathX = Math.sin(time * 1.25) * 0.0045;
  const breathY = Math.sin(time * 2.5) * 0.0038;
  const kick = state.recoilAmount * state.recoilAmount;
  const ads = THREE.MathUtils.clamp(state.ads, 0, 1);
  const sprintTuck = state.sprintBlend * (1 - ads);

  const baseX = THREE.MathUtils.lerp(0.0, -0.22, ads);
  const baseY = THREE.MathUtils.lerp(state.crouched ? -0.012 : 0.014, 0.11, ads);
  const baseZ = THREE.MathUtils.lerp(0.0, 0.14, ads);
  const boltTilt =
    state.boltCycleProgress >= 0 ? Math.sin(state.boltCycleProgress * Math.PI) * 0.075 : 0;

  rig.rig.position.set(
    baseX + (bobX + breathX) * (1 - ads * 0.72) + state.aimLagX * (1 - ads * 0.8) - sprintTuck * 0.06,
    baseY + (bobY + breathY) * (1 - ads * 0.72) + state.aimLagY * (1 - ads * 0.8) + kick * 0.02 - sprintTuck * 0.045,
    baseZ + kick * 0.13 + sprintTuck * 0.03,
  );
  rig.rig.rotation.set(
    kick * 0.15 + state.aimLagY * 0.78 + boltTilt * 0.42 - sprintTuck * 0.15,
    state.aimLagX * 1.05 + sprintTuck * 0.32,
    (state.crouched ? -0.045 : 0) * (1 - ads) + bobX * 1.1 - boltTilt + sprintTuck * 0.22,
  );

  // 4-stage bolt-action reload animation with human right hand gripping bolt knob
  if (state.boltCycleProgress < 0) {
    rig.bolt.position.copy(rig.restBoltPos);
    rig.bolt.rotation.copy(rig.restBoltRot);
    rig.rightArm.position.copy(rig.restRightArmPos);
    rig.rightArm.rotation.copy(rig.restRightArmRot);
  } else {
    const bp = state.boltCycleProgress;
    let lift = 0;
    let pull = 0;
    let handBlend = 1;
    if (bp < 0.22) {
      const t = bp / 0.22;
      lift = Math.sin(t * Math.PI * 0.5);
      handBlend = t;
    } else if (bp < 0.52) {
      const t = (bp - 0.22) / 0.3;
      lift = 1;
      pull = Math.sin(t * Math.PI * 0.5);
    } else if (bp < 0.78) {
      const t = (bp - 0.52) / 0.26;
      lift = 1;
      pull = 1 - Math.sin(t * Math.PI * 0.5);
    } else {
      const t = (bp - 0.78) / 0.22;
      lift = 1 - Math.sin(t * Math.PI * 0.5);
      handBlend = 1 - t;
    }
    rig.bolt.position.set(
      rig.restBoltPos.x,
      rig.restBoltPos.y + lift * 0.006,
      rig.restBoltPos.z + pull * 0.092,
    );
    rig.bolt.rotation.set(
      rig.restBoltRot.x,
      rig.restBoltRot.y,
      rig.restBoltRot.z + lift * 1.1,
    );
    rig.rightArm.position.set(
      rig.restRightArmPos.x + handBlend * 0.048 + lift * 0.01,
      rig.restRightArmPos.y + handBlend * 0.068 + lift * 0.014,
      rig.restRightArmPos.z - handBlend * 0.09 + pull * 0.092,
    );
    rig.rightArm.rotation.set(
      rig.restRightArmRot.x + handBlend * 0.14,
      rig.restRightArmRot.y - handBlend * 0.1,
      rig.restRightArmRot.z + lift * 0.24,
    );
  }

  rig.muzzleFlash.visible = state.muzzleFlashActive;
  if (state.muzzleFlashActive) {
    rig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    rig.muzzleFlash.scale.setScalar(0.85 + Math.random() * 0.4);
  }
}

// ----------------------------------------------------------------------------
// 6. WORLD FX: Muzzle Flash, Spinning Brass Shells, Bullet Impacts (Blood/Sparks)
// ----------------------------------------------------------------------------
const activeMuzzles: ActiveMuzzleFX[] = [];
const activeShells: ActiveShellFX[] = [];
const activeImpacts: ActiveImpactParticle[] = [];

function spawnMuzzleFlash(
  scene: THREE.Scene,
  muzzleWorldPos: THREE.Vector3,
  camera?: THREE.Camera,
): void {
  const TEX = getTex();
  const group = new THREE.Group();
  group.position.copy(muzzleWorldPos);

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: TEX.glowSpriteTex,
      color: 0xffd27d,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sprite.scale.set(1.15, 1.15, 1);
  group.add(sprite);

  if (camera) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    group.position.addScaledVector(dir, 0.25);
  }

  const light = new THREE.PointLight(0xffbd66, 12, 16, 1.6);
  group.add(light);

  scene.add(group);
  activeMuzzles.push({ group, light, age: 0, life: 0.085 });
}

function spawnShell(
  scene: THREE.Scene,
  shellWorldPos: THREE.Vector3,
  camera: THREE.Camera,
): void {
  const geo = new THREE.CylinderGeometry(0.014, 0.016, 0.095, 8);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xd9aa4c,
    metalness: 0.88,
    roughness: 0.24,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(shellWorldPos);

  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);

  const vel = new THREE.Vector3()
    .addScaledVector(right, 2.2 + Math.random() * 0.9)
    .addScaledVector(up, 2.1 + Math.random() * 0.7)
    .addScaledVector(fwd, 0.4 + Math.random() * 0.4);

  const angVel = new THREE.Vector3(
    14 + Math.random() * 10,
    9 + Math.random() * 8,
    -12 - Math.random() * 8,
  );

  scene.add(mesh);
  activeShells.push({ mesh, vel, angVel, age: 0, life: 2.2, bounces: 0 });
}

let cachedZombieImpactGeo: THREE.SphereGeometry | null = null;
let cachedSparkImpactGeo: THREE.BoxGeometry | null = null;

function spawnImpact(
  scene: THREE.Scene,
  hitPos: { x: number; y: number; z: number },
  normal: { x: number; y: number; z: number } = { x: 0, y: 1, z: 0 },
  isZombie = false,
): void {
  const count = isZombie ? 12 : 9;
  const nVec = new THREE.Vector3(normal.x, normal.y, normal.z).normalize();
  const baseGeo = isZombie
    ? (cachedZombieImpactGeo ??= new THREE.SphereGeometry(0.055, 6, 5))
    : (cachedSparkImpactGeo ??= new THREE.BoxGeometry(0.045, 0.045, 0.045));

  for (let i = 0; i < count; i++) {
    const color = isZombie
      ? i % 3 === 0
        ? 0x6c0a0a
        : 0xa81616
      : i % 2 === 0
        ? 0xffd578
        : 0xbcb0a4;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(baseGeo, mat);
    mesh.position.set(hitPos.x, hitPos.y, hitPos.z);

    const spread = isZombie ? 2.6 : 4.2;
    const vel = new THREE.Vector3(
      nVec.x * (1.8 + Math.random() * 2.8) + (Math.random() - 0.5) * spread,
      Math.max(0.4, nVec.y * 2.2) + Math.random() * (isZombie ? 1.8 : 2.6),
      nVec.z * (1.8 + Math.random() * 2.8) + (Math.random() - 0.5) * spread,
    );

    scene.add(mesh);
    activeImpacts.push({
      mesh,
      vel,
      age: 0,
      life: isZombie ? 0.42 + Math.random() * 0.25 : 0.26 + Math.random() * 0.18,
      gravity: isZombie ? 8.5 : 11.0,
      startScale: isZombie ? 0.9 + Math.random() * 0.8 : 0.7 + Math.random() * 0.6,
    });
  }
}

function updateFX(dt: number, scene: THREE.Scene): void {
  // Muzzle flashes
  for (let i = activeMuzzles.length - 1; i >= 0; i--) {
    const fx = activeMuzzles[i];
    fx.age += dt;
    if (fx.age >= fx.life) {
      scene.remove(fx.group);
      fx.group.traverse((obj) => {
        if ((obj as THREE.Sprite).isSprite) {
          ((obj as THREE.Sprite).material as THREE.SpriteMaterial).dispose();
        }
      });
      activeMuzzles.splice(i, 1);
      continue;
    }
    const t = 1 - fx.age / fx.life;
    fx.light.intensity = 12 * t;
    fx.group.scale.setScalar(0.85 + (1 - t) * 0.45);
  }

  // Spinning brass shells
  for (let i = activeShells.length - 1; i >= 0; i--) {
    const sh = activeShells[i];
    sh.age += dt;
    if (sh.age >= sh.life) {
      scene.remove(sh.mesh);
      sh.mesh.geometry.dispose();
      (sh.mesh.material as THREE.Material).dispose();
      activeShells.splice(i, 1);
      continue;
    }
    sh.vel.y -= 9.2 * dt;
    sh.mesh.position.addScaledVector(sh.vel, dt);
    if (sh.mesh.position.y < 0.04) {
      sh.mesh.position.y = 0.04;
      sh.vel.y = Math.abs(sh.vel.y) * 0.42;
      sh.vel.x *= 0.62;
      sh.vel.z *= 0.62;
      sh.angVel.multiplyScalar(0.6);
      sh.bounces++;
    }
    sh.mesh.rotation.x += sh.angVel.x * dt;
    sh.mesh.rotation.y += sh.angVel.y * dt;
    sh.mesh.rotation.z += sh.angVel.z * dt;
  }

  // Impact droplets & sparks
  for (let i = activeImpacts.length - 1; i >= 0; i--) {
    const p = activeImpacts[i];
    p.age += dt;
    if (p.age >= p.life) {
      scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
      activeImpacts.splice(i, 1);
      continue;
    }
    const t = 1 - p.age / p.life;
    p.vel.y -= p.gravity * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.scale.setScalar(p.startScale * t);
    (p.mesh.material as THREE.MeshBasicMaterial).opacity = t;
  }
}

function clearFX(scene: THREE.Scene): void {
  for (const fx of activeMuzzles) {
    scene.remove(fx.group);
    fx.group.traverse((obj) => {
      if ((obj as THREE.Sprite).isSprite) {
        ((obj as THREE.Sprite).material as THREE.SpriteMaterial).dispose();
      }
    });
  }
  activeMuzzles.length = 0;

  for (const sh of activeShells) {
    scene.remove(sh.mesh);
    sh.mesh.geometry.dispose();
    (sh.mesh.material as THREE.Material).dispose();
  }
  activeShells.length = 0;

  for (const p of activeImpacts) {
    scene.remove(p.mesh);
    (p.mesh.material as THREE.Material).dispose();
  }
  activeImpacts.length = 0;
}

function disposeTextures(): void {
  if (!cachedTex) return;
  const sets: PBRTextureSet[] = [
    cachedTex.wood,
    cachedTex.gunmetal,
    cachedTex.glove,
    cachedTex.sleeve,
    cachedTex.skin,
    cachedTex.zombieSkin,
    cachedTex.carPaint,
    cachedTex.asphalt,
  ];
  for (const s of sets) {
    s.map.dispose();
    s.roughnessMap.dispose();
    s.normalMap.dispose();
  }
  cachedTex.glowSpriteTex.dispose();
  cachedTex = null;
}

export const RealisticUpgrade = {
  getTextures: getTex,
  makePBRMat,
  setupRealisticRenderer,
  createTaperedBox,
  createRealisticCar,
  updateCar,
  createRealisticZombie,
  updateZombie,
  createRealisticFPSRig,
  updateFPSRig,
  spawnMuzzleFlash,
  spawnShell,
  spawnImpact,
  updateFX,
  clearFX,
  disposeTextures,
};
