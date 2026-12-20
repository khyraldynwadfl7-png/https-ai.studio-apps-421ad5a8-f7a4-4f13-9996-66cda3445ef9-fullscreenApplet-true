import * as THREE from 'three';

export interface ViewmodelTextures {
  woodGrain: THREE.CanvasTexture;
  gunmetal: THREE.CanvasTexture;
  oliveFabric: THREE.CanvasTexture;
  leatherGlove: THREE.CanvasTexture;
  steelBright: THREE.CanvasTexture;
  scopeLens: THREE.CanvasTexture;
  dispose: () => void;
}

/** Deterministic PRNG so procedural PS2 textures look identical every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizePs2Texture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  // Authentic slightly pixelated PS2 texel filter
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapNearestFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function makeWoodGrainTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(1903);

  // Rich walnut base (Springfield M1903 / Kar98k oiled stock)
  ctx.fillStyle = '#6c3a1d';
  ctx.fillRect(0, 0, size, size);

  // Layered flowing wood-grain ribbons
  for (let y = 0; y < size; y++) {
    const wave =
      Math.sin(y * 0.24) * 14 +
      Math.sin(y * 0.08 + 1.3) * 18 +
      (rnd() - 0.5) * 8;
    const tone = Math.sin((y + wave) * 0.35);
    const r = Math.round(Math.max(46, Math.min(148, 108 + tone * 26 + (rnd() - 0.5) * 10)));
    const g = Math.round(Math.max(24, Math.min(92, 58 + tone * 16 + (rnd() - 0.5) * 7)));
    const b = Math.round(Math.max(12, Math.min(54, 30 + tone * 9 + (rnd() - 0.5) * 5)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, size, 1);
  }

  // Subtle dark horizontal pores & oil streaks
  for (let i = 0; i < 120; i++) {
    const x = Math.floor(rnd() * size);
    const y = Math.floor(rnd() * size);
    const w = 8 + Math.floor(rnd() * 24);
    ctx.fillStyle =
      rnd() > 0.35 ? 'rgba(34, 15, 6, 0.28)' : 'rgba(176, 112, 62, 0.16)';
    ctx.fillRect(x, y, w, 1);
  }

  // Occasional small wood knot
  const kx = 44;
  const ky = 68;
  for (let r = 10; r >= 2; r -= 2) {
    ctx.strokeStyle = `rgba(42, 18, 8, ${0.14 + (10 - r) * 0.04})`;
    ctx.beginPath();
    ctx.ellipse(kx, ky, r * 2.1, r * 0.65, 0.08, 0, Math.PI * 2);
    ctx.stroke();
  }

  return finalizePs2Texture(c, 2, 1);
}

function makeGunmetalTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(98);

  // Blued-parkerized dark steel base (CoD2 PS2 style)
  ctx.fillStyle = '#3b424d';
  ctx.fillRect(0, 0, size, size);

  // Horizontal brushed machining lines
  for (let y = 0; y < size; y++) {
    const v = 54 + Math.floor((rnd() - 0.5) * 18);
    ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
    ctx.fillRect(0, y, size, 1);
  }

  // Subtle patina mottling & worn steel edge speckles
  for (let i = 0; i < 160; i++) {
    const x = Math.floor(rnd() * size);
    const y = Math.floor(rnd() * size);
    const w = 3 + Math.floor(rnd() * 14);
    const h = 1 + Math.floor(rnd() * 2);
    ctx.fillStyle =
      rnd() > 0.42 ? 'rgba(20, 24, 30, 0.30)' : 'rgba(138, 152, 170, 0.18)';
    ctx.fillRect(x, y, w, h);
  }

  return finalizePs2Texture(c, 1, 1);
}

function makeBrightSteelTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(420);

  ctx.fillStyle = '#9aa3b0';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const v = 148 + Math.floor((rnd() - 0.5) * 28);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
    ctx.fillRect(0, y, size, 1);
  }

  for (let i = 0; i < 50; i++) {
    ctx.fillStyle =
      rnd() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(40,48,58,0.16)';
    ctx.fillRect(
      Math.floor(rnd() * size),
      Math.floor(rnd() * size),
      4 + Math.floor(rnd() * 10),
      1,
    );
  }

  return finalizePs2Texture(c, 1, 1);
}

function makeOliveFabricTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(1944);

  // Classic WWII olive-drab wool/canvas uniform sleeve
  ctx.fillStyle = '#555d3f';
  ctx.fillRect(0, 0, size, size);

  // Crisscross herringbone/twill weave
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const diag = ((x + y) >> 1) & 1;
      const jitter = Math.floor((rnd() - 0.5) * 14);
      const base = diag ? 8 : -7;
      const r = 85 + base + jitter;
      const g = 93 + base + jitter;
      const b = 62 + Math.floor(base * 0.7) + Math.floor(jitter * 0.7);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Subtle folded sleeve crease shadows
  for (let i = 0; i < 6; i++) {
    const sy = 14 + i * 20;
    const grad = ctx.createLinearGradient(0, sy - 6, 0, sy + 6);
    grad.addColorStop(0, 'rgba(24, 28, 16, 0)');
    grad.addColorStop(0.5, 'rgba(24, 28, 16, 0.24)');
    grad.addColorStop(1, 'rgba(24, 28, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, sy - 6, size, 12);
  }

  return finalizePs2Texture(c, 2, 2);
}

function makeLeatherGloveTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(77);

  ctx.fillStyle = '#2d2520';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = Math.floor((rnd() - 0.5) * 16);
      ctx.fillStyle = `rgb(${46 + n},${38 + Math.floor(n * 0.85)},${33 + Math.floor(n * 0.75)})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Subtle stitched seam line
  ctx.fillStyle = 'rgba(130, 108, 86, 0.42)';
  for (let x = 4; x < size; x += 6) {
    ctx.fillRect(x, 10, 3, 1);
    ctx.fillRect(x, size - 11, 3, 1);
  }

  return finalizePs2Texture(c, 1, 1);
}

function makeScopeLensTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Multi-coated optical blue-amber reflection matching sunset sky
  const grad = ctx.createRadialGradient(22, 20, 4, 32, 32, 34);
  grad.addColorStop(0, '#c8f1ff');
  grad.addColorStop(0.28, '#4a98bf');
  grad.addColorStop(0.65, '#193b52');
  grad.addColorStop(1, '#09141d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Diagonal warm sunset specular glint bar
  ctx.save();
  ctx.translate(32, 32);
  ctx.rotate(-0.55);
  ctx.fillStyle = 'rgba(255, 224, 178, 0.42)';
  ctx.fillRect(-30, -10, 60, 5);
  ctx.fillStyle = 'rgba(180, 238, 255, 0.25)';
  ctx.fillRect(-30, 6, 60, 3);
  ctx.restore();

  // Crosshair reflection hint inside ocular lens
  ctx.strokeStyle = 'rgba(10, 18, 24, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(32, 6);
  ctx.lineTo(32, 58);
  ctx.moveTo(6, 32);
  ctx.lineTo(58, 32);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createViewmodelTextures(): ViewmodelTextures {
  const woodGrain = makeWoodGrainTexture();
  const gunmetal = makeGunmetalTexture();
  const oliveFabric = makeOliveFabricTexture();
  const leatherGlove = makeLeatherGloveTexture();
  const steelBright = makeBrightSteelTexture();
  const scopeLens = makeScopeLensTexture();

  return {
    woodGrain,
    gunmetal,
    oliveFabric,
    leatherGlove,
    steelBright,
    scopeLens,
    dispose: () => {
      woodGrain.dispose();
      gunmetal.dispose();
      oliveFabric.dispose();
      leatherGlove.dispose();
      steelBright.dispose();
      scopeLens.dispose();
    },
  };
}

export interface CharacterTextures {
  woodlandCamo: THREE.CanvasTexture;
  vestGear: THREE.CanvasTexture;
  bootLeather: THREE.CanvasTexture;
  faceShaded: THREE.CanvasTexture;
  dispose: () => void;
}

function makeWoodlandCamoTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(2005);

  // Classic SOCOM / Sniper Elite PS2 olive-drab base (tuned for sunset backlight)
  ctx.fillStyle = '#737f57';
  ctx.fillRect(0, 0, size, size);

  // Organic multi-tone woodland camo blotches
  const colors = ['#55603e', '#8e7c58', '#414632', '#849061', '#a08d66'];
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = colors[i % colors.length];
    const cx = rnd() * size;
    const cy = rnd() * size;
    const rx = 10 + rnd() * 20;
    const ry = 7 + rnd() * 14;
    const rot = rnd() * Math.PI;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Tile wrap across edges for seamless wrapping
    if (cx + rx > size) {
      ctx.save();
      ctx.translate(cx - size, cy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (cy + ry > size) {
      ctx.save();
      ctx.translate(cx, cy - size);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Subtle fabric twill grain
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const shade = ((x + y) >> 1) & 1 ? 'rgba(255,245,220,0.06)' : 'rgba(0,0,0,0.08)';
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  return finalizePs2Texture(c, 1, 1);
}

function makeVestGearTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(314);

  ctx.fillStyle = '#655f4a';
  ctx.fillRect(0, 0, size, size);

  // MOLLE horizontal webbing bands
  for (let y = 6; y < size; y += 14) {
    ctx.fillStyle = '#7c745c';
    ctx.fillRect(0, y, size, 6);
    ctx.fillStyle = 'rgba(22,19,14,0.42)';
    ctx.fillRect(0, y + 6, size, 1);
    // Vertical bar-tack stitching
    ctx.fillStyle = 'rgba(228,214,178,0.44)';
    for (let x = 8; x < size; x += 12) {
      ctx.fillRect(x, y + 1, 2, 4);
    }
  }

  for (let i = 0; i < 90; i++) {
    ctx.fillStyle =
      rnd() > 0.5 ? 'rgba(255,240,200,0.06)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 2, 2);
  }

  return finalizePs2Texture(c, 1, 1);
}

function makeBootLeatherTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(808);

  ctx.fillStyle = '#3b332d';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = Math.floor((rnd() - 0.5) * 16);
      ctx.fillStyle = `rgb(${59 + n},${51 + n},${45 + n})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Dust scuff near lower boot edge
  ctx.fillStyle = 'rgba(176, 130, 92, 0.28)';
  ctx.fillRect(0, size - 14, size, 14);

  return finalizePs2Texture(c, 1, 1);
}

function makeFaceShadedTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Warm weathered skin tone base
  ctx.fillStyle = '#d3926b';
  ctx.fillRect(0, 0, size, size);

  // Subtle brow shadow gradient
  const browGrad = ctx.createLinearGradient(0, 0, 0, 26);
  browGrad.addColorStop(0, 'rgba(62, 34, 22, 0.45)');
  browGrad.addColorStop(1, 'rgba(62, 34, 22, 0)');
  ctx.fillStyle = browGrad;
  ctx.fillRect(0, 0, size, 26);

  // Cheek/jaw ambient shading
  const jawGrad = ctx.createLinearGradient(0, 38, 0, size);
  jawGrad.addColorStop(0, 'rgba(68, 38, 26, 0)');
  jawGrad.addColorStop(1, 'rgba(54, 30, 22, 0.35)');
  ctx.fillStyle = jawGrad;
  ctx.fillRect(0, 38, size, size - 38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createCharacterTextures(): CharacterTextures {
  const woodlandCamo = makeWoodlandCamoTexture();
  const vestGear = makeVestGearTexture();
  const bootLeather = makeBootLeatherTexture();
  const faceShaded = makeFaceShadedTexture();
  return {
    woodlandCamo,
    vestGear,
    bootLeather,
    faceShaded,
    dispose: () => {
      woodlandCamo.dispose();
      vestGear.dispose();
      bootLeather.dispose();
      faceShaded.dispose();
    },
  };
}

