import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PS2SniperViewmodelHandles } from './models';

export interface CustomViewmodelOptions {
  /** Uniform scale multiplier for the loaded GLB model */
  scale?: number;
  /** Offset in camera local space (meters) */
  position?: [number, number, number];
  /** Rotation offset in radians [x, y, z] */
  rotation?: [number, number, number];
  /** Optional node name hints inside the GLB for animation rigging */
  nodeNames?: {
    bolt?: string;
    rightArm?: string;
    leftArm?: string;
    muzzle?: string;
  };
}

/**
 * Loads an optional external `.glb` first-person arms & sniper rifle viewmodel
 * using Three.js `GLTFLoader`. Automatically detects common animated child names
 * (`bolt`, `rightArm`, `leftArm`, `muzzlePoint`) and attaches a compatible
 * muzzle flash star burst so recoil, bolt-action reload, sway, and shooting
 * continue to work seamlessly.
 *
 * Example usage:
 *   const custom = await loadCustomViewmodelGLB('/models/kar98k_fp.glb', viewmodelCamera, {
 *     scale: 1,
 *     position: [0, -0.02, -0.2],
 *   });
 */
export function loadCustomViewmodelGLB(
  url: string,
  camera: THREE.Camera,
  options: CustomViewmodelOptions = {},
): Promise<PS2SniperViewmodelHandles> {
  const loader = new GLTFLoader();
  const names = {
    bolt: options.nodeNames?.bolt ?? 'bolt',
    rightArm: options.nodeNames?.rightArm ?? 'rightArm',
    leftArm: options.nodeNames?.leftArm ?? 'leftArm',
    muzzle: options.nodeNames?.muzzle ?? 'muzzlePoint',
  };

  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const rig = new THREE.Group();
        rig.name = 'custom-glb-viewmodel-rig';
        const root = gltf.scene;

        if (options.scale !== undefined) {
          root.scale.setScalar(options.scale);
        }
        if (options.position) {
          root.position.set(...options.position);
        }
        if (options.rotation) {
          root.rotation.set(...options.rotation);
        }

        // Keep viewmodel meshes crisp and double-safe against frustum culling
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.frustumCulled = false;
            const mat = (obj as THREE.Mesh).material;
            if (mat && !Array.isArray(mat) && 'map' in mat && mat.map) {
              const mapTex = mat.map as THREE.Texture;
              mapTex.magFilter = THREE.NearestFilter;
              mapTex.needsUpdate = true;
            }
          }
        });

        rig.add(root);

        // Locate optional animated bones/groups case-insensitively
        const findNode = (target: string): THREE.Object3D | undefined => {
          const lower = target.toLowerCase();
          let found: THREE.Object3D | undefined;
          root.traverse((obj) => {
            if (!found && obj.name && obj.name.toLowerCase().includes(lower)) {
              found = obj;
            }
          });
          return found;
        };

        const boltObj = findNode(names.bolt);
        const bolt =
          boltObj instanceof THREE.Mesh
            ? boltObj
            : new THREE.Mesh(
                new THREE.BoxGeometry(0.001, 0.001, 0.001),
                new THREE.MeshBasicMaterial({ visible: false }),
              );
        if (!boltObj) rig.add(bolt);

        const rightArmObj = findNode(names.rightArm);
        const rightArm =
          rightArmObj instanceof THREE.Group ? rightArmObj : new THREE.Group();
        if (!rightArmObj) rig.add(rightArm);

        const leftArmObj = findNode(names.leftArm);
        const leftArm =
          leftArmObj instanceof THREE.Group ? leftArmObj : new THREE.Group();
        if (!leftArmObj) rig.add(leftArm);

        let muzzlePoint = findNode(names.muzzle);
        if (!muzzlePoint) {
          muzzlePoint = new THREE.Object3D();
          muzzlePoint.position.set(0.16, -0.1, -1.45);
          rig.add(muzzlePoint);
        }

        // Attach compatible additive muzzle flash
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
        const spike = new THREE.Mesh(
          new THREE.ConeGeometry(0.085, 0.26, 6),
          flashMat,
        );
        spike.rotation.x = -Math.PI / 2;
        spike.position.z = -0.11;
        const crossH = new THREE.Mesh(
          new THREE.PlaneGeometry(0.28, 0.09),
          flashMat,
        );
        const crossV = new THREE.Mesh(
          new THREE.PlaneGeometry(0.09, 0.28),
          flashMat,
        );
        muzzleFlash.add(spike, crossH, crossV);
        muzzlePoint.add(muzzleFlash);

        const restBoltPos = bolt.position.clone();
        const restBoltRot = bolt.rotation.clone();
        const restRightArmPos = rightArm.position.clone();
        const restRightArmRot = rightArm.rotation.clone();
        const restLeftArmPos = leftArm.position.clone();
        const restLeftArmRot = leftArm.rotation.clone();

        const shellEjectPoint = new THREE.Object3D();
        shellEjectPoint.position.set(0.2, -0.09, -0.44);
        rig.add(shellEjectPoint);

        camera.add(rig);

        resolve({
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
          isCustomGlb: true,
        });
      },
      undefined,
      (error) => {
        reject(error);
      },
    );
  });
}
