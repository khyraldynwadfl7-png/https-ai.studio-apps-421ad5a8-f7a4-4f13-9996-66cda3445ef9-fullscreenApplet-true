import * as THREE from 'three';

function createBilinearTexture(
  size: number,
  maxAnisotropy: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  options?: { srgb?: boolean; repeat?: [number, number]; clamp?: boolean },
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  draw(ctx, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace =
    options?.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (options?.clamp) {
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
  } else {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  }
  if (options?.repeat) {
    texture.repeat.set(options.repeat[0], options.repeat[1]);
  }
  texture.needsUpdate = true;
  return texture;
}

// Simple deterministic PRNG for rich organic texture grain
function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface GameTextures {
  ground: THREE.CanvasTexture;
  crate: THREE.CanvasTexture;
  barrel: THREE.CanvasTexture;
  ricochetPlate: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  brick: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  robotMetal: THREE.CanvasTexture;
  towerMetal: THREE.CanvasTexture;
  rope: THREE.CanvasTexture;
  blobShadow: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy = 4): GameTextures {
  // 1. 256x256 Sun-baked sandstone & packed yard dirt
  const ground = createBilinearTexture(
    256,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(101);
      const grad = ctx.createLinearGradient(0, 0, s, s);
      grad.addColorStop(0, '#966343');
      grad.addColorStop(0.5, '#8a593b');
      grad.addColorStop(1, '#9d6a49');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      for (let i = 0; i < 420; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const r = 1.5 + rand() * 5.5;
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(182, 128, 88, 0.22)' : 'rgba(92, 52, 34, 0.22)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Faint yard slab expansion joints
      ctx.strokeStyle = 'rgba(72, 41, 28, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, s - 2, s - 2);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.5);
      ctx.lineTo(s, s * 0.5);
      ctx.moveTo(s * 0.5, 0);
      ctx.lineTo(s * 0.5, s);
      ctx.stroke();
    },
    { repeat: [26, 26] },
  );

  // 2. 128x128 Heavy iron-bound wooden crate
  const crate = createBilinearTexture(128, maxAnisotropy, (ctx, s) => {
    const rand = seededRand(202);
    ctx.fillStyle = '#ad6f3c';
    ctx.fillRect(0, 0, s, s);

    // Wood planks with subtle grain
    for (let p = 0; p < 4; p++) {
      const py = (p * s) / 4;
      ctx.fillStyle = p % 2 === 0 ? '#b97b45' : '#a16434';
      ctx.fillRect(0, py, s, s / 4 - 2);
      ctx.fillStyle = '#6e3f1e';
      ctx.fillRect(0, py + s / 4 - 2, s, 2);
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(80, 42, 18, 0.18)';
      ctx.fillRect(0, rand() * s, s, 1 + rand() * 2);
    }

    // Diagonal bracing
    ctx.strokeStyle = '#8b5126';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(s - 10, s - 10);
    ctx.stroke();

    // Outer wooden frame + iron corner brackets
    ctx.strokeStyle = '#6c3d1d';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, s - 12, s - 12);

    ctx.fillStyle = '#48505e';
    const b = 18;
    ctx.fillRect(0, 0, b, b);
    ctx.fillRect(s - b, 0, b, b);
    ctx.fillRect(0, s - b, b, b);
    ctx.fillRect(s - b, s - b, b, b);

    ctx.fillStyle = '#a2adbd';
    for (const [rx, ry] of [
      [5, 5],
      [s - 9, 5],
      [5, s - 9],
      [s - 9, s - 9],
    ]) {
      ctx.fillRect(rx, ry, 4, 4);
    }
  });

  // 3. 128x128 Explosive fuel barrel
  const barrel = createBilinearTexture(128, maxAnisotropy, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, s, 0);
    grad.addColorStop(0, '#9e231c');
    grad.addColorStop(0.35, '#d63b2d');
    grad.addColorStop(0.65, '#c93326');
    grad.addColorStop(1, '#8c1c16');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // Center yellow hazard band + diagonal black chevrons
    ctx.fillStyle = '#f2b737';
    ctx.fillRect(0, 42, s, 44);
    ctx.fillStyle = '#24171f';
    for (let x = -s; x < s * 2; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 42);
      ctx.lineTo(x + 12, 42);
      ctx.lineTo(x + 2, 86);
      ctx.lineTo(x - 10, 86);
      ctx.closePath();
      ctx.fill();
    }
    // Steel ribs
    ctx.fillStyle = 'rgba(255, 195, 140, 0.35)';
    ctx.fillRect(0, 32, s, 4);
    ctx.fillRect(0, 92, s, 4);
    ctx.fillStyle = 'rgba(30, 12, 12, 0.35)';
    ctx.fillRect(0, 36, s, 3);
    ctx.fillRect(0, 96, s, 3);
  });

  // 4. 128x128 Brushed steel ricochet plate
  const ricochetPlate = createBilinearTexture(128, maxAnisotropy, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, '#90a6ba');
    grad.addColorStop(0.5, '#d3e3f0');
    grad.addColorStop(1, '#7c92a6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // Brushed metal sheen streaks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    for (let i = -s; i < s * 2; i += 14) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - 40, s);
      ctx.stroke();
    }

    // Yellow-black hazard frame
    for (let i = 0; i < s; i += 16) {
      ctx.fillStyle = (i / 16) % 2 === 0 ? '#f2b737' : '#261923';
      ctx.fillRect(i, 0, 16, 10);
      ctx.fillRect(i, s - 10, 16, 10);
      ctx.fillRect(0, i, 10, 16);
      ctx.fillRect(s - 10, i, 10, 16);
    }

    // Aim target stencil
    ctx.strokeStyle = '#3f576b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, 24, 0, Math.PI * 2);
    ctx.moveTo(s / 2 - 34, s / 2);
    ctx.lineTo(s / 2 + 34, s / 2);
    ctx.moveTo(s / 2, s / 2 - 34);
    ctx.lineTo(s / 2, s / 2 + 34);
    ctx.stroke();
  });

  // 5. 256x256 Weathered industrial concrete
  const concrete = createBilinearTexture(
    256,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(505);
      ctx.fillStyle = '#7b6f7b';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 350; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(220, 200, 210, 0.08)' : 'rgba(40, 30, 44, 0.11)';
        ctx.fillRect(rand() * s, rand() * s, 4 + rand() * 14, 3 + rand() * 10);
      }
      // Formwork panel seams
      ctx.strokeStyle = 'rgba(42, 32, 46, 0.45)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, s / 2 - 4, s / 2 - 4);
      ctx.strokeRect(s / 2 + 2, 2, s / 2 - 4, s / 2 - 4);
      ctx.strokeRect(2, s / 2 + 2, s / 2 - 4, s / 2 - 4);
      ctx.strokeRect(s / 2 + 2, s / 2 + 2, s / 2 - 4, s / 2 - 4);
      // Tie-rod bolt holes
      ctx.fillStyle = '#473c4a';
      for (const bx of [20, s / 2 - 20, s / 2 + 20, s - 20]) {
        for (const by of [20, s / 2 - 20, s / 2 + 20, s - 20]) {
          ctx.beginPath();
          ctx.arc(bx, by, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    { repeat: [2, 2] },
  );

  // 6. 256x256 Warm industrial brick & plaster building wall
  const brick = createBilinearTexture(
    256,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(606);
      ctx.fillStyle = '#9e8474';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 4;
      const rowH = s / rows;
      const colW = s / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (colW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const shade = Math.floor(rand() * 24) - 12;
          ctx.fillStyle = `rgb(${152 + shade}, ${91 + Math.floor(shade * 0.7)}, ${74 + Math.floor(shade * 0.6)})`;
          ctx.fillRect(c * colW + offset + 2, r * rowH + 2, colW - 4, rowH - 4);
        }
      }
    },
    { repeat: [2, 1] },
  );

  // 7. 128x128 Warm timber grain (mannequins, ramps, rifle stock)
  const wood = createBilinearTexture(128, maxAnisotropy, (ctx, s) => {
    const rand = seededRand(707);
    ctx.fillStyle = '#cfa06b';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 6) {
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(150, 96, 52, 0.24)' : 'rgba(235, 198, 148, 0.2)';
      ctx.fillRect(x, 0, 3 + rand() * 3, s);
    }
    ctx.strokeStyle = 'rgba(110, 68, 34, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(s * 0.5, s * 0.5, 10, 26, 0.1, 0, Math.PI * 2);
    ctx.stroke();
  });

  // 8. 128x128 Gunmetal robot armor
  const robotMetal = createBilinearTexture(128, maxAnisotropy, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#5a7387');
    grad.addColorStop(0.5, '#465d70');
    grad.addColorStop(1, '#314454');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#7b99b0';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, s - 16, s - 16);
    ctx.fillStyle = '#e89938';
    ctx.fillRect(16, s - 26, 28, 10);
    ctx.fillRect(s - 44, s - 26, 28, 10);
  });

  // 9. 128x128 Industrial tower corrugated metal
  const towerMetal = createBilinearTexture(
    128,
    maxAnisotropy,
    (ctx, s) => {
      ctx.fillStyle = '#686b66';
      ctx.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 16) {
        ctx.fillStyle = '#7d817b';
        ctx.fillRect(x, 0, 8, s);
        ctx.fillStyle = '#4e524e';
        ctx.fillRect(x + 8, 0, 8, s);
      }
      ctx.fillStyle = 'rgba(227, 155, 50, 0.85)';
      ctx.fillRect(0, s - 16, s, 10);
    },
    { repeat: [2, 2] },
  );

  // 10. 128x128 Braided hemp rope
  const rope = createBilinearTexture(
    128,
    maxAnisotropy,
    (ctx, s) => {
      ctx.fillStyle = '#d9b578';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#9e7840';
      ctx.lineWidth = 6;
      for (let y = -s; y < s * 2; y += 18) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s, y + 32);
        ctx.stroke();
      }
    },
    { repeat: [1, 6] },
  );

  // 11. 128x128 Soft radial PS2 blob shadow
  const blobShadow = createBilinearTexture(
    128,
    1,
    (ctx, s) => {
      const r = s / 2;
      const grad = ctx.createRadialGradient(r, r, r * 0.12, r, r, r * 0.94);
      grad.addColorStop(0, 'rgba(18, 9, 18, 0.62)');
      grad.addColorStop(0.55, 'rgba(18, 9, 18, 0.32)');
      grad.addColorStop(1, 'rgba(18, 9, 18, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    { srgb: true, clamp: true },
  );

  // 12. 128x128 Warm sunset / lamp fake glow sprite
  const glowSprite = createBilinearTexture(
    128,
    1,
    (ctx, s) => {
      const r = s / 2;
      const grad = ctx.createRadialGradient(r, r, 2, r, r, r * 0.96);
      grad.addColorStop(0, 'rgba(255, 246, 210, 0.95)');
      grad.addColorStop(0.28, 'rgba(255, 190, 102, 0.62)');
      grad.addColorStop(0.65, 'rgba(245, 118, 56, 0.22)');
      grad.addColorStop(1, 'rgba(245, 118, 56, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    { srgb: true, clamp: true },
  );

  return {
    ground,
    crate,
    barrel,
    ricochetPlate,
    concrete,
    brick,
    wood,
    robotMetal,
    towerMetal,
    rope,
    blobShadow,
    glowSprite,
    dispose: () => {
      ground.dispose();
      crate.dispose();
      barrel.dispose();
      ricochetPlate.dispose();
      concrete.dispose();
      brick.dispose();
      wood.dispose();
      robotMetal.dispose();
      towerMetal.dispose();
      rope.dispose();
      blobShadow.dispose();
      glowSprite.dispose();
    },
  };
}
