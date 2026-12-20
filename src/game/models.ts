import * as THREE from 'three';
import type {
  LevelConfig,
  MovingPlatform,
  SolidMaterialKind,
  WalkableRamp,
  YardWorldConfig,
} from './types';
import type { GameTextures } from './textures';
import {
  createCharacterTextures,
  createViewmodelTextures,
  type CharacterTextures,
  type ViewmodelTextures,
} from './viewmodelTextures';

export interface MannequinHandles {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  head: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  shadow: THREE.Mesh;
  flashMaterials: THREE.MeshLambertMaterial[];
}

export interface RobotHandles {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  visor: THREE.Mesh;
  beacon: THREE.Mesh;
  glowSprite: THREE.Sprite;
  shadow: THREE.Mesh;
  flashMaterials: THREE.MeshLambertMaterial[];
}

export interface PlayerCharacterHandles {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  upperBodyPivot: THREE.Group;
  torso: THREE.Mesh;
  headPivot: THREE.Group;
  armLPivot: THREE.Group;
  armRPivot: THREE.Group;
  legLPivot: THREE.Group;
  legRPivot: THREE.Group;
  kneeLPivot: THREE.Group;
  kneeRPivot: THREE.Group;
  riflePivot: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Group;
  shadow: THREE.Mesh;
  textures: CharacterTextures;
  rifleTextures: ViewmodelTextures;
}

export interface PS2SniperViewmodelHandles {
  rig: THREE.Group;
  bolt: THREE.Object3D;
  rightArm: THREE.Group;
  leftArm: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Group;
  shellEjectPoint: THREE.Object3D;
  restBoltPos: THREE.Vector3;
  restBoltRot: THREE.Euler;
  restRightArmPos: THREE.Vector3;
  restRightArmRot: THREE.Euler;
  restLeftArmPos: THREE.Vector3;
  restLeftArmRot: THREE.Euler;
  textures?: ViewmodelTextures;
  isCustomGlb?: boolean;
}

export interface RopeLiftHandles {
  platformGroup: THREE.Group;
  cableL: THREE.Mesh;
  cableR: THREE.Mesh;
  pulleyWheel: THREE.Mesh;
}

/**
 * Adds PS2-style baked vertical ambient occlusion / sunset vertex tinting
 * to any BufferGeometry so per-vertex Lambert lighting reads with rich depth.
 */
function applyVerticalVertexTint(
  geo: THREE.BufferGeometry,
  bottomHex: number,
  topHex: number,
): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const height = Math.max(0.001, bb.max.y - bb.min.y);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cBottom = new THREE.Color(bottomHex);
  const cTop = new THREE.Color(topHex);
  const cMix = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - bb.min.y) / height, 0, 1);
    cMix.copy(cBottom).lerp(cTop, t);
    colors[i * 3] = cMix.r;
    colors[i * 3 + 1] = cMix.g;
    colors[i * 3 + 2] = cMix.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function createBlobShadow(
  textures: GameTextures,
  radius: number,
  opacity = 0.62,
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: textures.blobShadow,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  return mesh;
}

export function createGlowSprite(
  textures: GameTextures,
  colorHex: number,
  scale: number,
  opacity = 0.8,
): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: textures.glowSprite,
    color: colorHex,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  return sprite;
}

/** Helper that places a tapered cylinder connecting exact 3D points `a` -> `b`. */
function createLimbSegment(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radiusAtA: number,
  radiusAtB: number,
  radialSegments: number,
  material: THREE.Material,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.001, dir.length());
  // CylinderGeometry height runs along +Y with bottom = -len/2 (a), top = +len/2 (b)
  const geo = new THREE.CylinderGeometry(radiusAtB, radiusAtA, len, radialSegments);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  mesh.castShadow = true;
  return mesh;
}

/**
 * Detailed PS2-era tactical sniper character (SOCOM / Sniper Elite PS2 style).
 * Features woodland camo uniform, MOLLE chest rig & ammo pouches, shoulder pads,
 * sniper radio pack with antenna & bedroll, PASGT helmet with goggles, neck gaiter,
 * articulated knees, heavy combat boots, and a two-handed Springfield/Kar98k sniper
 * rifle held firmly across the shoulder/chest (forward faces -Z).
 */
export function createPlayerCharacterModel(
  textures: GameTextures,
): PlayerCharacterHandles {
  const charTex = createCharacterTextures();
  const rifleTex = createViewmodelTextures();

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const camoMat = new THREE.MeshLambertMaterial({
    map: charTex.woodlandCamo,
    color: 0xffffff,
    emissive: 0x161710,
  });
  const sleeveMat = new THREE.MeshLambertMaterial({
    map: charTex.woodlandCamo,
    color: 0xeae4d6,
    emissive: 0x12130d,
  });
  const vestMat = new THREE.MeshLambertMaterial({
    map: charTex.vestGear,
    color: 0xffffff,
    emissive: 0x16140e,
  });
  const bootMat = new THREE.MeshLambertMaterial({
    map: charTex.bootLeather,
    color: 0xffffff,
    emissive: 0x0e0c0a,
  });
  const gloveMat = new THREE.MeshLambertMaterial({
    map: rifleTex.leatherGlove,
    color: 0xffffff,
  });
  const gaiterMat = new THREE.MeshLambertMaterial({
    color: 0x8f8462, // muted olive-tan neck gaiter/scarf
    emissive: 0x14110b,
  });
  const skinMat = new THREE.MeshLambertMaterial({
    map: charTex.faceShaded,
    color: 0xffffff,
  });
  const metalMat = new THREE.MeshPhongMaterial({
    map: rifleTex.gunmetal,
    color: 0xcbd5e1,
    specular: 0x9cb0c4,
    shininess: 48,
  });
  const steelMat = new THREE.MeshPhongMaterial({
    map: rifleTex.steelBright,
    color: 0xe6edf5,
    specular: 0xffffff,
    shininess: 72,
  });
  const woodMat = new THREE.MeshPhongMaterial({
    map: rifleTex.woodGrain,
    color: 0xffeedd,
    specular: 0x5c3c24,
    shininess: 18,
  });
  const padMat = new THREE.MeshLambertMaterial({
    color: 0x424437, // matte dark olive-charcoal tactical pads & straps
    emissive: 0x0d0d0a,
  });
  const brassMat = new THREE.MeshPhongMaterial({
    color: 0xd9a84e,
    specular: 0xfff0c2,
    shininess: 65,
  });
  const lensMat = new THREE.MeshPhongMaterial({
    map: rifleTex.scopeLens,
    emissive: 0x163b52,
    emissiveIntensity: 0.4,
    specular: 0xffe4b8,
    shininess: 90,
  });

  // =========================================================================
  // 1) LEGS WITH ARTICULATED KNEES, CARGO POUCHES, KNEE PADS & COMBAT BOOTS
  // =========================================================================
  const makeLeg = (xOff: number): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.88, 0);

    // Full tactical trouser thigh (no thin stick legs!)
    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.098, 0.42, 8),
      camoMat,
    );
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    // Side cargo pocket / thigh holster strap
    const cargo = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.16, 0.13),
      vestMat,
    );
    cargo.position.set(xOff < 0 ? -0.105 : 0.105, -0.22, 0.01);
    hip.add(cargo);
    if (xOff > 0) {
      const strap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.114, 0.112, 0.036, 8),
        padMat,
      );
      strap.position.y = -0.22;
      hip.add(strap);
    }

    // Knee pivot so walk/run/crouch genuinely bend at the knee
    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    // Armored knee guard facing forward (-Z)
    const kneePad = new THREE.Mesh(
      new THREE.BoxGeometry(0.132, 0.13, 0.1),
      padMat,
    );
    kneePad.position.set(0, -0.01, -0.068);
    knee.add(kneePad);
    const kneeShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.062, 6, 5),
      metalMat,
    );
    kneeShell.scale.set(1.0, 0.9, 0.55);
    kneeShell.position.set(0, -0.01, -0.11);
    knee.add(kneeShell);

    // Bloused calf
    const calf = new THREE.Mesh(
      new THREE.CylinderGeometry(0.096, 0.084, 0.31, 8),
      camoMat,
    );
    calf.position.y = -0.165;
    calf.castShadow = true;
    knee.add(calf);

    // Heavy multi-part combat boot (ankle shaft + vamp/toe cap + treaded sole + heel)
    const bootShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.086, 0.15, 8),
      bootMat,
    );
    bootShaft.position.set(0, -0.35, 0.005);
    const bootFoot = new THREE.Mesh(
      new THREE.BoxGeometry(0.145, 0.1, 0.27),
      bootMat,
    );
    bootFoot.position.set(0, -0.415, -0.055);
    const bootToe = new THREE.Mesh(
      new THREE.SphereGeometry(0.072, 7, 5),
      bootMat,
    );
    bootToe.scale.set(1.0, 0.65, 1.05);
    bootToe.position.set(0, -0.415, -0.17);
    const bootSole = new THREE.Mesh(
      new THREE.BoxGeometry(0.156, 0.036, 0.3),
      padMat,
    );
    bootSole.position.set(0, -0.455, -0.06);
    const bootHeel = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.042, 0.11),
      padMat,
    );
    bootHeel.position.set(0, -0.455, 0.04);
    knee.add(bootShaft, bootFoot, bootToe, bootSole, bootHeel);

    return { hip, knee };
  };

  const legL = makeLeg(-0.145);
  const legR = makeLeg(0.145);
  bodyPivot.add(legL.hip, legR.hip);

  // Pelvis & tactical webbing belt
  const pelvis = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.2, 0.27),
    camoMat,
  );
  pelvis.position.y = 0.92;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  const belt = new THREE.Mesh(
    new THREE.BoxGeometry(0.47, 0.072, 0.305),
    vestMat,
  );
  belt.position.y = 0.99;
  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.065, 0.04),
    metalMat,
  );
  buckle.position.set(0, 0.99, -0.155);
  const hipPouchL = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.12, 0.12),
    vestMat,
  );
  hipPouchL.position.set(-0.24, 0.95, 0.02);
  const hipPouchR = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.12, 0.12),
    vestMat,
  );
  hipPouchR.position.set(0.24, 0.95, 0.02);
  const canteen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.13, 8),
    gaiterMat,
  );
  canteen.position.set(-0.2, 0.94, 0.14);
  bodyPivot.add(belt, buckle, hipPouchL, hipPouchR, canteen);

  // =========================================================================
  // 2) UPPER BODY PIVOT (Torso, Chest Rig, Shoulder Pads, Radio Pack, Head, Rifle)
  // =========================================================================
  const upperBodyPivot = new THREE.Group();
  upperBodyPivot.position.set(0, 0.98, 0);
  bodyPivot.add(upperBodyPivot);

  // Tapered olive-camo military jacket torso
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.275, 0.225, 0.54, 10),
    camoMat,
  );
  torso.scale.set(1.06, 1.0, 0.64);
  torso.position.y = 0.28;
  torso.castShadow = true;
  upperBodyPivot.add(torso);

  // Tactical MOLLE chest rig & armored plate carrier
  const vestBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.44, 0.31),
    vestMat,
  );
  vestBody.position.set(0, 0.29, 0);
  vestBody.castShadow = true;
  upperBodyPivot.add(vestBody);

  // Front magazine / ammunition pouches (3 across abdomen + 2 flank pouches)
  for (const px of [-0.14, 0.0, 0.14]) {
    const pouch = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.15, 0.065),
      camoMat,
    );
    pouch.position.set(px, 0.18, -0.175);
    const flap = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.048, 0.072),
      padMat,
    );
    flap.position.set(px, 0.24, -0.178);
    upperBodyPivot.add(pouch, flap);
  }
  const radioChest = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.12, 0.05),
    padMat,
  );
  radioChest.position.set(-0.15, 0.38, -0.165);
  upperBodyPivot.add(radioChest);

  // Shoulder harness straps & protective shoulder pads
  for (const sSign of [-1, 1]) {
    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.12, 0.33),
      padMat,
    );
    strap.position.set(sSign * 0.17, 0.51, 0);
    const pad = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65),
      vestMat,
    );
    pad.scale.set(0.95, 0.72, 1.12);
    pad.position.set(sSign * 0.29, 0.48, 0);
    pad.rotation.z = sSign * -0.45;
    upperBodyPivot.add(strap, pad);
  }

  // Small tactical sniper backpack / radio pack (hero silhouette from 3P rear!)
  const packBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.34, 0.16),
    vestMat,
  );
  packBody.position.set(0, 0.29, 0.22);
  packBody.castShadow = true;
  const packFlap = new THREE.Mesh(
    new THREE.BoxGeometry(0.33, 0.09, 0.17),
    camoMat,
  );
  packFlap.position.set(0, 0.42, 0.222);
  const bedroll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.36, 8),
    gaiterMat,
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.495, 0.23);
  for (const sx of [-0.1, 0.1]) {
    const bStrap = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.14, 0.15),
      padMat,
    );
    bStrap.position.set(sx, 0.495, 0.23);
    upperBodyPivot.add(bStrap);
  }
  const radioUnit = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.16, 0.08),
    metalMat,
  );
  radioUnit.position.set(-0.14, 0.29, 0.27);
  const radioLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.024, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xffb347 }),
  );
  radioLed.position.set(-0.14, 0.345, 0.312);
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.011, 0.56, 5),
    padMat,
  );
  antenna.position.set(-0.15, 0.62, 0.26);
  antenna.rotation.x = 0.08;
  upperBodyPivot.add(packBody, packFlap, bedroll, radioUnit, radioLed, antenna);

  // =========================================================================
  // 3) HEAD, NECK GAITER, SHADED FACE & TACTICAL PASGT HELMET WITH GOGGLES
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.56, 0);
  upperBodyPivot.add(headPivot);

  // Wrapped neck gaiter / scarf covering lower jaw & collar
  const gaiter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.136, 0.168, 0.18, 9),
    gaiterMat,
  );
  gaiter.position.y = 0.068;
  const gaiterFold = new THREE.Mesh(
    new THREE.BoxGeometry(0.13, 0.25, 0.055),
    gaiterMat,
  );
  gaiterFold.position.set(0.075, -0.02, 0.138);
  gaiterFold.rotation.set(0.24, -0.22, -0.18);
  headPivot.add(gaiter, gaiterFold);

  // Sculpted head with subtle facial shading
  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(0.125, 0.112, 0.24, 9),
    skinMat,
  );
  head.position.y = 0.21;
  head.castShadow = true;
  const nose = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.06, 0.045),
    skinMat,
  );
  nose.position.set(0, 0.205, -0.128);
  // Tactical balaclava / nape cover over rear & sides of head beneath helmet
  const napeCover = new THREE.Mesh(
    new THREE.CylinderGeometry(0.134, 0.13, 0.17, 9, 1, false, -Math.PI * 0.62, Math.PI * 1.24),
    padMat,
  );
  napeCover.position.set(0, 0.195, 0.008);
  headPivot.add(head, nose, napeCover);

  // Classic PS2 tactical military combat helmet (PASGT domed shell + flared rim)
  const helmetDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.162, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62),
    camoMat,
  );
  helmetDome.scale.set(1.02, 0.96, 1.1);
  helmetDome.position.set(0, 0.255, 0.015);
  helmetDome.castShadow = true;
  const helmetRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.178, 0.055, 10),
    camoMat,
  );
  helmetRim.scale.set(1.02, 1.0, 1.1);
  helmetRim.position.set(0, 0.255, 0.018);
  const helmetBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168, 0.17, 0.038, 10),
    padMat,
  );
  helmetBand.scale.set(1.025, 1.0, 1.105);
  helmetBand.position.set(0, 0.268, 0.016);
  // Amber tactical goggles resting on helmet front
  const goggleFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.21, 0.068, 0.055),
    padMat,
  );
  goggleFrame.position.set(0, 0.275, -0.155);
  const goggleLens = new THREE.Mesh(
    new THREE.BoxGeometry(0.185, 0.046, 0.018),
    new THREE.MeshPhongMaterial({
      color: 0xe3a84f,
      emissive: 0x3b2205,
      specular: 0xffffff,
      shininess: 80,
    }),
  );
  goggleLens.position.set(0, 0.275, -0.18);
  // Rear helmet battery/cat-eye patch for unmistakable rear tactical read
  const catEye = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.025, 0.015),
    new THREE.MeshBasicMaterial({ color: 0x8ea67c }),
  );
  catEye.position.set(0, 0.27, 0.19);
  headPivot.add(helmetDome, helmetRim, helmetBand, goggleFrame, goggleLens, catEye);

  // =========================================================================
  // 4) DETAILED TWO-HANDED SPRINGFIELD/KAR98K SNIPER RIFLE (Matches 1P!)
  // =========================================================================
  const riflePivot = new THREE.Group();
  riflePivot.name = 'third-person-rifle';
  // Tucked cleanly into right shoulder pocket pointing forward along -Z
  riflePivot.position.set(0.19, 0.36, -0.18);
  upperBodyPivot.add(riflePivot);

  const stockShape = new THREE.Shape();
  stockShape.moveTo(-0.22, -0.1);
  stockShape.lineTo(-0.22, -0.01);
  stockShape.lineTo(0.05, -0.015);
  stockShape.lineTo(0.18, -0.024);
  stockShape.lineTo(0.68, -0.012);
  stockShape.lineTo(0.69, -0.032);
  stockShape.lineTo(0.6, -0.046);
  stockShape.lineTo(0.28, -0.065);
  stockShape.lineTo(0.12, -0.088);
  stockShape.lineTo(-0.02, -0.072);
  stockShape.closePath();

  const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  stockGeo.translate(0, 0, -0.022);
  stockGeo.rotateY(Math.PI / 2);
  const stockMesh = new THREE.Mesh(stockGeo, woodMat);
  stockMesh.castShadow = true;
  riflePivot.add(stockMesh);

  const receiver = new THREE.Mesh(
    new THREE.CylinderGeometry(0.023, 0.024, 0.24, 8),
    metalMat,
  );
  receiver.rotation.x = Math.PI / 2;
  receiver.position.set(0, 0.002, -0.2);
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.019, 0.72, 8),
    metalMat,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.005, -0.68);
  const frontBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, 0.052, 0.028),
    metalMat,
  );
  frontBand.position.set(0, -0.018, -0.62);
  const frontSight = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.028, 0.024),
    steelMat,
  );
  frontSight.position.set(0, 0.026, -0.99);
  const boltHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.007, 0.058, 6),
    steelMat,
  );
  boltHandle.position.set(0.036, -0.012, -0.13);
  boltHandle.rotation.z = -1.05;
  const boltKnob = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 6, 5),
    steelMat,
  );
  boltKnob.position.set(0.06, -0.028, -0.13);
  const trigGuard = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.034, 0.095),
    metalMat,
  );
  trigGuard.position.set(0, -0.072, -0.12);
  // Telescopic sniper scope with rings, turrets & coated lens
  const scopeTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8),
    metalMat,
  );
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.068, -0.2);
  const scopeOcular = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.022, 0.06, 8),
    metalMat,
  );
  scopeOcular.rotation.x = Math.PI / 2;
  scopeOcular.position.set(0, 0.068, -0.02);
  const scopeLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.026, 8),
    lensMat,
  );
  scopeLens.position.set(0, 0.068, 0.012);
  const scopeTurret = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.014, 0.024, 7),
    brassMat,
  );
  scopeTurret.position.set(0, 0.095, -0.2);
  for (const rz of [-0.12, -0.28]) {
    const ring = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.056, 0.024),
      steelMat,
    );
    ring.position.set(0, 0.036, rz);
    riflePivot.add(ring);
  }
  riflePivot.add(
    receiver,
    barrel,
    frontBand,
    frontSight,
    boltHandle,
    boltKnob,
    trigGuard,
    scopeTube,
    scopeOcular,
    scopeLens,
    scopeTurret,
  );

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.005, -1.06);
  riflePivot.add(muzzlePoint);

  const muzzleFlash = new THREE.Group();
  muzzleFlash.visible = false;
  const fMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fCone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 6), fMat);
  fCone.rotation.x = -Math.PI / 2;
  fCone.position.z = -0.16;
  const fCrossH = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.14), fMat);
  const fCrossV = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.4), fMat);
  muzzleFlash.add(fCone, fCrossH, fCrossV);
  muzzlePoint.add(muzzleFlash);

  // =========================================================================
  // 5) TWO-HANDED RIFLE-HOLDING ARMS (Locked to grip & wooden forend!)
  // =========================================================================
  // Right arm: shoulder -> bent elbow -> gloved hand gripping rifle trigger/wrist
  const armRPivot = new THREE.Group();
  const rShoulder = new THREE.Vector3(0.28, 0.45, 0.02);
  const rElbow = new THREE.Vector3(0.32, 0.23, -0.13);
  const rHandPos = new THREE.Vector3(0.20, 0.29, -0.27);
  armRPivot.add(createLimbSegment(rShoulder, rElbow, 0.084, 0.072, 8, sleeveMat));
  const rElbowPad = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 5), padMat);
  rElbowPad.position.copy(rElbow);
  armRPivot.add(rElbowPad);
  armRPivot.add(createLimbSegment(rElbow, rHandPos, 0.068, 0.056, 8, sleeveMat));
  const rGlove = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.085, 0.105), gloveMat);
  rGlove.position.copy(rHandPos);
  armRPivot.add(rGlove);
  upperBodyPivot.add(armRPivot);

  // Left arm: shoulder -> bent elbow -> gloved hand cupping walnut forestock
  const armLPivot = new THREE.Group();
  const lShoulder = new THREE.Vector3(-0.28, 0.45, 0.02);
  const lElbow = new THREE.Vector3(-0.14, 0.21, -0.28);
  const lHandPos = new THREE.Vector3(0.175, 0.305, -0.58);
  armLPivot.add(createLimbSegment(lShoulder, lElbow, 0.084, 0.072, 8, sleeveMat));
  const lElbowPad = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 5), padMat);
  lElbowPad.position.copy(lElbow);
  armLPivot.add(lElbowPad);
  armLPivot.add(createLimbSegment(lElbow, lHandPos, 0.068, 0.056, 8, sleeveMat));
  const lGlove = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.074, 0.11), gloveMat);
  lGlove.position.copy(lHandPos);
  armLPivot.add(lGlove);
  upperBodyPivot.add(armLPivot);

  // Separate blob shadow mesh managed by engine so it stays grounded during jump
  const shadow = createBlobShadow(textures, 0.72, 0.6);

  return {
    root,
    bodyPivot,
    upperBodyPivot,
    torso,
    headPivot,
    armLPivot,
    armRPivot,
    legLPivot: legL.hip,
    legRPivot: legR.hip,
    kneeLPivot: legL.knee,
    kneeRPivot: legR.knee,
    riflePivot,
    muzzlePoint,
    muzzleFlash,
    shadow,
    textures: charTex,
    rifleTextures: rifleTex,
  };
}

export function createMannequinModel(
  textures: GameTextures,
  scale = 1,
): MannequinHandles {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const woodMat = new THREE.MeshLambertMaterial({
    map: textures.wood,
    color: 0xffffff,
  });
  const darkWoodMat = new THREE.MeshLambertMaterial({
    color: 0x7c4f2b,
  });
  const targetRedMat = new THREE.MeshLambertMaterial({
    color: 0xd93829,
    emissive: 0x2b0805,
  });
  const targetWhiteMat = new THREE.MeshLambertMaterial({
    color: 0xf4e4c1,
  });

  // 1. Pedestal base
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.46, 0.12, 8),
    darkWoodMat,
  );
  base.position.y = 0.06;
  base.castShadow = true;
  base.receiveShadow = true;
  bodyPivot.add(base);

  // 2-3. Dowel legs
  const legGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.68, 6);
  const legL = new THREE.Mesh(legGeo, woodMat);
  legL.position.set(-0.14, 0.44, 0);
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, woodMat);
  legR.position.set(0.14, 0.44, 0);
  legR.castShadow = true;
  bodyPivot.add(legL, legR);

  // 4. Pelvis block
  const pelvis = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.18, 0.24),
    darkWoodMat,
  );
  pelvis.position.y = 0.82;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  // 5. Torso
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.58, 0.28),
    woodMat,
  );
  torso.position.y = 1.22;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // 6. Painted bullseye disc on chest (front + back)
  const bullOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.19, 0.31, 10),
    targetRedMat,
  );
  bullOuter.rotation.x = Math.PI / 2;
  bullOuter.position.set(0, 1.24, 0);
  const bullInner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.32, 10),
    targetWhiteMat,
  );
  bullInner.rotation.x = Math.PI / 2;
  bullInner.position.set(0, 1.24, 0);
  bodyPivot.add(bullOuter, bullInner);

  // 7-8. Articulated wooden arms
  const armGeo = new THREE.BoxGeometry(0.13, 0.52, 0.14);
  const armL = new THREE.Mesh(armGeo, woodMat);
  armL.position.set(-0.35, 1.2, 0);
  armL.rotation.z = 0.14;
  armL.castShadow = true;
  const armR = new THREE.Mesh(armGeo, woodMat);
  armR.position.set(0.35, 1.2, 0);
  armR.rotation.z = -0.14;
  armR.castShadow = true;
  bodyPivot.add(armL, armR);

  // 9. Dowel neck + 10. Head
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.08, 0.12, 6),
    darkWoodMat,
  );
  neck.position.y = 1.56;
  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.14, 0.3, 8),
    woodMat,
  );
  head.position.y = 1.76;
  head.castShadow = true;
  const headBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168, 0.168, 0.07, 8),
    targetRedMat,
  );
  headBand.position.y = 1.78;
  bodyPivot.add(neck, head, headBand);

  const shadow = createBlobShadow(textures, 0.62, 0.55);
  shadow.position.y = 0.02;
  group.add(shadow);

  group.scale.setScalar(scale);
  return {
    group,
    bodyPivot,
    head,
    armL,
    armR,
    shadow,
    flashMaterials: [woodMat, darkWoodMat, targetRedMat],
  };
}

export function createRobotModel(textures: GameTextures): RobotHandles {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const bodyMat = new THREE.MeshLambertMaterial({
    map: textures.robotMetal,
    color: 0xffffff,
  });
  const darkTreadMat = new THREE.MeshLambertMaterial({
    color: 0x222731,
  });
  const visorMat = new THREE.MeshLambertMaterial({
    color: 0xffb347,
    emissive: 0xff7711,
    emissiveIntensity: 1.0,
  });
  const beaconMat = new THREE.MeshLambertMaterial({
    color: 0xff4230,
    emissive: 0xff2211,
    emissiveIntensity: 1.0,
  });

  // 1-2. Tracked wheel pods
  const treadGeo = new THREE.BoxGeometry(0.24, 0.32, 0.86);
  const treadL = new THREE.Mesh(treadGeo, darkTreadMat);
  treadL.position.set(-0.36, 0.16, 0);
  treadL.castShadow = true;
  const treadR = new THREE.Mesh(treadGeo, darkTreadMat);
  treadR.position.set(0.36, 0.16, 0);
  treadR.castShadow = true;
  bodyPivot.add(treadL, treadR);

  // 3. Lower chassis
  const lowerHull = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.34, 0.68),
    bodyMat,
  );
  lowerHull.position.y = 0.38;
  lowerHull.castShadow = true;
  bodyPivot.add(lowerHull);

  // 4. Upper turret head
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.44, 0.56),
    bodyMat,
  );
  head.position.y = 0.84;
  head.castShadow = true;
  bodyPivot.add(head);

  // 5. Glowing visor eye strip
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.13, 0.08),
    visorMat,
  );
  visor.position.set(0, 0.88, 0.28);
  bodyPivot.add(visor);

  // 6-7. Side sensor pods
  const podGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.14, 6);
  const podL = new THREE.Mesh(podGeo, darkTreadMat);
  podL.rotation.z = Math.PI / 2;
  podL.position.set(-0.38, 0.85, 0);
  const podR = new THREE.Mesh(podGeo, darkTreadMat);
  podR.rotation.z = Math.PI / 2;
  podR.position.set(0.38, 0.85, 0);
  bodyPivot.add(podL, podR);

  // 8-9. Antenna mast + beacon + fake glow sprite
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.04, 0.42, 5),
    darkTreadMat,
  );
  mast.position.set(0.18, 1.24, -0.1);
  const beacon = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.11, 0.11),
    beaconMat,
  );
  beacon.position.set(0.18, 1.46, -0.1);
  const glowSprite = createGlowSprite(textures, 0xff5a36, 0.72, 0.68);
  glowSprite.position.set(0.18, 1.46, -0.1);
  bodyPivot.add(mast, beacon, glowSprite);

  const shadow = createBlobShadow(textures, 0.68, 0.56);
  shadow.position.y = 0.02;
  group.add(shadow);

  return {
    group,
    bodyPivot,
    visor,
    beacon,
    glowSprite,
    shadow,
    flashMaterials: [bodyMat, darkTreadMat],
  };
}

export function createBarrelModel(textures: GameTextures): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({
    map: textures.barrel,
    color: 0xffffff,
  });
  const rimMat = new THREE.MeshLambertMaterial({
    color: 0x3b282c,
  });
  const capMat = new THREE.MeshLambertMaterial({
    color: 0xf7c548,
    emissive: 0x5c3006,
  });

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.58, 1.72, 12),
    bodyMat,
  );
  body.position.y = 0.86;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  for (const y of [0.06, 0.58, 1.18, 1.68]) {
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.61, 0.61, 0.08, 12),
      rimMat,
    );
    rim.position.y = y;
    group.add(rim);
  }

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.1, 8),
    capMat,
  );
  cap.position.set(0.22, 1.75, 0.12);
  group.add(cap);

  const shadow = createBlobShadow(textures, 0.78, 0.55);
  shadow.position.y = 0.02;
  group.add(shadow);

  return group;
}

export function createCrateModel(textures: GameTextures): THREE.Group {
  const group = new THREE.Group();
  const crateMat = new THREE.MeshLambertMaterial({
    map: textures.crate,
    color: 0xffffff,
  });
  const ironMat = new THREE.MeshLambertMaterial({
    color: 0x424a57,
  });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), crateMat);
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);

  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.12, 0.52),
    ironMat,
  );
  collar.position.y = 0.92;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.045, 6, 10),
    ironMat,
  );
  ring.position.y = 1.06;
  group.add(collar, ring);

  return group;
}

export function createCraneGantryModel(textures: GameTextures): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshLambertMaterial({
    color: 0x4d5666,
  });
  const hazardMat = new THREE.MeshLambertMaterial({
    color: 0xe39b32,
  });
  const baseMat = new THREE.MeshLambertMaterial({
    map: textures.concrete,
    color: 0xffffff,
  });

  const footing = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.5, 1.6),
    baseMat,
  );
  footing.position.set(-5.8, 0.25, 4.0);
  footing.castShadow = true;
  footing.receiveShadow = true;

  const mast = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 7.6, 0.65),
    steelMat,
  );
  mast.position.set(-5.8, 3.9, 4.0);
  mast.castShadow = true;

  const jib = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.48, 0.55),
    hazardMat,
  );
  jib.position.set(-4.5, 7.55, 4.0);
  jib.castShadow = true;

  const brace = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 2.5, 0.24),
    steelMat,
  );
  brace.position.set(-4.95, 6.45, 4.0);
  brace.rotation.z = -Math.PI / 4;

  const pulley = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.18, 10),
    steelMat,
  );
  pulley.rotation.x = Math.PI / 2;
  pulley.position.set(-3.6, 7.35, 4.0);

  group.add(footing, mast, jib, brace, pulley);
  return group;
}

export function createRopeModel(
  textures: GameTextures,
  level: LevelConfig,
): {
  intactGroup: THREE.Group;
  cutStubGroup: THREE.Group;
} {
  const ropeLen = Math.abs(level.rope.top.y - level.rope.bottom.y);
  const ropeMat = new THREE.MeshLambertMaterial({
    map: textures.rope,
    color: 0xffffff,
  });
  const bandMat = new THREE.MeshLambertMaterial({
    color: 0xf24830,
    emissive: 0x541208,
  });

  const intactGroup = new THREE.Group();
  intactGroup.position.set(
    level.rope.bottom.x,
    level.rope.bottom.y,
    level.rope.bottom.z,
  );

  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, ropeLen, 8),
    ropeMat,
  );
  cord.position.y = ropeLen * 0.5;
  cord.castShadow = true;

  const knot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.145, 0.42, 8),
    bandMat,
  );
  knot.position.y = 0.85;
  intactGroup.add(cord, knot);

  const cutStubGroup = new THREE.Group();
  cutStubGroup.position.set(
    level.rope.top.x,
    level.rope.top.y,
    level.rope.top.z,
  );
  const stub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.06, 0.75, 8),
    ropeMat,
  );
  stub.position.y = -0.375;
  cutStubGroup.add(stub);
  cutStubGroup.visible = false;

  return { intactGroup, cutStubGroup };
}

export function createRicochetPlateModel(
  textures: GameTextures,
  level: LevelConfig,
): THREE.Group {
  const group = new THREE.Group();
  const { obb } = level.plate;

  // Light Phong sheen only on the brushed steel ricochet plate so it pops cleanly
  const plateMat = new THREE.MeshPhongMaterial({
    map: textures.ricochetPlate,
    color: 0xffffff,
    specular: 0xffe4b8,
    shininess: 48,
  });
  const strutMat = new THREE.MeshLambertMaterial({
    color: 0x383e4a,
  });
  const concreteMat = new THREE.MeshLambertMaterial({
    map: textures.concrete,
    color: 0xffffff,
  });

  const plateHolder = new THREE.Group();
  plateHolder.position.set(obb.center.x, obb.center.y, obb.center.z);
  const rotMat = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(obb.axisX.x, obb.axisX.y, obb.axisX.z),
    new THREE.Vector3(obb.axisY.x, obb.axisY.y, obb.axisY.z),
    new THREE.Vector3(obb.axisZ.x, obb.axisZ.y, obb.axisZ.z),
  );
  plateHolder.quaternion.setFromRotationMatrix(rotMat);

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(
      obb.halfExtents.x * 2,
      obb.halfExtents.y * 2,
      obb.halfExtents.z * 2,
    ),
    plateMat,
  );
  slab.castShadow = true;
  slab.receiveShadow = true;
  plateHolder.add(slab);

  for (const xOff of [-1.25, 1.25]) {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, obb.center.y + 0.5, 0.26),
      strutMat,
    );
    leg.position.set(xOff, -obb.center.y * 0.5, -0.24);
    leg.castShadow = true;
    plateHolder.add(leg);

    const rearBrace = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 3.2, 0.2),
      strutMat,
    );
    rearBrace.position.set(xOff, -obb.center.y * 0.55, -1.1);
    rearBrace.rotation.x = -0.46;
    plateHolder.add(rearBrace);
  }

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.3, 2.2),
    concreteMat,
  );
  pad.position.set(0, -obb.center.y + 0.15, -0.6);
  pad.receiveShadow = true;
  plateHolder.add(pad);

  group.add(plateHolder);
  return group;
}

function buildRampOrStairsMesh(
  ramp: WalkableRamp,
  materials: Record<SolidMaterialKind, THREE.Material>,
  trimMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const dx = ramp.maxX - ramp.minX;
  const dz = ramp.maxZ - ramp.minZ;
  const cx = (ramp.minX + ramp.maxX) * 0.5;
  const cz = (ramp.minZ + ramp.maxZ) * 0.5;
  const mat = materials[ramp.material];

  if (ramp.isStairs) {
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const yTop = Math.max(
        0.15,
        ramp.yStart + (ramp.yEnd - ramp.yStart) * ((t0 + t1) * 0.5),
      );
      if (ramp.axis === 'x') {
        const w = dx / steps;
        const stepGeo = applyVerticalVertexTint(
          new THREE.BoxGeometry(w + 0.02, yTop, dz),
          0xb59c8e,
          0xffffff,
        );
        const mesh = new THREE.Mesh(stepGeo, mat);
        mesh.position.set(ramp.minX + (i + 0.5) * w, yTop * 0.5, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
      } else {
        const d = dz / steps;
        const stepGeo = applyVerticalVertexTint(
          new THREE.BoxGeometry(dx, yTop, d + 0.02),
          0xb59c8e,
          0xffffff,
        );
        const mesh = new THREE.Mesh(stepGeo, mat);
        mesh.position.set(cx, yTop * 0.5, ramp.minZ + (i + 0.5) * d);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
      }
    }
  } else {
    // Smooth wedge ramp built from ExtrudeGeometry so silhouette matches exact collision slope
    const span = ramp.axis === 'x' ? dx : dz;
    const width = ramp.axis === 'x' ? dz : dx;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(span, 0);
    shape.lineTo(span, Math.max(0.05, ramp.yEnd));
    shape.lineTo(0, Math.max(0.05, ramp.yStart));
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: false,
    });
    // Center along extruded Z depth
    geo.translate(-span * 0.5, 0, -width * 0.5);
    applyVerticalVertexTint(geo, 0xbfa394, 0xffffff);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, 0, cz);
    if (ramp.axis === 'z') {
      mesh.rotation.y = -Math.PI / 2;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  // Subtle side stringer/edge marker strips along the sloped edge
  const length = Math.hypot(
    ramp.axis === 'x' ? dx : dz,
    ramp.yEnd - ramp.yStart,
  );
  const slope = Math.atan2(
    ramp.yEnd - ramp.yStart,
    ramp.axis === 'x' ? dx : dz,
  );
  const midY = (ramp.yStart + ramp.yEnd) * 0.5;
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.1, 0.12),
      trimMat,
    );
    if (ramp.axis === 'x') {
      rail.position.set(cx, midY + 0.08, cz + side * (dz * 0.5 - 0.06));
      rail.rotation.z = slope;
    } else {
      rail.position.set(cx + side * (dx * 0.5 - 0.06), midY + 0.08, cz);
      rail.rotation.y = -Math.PI / 2;
      rail.rotation.z = slope;
    }
    g.add(rail);
  }

  return g;
}

function buildRopeLiftModel(
  lift: MovingPlatform,
  textures: GameTextures,
): { group: THREE.Group; handles: RopeLiftHandles } {
  const group = new THREE.Group();
  const w = lift.maxX - lift.minX;
  const d = lift.maxZ - lift.minZ;
  const cx = (lift.minX + lift.maxX) * 0.5;
  const cz = (lift.minZ + lift.maxZ) * 0.5;
  const topY = lift.maxY + 3.2;

  const steelMat = new THREE.MeshLambertMaterial({ color: 0x454d59 });
  const hazardMat = new THREE.MeshLambertMaterial({ color: 0xe39b32 });
  const deckMat = new THREE.MeshLambertMaterial({
    map: textures.towerMetal,
    color: 0xffffff,
  });
  const cableMat = new THREE.MeshLambertMaterial({
    map: textures.rope,
    color: 0xffffff,
  });

  // Overhead gantry frame anchored to east-tower side
  for (const zOff of [-d * 0.5 - 0.12, d * 0.5 + 0.12]) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, topY, 0.28),
      steelMat,
    );
    post.position.set(lift.minX - 0.14, topY * 0.5, cz + zOff);
    post.castShadow = true;
    group.add(post);
  }
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(w + 1.0, 0.34, d + 0.7),
    hazardMat,
  );
  beam.position.set(cx + 0.15, topY + 0.1, cz);
  beam.castShadow = true;
  group.add(beam);

  const pulleyWheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.24, 10),
    steelMat,
  );
  pulleyWheel.rotation.x = Math.PI / 2;
  pulleyWheel.position.set(cx, topY - 0.2, cz);
  group.add(pulleyWheel);

  // Moving platform group
  const platformGroup = new THREE.Group();
  platformGroup.position.set(cx, lift.currentY, cz);

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(w, lift.thickness, d),
    deckMat,
  );
  deck.position.y = -lift.thickness * 0.5;
  deck.castShadow = true;
  deck.receiveShadow = true;
  platformGroup.add(deck);

  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.08, 0.1, d + 0.08),
    hazardMat,
  );
  rim.position.y = -0.05;
  platformGroup.add(rim);

  // Corner guardrail posts (keep east/west open for smooth boarding!)
  for (const xSign of [-1, 1]) {
    for (const zSign of [-1, 1]) {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.95, 0.1),
        steelMat,
      );
      p.position.set(xSign * (w * 0.5 - 0.08), 0.48, zSign * (d * 0.5 - 0.08));
      platformGroup.add(p);
    }
  }
  for (const zSign of [-1, 1]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.1, 0.08, 0.08),
      hazardMat,
    );
    rail.position.set(0, 0.92, zSign * (d * 0.5 - 0.08));
    platformGroup.add(rail);
  }
  group.add(platformGroup);

  // Twin vertical lift ropes updated every frame
  const cableGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 6);
  const cableL = new THREE.Mesh(cableGeo, cableMat);
  cableL.position.set(cx, 0, cz - d * 0.44);
  const cableR = new THREE.Mesh(cableGeo, cableMat);
  cableR.position.set(cx, 0, cz + d * 0.44);
  group.add(cableL, cableR);

  return {
    group,
    handles: { platformGroup, cableL, cableR, pulleyWheel },
  };
}

export function createYardEnvironment(
  textures: GameTextures,
  level: LevelConfig,
  yard: YardWorldConfig,
): {
  group: THREE.Group;
  windFlags: THREE.Mesh[];
  ropeLift: RopeLiftHandles;
  sunGlow: THREE.Sprite;
  lampGlows: THREE.Sprite[];
  crateGroundShadow: THREE.Mesh;
} {
  const group = new THREE.Group();
  const windFlags: THREE.Mesh[] = [];
  const lampGlows: THREE.Sprite[] = [];

  // 1. Extended warm sandstone desert ground (no floating void edges!)
  const groundMat = new THREE.MeshLambertMaterial({
    map: textures.ground,
    color: 0xffffff,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(190, 190, 16, 16), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Shared PS2 vertex-lit materials
  const materials: Record<SolidMaterialKind, THREE.MeshLambertMaterial> = {
    concrete: new THREE.MeshLambertMaterial({
      map: textures.concrete,
      color: 0xffffff,
      vertexColors: true,
    }),
    brick: new THREE.MeshLambertMaterial({
      map: textures.brick,
      color: 0xffffff,
      vertexColors: true,
    }),
    wood: new THREE.MeshLambertMaterial({
      map: textures.wood,
      color: 0xffffff,
      vertexColors: true,
    }),
    metal: new THREE.MeshLambertMaterial({
      color: 0x525c6b,
      vertexColors: true,
    }),
    crate: new THREE.MeshLambertMaterial({
      map: textures.crate,
      color: 0xffffff,
      vertexColors: true,
    }),
    tower: new THREE.MeshLambertMaterial({
      map: textures.towerMetal,
      color: 0xffffff,
      vertexColors: true,
    }),
  };

  const hazardTrimMat = new THREE.MeshLambertMaterial({ color: 0xe39b32 });
  const roofTrimMat = new THREE.MeshLambertMaterial({ color: 0x4b3b3d });
  const railMat = new THREE.MeshLambertMaterial({ color: 0x3b404a });

  // 2. Solid buildings, towers, cover crates, decks & puzzle obstacles
  for (const solid of yard.solids) {
    if (solid.id === 'crane-column') continue; // Drawn by crane gantry
    const sx = solid.aabb.max.x - solid.aabb.min.x;
    const sy = solid.aabb.max.y - solid.aabb.min.y;
    const sz = solid.aabb.max.z - solid.aabb.min.z;
    const cx = (solid.aabb.min.x + solid.aabb.max.x) * 0.5;
    const cy = (solid.aabb.min.y + solid.aabb.max.y) * 0.5;
    const cz = (solid.aabb.min.z + solid.aabb.max.z) * 0.5;

    const geo = applyVerticalVertexTint(
      new THREE.BoxGeometry(sx, sy, sz, 1, Math.min(3, Math.ceil(sy / 2)), 1),
      0xd9c7bc,
      0xffffff,
    );
    const mesh = new THREE.Mesh(geo, materials[solid.material]);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Non-coplanar architectural trim bands positioned strictly below maxY to eliminate Z-fighting
    if (solid.material === 'brick' || solid.material === 'tower') {
      const bandH = 0.24;
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(sx + 0.22, bandH, sz + 0.22),
        roofTrimMat,
      );
      cap.position.set(cx, solid.aabb.max.y - bandH * 0.5 - 0.03, cz);
      group.add(cap);
    } else if (solid.material === 'concrete' && sy >= 1.8) {
      const bandH = 0.2;
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(sx + 0.14, bandH, sz + 0.14),
        hazardTrimMat,
      );
      cap.position.set(cx, solid.aabb.max.y - bandH * 0.5 - 0.035, cz);
      group.add(cap);
    } else if (solid.material === 'wood') {
      const bandH = 0.18;
      const eave = new THREE.Mesh(
        new THREE.BoxGeometry(sx + 0.3, bandH, sz + 0.3),
        roofTrimMat,
      );
      eave.position.set(cx, solid.aabb.max.y - bandH * 0.5 - 0.03, cz);
      group.add(eave);
    }

    // Contact blob shadow beneath grounded yard crates & cover blocks
    if (solid.material === 'crate' && solid.aabb.min.y < 0.05) {
      const s = createBlobShadow(textures, Math.max(sx, sz) * 0.68, 0.42);
      s.position.set(cx, 0.02, cz);
      group.add(s);
    }
  }

  // Watchtower corner lookout frame on nw-watchtower (cosmetic canopy overhead)
  const canopyTop = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.22, 7.2),
    roofTrimMat,
  );
  canopyTop.position.set(-19.0, 9.2, -22.0);
  canopyTop.castShadow = true;
  group.add(canopyTop);
  for (const xOff of [-3.3, 3.3]) {
    for (const zOff of [-3.3, 3.3]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 3.2, 0.24),
        railMat,
      );
      post.position.set(-19.0 + xOff, 7.6, -22.0 + zOff);
      group.add(post);
    }
  }

  // Fake dark window recesses on west-warehouse facing the yard (+X)
  const winMat = new THREE.MeshLambertMaterial({
    color: 0x3a2528,
    emissive: 0x3d1c0c,
  });
  for (const wz of [-4.2, 0.0, 4.2]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.3, 1.5), winMat);
    win.position.set(-15.46, 2.55, wz);
    group.add(win);
  }

  // 3. Walkable ramps & stairs
  for (const ramp of yard.ramps) {
    group.add(buildRampOrStairsMesh(ramp, materials, hazardTrimMat));
  }

  // 4. Working East Rope-Lift
  const liftBuilt = buildRopeLiftModel(yard.ropeLift, textures);
  group.add(liftBuilt.group);

  // 5. Low perimeter boundary fence posts marking the 60x60m yard naturally
  const fencePostGeo = new THREE.BoxGeometry(0.28, 1.35, 0.28);
  const fenceRailGeo = new THREE.BoxGeometry(5.6, 0.14, 0.1);
  const postMat = new THREE.MeshLambertMaterial({ color: 0x5d4332 });
  const h = yard.halfSize;
  const fenceStep = 6.0;
  for (let i = -h + 3; i < h; i += fenceStep) {
    for (const side of [-1, 1]) {
      // North/South fences
      const pNS = new THREE.Mesh(fencePostGeo, postMat);
      pNS.position.set(i, 0.675, side * (h + 0.1));
      group.add(pNS);
      if (i + fenceStep <= h) {
        const rNS = new THREE.Mesh(fenceRailGeo, postMat);
        rNS.position.set(i + fenceStep * 0.5, 0.95, side * (h + 0.1));
        group.add(rNS);
      }

      // East/West fences
      const pEW = new THREE.Mesh(fencePostGeo, postMat);
      pEW.position.set(side * (h + 0.1), 0.675, i);
      group.add(pEW);
      if (i + fenceStep <= h) {
        const rEW = new THREE.Mesh(fenceRailGeo, postMat);
        rEW.position.set(side * (h + 0.1), 0.95, i + fenceStep * 0.5);
        rEW.rotation.y = Math.PI / 2;
        group.add(rEW);
      }
    }
  }

  // 6. Diegetic windsock / pennant flags showing crosswind (+X)
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x454d59 });
  const flagMat = new THREE.MeshLambertMaterial({
    color: 0xff6238,
    emissive: 0x4a1204,
    side: THREE.DoubleSide,
  });

  for (const [fx, fz] of [
    [-7.8, 12.0],
    [8.4, 6.0],
  ]) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6),
      poleMat,
    );
    pole.position.set(fx, 2.1, fz);
    pole.castShadow = true;
    group.add(pole);

    const flagGeo = new THREE.PlaneGeometry(1.4, 0.48, 4, 1);
    flagGeo.translate(0.7, 0, 0);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(fx, 3.9, fz);
    group.add(flag);
    windFlags.push(flag);
  }

  // 7. Yard sunset lamps with warm fake glow sprites (no expensive PointLights!)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffebc2 });
  for (const lamp of yard.lamps) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.075, lamp.height, 6),
      railMat,
    );
    post.position.set(
      lamp.position.x,
      lamp.position.y + lamp.height * 0.5,
      lamp.position.z,
    );
    group.add(post);

    const hood = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.2, 6),
      railMat,
    );
    hood.position.set(
      lamp.position.x,
      lamp.position.y + lamp.height + 0.08,
      lamp.position.z,
    );
    group.add(hood);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 7, 6),
      bulbMat,
    );
    bulb.position.set(
      lamp.position.x,
      lamp.position.y + lamp.height - 0.04,
      lamp.position.z,
    );
    group.add(bulb);

    const glow = createGlowSprite(textures, lamp.color, 3.2, 0.72);
    glow.position.copy(bulb.position);
    group.add(glow);
    lampGlows.push(glow);
  }

  // 8. Hanging crate ground blob shadow directly beneath crate X/Z
  const crateGroundShadow = createBlobShadow(textures, 1.35, 0.48);
  crateGroundShadow.position.set(
    level.crate.position.x,
    0.025,
    level.crate.position.z,
  );
  group.add(crateGroundShadow);

  // 9. Distant stepped low-poly canyon mesas framing the horizon with sunset vertex tint
  const mesaMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    vertexColors: true,
    flatShading: true,
  });

  const mesas = [
    [-34, 14, -56, 26, 14, 18, 0x5c2e38, 0xb86448],
    [32, 11, -60, 28, 11, 18, 0x542b38, 0xad5c45],
    [-4, 10, -82, 42, 10, 22, 0x4b2435, 0x994f47],
    [-58, 16, -30, 24, 16, 28, 0x4d2638, 0x8d4a49],
    [56, 15, -28, 24, 15, 28, 0x4d2638, 0x8d4a49],
    [-26, 11, 58, 30, 11, 20, 0x4a2538, 0x7a4146],
    [28, 12, 56, 28, 12, 20, 0x4a2538, 0x7a4146],
  ] as const;

  for (const [mx, my, mz, sx, sy, sz, botCol, topCol] of mesas) {
    const baseGeo = applyVerticalVertexTint(
      new THREE.CylinderGeometry(sx * 0.46, sx * 0.72, sy, 7),
      botCol,
      topCol,
    );
    const base = new THREE.Mesh(baseGeo, mesaMat);
    base.position.set(mx, my * 0.5 - 1, mz);
    base.scale.set(1, 1, sz / sx);
    group.add(base);

    const upperGeo = applyVerticalVertexTint(
      new THREE.CylinderGeometry(sx * 0.25, sx * 0.38, sy * 0.55, 6),
      botCol,
      topCol,
    );
    const upper = new THREE.Mesh(upperGeo, mesaMat);
    upper.position.set(mx + sx * 0.08, my + sy * 0.22 - 1, mz);
    upper.scale.set(1, 1, sz / sx);
    group.add(upper);
  }

  // Scattered boulders near perimeter
  const rockGeo = new THREE.DodecahedronGeometry(0.95, 0);
  const rockMat = new THREE.MeshLambertMaterial({
    color: 0x7d4c3e,
    flatShading: true,
  });
  const rockPositions = [
    [-13.5, 0.35, 19.5],
    [11.2, 0.4, 21.0],
    [-14.2, 0.45, -14.5],
    [13.4, 0.4, -15.5],
    [0.8, 0.35, -18.5],
    [26.5, 0.5, -16.0],
    [-26.5, 0.5, 19.0],
  ];
  for (const [rx, ry, rz] of rockPositions) {
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.set(rx, ry, rz);
    rock.scale.set(1.25, 0.72, 1.0);
    rock.rotation.y = rx * 0.7;
    group.add(rock);

    const rShadow = createBlobShadow(textures, 1.15, 0.4);
    rShadow.position.set(rx, 0.02, rz);
    group.add(rShadow);
  }

  // 10. Warm sunset sky dome (smooth PS2 gradient, zero dithering) + fake glow sun sprite
  const skyGeo = new THREE.SphereGeometry(135, 18, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, -0.08, 1.0);
        vec3 zenith = vec3(0.20, 0.14, 0.31);
        vec3 mid = vec3(0.62, 0.31, 0.36);
        vec3 horizon = vec3(0.96, 0.59, 0.34);

        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.32, h));
        col = mix(col, zenith, smoothstep(0.28, 0.85, h));

        vec3 sunDir = normalize(vec3(-0.38, 0.21, -0.90));
        float sunDot = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.85, 0.52) * pow(sunDot, 16.0) * 0.42;
        col = mix(col, vec3(1.0, 0.95, 0.80), smoothstep(0.9968, 0.9986, sunDot));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);

  // Additive fake glow sprite pinned in the sunset sky at the sun direction
  const sunDir = new THREE.Vector3(-0.38, 0.21, -0.90).normalize();
  const sunGlow = createGlowSprite(textures, 0xffcc77, 40, 0.72);
  sunGlow.position.copy(sunDir).multiplyScalar(118);
  group.add(sunGlow);

  return { group, windFlags, ropeLift: liftBuilt.handles, sunGlow, lampGlows, crateGroundShadow };
}

export function createBulletModel(): THREE.Group {
  const group = new THREE.Group();
  const brassMat = new THREE.MeshPhongMaterial({
    color: 0xffd066,
    emissive: 0xff8c1a,
    emissiveIntensity: 0.75,
    specular: 0xffffff,
    shininess: 60,
  });
  const tipMat = new THREE.MeshBasicMaterial({
    color: 0xfff5cc,
  });

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.055, 0.24, 8),
    brassMat,
  );
  body.rotation.x = Math.PI / 2;

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 8), tipMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 0.19;

  const wake = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.72, 8),
    new THREE.MeshBasicMaterial({
      color: 0xffb84d,
      transparent: true,
      opacity: 0.72,
    }),
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.z = -0.46;

  group.add(body, nose, wake);
  return group;
}

/**
 * Helper to create a segmented, slightly curled finger (leather knuckle band +
 * exposed warm skin fingertip) for classic PS2 military FPS hands.
 */
function buildFinger(
  lenBase: number,
  lenTip: number,
  radius: number,
  curlBase: number,
  curlTip: number,
  matGlove: THREE.Material,
  matSkin: THREE.Material,
): THREE.Group {
  const root = new THREE.Group();
  // Proximal phalanx (covered by fingerless leather glove)
  const seg1 = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.94, radius, lenBase, 6),
    matGlove,
  );
  seg1.rotation.x = Math.PI / 2;
  seg1.position.z = -lenBase * 0.5;
  root.rotation.x = curlBase;
  root.add(seg1);

  const joint = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.92, 6, 5),
    matSkin,
  );
  joint.position.z = -lenBase;
  root.add(joint);

  // Distal phalanx (exposed skin fingertip)
  const tipPivot = new THREE.Group();
  tipPivot.position.z = -lenBase;
  tipPivot.rotation.x = curlTip;
  const seg2 = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.78, radius * 0.9, lenTip, 6),
    matSkin,
  );
  seg2.rotation.x = Math.PI / 2;
  seg2.position.z = -lenTip * 0.5;
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.78, 6, 5),
    matSkin,
  );
  cap.position.z = -lenTip;
  tipPivot.add(seg2, cap);
  root.add(tipPivot);
  return root;
}

/** Small spinning brass cartridge ejected during the bolt-action cycle. */
export function createShellCasingMesh(): THREE.Group {
  const g = new THREE.Group();
  const brassMat = new THREE.MeshPhongMaterial({
    color: 0xe6b85c,
    specular: 0xfff0c2,
    shininess: 72,
  });
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.0068, 0.048, 7),
    brassMat,
  );
  body.rotation.x = Math.PI / 2;
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0076, 0.0076, 0.005, 7),
    brassMat,
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.z = 0.023;
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0044, 0.006, 0.012, 7),
    brassMat,
  );
  neck.rotation.x = Math.PI / 2;
  neck.position.z = -0.029;
  g.add(body, rim, neck);
  return g;
}

/**
 * Classic PS2-era (Call of Duty 2: Big Red One / Call of Duty 3) procedural
 * bolt-action sniper rifle (Springfield M1903 / Kar98k inspired) and articulated
 * first-person arms with olive-drab sleeves, cuffs, fingerless dark leather
 * gloves, individual segmented fingers, and thumbs.
 *
 * Uses retro `NearestFilter` procedural canvas textures for wood grain,
 * brushed gunmetal, olive twill fabric, and leather.
 */
export function buildPS2SniperViewmodel(
  camera: THREE.Camera,
): PS2SniperViewmodelHandles {
  const tex = createViewmodelTextures();
  const rig = new THREE.Group();
  rig.name = 'ps2-springfield-viewmodel';

  const matWood = new THREE.MeshStandardMaterial({
    map: tex.woodGrain,
    color: 0xffe8d1,
    roughness: 0.48,
    metalness: 0.06,
  });
  const matMetal = new THREE.MeshStandardMaterial({
    map: tex.gunmetal,
    color: 0xc2cddb,
    roughness: 0.34,
    metalness: 0.82,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    map: tex.steelBright,
    color: 0xe6edf5,
    roughness: 0.22,
    metalness: 0.92,
  });
  const matSleeve = new THREE.MeshLambertMaterial({
    map: tex.oliveFabric,
    color: 0xe8e8d8,
  });
  const matCuff = new THREE.MeshLambertMaterial({
    map: tex.oliveFabric,
    color: 0xc2c6a8,
  });
  const matGlove = new THREE.MeshPhongMaterial({
    map: tex.leatherGlove,
    color: 0xffffff,
    specular: 0x453b34,
    shininess: 22,
  });
  const matSkin = new THREE.MeshLambertMaterial({
    color: 0xdc9368,
  });
  const matLens = new THREE.MeshPhongMaterial({
    map: tex.scopeLens,
    color: 0xffffff,
    emissive: 0x173c54,
    emissiveIntensity: 0.45,
    specular: 0xffe4b8,
    shininess: 96,
  });
  const matRecess = new THREE.MeshLambertMaterial({ color: 0x14171c });
  const matBrass = new THREE.MeshPhongMaterial({
    color: 0xd9a84e,
    specular: 0xfff0c2,
    shininess: 68,
  });

  // Rifle group centered along x = 0.165 so barrel tracks directly toward crosshair
  const rifle = new THREE.Group();
  rifle.name = 'sniper-rifle';
  rifle.position.set(0.165, -0.145, 0);
  rig.add(rifle);

  // =========================================================================
  // 1) SCULPTED TAPERED WALNUT STOCK (Springfield M1903 / Kar98k side profile)
  // =========================================================================
  // Drawn in (x_shape = -Z distance forward, y_shape = height) then rotated +Y by Math.PI/2
  const stockShape = new THREE.Shape();
  // Start at rear butt bottom -> butt top -> comb -> wrist -> receiver seat -> forend top
  stockShape.moveTo(0.02, -0.135);
  stockShape.lineTo(0.02, -0.025);
  stockShape.lineTo(0.22, -0.018); // comb
  stockShape.lineTo(0.30, -0.032); // wrist drop
  stockShape.lineTo(0.38, -0.026); // rear tang seat
  stockShape.lineTo(0.68, -0.024); // receiver bed
  stockShape.lineTo(1.04, -0.014); // forend nose top
  stockShape.lineTo(1.055, -0.034); // nose tip
  stockShape.lineTo(0.96, -0.052); // tapered forend underside
  stockShape.lineTo(0.68, -0.072); // magazine swell
  stockShape.lineTo(0.46, -0.072);
  stockShape.lineTo(0.37, -0.105); // semi-pistol grip belly
  stockShape.lineTo(0.31, -0.102); // grip heel
  stockShape.lineTo(0.22, -0.088); // lower comb curve
  stockShape.closePath();

  const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
    depth: 0.054,
    bevelEnabled: true,
    bevelThickness: 0.0085,
    bevelSize: 0.007,
    bevelSegments: 2,
  });
  stockGeo.translate(0, 0, -0.027);
  // Rotate so shape +X goes to rifle -Z (forward)
  stockGeo.rotateY(Math.PI / 2);
  const stockMesh = new THREE.Mesh(stockGeo, matWood);
  stockMesh.name = 'wood-stock';
  rifle.add(stockMesh);

  // Upper wooden handguard capping the barrel chamber area
  const handguard = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.029, 0.36, 8, 1, false, 0, Math.PI * 2),
    matWood,
  );
  handguard.rotation.x = Math.PI / 2;
  handguard.scale.set(1.02, 1.0, 0.72);
  handguard.position.set(0, -0.004, -0.82);
  rifle.add(handguard);

  // Rear steel buttplate
  const buttPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.064, 0.118, 0.014),
    matMetal,
  );
  buttPlate.position.set(0, -0.078, -0.016);
  rifle.add(buttPlate);

  // Recoil cross-bolt lug pin through stock near receiver
  const recoilBolt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.076, 8),
    matSteel,
  );
  recoilBolt.rotation.z = Math.PI / 2;
  recoilBolt.position.set(0, -0.044, -0.66);
  rifle.add(recoilBolt);

  // Rear & front barrel bands + sling swivel + bayonet lug
  const rearBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.066, 0.07, 0.028),
    matMetal,
  );
  rearBand.position.set(0, -0.036, -0.84);
  const frontBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.058, 0.058, 0.032),
    matMetal,
  );
  frontBand.position.set(0, -0.024, -1.03);
  const bayonetLug = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.026, 0.045),
    matMetal,
  );
  bayonetLug.position.set(0, -0.06, -1.035);
  const swivel = new THREE.Mesh(
    new THREE.TorusGeometry(0.014, 0.003, 5, 10),
    matSteel,
  );
  swivel.position.set(0, -0.076, -0.84);
  rifle.add(rearBand, frontBand, bayonetLug, swivel);

  // =========================================================================
  // 2) RECEIVER, TAPERED BARREL, MUZZLE CROWN & IRON SIGHTS
  // =========================================================================
  const receiver = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.028, 0.28, 10),
    matMetal,
  );
  receiver.rotation.x = Math.PI / 2;
  receiver.position.set(0, -0.002, -0.52);
  rifle.add(receiver);

  // Rear receiver bridge & tang
  const recBridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, 0.046, 0.06),
    matMetal,
  );
  recBridge.position.set(0, 0.004, -0.39);
  const frontRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.029, 0.029, 0.065, 10),
    matMetal,
  );
  frontRing.rotation.x = Math.PI / 2;
  frontRing.position.set(0, 0.002, -0.64);
  rifle.add(recBridge, frontRing);

  // Ejection / loading port recess on upper-right side of receiver
  const portRecess = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.022, 0.14),
    matRecess,
  );
  portRecess.position.set(0.016, 0.01, -0.5);
  rifle.add(portRecess);

  // Tapered gunmetal barrel extending cleanly past forend
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.02, 0.72, 10),
    matMetal,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.004, -1.04);
  rifle.add(barrel);

  // Crowned muzzle lip
  const muzzleCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0145, 0.0135, 0.024, 10),
    matSteel,
  );
  muzzleCrown.rotation.x = Math.PI / 2;
  muzzleCrown.position.set(0, 0.004, -1.39);
  rifle.add(muzzleCrown);

  // Front winged blade sight + protective hood
  const frontSightBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.028, 0.042),
    matMetal,
  );
  frontSightBase.position.set(0, 0.02, -1.345);
  const sightBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.004, 0.024, 0.016),
    matSteel,
  );
  sightBlade.position.set(0, 0.04, -1.345);
  const sightHood = new THREE.Mesh(
    new THREE.CylinderGeometry(0.017, 0.017, 0.036, 8, 1, true, 0, Math.PI),
    matMetal,
  );
  sightHood.rotation.z = Math.PI / 2;
  sightHood.rotation.y = Math.PI / 2;
  sightHood.position.set(0, 0.032, -1.345);
  rifle.add(frontSightBase, sightBlade, sightHood);

  // Rear leaf tangent sight base just ahead of receiver
  const rearSight = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.024, 0.085),
    matMetal,
  );
  rearSight.position.set(0, 0.026, -0.74);
  rifle.add(rearSight);

  // Trigger guard loop, trigger blade & magazine floorplate
  const magPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.046, 0.012, 0.145),
    matMetal,
  );
  magPlate.position.set(0, -0.078, -0.53);
  const guardBottom = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.008, 0.115),
    matMetal,
  );
  guardBottom.position.set(0, -0.116, -0.415);
  const guardFront = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.044, 0.01),
    matMetal,
  );
  guardFront.position.set(0, -0.095, -0.47);
  const guardRear = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.042, 0.01),
    matMetal,
  );
  guardRear.position.set(0, -0.095, -0.358);
  const triggerBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.008, 0.032, 0.01),
    matSteel,
  );
  triggerBlade.position.set(0, -0.092, -0.405);
  triggerBlade.rotation.x = 0.25;
  rifle.add(magPlate, guardBottom, guardFront, guardRear, triggerBlade);

  // =========================================================================
  // 3) DETAILED SWEPT BOLT-ACTION ASSEMBLY
  // =========================================================================
  const bolt = new THREE.Group();
  bolt.name = 'bolt';
  bolt.position.set(0, 0.004, -0.46);

  const boltBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.22, 8),
    matSteel,
  );
  boltBody.rotation.x = Math.PI / 2;
  bolt.add(boltBody);

  // Rear cocking sleeve & safety wing flag
  const cockingPiece = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.018, 0.042, 8),
    matMetal,
  );
  cockingPiece.rotation.x = Math.PI / 2;
  cockingPiece.position.set(0, 0, 0.112);
  const safetyFlag = new THREE.Mesh(
    new THREE.BoxGeometry(0.008, 0.026, 0.02),
    matSteel,
  );
  safetyFlag.position.set(0, 0.02, 0.115);
  safetyFlag.rotation.z = -0.35;
  bolt.add(cockingPiece, safetyFlag);

  // Swept-down bolt handle stem + classic spherical knob
  const boltStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.0085, 0.068, 7),
    matSteel,
  );
  boltStem.position.set(0.03, -0.008, 0.068);
  boltStem.rotation.z = -1.18;
  boltStem.rotation.y = -0.18;
  const boltDrop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0065, 0.0075, 0.04, 7),
    matSteel,
  );
  boltDrop.position.set(0.062, -0.032, 0.072);
  boltDrop.rotation.z = -0.22;
  const boltKnob = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 9, 8),
    matSteel,
  );
  boltKnob.position.set(0.068, -0.052, 0.074);
  bolt.add(boltStem, boltDrop, boltKnob);
  rifle.add(bolt);

  // =========================================================================
  // 4) TELESCOPIC MILITARY SNIPER SCOPE (M73 / Unertl-style with coated lens)
  // =========================================================================
  const scope = new THREE.Group();
  scope.name = 'scope';
  scope.position.set(0, 0.078, -0.5);

  // Main tube
  const scopeTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.3, 12),
    matMetal,
  );
  scopeTube.rotation.x = Math.PI / 2;
  scope.add(scopeTube);

  // Flared rear ocular bell + rubber/knurled eyepiece ring
  const ocularBell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.024, 0.085, 12),
    matMetal,
  );
  ocularBell.rotation.x = Math.PI / 2;
  ocularBell.position.z = 0.17;
  const ocularLip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0365, 0.0365, 0.024, 12),
    matRecess,
  );
  ocularLip.rotation.x = Math.PI / 2;
  ocularLip.position.z = 0.215;
  const ocularLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.031, 14),
    matLens,
  );
  ocularLens.position.z = 0.228;
  scope.add(ocularBell, ocularLip, ocularLens);

  // Flared front objective bell
  const objBell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.034, 0.11, 12),
    matMetal,
  );
  objBell.rotation.x = Math.PI / 2;
  objBell.position.z = -0.19;
  const objRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.02, 12),
    matSteel,
  );
  objRim.rotation.x = Math.PI / 2;
  objRim.position.z = -0.245;
  scope.add(objBell, objRim);

  // Elevation & windage adjustment turrets (brass/steel caps)
  const turretSaddle = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.052, 0.048),
    matMetal,
  );
  turretSaddle.position.set(0, 0, -0.01);
  const elevTurret = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.016, 0.028, 10),
    matBrass,
  );
  elevTurret.position.set(0, 0.034, -0.01);
  const windTurret = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.015, 0.028, 10),
    matBrass,
  );
  windTurret.rotation.z = Math.PI / 2;
  windTurret.position.set(0.034, 0, -0.01);
  scope.add(turretSaddle, elevTurret, windTurret);

  // Double machined mounting rings + side clamp screws connecting to receiver
  for (const rz of [-0.1, 0.09]) {
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.031, 0.031, 0.028, 10),
      matSteel,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0, rz);
    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(0.034, 0.054, 0.03),
      matMetal,
    );
    pedestal.position.set(0, -0.036, rz);
    const clampScrew = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6),
      matBrass,
    );
    clampScrew.rotation.z = Math.PI / 2;
    clampScrew.position.set(0.018, -0.042, rz);
    scope.add(ring, pedestal, clampScrew);
  }
  rifle.add(scope);

  // =========================================================================
  // 5) RIGHT ARM & HAND (Olive-drab sleeve + cuff + fingerless glove + fingers)
  // =========================================================================
  const rightArm = new THREE.Group();
  rightArm.name = 'rightArm';
  rightArm.position.set(0.2, -0.215, -0.35);
  rightArm.rotation.set(-0.2, 0.16, 0.08);

  // Tapered olive-drab military wool sleeve extending off bottom-right corner
  const rSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.074, 0.46, 10),
    matSleeve,
  );
  rSleeve.rotation.x = Math.PI / 2;
  rSleeve.position.set(0.048, -0.068, 0.34);
  rSleeve.rotation.z = -0.18;
  // Rolled canvas cuff seated seamlessly around wrist
  const rCuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.058, 0.046, 10),
    matCuff,
  );
  rCuff.rotation.x = Math.PI / 2;
  rCuff.position.set(0.018, -0.032, 0.115);
  // Exposed wrist
  const rWrist = new THREE.Mesh(
    new THREE.CylinderGeometry(0.041, 0.046, 0.078, 8),
    matSkin,
  );
  rWrist.rotation.x = Math.PI / 2;
  rWrist.position.set(0.008, -0.018, 0.078);
  // Fingerless dark leather glove palm & knuckle ridge
  const rPalm = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.086, 0.095),
    matGlove,
  );
  rPalm.position.set(0.0, -0.004, 0.01);
  const rKnuckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.072, 0.028, 0.032),
    matGlove,
  );
  rKnuckle.position.set(0.004, 0.036, -0.02);
  const rStrap = new THREE.Mesh(
    new THREE.BoxGeometry(0.074, 0.092, 0.022),
    matMetal,
  );
  rStrap.position.set(0, -0.004, 0.045);

  // Separate articulated fingers (index reaching trigger guard, 3 curled on grip, thumb over wrist)
  const rIndex = buildFinger(0.042, 0.034, 0.012, 0.16, 0.72, matGlove, matSkin);
  rIndex.position.set(-0.026, 0.028, -0.035);
  const rMiddle = buildFinger(0.044, 0.034, 0.012, 0.65, 1.05, matGlove, matSkin);
  rMiddle.position.set(-0.024, 0.006, -0.035);
  const rRing = buildFinger(0.04, 0.032, 0.0115, 0.78, 1.12, matGlove, matSkin);
  rRing.position.set(-0.022, -0.016, -0.032);
  const rPinky = buildFinger(0.034, 0.026, 0.0105, 0.9, 1.18, matGlove, matSkin);
  rPinky.position.set(-0.02, -0.035, -0.028);
  const rThumb = buildFinger(0.038, 0.032, 0.0135, -0.25, 0.45, matGlove, matSkin);
  rThumb.position.set(-0.034, 0.046, -0.002);
  rThumb.rotation.y = 0.52;

  rightArm.add(
    rSleeve,
    rCuff,
    rWrist,
    rPalm,
    rKnuckle,
    rStrap,
    rIndex,
    rMiddle,
    rRing,
    rPinky,
    rThumb,
  );
  rig.add(rightArm);

  // =========================================================================
  // 6) LEFT SUPPORTING ARM & HAND (Cupping walnut forend + thumb along stock)
  // =========================================================================
  const leftArm = new THREE.Group();
  leftArm.name = 'leftArm';
  leftArm.position.set(0.118, -0.215, -0.74);
  leftArm.rotation.set(0.08, -0.34, -0.22);

  // Olive-drab sleeve extending naturally to bottom-left corner
  const lSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.076, 0.62, 10),
    matSleeve,
  );
  lSleeve.rotation.x = Math.PI / 2;
  lSleeve.position.set(-0.14, -0.105, 0.42);
  lSleeve.rotation.y = -0.3;
  // Rolled cuff tapered cleanly into the wrist
  const lCuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.051, 0.059, 0.048, 10),
    matCuff,
  );
  lCuff.rotation.x = Math.PI / 2;
  lCuff.position.set(-0.044, -0.04, 0.135);
  lCuff.rotation.y = -0.28;
  // Exposed wrist nested tightly inside cuff opening
  const lWrist = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.048, 0.092, 8),
    matSkin,
  );
  lWrist.rotation.x = Math.PI / 2;
  lWrist.position.set(-0.024, -0.024, 0.096);
  lWrist.rotation.y = -0.22;
  // Fingerless leather palm cupping beneath forend
  const lPalm = new THREE.Mesh(
    new THREE.BoxGeometry(0.086, 0.052, 0.102),
    matGlove,
  );
  lPalm.position.set(0.008, -0.008, 0.01);
  const lStrap = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.058, 0.024),
    matMetal,
  );
  lStrap.position.set(0.0, -0.01, 0.05);

  // 4 fingers curling up around far side of wooden forend
  const lIndex = buildFinger(0.044, 0.036, 0.012, -0.82, -0.78, matGlove, matSkin);
  lIndex.position.set(0.042, 0.002, -0.032);
  lIndex.rotation.y = -0.45;
  const lMiddle = buildFinger(0.046, 0.038, 0.0125, -0.88, -0.82, matGlove, matSkin);
  lMiddle.position.set(0.044, -0.002, -0.006);
  lMiddle.rotation.y = -0.4;
  const lRing = buildFinger(0.042, 0.034, 0.0115, -0.92, -0.85, matGlove, matSkin);
  lRing.position.set(0.042, -0.006, 0.02);
  lRing.rotation.y = -0.35;
  const lPinky = buildFinger(0.036, 0.028, 0.0105, -0.95, -0.88, matGlove, matSkin);
  lPinky.position.set(0.038, -0.01, 0.042);
  lPinky.rotation.y = -0.3;

  // Left thumb resting naturally forward along left wooden cheek
  const lThumb = buildFinger(0.042, 0.034, 0.0135, -0.1, -0.12, matGlove, matSkin);
  lThumb.position.set(-0.028, 0.032, -0.015);
  lThumb.rotation.y = 0.24;

  leftArm.add(
    lSleeve,
    lCuff,
    lWrist,
    lPalm,
    lStrap,
    lIndex,
    lMiddle,
    lRing,
    lPinky,
    lThumb,
  );
  rig.add(leftArm);

  // =========================================================================
  // 7) MUZZLE POINT, FLASH & SHELL EJECTION PORT
  // =========================================================================
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.name = 'muzzlePoint';
  muzzlePoint.position.set(0.165, -0.141, -1.42);
  rig.add(muzzlePoint);

  const shellEjectPoint = new THREE.Object3D();
  shellEjectPoint.name = 'shellEjectPoint';
  shellEjectPoint.position.set(0.2, -0.12, -0.48);
  rig.add(shellEjectPoint);

  const muzzleFlash = new THREE.Group();
  muzzleFlash.visible = false;
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flashCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff8dc,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const spikeA = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.3, 6), flashMat);
  spikeA.rotation.x = -Math.PI / 2;
  spikeA.position.z = -0.13;
  const crossH = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.11), flashMat);
  crossH.position.z = -0.04;
  const crossV = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.36), flashMat);
  crossV.position.z = -0.04;
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), flashCoreMat);
  muzzleFlash.add(spikeA, crossH, crossV, core);
  muzzlePoint.add(muzzleFlash);

  const restBoltPos = bolt.position.clone();
  const restBoltRot = bolt.rotation.clone();
  const restRightArmPos = rightArm.position.clone();
  const restRightArmRot = rightArm.rotation.clone();
  const restLeftArmPos = leftArm.position.clone();
  const restLeftArmRot = leftArm.rotation.clone();

  camera.add(rig);
  return {
    rig,
    bolt,
    rightArm,
    leftArm,
    muzzlePoint,
    muzzleFlash,
    shellEjectPoint,
    restBoltPos,
    restBoltRot,
    restRightArmPos,
    restRightArmRot,
    restLeftArmPos,
    restLeftArmRot,
    textures: tex,
    isCustomGlb: false,
  };
}

