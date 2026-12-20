import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeTex(
  size: number,
  maxAnisotropy: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeat: [number, number] = [1, 1],
  isLinear = false,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = isLinear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.repeat.set(repeat[0], repeat[1]);
  tex.needsUpdate = true;
  return tex;
}

export interface CityTextures {
  asphalt: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  cobbleBump: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  brickRoughness: THREE.CanvasTexture;
  woodPlanks: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  rustMetal: THREE.CanvasTexture;
  streetSign: THREE.CanvasTexture;
  clockFace: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  facadeTerracotta: THREE.CanvasTexture;
  facadeBrutalist: THREE.CanvasTexture;
  facadeBrick: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  rooftop: THREE.CanvasTexture;
  crosswalk: THREE.CanvasTexture;
  roadStripe: THREE.CanvasTexture;
  carRed: THREE.CanvasTexture;
  taxiYellow: THREE.CanvasTexture;
  truckOlive: THREE.CanvasTexture;
  zombieSkin: THREE.CanvasTexture;
  zombieClothes: THREE.CanvasTexture;
  denimJeans: THREE.CanvasTexture;
  civilianJacket: THREE.CanvasTexture;
  dispose: () => void;
}

/** Draws a weathered European Call of Duty 2/3 war-torn stone & brick facade with shattered windows & scorch stains. */
function drawWarTornFacade(
  ctx: CanvasRenderingContext2D,
  s: number,
  seed: number,
  plasterColor: string,
  stoneColor: string,
  brickColor: string,
  windowLitColors: string[],
  rows: number,
  cols: number,
): void {
  const rand = seededRand(seed);
  ctx.fillStyle = plasterColor;
  ctx.fillRect(0, 0, s, s);

  // Horizontal stone ashlar courses
  ctx.strokeStyle = 'rgba(26,18,18,0.28)';
  ctx.lineWidth = 1.2;
  for (let y = 0; y < s; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(s, y);
    ctx.stroke();
    const off = (y / 16) % 2 === 0 ? 0 : 12;
    for (let x = off; x < s; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 16);
      ctx.stroke();
    }
  }

  // Chipped plaster patches exposing weathered red/brown brickwork underneath
  for (let i = 0; i < 14; i++) {
    const px = rand() * (s - 28);
    const py = rand() * (s - 24);
    const pw = 18 + rand() * 34;
    const ph = 10 + rand() * 20;
    ctx.fillStyle = brickColor;
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(28,16,14,0.44)';
    for (let by = py + 4; by < py + ph; by += 4) {
      ctx.beginPath();
      ctx.moveTo(px, by);
      ctx.lineTo(px + pw, by);
      ctx.stroke();
    }
  }

  // Grime, mortar wear, and bullet chips
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle =
      rand() > 0.48 ? 'rgba(255,235,215,0.08)' : 'rgba(20,14,16,0.14)';
    ctx.fillRect(rand() * s, rand() * s, 3 + rand() * 12, 3 + rand() * 10);
  }

  const rowH = s / rows;
  const colW = s / cols;
  for (let r = 0; r < rows; r++) {
    const ry = r * rowH;
    ctx.fillStyle = stoneColor;
    ctx.fillRect(0, ry, s, 4);
    ctx.fillStyle = 'rgba(12,8,14,0.4)';
    ctx.fillRect(0, ry + 4, s, 2);

    for (let c = 0; c < cols; c++) {
      const wx = c * colW + colW * 0.22;
      const wy = ry + rowH * 0.21;
      const ww = colW * 0.56;
      const wh = rowH * 0.59;

      const roll = rand();
      if (roll > 0.52) {
        const scorch = ctx.createRadialGradient(
          wx + ww * 0.5,
          wy + 2,
          2,
          wx + ww * 0.5,
          wy - 4,
          ww * 0.9,
        );
        scorch.addColorStop(0, 'rgba(16,10,12,0.58)');
        scorch.addColorStop(1, 'rgba(16,10,12,0)');
        ctx.fillStyle = scorch;
        ctx.fillRect(wx - 8, wy - 14, ww + 16, wh + 18);
      }

      ctx.fillStyle = stoneColor;
      ctx.fillRect(wx - 4, wy - 5, ww + 8, 5);
      ctx.fillStyle = '#20161a';
      ctx.fillRect(wx - 2, wy, ww + 4, wh + 2);

      if (roll < 0.36) {
        const col = windowLitColors[Math.floor(rand() * windowLitColors.length)];
        ctx.fillStyle = col;
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = 'rgba(42,26,22,0.72)';
        ctx.fillRect(wx + ww * 0.48, wy, 2.5, wh);
        ctx.fillRect(wx, wy + wh * 0.46, ww, 2.5);
      } else if (roll < 0.56) {
        ctx.fillStyle = '#141014';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#845735';
        ctx.fillRect(wx - 1, wy + wh * 0.22, ww + 2, 5);
        ctx.fillRect(wx - 1, wy + wh * 0.58, ww + 2, 5);
        ctx.save();
        ctx.translate(wx + ww * 0.5, wy + wh * 0.5);
        ctx.rotate(-0.42);
        ctx.fillStyle = '#6c462b';
        ctx.fillRect(-ww * 0.6, -2.5, ww * 1.2, 5);
        ctx.restore();
      } else if (roll < 0.78) {
        ctx.fillStyle = '#120d12';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#647b90';
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + ww * 0.42, wy);
        ctx.lineTo(wx + ww * 0.18, wy + wh * 0.34);
        ctx.lineTo(wx, wy + wh * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(wx + ww, wy + wh);
        ctx.lineTo(wx + ww * 0.55, wy + wh);
        ctx.lineTo(wx + ww * 0.82, wy + wh * 0.62);
        ctx.lineTo(wx + ww, wy + wh * 0.74);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#3d2a22';
        ctx.fillRect(wx + ww * 0.48, wy, 2, wh * 0.52);
      } else {
        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#534756');
        g.addColorStop(1, '#231c26');
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = 'rgba(28,18,18,0.6)';
        ctx.fillRect(wx + ww * 0.48, wy, 2, wh);
      }

      ctx.fillStyle = stoneColor;
      ctx.fillRect(wx - 4, wy + wh + 1, ww + 8, 4);
    }
  }
}

export function createCityTextures(maxAnisotropy = 4): CityTextures {
  // High-resolution wet European Cobblestone / Asphalt Street Texture (256px)
  const asphalt = makeTex(
    256,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(404);
      ctx.fillStyle = '#332f37';
      ctx.fillRect(0, 0, s, s);
      const rows = 10;
      const cols = 8;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        const off = r % 2 === 1 ? cw * 0.5 : 0;
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + off + 1.8;
          const y = r * rh + 1.8;
          const v = 76 + Math.floor(rand() * 34);
          ctx.fillStyle = `rgb(${v + 4},${v},${v + 7})`;
          ctx.fillRect(x, y, cw - 3.6, rh - 3.6);
          ctx.fillStyle = 'rgba(255,235,215,0.12)';
          ctx.fillRect(x, y, cw - 3.6, 2.2);
          ctx.fillStyle = 'rgba(12,10,14,0.22)';
          ctx.fillRect(x, y + rh - 5.5, cw - 3.6, 2.2);
        }
      }
      // Subtle dark rain-dampened puddle pools for cinematic sunset specular gleam
      for (let i = 0; i < 6; i++) {
        const px = rand() * s;
        const py = rand() * s;
        const pr = 22 + rand() * 38;
        const g = ctx.createRadialGradient(px, py, 2, px, py, pr);
        g.addColorStop(0, 'rgba(16,18,24,0.52)');
        g.addColorStop(0.65, 'rgba(20,22,28,0.28)');
        g.addColorStop(1, 'rgba(20,22,28,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    [32, 32],
  );

  // Matching wet-puddle roughness map (dark = mirror-like wet puddle reflecting sunset!)
  const asphaltRoughness = makeTex(
    256,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(404);
      ctx.fillStyle = '#c4c4c4';
      ctx.fillRect(0, 0, s, s);
      // Skip ahead identically to cobblestone random draws so puddles align 1:1
      for (let i = 0; i < 10 * 10; i++) rand();
      for (let i = 0; i < 180; i++) {
        const v = 152 + Math.floor(rand() * 58);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rand() * s, rand() * s, 6 + rand() * 14, 6 + rand() * 14);
      }
      // Slick rain puddles (very low roughness = crisp warm sunset/lamp sheen)
      const pRand = seededRand(412);
      for (let i = 0; i < 12; i++) {
        const px = pRand() * s;
        const py = pRand() * s;
        const pr = 26 + pRand() * 44;
        const g = ctx.createRadialGradient(px, py, 3, px, py, pr);
        g.addColorStop(0, 'rgb(10,10,10)');
        g.addColorStop(0.68, 'rgb(26,26,26)');
        g.addColorStop(1, 'rgba(165,165,165,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    [32, 32],
    true,
  );

  // Matching cobblestone bump map (256px)
  const cobbleBump = makeTex(
    256,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(405);
      ctx.fillStyle = '#242424';
      ctx.fillRect(0, 0, s, s);
      const rows = 10;
      const cols = 8;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        const off = r % 2 === 1 ? cw * 0.5 : 0;
        for (let c = -1; c <= cols; c++) {
          const v = 180 + Math.floor(rand() * 68);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(c * cw + off + 2.2, r * rh + 2.2, cw - 4.4, rh - 4.4);
        }
      }
    },
    [32, 32],
    true,
  );

  const brickBump = makeTex(
    256,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(406);
      ctx.fillStyle = '#2c2c2c';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 16) {
        const off = (y / 16) % 2 === 0 ? 0 : 16;
        for (let x = -16 + off; x < s; x += 32) {
          const v = 170 + Math.floor(rand() * 75);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x + 1.5, y + 1.5, 29, 13);
        }
      }
    },
    [1, 1],
    true,
  );

  const brickRoughness = makeTex(
    256,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(409);
      ctx.fillStyle = '#ececec';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 16) {
        const off = (y / 16) % 2 === 0 ? 0 : 16;
        for (let x = -16 + off; x < s; x += 32) {
          const v = 162 + Math.floor(rand() * 65);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x + 1.5, y + 1.5, 29, 13);
        }
      }
    },
    [1, 1],
    true,
  );

  const woodPlanks = makeTex(
    128,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(407);
      ctx.fillStyle = '#5a3f2d';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 16) {
        const shade = 78 + Math.floor(rand() * 28);
        ctx.fillStyle = `rgb(${shade + 20},${shade},${shade - 18})`;
        ctx.fillRect(0, y + 1, s, 14);
        ctx.fillStyle = 'rgba(20,12,8,0.5)';
        ctx.fillRect(0, y, s, 1.5);
        for (let g = 0; g < 18; g++) {
          ctx.fillStyle = 'rgba(28,18,12,0.14)';
          ctx.fillRect(rand() * s, y + 2 + rand() * 11, 10 + rand() * 26, 1.2);
        }
      }
    },
    [2, 2],
  );

  const woodBump = makeTex(
    128,
    maxAnisotropy,
    (ctx, s) => {
      ctx.fillStyle = '#d8d8d8';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 16) {
        ctx.fillStyle = '#181818';
        ctx.fillRect(0, y, s, 2);
      }
    },
    [2, 2],
    true,
  );

  const metalBump = makeTex(
    128,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(408);
      ctx.fillStyle = '#888888';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 200; i++) {
        const v = 45 + Math.floor(rand() * 165);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 8, 2 + rand() * 5);
      }
    },
    [1, 1],
    true,
  );

  const rustMetal = makeTex(128, maxAnisotropy, (ctx, s) => {
    const rand = seededRand(419);
    ctx.fillStyle = '#3f3d40';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle =
        rand() > 0.45 ? 'rgba(130,62,32,0.42)' : 'rgba(72,40,28,0.48)';
      ctx.fillRect(rand() * s, rand() * s, 8 + rand() * 20, 6 + rand() * 18);
    }
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = 'rgba(205,205,215,0.08)';
      ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 14, 1.5);
    }
  });

  const streetSign = makeTex(128, maxAnisotropy, (ctx, s) => {
    ctx.fillStyle = '#18101c';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#ff6b4a';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, s - 12, s - 12);
    ctx.fillStyle = '#ffe1b0';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAFE', s * 0.5, s * 0.36);
    ctx.fillStyle = '#ff6b4a';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('OPEN', s * 0.5, s * 0.68);
  });

  // Antique illuminated European Clocktower dial
  const clockFace = makeTex(128, maxAnisotropy, (ctx, s) => {
    const cx = s * 0.5;
    const cy = s * 0.5;
    ctx.fillStyle = '#2d2420';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#ffebc2';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3c2c22';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Hour ticks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = '#231814';
      ctx.lineWidth = i % 3 === 0 ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * s * 0.3, cy + Math.sin(a) * s * 0.3);
      ctx.lineTo(cx + Math.cos(a) * s * 0.39, cy + Math.sin(a) * s * 0.39);
      ctx.stroke();
    }
    // Clock hands frozen at 6:42 dusk
    ctx.strokeStyle = '#1b1210';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 10, cy + 28);
    ctx.stroke();
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 34, cy - 14);
    ctx.stroke();
    ctx.fillStyle = '#1b1210';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });

  const sidewalk = makeTex(
    128,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(515);
      ctx.fillStyle = '#928279';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 200; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(255,235,215,0.1)' : 'rgba(32,24,28,0.14)';
        ctx.fillRect(rand() * s, rand() * s, 4 + rand() * 8, 4 + rand() * 8);
      }
      ctx.strokeStyle = 'rgba(42,32,36,0.48)';
      ctx.lineWidth = 2;
      for (let p = 0; p < s; p += 32) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, s);
        ctx.moveTo(0, p);
        ctx.lineTo(s, p);
        ctx.stroke();
      }
    },
    [4, 4],
  );

  const facadeTerracotta = makeTex(256, maxAnisotropy, (ctx, s) => {
    drawWarTornFacade(
      ctx,
      s,
      1001,
      '#9d7561',
      '#c1a390',
      '#7a4337',
      ['#ffcf7c', '#ffaa55', '#ffe7b3', '#9fd9f5'],
      5,
      4,
    );
  });

  const facadeBrutalist = makeTex(256, maxAnisotropy, (ctx, s) => {
    drawWarTornFacade(
      ctx,
      s,
      2002,
      '#7e777b',
      '#a19a9d',
      '#5b4d49',
      ['#ffda90', '#ffecc2', '#8fd3f4', '#ffb866'],
      6,
      4,
    );
  });

  const facadeBrick = makeTex(256, maxAnisotropy, (ctx, s) => {
    drawWarTornFacade(
      ctx,
      s,
      3003,
      '#8f584a',
      '#b8947d',
      '#61332c',
      ['#ffc86b', '#ffe0a3', '#ff9944', '#b4e4f7'],
      5,
      4,
    );
  });

  const roofTile = makeTex(
    128,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(919);
      ctx.fillStyle = '#473636';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 12) {
        const off = (y / 12) % 2 === 0 ? 0 : 8;
        for (let x = -8 + off; x < s; x += 16) {
          const shade = 52 + Math.floor(rand() * 28);
          ctx.fillStyle = `rgb(${shade + 22},${shade},${shade - 2})`;
          ctx.fillRect(x, y, 15, 11);
          ctx.fillStyle = 'rgba(18,12,14,0.38)';
          ctx.fillRect(x, y + 10, 15, 2);
        }
      }
    },
    [3, 2],
  );

  const sandbag = makeTex(
    64,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(312);
      ctx.fillStyle = '#998462';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(235,215,175,0.16)' : 'rgba(56,42,28,0.18)';
        ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 4, 2);
      }
      ctx.strokeStyle = 'rgba(48,36,24,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, s - 4, s - 4);
    },
    [1, 1],
  );

  const rooftop = makeTex(
    128,
    maxAnisotropy,
    (ctx, s) => {
      const rand = seededRand(616);
      ctx.fillStyle = '#777078';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(218,205,212,0.12)' : 'rgba(38,32,40,0.16)';
        ctx.fillRect(rand() * s, rand() * s, 3 + rand() * 8, 3 + rand() * 8);
      }
      ctx.strokeStyle = 'rgba(42,36,44,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, s - 8, s - 8);
      ctx.strokeStyle = 'rgba(45,38,46,0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, 0);
      ctx.lineTo(s * 0.5, s);
      ctx.moveTo(0, s * 0.5);
      ctx.lineTo(s, s * 0.5);
      ctx.stroke();
    },
    [2, 2],
  );

  const crosswalk = makeTex(128, maxAnisotropy, (ctx, s) => {
    ctx.fillStyle = '#4e4953';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#efe3cf';
    for (let x = 8; x < s; x += 20) {
      ctx.fillRect(x, 12, 11, s - 24);
    }
  });

  const roadStripe = makeTex(
    64,
    maxAnisotropy,
    (ctx, s) => {
      ctx.fillStyle = '#4e4953';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#ebb03f';
      ctx.fillRect(s * 0.5 - 4, 8, 8, s * 0.55);
    },
    [1, 28],
  );

  const carRed = makeTex(64, maxAnisotropy, (ctx, s) => {
    ctx.fillStyle = '#a83c32';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(255,210,175,0.16)';
    ctx.fillRect(0, 0, s, 14);
    ctx.fillStyle = 'rgba(42,22,18,0.28)';
    ctx.fillRect(0, s - 14, s, 14);
  });

  const taxiYellow = makeTex(64, maxAnisotropy, (ctx, s) => {
    ctx.fillStyle = '#e0a534';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 8) {
      ctx.fillStyle = (x / 8) % 2 === 0 ? '#1f181a' : '#f5ebd6';
      ctx.fillRect(x, s * 0.52, 8, 6);
    }
  });

  const truckOlive = makeTex(64, maxAnisotropy, (ctx, s) => {
    ctx.fillStyle = '#68704a';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#4e5538';
    ctx.fillRect(0, s - 16, s, 16);
    ctx.fillStyle = 'rgba(240,225,180,0.22)';
    ctx.fillRect(8, 12, s - 16, 4);
  });

  const zombieSkin = makeTex(128, maxAnisotropy, (ctx, s) => {
    const rand = seededRand(777);
    ctx.fillStyle = '#8b9c78';
    ctx.fillRect(0, 0, s, s);
    // Mottled necrotic veins & bruising
    for (let i = 0; i < 110; i++) {
      const roll = rand();
      ctx.fillStyle =
        roll > 0.62
          ? 'rgba(54,68,46,0.34)'
          : roll > 0.25
            ? 'rgba(132,48,42,0.28)'
            : 'rgba(182,192,162,0.16)';
      ctx.fillRect(rand() * s, rand() * s, 4 + rand() * 14, 3 + rand() * 12);
    }
    ctx.strokeStyle = 'rgba(58,28,32,0.35)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 18; i++) {
      const x = rand() * s;
      const y = rand() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 22, y + (rand() - 0.5) * 22);
      ctx.stroke();
    }
  });

  // Bloodstained torn cotton shirt texture for zombies
  const zombieClothes = makeTex(128, maxAnisotropy, (ctx, s) => {
    const rand = seededRand(888);
    ctx.fillStyle = '#8c837a';
    ctx.fillRect(0, 0, s, s);
    // Subtle woven fabric threads
    ctx.fillStyle = 'rgba(30,24,22,0.09)';
    for (let y = 0; y < s; y += 3) ctx.fillRect(0, y, s, 1);
    for (let x = 0; x < s; x += 4) ctx.fillRect(x, 0, 1, s);
    // Dirt, grease, and torn dark slashes
    for (let i = 0; i < 75; i++) {
      ctx.fillStyle =
        rand() > 0.45 ? 'rgba(36,28,24,0.36)' : 'rgba(68,58,48,0.28)';
      ctx.fillRect(rand() * s, rand() * s, 5 + rand() * 18, 4 + rand() * 14);
    }
    // Dried crimson bloodstains & chest splatters
    for (let i = 0; i < 22; i++) {
      const bx = rand() * s;
      const by = rand() * s;
      const br = 6 + rand() * 18;
      const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
      g.addColorStop(0, 'rgba(104,14,14,0.82)');
      g.addColorStop(0.65, 'rgba(72,12,12,0.52)');
      g.addColorStop(1, 'rgba(60,10,10,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    // Jagged cloth tear seams
    ctx.strokeStyle = 'rgba(22,12,12,0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const tx = 10 + rand() * (s - 20);
      const ty = 10 + rand() * (s - 20);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + 12 + rand() * 16, ty + (rand() - 0.5) * 14);
      ctx.stroke();
    }
  });

  // Woven indigo denim jeans texture with seams & distressing
  const denimJeans = makeTex(128, maxAnisotropy, (ctx, s) => {
    const rand = seededRand(991);
    ctx.fillStyle = '#334663';
    ctx.fillRect(0, 0, s, s);
    // Diagonal twill weave
    ctx.strokeStyle = 'rgba(120,152,196,0.16)';
    ctx.lineWidth = 1;
    for (let i = -s; i < s * 2; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + s, s);
      ctx.stroke();
    }
    // Faded knee wear & grime
    for (let i = 0; i < 55; i++) {
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(96,128,168,0.12)' : 'rgba(20,24,36,0.18)';
      ctx.fillRect(rand() * s, rand() * s, 6 + rand() * 16, 4 + rand() * 12);
    }
    // Gold double-stitching side seams
    ctx.strokeStyle = 'rgba(196,154,84,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(8, s);
    ctx.moveTo(s - 8, 0);
    ctx.lineTo(s - 8, s);
    ctx.stroke();
  });

  // Detailed civilian jacket fabric with subtle weave, panels & zipper seam
  const civilianJacket = makeTex(128, maxAnisotropy, (ctx, s) => {
    const rand = seededRand(995);
    ctx.fillStyle = '#d4d8de';
    ctx.fillRect(0, 0, s, s);
    // Ripstop fabric cross-hatch
    ctx.fillStyle = 'rgba(40,48,58,0.08)';
    for (let y = 0; y < s; y += 6) ctx.fillRect(0, y, s, 1);
    for (let x = 0; x < s; x += 6) ctx.fillRect(x, 0, 1, s);
    // Soft creases & shading folds
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(32,36,44,0.12)';
      ctx.fillRect(rand() * s, rand() * s, 6 + rand() * 18, 3 + rand() * 10);
    }
    // Center seam zipper & stitched pocket lines
    ctx.strokeStyle = 'rgba(34,36,42,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(s * 0.5, 0);
    ctx.lineTo(s * 0.5, s);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(54,58,66,0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(18, s * 0.58, 30, 22);
    ctx.strokeRect(s - 48, s * 0.58, 30, 22);
  });

  return {
    asphalt,
    asphaltRoughness,
    cobbleBump,
    brickBump,
    brickRoughness,
    woodPlanks,
    woodBump,
    metalBump,
    rustMetal,
    streetSign,
    clockFace,
    sidewalk,
    facadeTerracotta,
    facadeBrutalist,
    facadeBrick,
    roofTile,
    sandbag,
    rooftop,
    crosswalk,
    roadStripe,
    carRed,
    taxiYellow,
    truckOlive,
    zombieSkin,
    zombieClothes,
    denimJeans,
    civilianJacket,
    dispose: () => {
      asphalt.dispose();
      asphaltRoughness.dispose();
      cobbleBump.dispose();
      brickBump.dispose();
      brickRoughness.dispose();
      woodPlanks.dispose();
      woodBump.dispose();
      metalBump.dispose();
      rustMetal.dispose();
      streetSign.dispose();
      clockFace.dispose();
      sidewalk.dispose();
      facadeTerracotta.dispose();
      facadeBrutalist.dispose();
      facadeBrick.dispose();
      roofTile.dispose();
      sandbag.dispose();
      rooftop.dispose();
      crosswalk.dispose();
      roadStripe.dispose();
      carRed.dispose();
      taxiYellow.dispose();
      truckOlive.dispose();
      zombieSkin.dispose();
      zombieClothes.dispose();
      denimJeans.dispose();
      civilianJacket.dispose();
    },
  };
}
