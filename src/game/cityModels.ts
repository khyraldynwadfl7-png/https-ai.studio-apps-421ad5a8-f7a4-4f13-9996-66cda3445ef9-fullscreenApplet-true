import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CityTextures } from './cityTextures';
import type {
  CityWorldConfig,
  CivilianEntity,
  ExplosiveProp,
  ZombieEntity,
} from './cityTypes';
import { createBlobShadow, createGlowSprite } from './models';
import { RealisticUpgrade, type RealisticCarType } from './realisticUpgrade';
import type { GameTextures } from './textures';

let sharedZombieGlbScene: THREE.Group | null = null;
let sharedGlbAnimations: THREE.AnimationClip[] = [];
const activeZombieHandles: ZombieMeshHandle[] = [];

const _parentWorldPos = new THREE.Vector3();

/** Shifts a model vertically so its local Box3 minimum Y sits flush at y=0 in its parent's space. */
export function groundModelFeetToZero(model: THREE.Object3D): void {
  model.position.y = 0;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  if (Number.isFinite(box.min.y)) {
    let parentWorldY = 0;
    if (model.parent) {
      model.parent.updateMatrixWorld(true);
      model.parent.getWorldPosition(_parentWorldPos);
      parentWorldY = _parentWorldPos.y;
    }
    model.position.y -= box.min.y - parentWorldY;
    model.updateMatrixWorld(true);
  }
}

const _zombieBox = new THREE.Box3();
const gltfLoader = new GLTFLoader();
gltfLoader.load(
  '/low-poly-soldier.glb',
  (gltf) => {
    const scene = gltf.scene;
    sharedGlbAnimations = gltf.animations;

    _zombieBox.setFromObject(scene);
    const sizeY = _zombieBox.max.y - _zombieBox.min.y;
    const targetScale = 1.8 / Math.max(0.001, sizeY);
    scene.scale.setScalar(targetScale);
    groundModelFeetToZero(scene);

    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
      }
    });

    sharedZombieGlbScene = scene;

    for (const handle of activeZombieHandles) {
      if (sharedZombieGlbScene && handle.group && !handle.wrapper) {
        handle.realisticZombie.visible = false;
        const wrapper = new THREE.Group();
        const clone = sharedZombieGlbScene.clone(true);
        clone.rotation.y = Math.PI;
        groundModelFeetToZero(clone);
        wrapper.add(clone);
        handle.group.add(wrapper);
        handle.wrapper = wrapper;
        handle.wrapperRestY = 0;
        if (sharedGlbAnimations.length > 0) {
          handle.mixer = new THREE.AnimationMixer(clone);
          const action = handle.mixer.clipAction(sharedGlbAnimations[0]);
          action.play();
        }
      }
    }
  },
  undefined,
  () => {}
);

export interface BurningBarrelHandle {
  flameA: THREE.Mesh;
  flameB: THREE.Mesh;
  glow: THREE.Sprite;
  basePos: THREE.Vector3;
  phase: number;
}

export interface CityEnvironmentHandles {
  group: THREE.Group;
  lampGlows: THREE.Sprite[];
  burningBarrels: BurningBarrelHandle[];
  flickerSigns: THREE.Mesh[];
  godRays: THREE.Mesh[];
}

export interface ZombieMeshHandle {
  group: THREE.Group;
  realisticZombie: THREE.Group;
  shadow: THREE.Mesh;
  wrapper?: THREE.Group;
  wrapperRestY?: number;
  mixer?: THREE.AnimationMixer;
}

export interface CivilianMeshHandle {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  beacon: THREE.Mesh;
  shadow: THREE.Mesh;
}

export interface ExplosiveMeshHandle {
  group: THREE.Group;
  intactGroup: THREE.Group;
  wreckGroup: THREE.Group;
  shadow: THREE.Mesh;
  realisticCar?: THREE.Group;
  sirenRed?: THREE.Mesh;
  sirenBlue?: THREE.Mesh;
  sirenGlowRed?: THREE.Sprite;
  sirenGlowBlue?: THREE.Sprite;
  sirenPhase?: number;
}

export interface GadgetViewmodelHandles {
  c4Rig: THREE.Group;
  c4Led: THREE.Mesh;
  stimRig: THREE.Group;
  stimSyringe: THREE.Group;
  stimPlunger: THREE.Group;
  stimLiquid: THREE.Mesh;
}

/** Builds the massive 336x336m PS2 open-world city environment with dusk sky, god-rays, highway overpass, wet roads, apartments, ramps, streetlamps & fire barrels. */
export function createCityEnvironment(
  gameTex: GameTextures,
  cityTex: CityTextures,
  city: CityWorldConfig,
): CityEnvironmentHandles {
  const group = new THREE.Group();
  const lampGlows: THREE.Sprite[] = [];
  const burningBarrels: BurningBarrelHandle[] = [];
  const flickerSigns: THREE.Mesh[] = [];
  const godRays: THREE.Mesh[] = [];

  // 1. Warm Mercenaries/GTA-SA Dusk Sky Dome (expanded for 4x city horizon)
  const skyGeo = new THREE.SphereGeometry(340, 20, 14);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x201830) },
      midColor: { value: new THREE.Color(0x7c3e48) },
      horizonColor: { value: new THREE.Color(0xdf7d46) },
      sunDir: { value: new THREE.Vector3(-0.35, 0.2, -0.91).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.26, h));
        col = mix(col, topColor, smoothstep(0.24, 0.85, h));
        float sunAmt = max(dot(normalize(vWorldDir), sunDir), 0.0);
        col += vec3(1.0, 0.72, 0.36) * pow(sunAmt, 14.0) * 0.62;
        col += vec3(1.0, 0.94, 0.78) * smoothstep(0.996, 0.999, sunAmt) * 1.05;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // Soft sunset glow sprite on horizon
  const sunGlow = createGlowSprite(gameTex, 0xffc278, 86, 0.58);
  sunGlow.position.set(-92, 52, -245);
  group.add(sunGlow);

  // Volumetric Sunset God-Rays streaming across central plaza & avenues
  const godRayGeo = new THREE.PlaneGeometry(18, 95);
  const rayPositions: Array<[number, number, number, number]> = [
    [-22, 22, -28, 0.045],
    [14, 24, -40, 0.04],
    [-48, 20, -68, 0.036],
    [32, 22, 12, 0.034],
    [0, 26, -86, 0.038],
  ];
  for (const [rx, ry, rz, op] of rayPositions) {
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0xffb86c,
      transparent: true,
      opacity: op,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ray = new THREE.Mesh(godRayGeo, rayMat);
    ray.position.set(rx, ry, rz);
    ray.rotation.set(0.32, 0.42, -0.58);
    ray.userData.baseOpacity = op;
    godRays.push(ray);
    group.add(ray);
  }

  // 2. Wet Rain-Slicked European Cobblestone/Asphalt Ground with PBR Roughness Puddles (420x420m)
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0xdccfc6,
    map: cityTex.asphalt,
    roughnessMap: cityTex.asphaltRoughness,
    bumpMap: cityTex.cobbleBump,
    bumpScale: 0.09,
    roughness: 0.88,
    metalness: 0.16,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), asphaltMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  ground.receiveShadow = true;
  group.add(ground);

  // 2b. Central Town Square Ruined Stone Fountain (Call of Duty iconic landmark!)
  const fountainStoneMat = new THREE.MeshStandardMaterial({
    color: 0xa6988d,
    bumpMap: cityTex.brickBump,
    bumpScale: 0.08,
    roughness: 0.88,
    metalness: 0.04,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x263f4c,
    roughness: 0.14,
    metalness: 0.35,
    transparent: true,
    opacity: 0.82,
  });
  const fGroup = new THREE.Group();
  const fp = city.fountain.position;
  // Plaza cobblestone border ring
  const plazaRing = new THREE.Mesh(
    new THREE.RingGeometry(2.8, 6.2, 16),
    new THREE.MeshStandardMaterial({
      color: 0x8d8078,
      bumpMap: cityTex.cobbleBump,
      bumpScale: 0.1,
      roughness: 0.82,
    }),
  );
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.y = 0.02;
  plazaRing.receiveShadow = true;
  // Octagonal curb basin
  const basinBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.65, 2.85, 0.32, 8),
    fountainStoneMat,
  );
  basinBase.position.y = 0.16;
  basinBase.castShadow = true;
  basinBase.receiveShadow = true;
  const basinRim = new THREE.Mesh(
    new THREE.TorusGeometry(2.45, 0.28, 6, 8),
    fountainStoneMat,
  );
  basinRim.rotation.x = Math.PI / 2;
  basinRim.position.y = 0.72;
  basinRim.castShadow = true;
  const waterDisk = new THREE.Mesh(
    new THREE.CircleGeometry(2.38, 8),
    waterMat,
  );
  waterDisk.rotation.x = -Math.PI / 2;
  waterDisk.position.y = 0.6;
  // Cracked central stone pedestal + ruined upper bowl
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.8, 2.15, 8),
    fountainStoneMat,
  );
  pedestal.position.y = 1.25;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 0.48, 0.42, 8),
    fountainStoneMat,
  );
  bowl.position.set(0.05, 2.25, -0.02);
  bowl.rotation.z = 0.09; // war-damaged tilt!
  bowl.castShadow = true;
  const finial = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.72, 7),
    fountainStoneMat,
  );
  finial.position.set(0.12, 2.75, 0);
  finial.castShadow = true;
  // Fallen rubble chunks around plaza base
  for (let i = 0; i < 4; i++) {
    const a = i * 1.65 + 0.4;
    const chunk = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.34, 0.45),
      fountainStoneMat,
    );
    chunk.position.set(Math.cos(a) * 3.1, 0.16, Math.sin(a) * 3.1);
    chunk.rotation.set(0.15, a, 0.22);
    chunk.castShadow = true;
    chunk.receiveShadow = true;
    fGroup.add(chunk);
  }
  fGroup.add(plazaRing, basinBase, basinRim, waterDisk, pedestal, bowl, finial);
  fGroup.position.set(fp.x, fp.y, fp.z);
  group.add(fGroup);

  // 3. Road Stripes & Crosswalk Zebras across all intersections (lit & shadow-receiving)
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xc9b48a,
    map: cityTex.roadStripe,
    roughness: 0.9,
    transparent: true,
    opacity: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const crosswalkMat = new THREE.MeshStandardMaterial({
    color: 0xc8bfb5,
    map: cityTex.crosswalk,
    roughness: 0.9,
    transparent: true,
    opacity: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  for (const ax of city.avenueCenters) {
    // North-south dashed center line (full 336m city length)
    const nsStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 336), stripeMat);
    nsStrip.rotation.x = -Math.PI / 2;
    nsStrip.position.set(ax, 0.005, 0);
    group.add(nsStrip);

    // East-west dashed center line (full 336m city width)
    const ewStrip = new THREE.Mesh(new THREE.PlaneGeometry(336, 0.9), stripeMat);
    ewStrip.rotation.x = -Math.PI / 2;
    ewStrip.position.set(0, 0.005, ax);
    group.add(ewStrip);
  }

  for (const ax of city.avenueCenters) {
    for (const az of city.avenueCenters) {
      if (Math.abs(ax) > 110 || Math.abs(az) > 110) continue;
      // Four crosswalks framing each intersection
      const cwOffsets: Array<[number, number, number]> = [
        [ax, az - 8.4, 0],
        [ax, az + 8.4, 0],
        [ax - 8.4, az, Math.PI / 2],
        [ax + 8.4, az, Math.PI / 2],
      ];
      for (const [cx, cz, rot] of cwOffsets) {
        const cw = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 2.8), crosswalkMat);
        cw.rotation.x = -Math.PI / 2;
        cw.rotation.z = rot;
        cw.position.set(cx, 0.012, cz);
        cw.receiveShadow = true;
        group.add(cw);
      }
    }
  }

  // 4. Raised Sidewalk City Blocks (central + expanded mid/outer districts)
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: cityTex.sidewalk,
    bumpMap: cityTex.cobbleBump,
    bumpScale: 0.05,
    roughness: 0.85,
  });
  const blockDefs: Array<[number, number, number, number]> = [
    [-24, 24, 29, 29],
    [24, 24, 29, 29],
    [-24, -24, 29, 29],
    [24, -24, 29, 29],
    [-76, 20, 28, 34],
    [76, 20, 28, 34],
    [-76, -24, 28, 28],
    [76, -24, 28, 28],
    [0, 82, 64, 28],
    [0, -88, 120, 28],
  ];
  for (const [bx, bz, bw, bd] of blockDefs) {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, bd), sidewalkMat);
    pad.position.set(bx, 0.05, bz);
    pad.receiveShadow = true;
    group.add(pad);
  }

  // 4b. Elevated Highway Overpass (concrete deck, wet asphalt top, guard rails, pillars & centerline)
  const overpassConcreteMat = new THREE.MeshStandardMaterial({
    map: gameTex.concrete,
    bumpMap: cityTex.cobbleBump,
    bumpScale: 0.06,
    roughness: 0.88,
    metalness: 0.06,
  });
  const railGuardMat = new THREE.MeshStandardMaterial({
    color: 0xb7aca2,
    roughness: 0.82,
    metalness: 0.12,
  });
  const overpassLineMat = new THREE.MeshBasicMaterial({ color: 0xebb03f });
  for (const op of city.overpasses) {
    const ow = op.maxX - op.minX;
    const od = op.maxZ - op.minZ;
    const ocx = (op.minX + op.maxX) * 0.5;
    const ocz = (op.minZ + op.maxZ) * 0.5;

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(ow, op.thickness, od),
      overpassConcreteMat,
    );
    deck.position.set(ocx, op.deckY - op.thickness * 0.5, ocz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    // Wet road surface strip on top of overpass
    const topRoad = new THREE.Mesh(new THREE.PlaneGeometry(ow - 1.2, od - 1.6), asphaltMat);
    topRoad.rotation.x = -Math.PI / 2;
    topRoad.position.set(ocx, op.deckY + 0.015, ocz);
    topRoad.receiveShadow = true;
    group.add(topRoad);

    // Yellow dashed highway center markers
    for (let x = op.minX + 6; x < op.maxX - 6; x += 12) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.36), overpassLineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, op.deckY + 0.025, ocz);
      group.add(dash);
    }

    // Side concrete jersey guard rails along overpass edges
    const railGeo = new THREE.BoxGeometry(ow, 0.95, 0.55);
    const railN = new THREE.Mesh(railGeo, railGuardMat);
    railN.position.set(ocx, op.deckY + 0.48, op.minZ + 0.28);
    railN.castShadow = true;
    const railS = new THREE.Mesh(railGeo, railGuardMat);
    railS.position.set(ocx, op.deckY + 0.48, op.maxZ - 0.28);
    railS.castShadow = true;
    group.add(railN, railS);

    // Sturdy concrete support pillars underneath deck
    const pillarH = op.deckY - op.thickness;
    const pGeo = new THREE.BoxGeometry(1.6, pillarH, 1.8);
    for (const px of op.pillarXPositions) {
      for (const pz of [op.minZ + 1.8, op.maxZ - 1.8]) {
        const pillar = new THREE.Mesh(pGeo, overpassConcreteMat);
        pillar.position.set(px, pillarH * 0.5, pz);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        group.add(pillar);
      }
    }
  }

  // 5. Call of Duty PS2/PS3-Style War-Torn European Buildings, Enterable Houses, Clocktower & Balconies
  const facadeMats = {
    terracotta: new THREE.MeshStandardMaterial({
      map: cityTex.facadeTerracotta,
      bumpMap: cityTex.brickBump,
      roughnessMap: cityTex.brickRoughness,
      bumpScale: 0.11,
      roughness: 0.95,
      metalness: 0.06,
    }),
    brutalist: new THREE.MeshStandardMaterial({
      map: cityTex.facadeBrutalist,
      bumpMap: cityTex.brickBump,
      roughnessMap: cityTex.brickRoughness,
      bumpScale: 0.12,
      roughness: 0.92,
      metalness: 0.08,
    }),
    brick: new THREE.MeshStandardMaterial({
      map: cityTex.facadeBrick,
      bumpMap: cityTex.brickBump,
      roughnessMap: cityTex.brickRoughness,
      bumpScale: 0.12,
      roughness: 0.96,
      metalness: 0.05,
    }),
    overlook: new THREE.MeshStandardMaterial({
      map: gameTex.concrete,
      bumpMap: cityTex.brickBump,
      bumpScale: 0.07,
      roughness: 0.9,
      metalness: 0.05,
    }),
  };
  const roofMat = new THREE.MeshStandardMaterial({
    map: cityTex.rooftop,
    bumpMap: cityTex.cobbleBump,
    bumpScale: 0.05,
    roughness: 0.88,
  });
  const tileRoofMat = new THREE.MeshStandardMaterial({
    map: cityTex.roofTile,
    bumpMap: cityTex.brickBump,
    bumpScale: 0.1,
    roughness: 0.78,
  });
  const woodFloorMat = new THREE.MeshStandardMaterial({
    map: cityTex.woodPlanks,
    bumpMap: cityTex.woodBump,
    bumpScale: 0.08,
    roughness: 0.82,
  });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x3b353c, roughness: 0.75 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x222026, roughness: 0.45, metalness: 0.65 });
  const stoneTrimMat = new THREE.MeshStandardMaterial({ color: 0xa2958b, roughness: 0.84 });
  const trimWarnMat = new THREE.MeshBasicMaterial({ color: 0xe6a13a });
  const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x6f4036, bumpMap: cityTex.brickBump, bumpScale: 0.08, roughness: 0.88 });
  const clockDialMat = new THREE.MeshBasicMaterial({ map: cityTex.clockFace });

  const addBalcony = (
    bx: number,
    by: number,
    bz: number,
    width: number,
    rotY: number,
  ) => {
    const bal = new THREE.Group();
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.18, 1.15),
      stoneTrimMat,
    );
    slab.castShadow = true;
    slab.receiveShadow = true;
    const frontBar = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.08, 0.08),
      ironMat,
    );
    frontBar.position.set(0, 0.85, 0.54);
    bal.add(slab, frontBar);
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.08), ironMat);
    leftPost.position.set(-width * 0.48, 0.42, 0.54);
    const rightPost = leftPost.clone();
    rightPost.position.x = width * 0.48;
    bal.add(leftPost, rightPost);
    const postCount = Math.max(2, Math.floor(width / 0.85));
    for (let i = 1; i < postCount; i++) {
      const px = -width * 0.48 + (width * 0.96 * i) / postCount;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.82, 0.05), ironMat);
      bar.position.set(px, 0.42, 0.54);
      bal.add(bar);
    }
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 1.12), ironMat);
    sideL.position.set(-width * 0.48, 0.85, 0);
    const sideR = sideL.clone();
    sideR.position.x = width * 0.48;
    bal.add(sideL, sideR);
    bal.position.set(bx, by, bz);
    bal.rotation.y = rotY;
    group.add(bal);
  };

  for (const b of city.buildings) {
    const w = b.aabb.max.x - b.aabb.min.x;
    const h = b.aabb.max.y - b.aabb.min.y;
    const d = b.aabb.max.z - b.aabb.min.z;
    const cx = (b.aabb.min.x + b.aabb.max.x) * 0.5;
    const cz = (b.aabb.min.z + b.aabb.max.z) * 0.5;
    const sideMat = facadeMats[b.style];

    if (b.isClocktower) {
      // Iconic Tall European Clock/Watchtower with 4 illuminated dials, buttresses & slate spire!
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sideMat);
      tower.position.set(cx, h * 0.5, cz);
      tower.castShadow = true;
      tower.receiveShadow = true;
      group.add(tower);

      // Corner stone buttresses
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const but = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, h + 0.4, 1.1),
            stoneTrimMat,
          );
          but.position.set(cx + sx * (w * 0.5), h * 0.5, cz + sz * (d * 0.5));
          but.castShadow = true;
          but.receiveShadow = true;
          group.add(but);
        }
      }

      // 4 glowing antique clock dials just beneath sniper belfry platform
      const dialGeo = new THREE.PlaneGeometry(3.2, 3.2);
      const dialConfigs: Array<[number, number, number, number]> = [
        [cx, h - 2.6, cz + d * 0.5 + 0.08, 0],
        [cx, h - 2.6, cz - d * 0.5 - 0.08, Math.PI],
        [cx + w * 0.5 + 0.08, h - 2.6, cz, Math.PI / 2],
        [cx - w * 0.5 - 0.08, h - 2.6, cz, -Math.PI / 2],
      ];
      for (const [dx, dy, dz, ry] of dialConfigs) {
        const dial = new THREE.Mesh(dialGeo, clockDialMat);
        dial.position.set(dx, dy, dz);
        dial.rotation.y = ry;
        group.add(dial);
      }

      // Open sniper belfry pillars & pointed dark slate spire canopy (high overhead so player stands inside!)
      const belfryH = 4.6;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const pillar = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, belfryH, 0.9),
            stoneTrimMat,
          );
          pillar.position.set(
            cx + sx * (w * 0.42),
            h + belfryH * 0.5,
            cz + sz * (d * 0.42),
          );
          pillar.castShadow = true;
          group.add(pillar);
        }
      }
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(w * 0.78, 7.6, 4),
        tileRoofMat,
      );
      spire.rotation.y = Math.PI / 4;
      spire.position.set(cx, h + belfryH + 3.8, cz);
      spire.castShadow = true;
      const belfryGlow = createGlowSprite(gameTex, 0xffd07a, 7.5, 0.55);
      belfryGlow.position.set(cx, h + 3.2, cz);
      lampGlows.push(belfryGlow);
      group.add(spire, belfryGlow);
    } else if (b.isEnterable) {
      // Hollow CoD2 enterable house rendered straight from its collision wall boxes!
      for (const s of city.solids) {
        if (!s.id.startsWith(`wall-${b.id}-`)) continue;
        const sw = s.aabb.max.x - s.aabb.min.x;
        const sh = s.aabb.max.y - s.aabb.min.y;
        const sd = s.aabb.max.z - s.aabb.min.z;
        const scx = (s.aabb.min.x + s.aabb.max.x) * 0.5;
        const scy = (s.aabb.min.y + s.aabb.max.y) * 0.5;
        const scz = (s.aabb.min.z + s.aabb.max.z) * 0.5;
        const isRoof = s.id.endsWith('-roof');
        const wallMesh = new THREE.Mesh(
          new THREE.BoxGeometry(sw, sh, sd),
          isRoof ? roofMat : sideMat,
        );
        wallMesh.position.set(scx, scy, scz);
        wallMesh.castShadow = true;
        wallMesh.receiveShadow = true;
        group.add(wallMesh);
      }
      // Tactile wooden plank interior floorboards & warm lantern glow
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(w - 0.8, d - 0.8),
        woodFloorMat,
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(cx, 0.03, cz);
      floor.receiveShadow = true;
      const interiorGlow = createGlowSprite(gameTex, 0xff9b42, 4.8, 0.42);
      interiorGlow.position.set(cx, 2.5, cz);
      group.add(floor, interiorGlow);

      // Multi-story interior mezzanine slab (visual depth for tall enterable buildings)
      if (b.isMultiStory && b.midFloorY) {
        const midSlab = new THREE.Mesh(
          new THREE.BoxGeometry(w - 1.2, 0.24, d * 0.54),
          woodFloorMat,
        );
        midSlab.position.set(cx, b.midFloorY, cz - d * 0.16);
        midSlab.castShadow = true;
        midSlab.receiveShadow = true;
        group.add(midSlab);
        const upperGlow = createGlowSprite(gameTex, 0xffad55, 5.2, 0.36);
        upperGlow.position.set(cx, b.midFloorY + 2.2, cz);
        group.add(upperGlow);
      }

      const lintelZ =
        b.doorwayFace === 'north'
          ? b.aabb.min.z - 0.08
          : b.doorwayFace === 'south'
            ? b.aabb.max.z + 0.08
            : cz;
      const lintel = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.36, 0.9),
        stoneTrimMat,
      );
      lintel.position.set(cx, 2.95, lintelZ);
      lintel.castShadow = true;
      group.add(lintel);
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [
        sideMat,
        sideMat,
        roofMat,
        roofMat,
        sideMat,
        sideMat,
      ]);
      mesh.position.set(cx, h * 0.5, cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Cornice ledge / perimeter yellow sniper-deck rim (keeps concrete rooftop visible!)
    if (b.rooftopAccessible) {
      const curbH = 0.16;
      const curbW = 0.28;
      const north = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, curbH, curbW), trimWarnMat);
      north.position.set(cx, h - 0.04, cz - d * 0.5 - 0.04);
      const south = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, curbH, curbW), trimWarnMat);
      south.position.set(cx, h - 0.04, cz + d * 0.5 + 0.04);
      const west = new THREE.Mesh(new THREE.BoxGeometry(curbW, curbH, d + 0.36), trimWarnMat);
      west.position.set(cx - w * 0.5 - 0.04, h - 0.04, cz);
      const east = new THREE.Mesh(new THREE.BoxGeometry(curbW, curbH, d + 0.36), trimWarnMat);
      east.position.set(cx + w * 0.5 + 0.04, h - 0.04, cz);
      group.add(north, south, west, east);
    } else {
      const ledge = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.5, 0.48, d + 0.5),
        stoneTrimMat,
      );
      ledge.position.set(cx, h - 0.22, cz);
      group.add(ledge);
    }

    // Pitched European Gabled Roofs + Brick Chimneys (classic Call of Duty 2/3 silhouette!)
    if (b.hasPitchedRoof) {
      const ridgeH = Math.min(4.6, Math.max(2.6, Math.min(w, d) * 0.26));
      const slopeSpan = Math.hypot(w * 0.5 + 0.45, ridgeH);
      const slopeAngle = Math.atan2(ridgeH, w * 0.5 + 0.45);
      const leftSlope = new THREE.Mesh(
        new THREE.BoxGeometry(slopeSpan, 0.28, d + 0.8),
        tileRoofMat,
      );
      leftSlope.position.set(cx - w * 0.25 - 0.1, h + ridgeH * 0.5, cz);
      leftSlope.rotation.z = slopeAngle;
      leftSlope.castShadow = true;
      leftSlope.receiveShadow = true;
      const rightSlope = new THREE.Mesh(
        new THREE.BoxGeometry(slopeSpan, 0.28, d + 0.8),
        tileRoofMat,
      );
      rightSlope.position.set(cx + w * 0.25 + 0.1, h + ridgeH * 0.5, cz);
      rightSlope.rotation.z = -slopeAngle;
      rightSlope.castShadow = true;
      rightSlope.receiveShadow = true;

      // Triangular gable ends filling roof sides cleanly
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-w * 0.5, 0);
      gableShape.lineTo(w * 0.5, 0);
      gableShape.lineTo(0, ridgeH);
      gableShape.closePath();
      const gableGeo = new THREE.ShapeGeometry(gableShape);
      const gableN = new THREE.Mesh(gableGeo, sideMat);
      gableN.position.set(cx, h, cz - d * 0.5);
      gableN.rotation.y = Math.PI;
      const gableS = new THREE.Mesh(gableGeo, sideMat);
      gableS.position.set(cx, h, cz + d * 0.5);

      const chimney = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, ridgeH + 1.5, 1.15),
        chimneyMat,
      );
      chimney.position.set(cx + w * 0.22, h + ridgeH * 0.65, cz - d * 0.24);
      chimney.castShadow = true;
      group.add(leftSlope, rightSlope, gableN, gableS, chimney);
    }

    // Wrought-iron European street balconies on taller apartment buildings
    if (b.hasBalconies) {
      const balY1 = 5.4;
      const balY2 = 9.8;
      if (h > 8) {
        const zFace = cz > 0 ? b.aabb.min.z - 0.56 : b.aabb.max.z + 0.56;
        const rotY = cz > 0 ? Math.PI : 0;
        addBalcony(cx - w * 0.22, balY1, zFace, 3.4, rotY);
        addBalcony(cx + w * 0.22, balY1, zFace, 3.4, rotY);
        if (h > 13) {
          addBalcony(cx, balY2, zFace, 4.4, rotY);
        }
      }
    }

    if (b.hasRooftopProps) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 1.8), railMat);
      ac.position.set(cx - w * 0.18, h + 0.7, cz + d * 0.15);
      const stairHead = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.5, 2.8), facadeMats.overlook);
      stairHead.position.set(cx + w * 0.2, h + 1.25, cz - d * 0.15);
      group.add(ac, stairHead);
    }
  }

  // 5b. Call of Duty Stacked Sandbag Barricades
  const sandbagMat = new THREE.MeshLambertMaterial({ map: cityTex.sandbag });
  const bagGeo = new THREE.BoxGeometry(0.68, 0.28, 0.42);
  for (const sb of city.sandbags) {
    const sg = new THREE.Group();
    const cols = Math.max(2, Math.round(sb.length / 0.66));
    for (let row = 0; row < sb.layers; row++) {
      const rowOffset = row % 2 === 1 ? 0.28 : 0;
      const rowCols = row % 2 === 1 ? Math.max(1, cols - 1) : cols;
      for (let col = 0; col < rowCols; col++) {
        const bag = new THREE.Mesh(bagGeo, sandbagMat);
        const bx = -sb.length * 0.5 + 0.34 + rowOffset + col * 0.66;
        bag.position.set(bx, 0.14 + row * 0.27, (row % 2 === 0 ? 0.03 : -0.03));
        bag.rotation.z = ((col + row) % 3 - 1) * 0.035;
        bag.castShadow = true;
        bag.receiveShadow = true;
        sg.add(bag);
      }
    }
    sg.position.set(sb.position.x, sb.position.y, sb.position.z);
    sg.rotation.y = sb.yaw;
    group.add(sg);
  }

  // 6. Walkable Concrete/Wood/Metal Ramps & Stairs to Rooftop Vantage Points
  const rampMats = {
    concrete: new THREE.MeshLambertMaterial({ map: gameTex.concrete }),
    wood: new THREE.MeshLambertMaterial({ map: gameTex.wood }),
    metal: new THREE.MeshLambertMaterial({ map: gameTex.towerMetal }),
    brick: new THREE.MeshLambertMaterial({ map: gameTex.brick }),
    crate: new THREE.MeshLambertMaterial({ map: gameTex.crate }),
    tower: new THREE.MeshLambertMaterial({ map: gameTex.towerMetal }),
  };
  for (const r of city.ramps) {
    const rw = r.maxX - r.minX;
    const rd = r.maxZ - r.minZ;
    const cx = (r.minX + r.maxX) * 0.5;
    const cz = (r.minZ + r.maxZ) * 0.5;
    const rise = r.yEnd - r.yStart;
    const run = r.axis === 'x' ? rw : rd;
    const slopeLen = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);
    const midY = (r.yStart + r.yEnd) * 0.5;

    const geo =
      r.axis === 'x'
        ? new THREE.BoxGeometry(slopeLen, 0.28, rd)
        : new THREE.BoxGeometry(rw, 0.28, slopeLen);
    const mesh = new THREE.Mesh(geo, rampMats[r.material]);
    mesh.position.set(cx, midY - 0.12, cz);
    if (r.axis === 'x') mesh.rotation.z = angle;
    else mesh.rotation.x = -angle;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Side safety rail accent stripe
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xf2b737 });
    const railGeo =
      r.axis === 'x'
        ? new THREE.BoxGeometry(slopeLen, 0.14, 0.14)
        : new THREE.BoxGeometry(0.14, 0.14, slopeLen);
    const rail = new THREE.Mesh(railGeo, edgeMat);
    rail.position.set(
      cx + (r.axis === 'x' ? 0 : rw * 0.46),
      midY + 0.08,
      cz + (r.axis === 'x' ? rd * 0.46 : 0),
    );
    if (r.axis === 'x') rail.rotation.z = angle;
    else rail.rotation.x = -angle;
    group.add(rail);
  }

  // 7. Streetlamps with Warm Dusk Halos & Soft Volumetric Light Beams
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x262428,
    roughness: 0.42,
    metalness: 0.8,
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4b2 });
  const beamGeo = new THREE.ConeGeometry(2.6, 5.4, 12, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffb35c,
    transparent: true,
    opacity: 0.065,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (const l of city.lamps) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.13, l.height, 8),
      poleMat,
    );
    pole.position.set(l.position.x, l.height * 0.5, l.position.z);
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.35), poleMat);
    const dirX = Math.sin(l.facingYaw);
    const dirZ = Math.cos(l.facingYaw);
    arm.position.set(
      l.position.x + dirX * 0.6,
      l.height - 0.05,
      l.position.z + dirZ * 0.6,
    );
    arm.rotation.y = l.facingYaw;
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.24), bulbMat);
    bulb.position.set(
      l.position.x + dirX * 1.15,
      l.height - 0.14,
      l.position.z + dirZ * 1.15,
    );
    const glow = createGlowSprite(gameTex, 0xffaa44, 5.4, 0.62);
    glow.position.set(bulb.position.x, bulb.position.y - 0.05, bulb.position.z);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bulb.position.x, l.height * 0.5 - 0.25, bulb.position.z);
    lampGlows.push(glow);
    group.add(pole, arm, bulb, glow, beam);
  }

  // 8. Burning Fire Barrels (Rusted PBR steel + soft volumetric heat column!)
  const drumMat = new THREE.MeshStandardMaterial({
    map: cityTex.rustMetal,
    bumpMap: cityTex.metalBump,
    bumpScale: 0.05,
    roughness: 0.68,
    metalness: 0.65,
  });
  const flameAMat = new THREE.MeshBasicMaterial({
    color: 0xff8b24,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameBMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireBeamGeo = new THREE.ConeGeometry(1.5, 3.8, 10, 1, true);
  const fireBeamMat = new THREE.MeshBasicMaterial({
    color: 0xff7b29,
    transparent: true,
    opacity: 0.075,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  city.burningBarrels.forEach((b, i) => {
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.44, 0.98, 12),
      drumMat,
    );
    drum.position.set(b.position.x, 0.49, b.position.z);
    drum.castShadow = true;
    drum.receiveShadow = true;
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.39, 0.39, 0.06, 12),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f }),
    );
    rim.position.set(b.position.x, 0.97, b.position.z);
    const flameA = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.95, 8), flameAMat);
    flameA.position.set(b.position.x, 1.38, b.position.z);
    const flameB = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 6), flameBMat);
    flameB.position.set(b.position.x, 1.28, b.position.z);
    const glow = createGlowSprite(gameTex, 0xff7722, 4.4, 0.65);
    glow.position.set(b.position.x, 1.45, b.position.z);
    const fBeam = new THREE.Mesh(fireBeamGeo, fireBeamMat);
    fBeam.rotation.x = Math.PI;
    fBeam.position.set(b.position.x, 2.7, b.position.z);
    group.add(drum, rim, flameA, flameB, glow, fBeam);
    burningBarrels.push({
      flameA,
      flameB,
      glow,
      basePos: new THREE.Vector3(b.position.x, 1.35, b.position.z),
      phase: i * 1.41,
    });
  });

  // 9. War-Torn Beveled Concrete Jersey Barriers + Coiled Razor Barbed Wire!
  const barricadeMat = new THREE.MeshStandardMaterial({
    map: gameTex.concrete,
    bumpMap: cityTex.cobbleBump,
    bumpScale: 0.04,
    roughness: 0.9,
    metalness: 0.04,
  });
  const wireMat = new THREE.MeshStandardMaterial({
    color: 0x3b3d42,
    roughness: 0.35,
    metalness: 0.88,
  });
  const hazardStripeMat = new THREE.MeshStandardMaterial({
    color: 0xd99a3a,
    roughness: 0.78,
  });
  for (const s of city.solids) {
    if (!s.id.startsWith('barricade-')) continue;
    const w = s.aabb.max.x - s.aabb.min.x;
    const h = s.aabb.max.y - s.aabb.min.y;
    const d = s.aabb.max.z - s.aabb.min.z;
    const cx = (s.aabb.min.x + s.aabb.max.x) * 0.5;
    const cz = (s.aabb.min.z + s.aabb.max.z) * 0.5;
    const alongX = w >= d;
    const len = alongX ? w : d;
    const thick = alongX ? d : w;

    // Classic angled Jersey barrier profile
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? len : thick, h * 0.42, alongX ? thick : len),
      barricadeMat,
    );
    base.position.set(cx, h * 0.21, cz);
    base.castShadow = true;
    base.receiveShadow = true;

    const top = new THREE.Mesh(
      new THREE.BoxGeometry(
        alongX ? len : thick * 0.48,
        h * 0.58,
        alongX ? thick * 0.48 : len,
      ),
      barricadeMat,
    );
    top.position.set(cx, h * 0.71, cz);
    top.castShadow = true;
    top.receiveShadow = true;

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(
        alongX ? len + 0.04 : thick * 0.52,
        0.1,
        alongX ? thick * 0.52 : len + 0.04,
      ),
      hazardStripeMat,
    );
    cap.position.set(cx, h - 0.08, cz);
    group.add(base, top, cap);

    // Coiled razor barbed wire loops atop Jersey barriers
    const coils = Math.max(3, Math.floor(len / 0.72));
    for (let i = 0; i < coils; i++) {
      const t = (i / Math.max(1, coils - 1) - 0.5) * (len - 0.5);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.018, 6, 12),
        wireMat,
      );
      ring.position.set(
        cx + (alongX ? t : 0),
        h + 0.2,
        cz + (alongX ? 0 : t),
      );
      ring.rotation.set(0.32, alongX ? Math.PI * 0.42 : 0.2, (i % 2) * 0.4);
      group.add(ring);
    }
  }

  // 10. Flickering Vintage Neon / Street Signs mounted flush onto building facades (with steel brackets)
  const signPositions: Array<[number, number, number, number]> = [
    [-25.8, 5.8, -18.88, 0], // NW Tower south wall facing Town Square
    [23.88, 5.6, 20.5, -Math.PI / 2], // SE Apartment west wall facing Town Square
    [-10.38, 3.85, -31.2, Math.PI / 2], // NW Enterable house east wall along central avenue
  ];
  const bracketMat = new THREE.MeshStandardMaterial({
    color: 0x242126,
    roughness: 0.72,
    metalness: 0.65,
  });
  for (const [sx, sy, sz, ry] of signPositions) {
    const signGroup = new THREE.Group();
    signGroup.position.set(sx, sy, sz);
    signGroup.rotation.y = ry;
    const signMat = new THREE.MeshBasicMaterial({
      map: cityTex.streetSign,
      color: 0xffffff,
    });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.35, 0.14), signMat);
    const frameBack = new THREE.Mesh(new THREE.BoxGeometry(2.56, 1.5, 0.12), bracketMat);
    frameBack.position.z = -0.09;
    const mountPostL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.28), bracketMat);
    mountPostL.position.set(-0.9, 0.45, -0.18);
    const mountPostR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.28), bracketMat);
    mountPostR.position.set(0.9, 0.45, -0.18);
    const sGlow = createGlowSprite(gameTex, 0xff6b4a, 4.2, 0.28);
    sGlow.position.z = 0.22;
    flickerSigns.push(signBoard);
    signGroup.add(frameBack, mountPostL, mountPostR, signBoard, sGlow);
    group.add(signGroup);
  }

  // Shattered storefront glass shards glistening around enterable buildings & Town Square
  const shardMat = new THREE.MeshStandardMaterial({
    color: 0xaad4e8,
    roughness: 0.08,
    metalness: 0.65,
    transparent: true,
    opacity: 0.72,
  });
  const shardGeo = new THREE.CircleGeometry(0.18, 3);
  const shardCenters: Array<[number, number]> = [
    [16.5, 22.8],
    [-16.5, -22.8],
    [-5.8, -6.2],
    [6.1, 5.4],
  ];
  for (const [gx, gz] of shardCenters) {
    for (let i = 0; i < 8; i++) {
      const sh = new THREE.Mesh(shardGeo, shardMat);
      sh.rotation.x = -Math.PI / 2;
      sh.rotation.z = i * 1.1;
      sh.scale.setScalar(0.55 + (i % 3) * 0.45);
      sh.position.set(
        gx + Math.cos(i * 2.1) * (0.4 + (i % 4) * 0.45),
        0.028,
        gz + Math.sin(i * 1.7) * (0.4 + (i % 3) * 0.45),
      );
      group.add(sh);
    }
  }

  return { group, lampGlows, burningBarrels, flickerSigns, godRays };
}

/** Anatomical PBR Zombie built via RealisticUpgrade (exposed ribs, articulated jaw/teeth, clawed 4-finger hands, glowing eyes & articulated legs). */
export function createZombieModel(
  gameTex: GameTextures,
  _cityTex: CityTextures,
  z: ZombieEntity,
): ZombieMeshHandle {
  const group = new THREE.Group();
  const realisticZombie = RealisticUpgrade.createRealisticZombie(z.variant);
  groundModelFeetToZero(realisticZombie);
  group.add(realisticZombie);

  let wrapper: THREE.Group | undefined;
  let wrapperRestY = 0;
  let mixer: THREE.AnimationMixer | undefined;

  if (sharedZombieGlbScene) {
    realisticZombie.visible = false;
    wrapper = new THREE.Group();
    const clone = sharedZombieGlbScene.clone(true);
    clone.rotation.y = Math.PI;
    groundModelFeetToZero(clone);
    wrapper.add(clone);
    group.add(wrapper);

    if (sharedGlbAnimations.length > 0) {
      mixer = new THREE.AnimationMixer(clone);
      const action = mixer.clipAction(sharedGlbAnimations[0]);
      action.play();
    }
  }

  const shadow = createBlobShadow(gameTex, 0.62, 0.54);
  shadow.position.y = 0.025;
  group.add(shadow);
  group.position.set(z.position.x, z.position.y, z.position.z);

  const handle: ZombieMeshHandle = { group, realisticZombie, shadow, wrapper, wrapperRestY, mixer };
  activeZombieHandles.push(handle);
  return handle;
}

/** Organic multi-segmented Civilian built from smooth CapsuleGeometry & SphereGeometry limbs, rounded head, sculpted hair & textured jacket/jeans. */
export function createCivilianModel(
  gameTex: GameTextures,
  cityTex: CityTextures,
  c: CivilianEntity,
): CivilianMeshHandle {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({
    map: cityTex.civilianJacket,
    color: c.shirtColor,
    roughness: 0.72,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6ddd0, roughness: 0.8 });
  const jeansMat = new THREE.MeshStandardMaterial({
    map: cityTex.denimJeans,
    color: 0xd0dce8,
    roughness: 0.84,
  });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x262122, roughness: 0.5 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe2b18c, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x35251d, roughness: 0.75 });

  const makeLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0.78, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 6, 10), jeansMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.25, 6, 10), jeansMat);
    calf.position.y = -0.52;
    calf.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.12, 5, 8), shoeMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.position.set(0, -0.71, -0.04);
    shoe.castShadow = true;
    leg.add(thigh, calf, shoe);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  bodyPivot.add(legL, legR);

  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), jeansMat);
  pelvis.scale.set(1.08, 0.66, 0.76);
  pelvis.position.set(0, 0.81, 0);
  pelvis.castShadow = true;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.34, 8, 12), jacketMat);
  torso.scale.set(1.1, 1, 0.74);
  torso.position.y = 1.13;
  torso.castShadow = true;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.032, 6, 12), trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.39, 0);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.08, 5, 8), skinMat);
  neck.position.y = 1.44;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), skinMat);
  head.scale.set(0.92, 1.08, 0.98);
  head.position.y = 1.6;
  head.castShadow = true;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat,
  );
  hair.position.set(0, 1.63, 0.01);
  hair.castShadow = true;
  bodyPivot.add(pelvis, torso, collar, neck, head, hair);

  const makeArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.255, 1.34, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.084, 8, 8), jacketMat);
    shoulder.castShadow = true;
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 6, 8), jacketMat);
    sleeve.position.y = -0.17;
    sleeve.castShadow = true;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.19, 6, 8), skinMat);
    forearm.position.y = -0.41;
    forearm.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 7, 6), skinMat);
    hand.position.y = -0.55;
    arm.add(shoulder, sleeve, forearm, hand);
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  bodyPivot.add(armL, armR);

  // Subtle floating blue diamond marker so snipers spot civilians across avenues
  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshBasicMaterial({ color: 0x4cc9ff }),
  );
  beacon.position.y = 2.48;
  group.add(beacon);

  const shadow = createBlobShadow(gameTex, 0.54, 0.48);
  shadow.position.y = 0.025;
  group.add(shadow);
  groundModelFeetToZero(bodyPivot);
  group.position.set(c.position.x, c.position.y, c.position.z);

  return { group, bodyPivot, armL, armR, legL, legR, beacon, shadow };
}

/** Tapers the top vertices of a BoxGeometry inward to produce authentic PS2-era sloped hoods, trunks, and cabins. */
export function createTaperedBox(
  w: number,
  h: number,
  d: number,
  topScaleX = 0.8,
  topScaleZ = 0.7,
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0) {
      pos.setX(i, pos.getX(i) * topScaleX);
      pos.setZ(i, pos.getZ(i) * topScaleZ);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export interface PS2CarOptions {
  color?: number;
  taxiSign?: boolean;
  policeLights?: boolean;
}

/** Builds a crisp PS2 low-poly car (sedan, taxi, or tactical police cruiser) with sloped hood/trunk/cabin, bumpers, alloy rims, lights, and optional roof beacons. */
export function createPS2Car(
  gameTex: GameTextures,
  cityTex: CityTextures,
  { color = 0xb3261e, taxiSign = false, policeLights = false }: PS2CarOptions = {},
): ExplosiveMeshHandle {
  const group = new THREE.Group();
  const intactGroup = new THREE.Group();
  const wreckGroup = new THREE.Group();
  wreckGroup.visible = false;
  group.add(intactGroup, wreckGroup);

  const shadow = createBlobShadow(gameTex, policeLights ? 2.48 : 2.38, 0.6);
  shadow.position.y = 0.025;
  group.add(shadow);

  const matBody = new THREE.MeshLambertMaterial({ color });
  const matDark = new THREE.MeshLambertMaterial({ color: 0x1b1b1f });
  const matGlass = new THREE.MeshLambertMaterial({ color: 0x182530 });
  const matTire = new THREE.MeshLambertMaterial({ color: 0x111113 });
  const matRim = new THREE.MeshLambertMaterial({ color: 0x7c8188 });
  const matHeadlight = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
  const matTaillight = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  const wreckMat = new THREE.MeshStandardMaterial({
    map: cityTex.rustMetal,
    bumpMap: cityTex.metalBump,
    bumpScale: 0.06,
    roughness: 0.82,
    metalness: 0.58,
  });

  // 1) Lower chassis
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.48, 4.2), matBody);
  lower.position.y = 0.52;
  lower.castShadow = true;
  lower.receiveShadow = true;
  intactGroup.add(lower);

  // 2) Sloped hood & trunk
  const hood = new THREE.Mesh(createTaperedBox(1.78, 0.16, 1.25, 0.9, 0.85), matBody);
  hood.position.set(0, 0.8, -1.35);
  hood.castShadow = true;
  hood.receiveShadow = true;
  intactGroup.add(hood);

  const trunk = new THREE.Mesh(createTaperedBox(1.78, 0.14, 0.85, 0.92, 0.9), matBody);
  trunk.position.set(0, 0.79, 1.58);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  intactGroup.add(trunk);

  // 3) Tapered glass cabin (gives true sedan silhouette)
  const cabin = new THREE.Mesh(createTaperedBox(1.68, 0.62, 2.15, 0.84, 0.72), matGlass);
  cabin.position.set(0, 1.05, 0.12);
  cabin.castShadow = true;
  intactGroup.add(cabin);

  // 4) Roof panel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 1.55), matBody);
  roof.position.set(0, 1.38, 0.12);
  roof.castShadow = true;
  roof.receiveShadow = true;
  intactGroup.add(roof);

  // 5) Front & rear dark bumpers
  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.18, 0.18), matDark);
  bumperF.position.set(0, 0.4, -2.12);
  bumperF.castShadow = true;
  intactGroup.add(bumperF);

  const bumperR = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.18, 0.18), matDark);
  bumperR.position.set(0, 0.4, 2.12);
  bumperR.castShadow = true;
  intactGroup.add(bumperR);

  // 6) Headlights (front -Z) & taillights (rear +Z)
  for (const lx of [-0.64, 0.64]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.06), matHeadlight);
    hl.position.set(lx, 0.6, -2.1);
    intactGroup.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.06), matTaillight);
    tl.position.set(lx, 0.62, 2.1);
    intactGroup.add(tl);

    if (policeLights) {
      const beamGlow = createGlowSprite(gameTex, 0xfff1bf, 2.0, 0.5);
      beamGlow.position.set(lx, 0.6, -2.26);
      intactGroup.add(beamGlow);
    }
  }

  // 7) 4 Wheels with alloy rims
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.26, 8);
  rimGeo.rotateZ(Math.PI / 2);
  const wheelPositions: Array<[number, number, number]> = [
    [-0.96, 0.34, -1.28],
    [0.96, 0.34, -1.28],
    [-0.96, 0.34, 1.32],
    [0.96, 0.34, 1.32],
  ];
  for (const [wx, wy, wz] of wheelPositions) {
    const wheel = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, matTire);
    tire.castShadow = true;
    wheel.add(tire);
    const rim = new THREE.Mesh(rimGeo, matRim);
    wheel.add(rim);
    wheel.position.set(wx, wy, wz);
    intactGroup.add(wheel);

    const wreckWheel = new THREE.Mesh(tireGeo, wreckMat);
    wreckWheel.position.set(wx, wy * 0.85, wz);
    wreckWheel.castShadow = true;
    wreckGroup.add(wreckWheel);
  }

  // 8) Optional Taxi roof sign or Police flashing siren bar
  if (taxiSign) {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.16, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffd447 }),
    );
    sign.position.set(0, 1.5, 0.1);
    intactGroup.add(sign);
  }

  let sirenRed: THREE.Mesh | undefined;
  let sirenBlue: THREE.Mesh | undefined;
  let sirenGlowRed: THREE.Sprite | undefined;
  let sirenGlowBlue: THREE.Sprite | undefined;

  if (policeLights) {
    sirenRed = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.11, 0.18),
      new THREE.MeshBasicMaterial({ color: 0xff2222 }),
    );
    sirenRed.position.set(-0.25, 1.48, 0.1);

    sirenBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.11, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x2277ff }),
    );
    sirenBlue.position.set(0.25, 1.48, 0.1);

    sirenGlowRed = createGlowSprite(gameTex, 0xff2222, 3.8, 0.88);
    sirenGlowRed.position.set(-0.25, 1.58, 0.1);
    sirenGlowBlue = createGlowSprite(gameTex, 0x1a82ff, 3.8, 0.88);
    sirenGlowBlue.position.set(0.25, 1.58, 0.1);

    intactGroup.add(sirenRed, sirenBlue, sirenGlowRed, sirenGlowBlue);
  }

  // Destroyed charred wreck state using tapered PS2 silhouette
  const wLower = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.44, 4.1), wreckMat);
  wLower.position.y = 0.46;
  wLower.rotation.z = -0.05;
  wLower.castShadow = true;
  const wCab = new THREE.Mesh(createTaperedBox(1.62, 0.52, 2.05, 0.82, 0.72), wreckMat);
  wCab.position.set(0, 0.94, 0.12);
  wCab.castShadow = true;
  wreckGroup.add(wLower, wCab);

  return {
    group,
    intactGroup,
    wreckGroup,
    shadow,
    sirenRed,
    sirenBlue,
    sirenGlowRed,
    sirenGlowBlue,
  };
}

/** Builds a tactical dark police cruiser via createPS2Car with flashing red/blue roof beacons. */
export function createTacticalCar(
  gameTex: GameTextures,
  cityTex: CityTextures,
  x: number,
  z: number,
  rotationY = 0,
  y = 0,
): ExplosiveMeshHandle {
  const handle = createPS2Car(gameTex, cityTex, { color: 0x262e38, policeLights: true });
  handle.group.position.set(x, y, z);
  handle.group.rotation.y = rotationY;
  handle.sirenPhase = Math.abs(Math.sin(x * 0.37 + z * 0.51)) * Math.PI * 2;
  return handle;
}

/** Builds a sculpted realistic PBR car (sedan, taxi, police, or suv) with charred wreck state and blob shadow. */
function buildRealisticCarHandle(
  gameTex: GameTextures,
  cityTex: CityTextures,
  type: RealisticCarType,
  prop: ExplosiveProp,
  color?: number,
): ExplosiveMeshHandle {
  const group = new THREE.Group();
  const intactGroup = new THREE.Group();
  const wreckGroup = new THREE.Group();
  wreckGroup.visible = false;
  group.add(intactGroup, wreckGroup);

  const realisticCar = RealisticUpgrade.createRealisticCar({ type, color });
  const sirenPhase =
    type === 'police'
      ? Math.abs(Math.sin(prop.position.x * 0.37 + prop.position.z * 0.51)) * Math.PI * 2
      : 0;
  realisticCar.userData.sirenPhase = sirenPhase;
  intactGroup.add(realisticCar);

  const shadow = createBlobShadow(gameTex, type === 'suv' ? 2.62 : 2.48, 0.6);
  shadow.position.y = 0.025;
  group.add(shadow);

  // Destroyed charred wreck state using rusted PBR metal
  const wreckMat = new THREE.MeshStandardMaterial({
    map: cityTex.rustMetal,
    bumpMap: cityTex.metalBump,
    bumpScale: 0.06,
    roughness: 0.82,
    metalness: 0.58,
  });
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
  tireGeo.rotateZ(Math.PI / 2);
  for (const [wx, wy, wz] of [
    [-0.96, 0.29, -1.28],
    [0.96, 0.29, -1.28],
    [-0.96, 0.29, 1.32],
    [0.96, 0.29, 1.32],
  ] as Array<[number, number, number]>) {
    const wreckWheel = new THREE.Mesh(tireGeo, wreckMat);
    wreckWheel.position.set(wx, wy, wz);
    wreckWheel.castShadow = true;
    wreckGroup.add(wreckWheel);
  }
  const wLower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.44, 4.15), wreckMat);
  wLower.position.y = 0.46;
  wLower.rotation.z = -0.05;
  wLower.castShadow = true;
  const wCab = new THREE.Mesh(
    createTaperedBox(1.64, type === 'suv' ? 0.72 : 0.52, type === 'suv' ? 2.75 : 2.05, 0.82, 0.76),
    wreckMat,
  );
  wCab.position.set(0, type === 'suv' ? 1.02 : 0.94, 0.14);
  wCab.castShadow = true;
  wreckGroup.add(wLower, wCab);

  group.position.set(prop.position.x, prop.position.y, prop.position.z);
  group.rotation.y = prop.yaw;

  const ud = realisticCar.userData as {
    sirenRed?: THREE.Mesh;
    sirenBlue?: THREE.Mesh;
    sirenGlowRed?: THREE.Sprite;
    sirenGlowBlue?: THREE.Sprite;
  };

  return {
    group,
    intactGroup,
    wreckGroup,
    shadow,
    realisticCar,
    sirenRed: ud.sirenRed,
    sirenBlue: ud.sirenBlue,
    sirenGlowRed: ud.sirenGlowRed,
    sirenGlowBlue: ud.sirenGlowBlue,
    sirenPhase,
  };
}

/** Builds explosive barrels, destructible wooden crates, sculpted realistic PBR sedans/SUVs/taxis/police cruisers, and military cargo trucks (+ charred wrecks!). */
export function createExplosivePropModel(
  gameTex: GameTextures,
  cityTex: CityTextures,
  prop: ExplosiveProp,
): ExplosiveMeshHandle {
  if (prop.kind === 'police') {
    return buildRealisticCarHandle(gameTex, cityTex, 'police', prop);
  }
  if (prop.kind === 'taxi') {
    return buildRealisticCarHandle(gameTex, cityTex, 'taxi', prop);
  }
  if (prop.kind === 'car') {
    const idNum = parseInt(prop.id.replace(/\D+/g, ''), 10) || 0;
    const isSuv = prop.id === 'car-2' || prop.id === 'car-6' || idNum % 3 === 0;
    const sedanPalette = [0x9b2019, 0x25374a, 0x6c7680, 0x2f4338];
    const color = sedanPalette[idNum % sedanPalette.length];
    return buildRealisticCarHandle(gameTex, cityTex, isSuv ? 'suv' : 'sedan', prop, color);
  }

  const group = new THREE.Group();
  const intactGroup = new THREE.Group();
  const wreckGroup = new THREE.Group();
  wreckGroup.visible = false;
  group.add(intactGroup, wreckGroup);

  const shadowSize =
    prop.kind === 'truck' ? 3.2 : prop.kind === 'barrel' ? 0.65 : prop.kind === 'crate' ? 0.92 : 2.35;
  const shadow = createBlobShadow(gameTex, shadowSize, 0.56);
  shadow.position.y = 0.025;
  group.add(shadow);

  if (prop.kind === 'barrel') {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 1.32, 12),
      new THREE.MeshStandardMaterial({
        map: gameTex.barrel,
        bumpMap: cityTex.metalBump,
        bumpScale: 0.04,
        roughness: 0.55,
        metalness: 0.45,
      }),
    );
    body.position.y = 0.66;
    body.castShadow = true;
    body.receiveShadow = true;
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.47, 0.07, 12),
      new THREE.MeshStandardMaterial({ color: 0x2c2023, roughness: 0.5, metalness: 0.6 }),
    );
    lid.position.y = 1.32;
    lid.castShadow = true;
    intactGroup.add(body, lid);
  } else if (prop.kind === 'crate') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 1.3, 1.3),
      new THREE.MeshStandardMaterial({
        map: gameTex.crate,
        bumpMap: cityTex.woodBump,
        bumpScale: 0.05,
        roughness: 0.85,
      }),
    );
    box.position.y = 0.65;
    box.castShadow = true;
    box.receiveShadow = true;
    intactGroup.add(box);
  } else {
    // Olive military cargo truck + rusted smoking charred wreck
    const bodyMat = new THREE.MeshStandardMaterial({
      map: cityTex.truckOlive,
      roughness: 0.68,
      metalness: 0.25,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x3b5266,
      roughness: 0.12,
      metalness: 0.82,
    });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1c1a1c, roughness: 0.85 });
    const wreckMat = new THREE.MeshStandardMaterial({
      map: cityTex.rustMetal,
      bumpMap: cityTex.metalBump,
      bumpScale: 0.06,
      roughness: 0.82,
      metalness: 0.58,
    });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe0a3 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.65, 6.0), bodyMat);
    chassis.position.y = 0.82;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.45, 2.0), bodyMat);
    cab.position.set(0, 1.82, -1.9);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 0.12), glassMat);
    windshield.position.set(0, 2.0, -2.92);
    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(2.65, 1.65, 3.65),
      new THREE.MeshStandardMaterial({ color: 0x5d5746, roughness: 0.88 }),
    );
    bed.position.set(0, 1.98, 1.05);
    bed.castShadow = true;
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.1), lampMat);
    hlL.position.set(-0.9, 0.9, -3.02);
    const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.1), lampMat);
    hlR.position.set(0.9, 0.9, -3.02);
    intactGroup.add(chassis, cab, windshield, bed, hlL, hlR);

    const wg = new THREE.CylinderGeometry(0.56, 0.56, 0.34, 10);
    wg.rotateZ(Math.PI / 2);
    for (const wz of [-2.0, 1.8]) {
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(wg, wheelMat);
        w.position.set(s * 1.3, 0.56, wz);
        w.castShadow = true;
        intactGroup.add(w);
        const ww = new THREE.Mesh(wg, wreckMat);
        ww.position.set(s * 1.3, 0.56 * 0.85, wz);
        ww.castShadow = true;
        wreckGroup.add(ww);
      }
    }

    const wHull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 5.9), wreckMat);
    wHull.position.y = 0.68;
    wHull.rotation.z = 0.06;
    wHull.castShadow = true;
    const wCab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 1.9), wreckMat);
    wCab.position.set(0, 1.48, -1.85);
    wCab.rotation.x = 0.08;
    wCab.castShadow = true;
    wreckGroup.add(wHull, wCab);
  }

  group.position.set(prop.position.x, prop.position.y, prop.position.z);
  group.rotation.y = prop.yaw;
  return { group, intactGroup, wreckGroup, shadow };
}

export function createC4ChargeMesh(): { group: THREE.Group; led: THREE.Mesh } {
  const group = new THREE.Group();
  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.16, 0.26),
    new THREE.MeshLambertMaterial({ color: 0x4b543c }),
  );
  const strap = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.18, 0.06),
    new THREE.MeshLambertMaterial({ color: 0x202022 }),
  );
  const led = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xff2b2b }),
  );
  led.position.set(0.08, 0.1, 0.05);
  group.add(pack, strap, led);
  return { group, led };
}

/** Compact handheld 1P rigs for C4 remote detonator & Stim syringe (Sniper viewmodel is in RealisticUpgrade!). */
export function buildGadgetViewmodels(camera: THREE.Camera): GadgetViewmodelHandles {
  const c4Rig = new THREE.Group();
  const c4Body = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.18, 0.075),
    new THREE.MeshLambertMaterial({ color: 0x5c6352 }),
  );
  c4Body.position.set(0.24, -0.21, -0.45);
  c4Body.rotation.set(-0.22, -0.34, 0.1);
  const c4Face = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.11, 0.015),
    new THREE.MeshLambertMaterial({ color: 0x2d3035 }),
  );
  c4Face.position.set(0.228, -0.19, -0.41);
  c4Face.rotation.copy(c4Body.rotation);
  const c4Guard = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.042, 0.022),
    new THREE.MeshLambertMaterial({ color: 0xb93c2a }),
  );
  c4Guard.position.set(0.226, -0.225, -0.402);
  c4Guard.rotation.copy(c4Body.rotation);
  const c4Ant = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.01, 0.2, 6),
    new THREE.MeshLambertMaterial({ color: 0x7b8088 }),
  );
  c4Ant.position.set(0.206, -0.05, -0.465);
  const c4Led = new THREE.Mesh(
    new THREE.SphereGeometry(0.018, 7, 6),
    new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
  );
  c4Led.position.set(0.248, -0.15, -0.405);
  const c4Arm = new THREE.Mesh(
    new THREE.BoxGeometry(0.095, 0.09, 0.36),
    new THREE.MeshLambertMaterial({ color: 0x5d6748 }),
  );
  c4Arm.position.set(0.29, -0.31, -0.27);
  c4Arm.rotation.set(0.32, -0.18, 0);
  const c4Glove = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.1, 0.09),
    new THREE.MeshLambertMaterial({ color: 0x262120 }),
  );
  c4Glove.position.set(0.26, -0.27, -0.41);
  c4Glove.rotation.copy(c4Body.rotation);
  c4Rig.add(c4Body, c4Face, c4Guard, c4Ant, c4Led, c4Arm, c4Glove);
  c4Rig.visible = false;

  // --- Tactical Stim Shot Syringe & Left Forearm Viewmodel Rig ---
  const stimRig = new THREE.Group();
  stimRig.visible = false;

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x3b4432,
    roughness: 0.9,
    metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd09e7c,
    roughness: 0.78,
    metalness: 0.02,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x1b1c1f,
    roughness: 0.72,
    metalness: 0.14,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xd8f8ff,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
  });
  const liquidMat = new THREE.MeshBasicMaterial({
    color: 0x22e8c2,
    transparent: true,
    opacity: 0.92,
  });
  const needleSteelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.92,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    roughness: 0.45,
    metalness: 0.35,
  });

  // Left arm sleeve & bare forearm skin target raised cleanly into lower-center foreground
  const forearm = new THREE.Group();
  forearm.position.set(0.0, -0.20, -0.44);
  forearm.rotation.set(0.18, 0.72, -0.24);
  const sleeveMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.34, 12), sleeveMat);
  sleeveMesh.rotation.x = Math.PI / 2;
  sleeveMesh.position.set(0, 0, 0.22);
  const cuffMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.057, 0.042, 12), accentMat);
  cuffMesh.rotation.x = Math.PI / 2;
  cuffMesh.position.set(0, 0, 0.05);
  const wristMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.049, 0.2, 12), skinMat);
  wristMesh.rotation.x = Math.PI / 2;
  wristMesh.position.set(0, 0, -0.05);
  const leftGlove = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.056, 0.098), gloveMat);
  leftGlove.position.set(0, -0.004, -0.16);
  forearm.add(sleeveMesh, cuffMesh, wristMesh, leftGlove);

  // Syringe assembly clearly framed above the bare forearm
  const stimSyringe = new THREE.Group();
  stimSyringe.position.set(0.05, -0.06, -0.44);
  stimSyringe.rotation.set(0.24, -0.12, 0.56);

  // Clear glass barrel
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.165, 14), glassMat);
  barrel.position.set(0, 0, 0);
  // Measurement tick rings along glass barrel
  for (const ty of [-0.045, -0.015, 0.015, 0.045]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0255, 0.002, 6, 14), needleSteelMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ty;
    stimSyringe.add(ring);
  }
  // Glowing cyan/emerald liquid inside (scales down from top during injection!)
  const stimLiquid = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.132, 12), liquidMat);
  stimLiquid.position.set(0, -0.01, 0);

  // Dark metallic collar & finger flange
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.022, 0.024, 12), accentMat);
  collar.position.set(0, -0.088, 0);
  const flange = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.013, 0.032), gloveMat);
  flange.position.set(0, 0.086, 0);

  // Steel needle tip pointing toward forearm
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0014, 0.072, 8), needleSteelMat);
  needle.position.set(0, -0.132, 0);

  // Sliding plunger rod + rubber stopper + thumb cap + attached gloved thumb
  const stimPlunger = new THREE.Group();
  const stopper = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.018, 12), gloveMat);
  stopper.position.set(0, 0.056, 0);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.12, 8), needleSteelMat);
  rod.position.set(0, 0.118, 0);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.014, 12), accentMat);
  cap.position.set(0, 0.178, 0);
  const thumbPad = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.022, 10), gloveMat);
  thumbPad.position.set(0.003, 0.194, 0.004);
  stimPlunger.add(stopper, rod, cap, thumbPad);

  // Sleek gloved finger-wrap bands cradling the syringe flange cleanly
  const fingerWrap1 = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0075, 8, 16, Math.PI * 1.15), gloveMat);
  fingerWrap1.rotation.set(Math.PI / 2, 0, -Math.PI * 0.25);
  fingerWrap1.position.set(0, 0.068, 0);
  const fingerWrap2 = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.007, 8, 16, Math.PI * 1.05), gloveMat);
  fingerWrap2.rotation.set(Math.PI / 2, 0, -Math.PI * 0.2);
  fingerWrap2.position.set(0, 0.051, 0);

  stimSyringe.add(barrel, stimLiquid, collar, flange, needle, stimPlunger, fingerWrap1, fingerWrap2);
  stimRig.add(forearm, stimSyringe);

  camera.add(c4Rig, stimRig);
  return { c4Rig, c4Led, stimRig, stimSyringe, stimPlunger, stimLiquid };
}
