import * as THREE from 'three';

function hash2(ix: number, iy: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Smooth periodic value noise in [0, 1] so generated textures tile seamlessly with zero seams. */
function periodicNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);

  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function periodicFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += periodicNoise(u * p, v * p, p, seed + o * 13.7) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function createCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isLinear = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isLinear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createNoiseCanvasPair(
  size: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  basePeriod: number,
  octaves: number,
  seed: number,
  colorFn: (n: number, n2: number, u: number, v: number) => [number, number, number],
  roughFn: (n: number, n2: number) => number,
  bumpFn?: (n: number, n2: number, u: number, v: number) => number
): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const cAlb = document.createElement('canvas');
  cAlb.width = size;
  cAlb.height = size;
  const ctxAlb = cAlb.getContext('2d')!;
  const imgAlb = ctxAlb.createImageData(size, size);

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const ctxBump = cBump.getContext('2d')!;
  const imgBump = ctxBump.createImageData(size, size);

  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const ctxRough = cRough.getContext('2d')!;
  const imgRough = ctxRough.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = periodicFbm(u, v, basePeriod, octaves, seed);
      const n2 = periodicFbm(u, v, basePeriod * 2, 2, seed + 51.3);
      const idx = (y * size + x) * 4;

      const [r, g, b] = colorFn(n, n2, u, v);
      imgAlb.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      imgAlb.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      imgAlb.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      imgAlb.data[idx + 3] = 255;

      const bv = bumpFn ? bumpFn(n, n2, u, v) : n;
      const bByte = Math.max(0, Math.min(255, Math.round(bv * 255)));
      imgBump.data[idx] = bByte;
      imgBump.data[idx + 1] = bByte;
      imgBump.data[idx + 2] = bByte;
      imgBump.data[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(roughFn(n, n2) * 255)));
      imgRough.data[idx] = rv;
      imgRough.data[idx + 1] = rv;
      imgRough.data[idx + 2] = rv;
      imgRough.data[idx + 3] = 255;
    }
  }

  ctxAlb.putImageData(imgAlb, 0, 0);
  ctxBump.putImageData(imgBump, 0, 0);
  ctxRough.putImageData(imgRough, 0, 0);

  const setup = (canvas: HTMLCanvasElement, isLinear: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isLinear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAnisotropy;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: setup(cAlb, false),
    bumpMap: setup(cBump, true),
    roughnessMap: setup(cRough, true),
  };
}

export interface ProceduralTextureSet {
  terrain: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  terrainRough: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteRough: THREE.CanvasTexture;
  containerRib: THREE.CanvasTexture;
  containerBump: THREE.CanvasTexture;
  crateWood: THREE.CanvasTexture;
  crateBump: THREE.CanvasTexture;
  rock: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  roofBump: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  grassBlade: THREE.CanvasTexture;
  cloudMap: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a cohesive set of seamless PBR textures (albedo + linear bump + roughness)
 * with strictly bounded resolution (256px for low-memory Android, 512px max for high/ultra).
 */
export function createProceduralTextures(
  maxAnisotropy: number,
  textureSize: 256 | 512 = 256
): ProceduralTextureSet {
  const s = Math.min(256, textureSize); // Crisp fast startup + tiny VRAM footprint
  const hiS = textureSize;

  // 1. Multi-layered natural terrain micro-detail (grass fibers, soil, pebbles)
  const terrainSet = createNoiseCanvasPair(
    s,
    56,
    56,
    maxAnisotropy,
    6,
    4,
    11.3,
    (n, n2) => {
      const m = n * 0.72 + n2 * 0.28;
      return [142 + m * 68, 152 + m * 64, 122 + m * 48];
    },
    (n, n2) => 0.86 + (1 - n) * 0.1 + n2 * 0.04,
    (n, n2) => Math.min(1, Math.max(0, n * 0.65 + n2 * 0.35))
  );

  // 2. Architectural weathered concrete panels with expansion seams & drip staining
  const concreteSet = createNoiseCanvasPair(
    s,
    2,
    2,
    maxAnisotropy,
    5,
    4,
    23.7,
    (n, n2, u, v) => {
      const seamX = u < 0.015 || u > 0.985;
      const seamY = v < 0.015 || v > 0.985 || Math.abs(v - 0.5) < 0.012;
      const drip = Math.pow(periodicFbm(u * 3.0, v * 0.5, 4, 2, 7.1), 2.4) * (1 - v) * 28;
      let lum = 158 + (n - 0.5) * 44 + (n2 - 0.5) * 22 - drip;
      if (seamX || seamY) lum *= 0.62;
      return [lum + 2, lum + 1, lum - 2];
    },
    (n, n2) => 0.78 + n * 0.16 + n2 * 0.06,
    (n, n2, u, v) => {
      const seam = u < 0.015 || u > 0.985 || v < 0.015 || v > 0.985 || Math.abs(v - 0.5) < 0.012;
      return seam ? 0.15 : 0.45 + n * 0.35 + n2 * 0.2;
    }
  );

  // 3. Corrugated steel shipping container ribs with edge wear & grime gradient
  const containerRib = createCanvasTexture(
    hiS,
    (ctx, size) => {
      const ribs = 16;
      const step = size / ribs;
      for (let i = 0; i < ribs; i++) {
        const x = i * step;
        const grad = ctx.createLinearGradient(x, 0, x + step, 0);
        grad.addColorStop(0, '#969da4');
        grad.addColorStop(0.28, '#eef2f5');
        grad.addColorStop(0.58, '#c5ccd4');
        grad.addColorStop(0.84, '#8d949b');
        grad.addColorStop(1, '#798087');
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, step, size);
      }
      // Top & bottom weather grime & scuffing
      const wearBot = ctx.createLinearGradient(0, size * 0.68, 0, size);
      wearBot.addColorStop(0, 'rgba(38,28,20,0)');
      wearBot.addColorStop(1, 'rgba(38,28,20,0.34)');
      ctx.fillStyle = wearBot;
      ctx.fillRect(0, size * 0.68, size, size * 0.32);

      const wearTop = ctx.createLinearGradient(0, 0, 0, size * 0.16);
      wearTop.addColorStop(0, 'rgba(20,24,28,0.22)');
      wearTop.addColorStop(1, 'rgba(20,24,28,0)');
      ctx.fillStyle = wearTop;
      ctx.fillRect(0, 0, size, size * 0.16);

      // Subtle rust specks & scratches
      for (let i = 0; i < 160; i++) {
        const rx = hash2(i, 3, 9.2) * size;
        const ry = (0.6 + hash2(i, 7, 4.1) * 0.4) * size;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(130,68,36,0.25)' : 'rgba(240,244,248,0.16)';
        ctx.fillRect(rx, ry, 2 + (i % 5), 2);
      }
    },
    1,
    1,
    maxAnisotropy
  );

  const containerBump = createCanvasTexture(
    hiS,
    (ctx, size) => {
      const ribs = 16;
      const step = size / ribs;
      for (let i = 0; i < ribs; i++) {
        const x = i * step;
        const grad = ctx.createLinearGradient(x, 0, x + step, 0);
        grad.addColorStop(0, '#3a3a3a');
        grad.addColorStop(0.25, '#f0f0f0');
        grad.addColorStop(0.6, '#d8d8d8');
        grad.addColorStop(0.85, '#3a3a3a');
        grad.addColorStop(1, '#262626');
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, step, size);
      }
    },
    1,
    1,
    maxAnisotropy,
    true
  );

  // 4. Wood crate planks with diagonal braces & grain
  const crateWood = createCanvasTexture(
    s,
    (ctx, size) => {
      ctx.fillStyle = '#9c784c';
      ctx.fillRect(0, 0, size, size);
      const planks = 6;
      const ph = size / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#a88456' : '#926f45';
        ctx.fillRect(0, i * ph, size, ph - 2);
        // Subtle horizontal wood grain fibers
        for (let g = 0; g < 6; g++) {
          ctx.fillStyle = g % 2 === 0 ? 'rgba(65,42,20,0.14)' : 'rgba(220,185,130,0.1)';
          ctx.fillRect(0, i * ph + (g * ph) / 6, size, 1.5);
        }
        ctx.fillStyle = '#4e371f';
        ctx.fillRect(0, (i + 1) * ph - 2, size, 2);
      }
      ctx.strokeStyle = '#6f502d';
      ctx.lineWidth = Math.round(size * 0.075);
      ctx.strokeRect(size * 0.038, size * 0.038, size * 0.924, size * 0.924);
      ctx.beginPath();
      ctx.moveTo(size * 0.06, size * 0.94);
      ctx.lineTo(size * 0.94, size * 0.06);
      ctx.lineWidth = Math.round(size * 0.055);
      ctx.strokeStyle = '#7e5d36';
      ctx.stroke();
    },
    1,
    1,
    maxAnisotropy
  );

  const crateBump = createCanvasTexture(
    s,
    (ctx, size) => {
      ctx.fillStyle = '#787878';
      ctx.fillRect(0, 0, size, size);
      const planks = 6;
      const ph = size / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = '#a0a0a0';
        ctx.fillRect(0, i * ph, size, ph - 3);
        ctx.fillStyle = '#1f1f1f';
        ctx.fillRect(0, (i + 1) * ph - 3, size, 3);
      }
      ctx.strokeStyle = '#efefef';
      ctx.lineWidth = Math.round(size * 0.075);
      ctx.strokeRect(size * 0.038, size * 0.038, size * 0.924, size * 0.924);
    },
    1,
    1,
    maxAnisotropy,
    true
  );

  // 5. Layered granite cliff rock with strata bands
  const rockSet = createNoiseCanvasPair(
    s,
    2,
    2,
    maxAnisotropy,
    5,
    4,
    37.9,
    (n, n2, _u, v) => {
      const strata = Math.sin(v * Math.PI * 10 + n * 4.2) * 0.5 + 0.5;
      const lum = 92 + n * 58 + strata * 26 + (n2 - 0.5) * 28;
      return [lum + 4, lum + 1, lum - 6];
    },
    (n) => 0.8 + (1 - n) * 0.16,
    (n, n2, _u, v) => {
      const strata = Math.sin(v * Math.PI * 10 + n * 4.2) * 0.5 + 0.5;
      return Math.min(1, n * 0.5 + strata * 0.3 + n2 * 0.2);
    }
  );

  // 6. Weathered highway asphalt with aggregate grain & crisp dashed center lane
  const asphaltSet = createNoiseCanvasPair(
    s,
    1,
    4,
    maxAnisotropy,
    8,
    3,
    49.5,
    (n, n2, u, v) => {
      const tireWear =
        Math.exp(-Math.pow((u - 0.3) * 10, 2)) + Math.exp(-Math.pow((u - 0.7) * 10, 2));
      let r = 54 + n * 24 + n2 * 14 - tireWear * 10;
      let g = 58 + n * 24 + n2 * 14 - tireWear * 10;
      let b = 64 + n * 25 + n2 * 14 - tireWear * 9;
      // Edge shoulder white lines
      if ((u > 0.04 && u < 0.068) || (u > 0.932 && u < 0.96)) {
        r = 186; g = 188; b = 184;
      }
      // Dashed yellow center stripe
      const dash = (v > 0.08 && v < 0.38) || (v > 0.58 && v < 0.88);
      if (dash && u > 0.482 && u < 0.518) {
        r = 216; g = 180; b = 78;
      }
      return [r, g, b];
    },
    (n) => 0.72 + n * 0.22,
    (n, n2) => n * 0.6 + n2 * 0.4
  );

  // 7. Architectural wood planks & recessed door panels
  const woodSet = createNoiseCanvasPair(
    s,
    1,
    1,
    maxAnisotropy,
    6,
    3,
    61.2,
    (n, n2, u, v) => {
      const grain = Math.sin(u * Math.PI * 36 + n * 6.0) * 0.5 + 0.5;
      const seam = ((u * 6) % 1) < 0.04;
      const panelEdge =
        (u > 0.14 && u < 0.86 && v > 0.12 && v < 0.88) &&
        (u < 0.18 || u > 0.82 || v < 0.16 || v > 0.84);
      let shade = 0.8 + grain * 0.22 + (n2 - 0.5) * 0.12;
      if (seam || panelEdge) shade *= 0.52;
      return [122 * shade, 88 * shade, 58 * shade];
    },
    (n) => 0.68 + n * 0.22,
    (n, _n2, u, v) => {
      const seam = ((u * 6) % 1) < 0.04;
      const panelEdge =
        (u > 0.14 && u < 0.86 && v > 0.12 && v < 0.88) &&
        (u < 0.18 || u > 0.82 || v < 0.16 || v > 0.84);
      return seam || panelEdge ? 0.12 : 0.55 + n * 0.4;
    }
  );

  // 8. Overlapping slate roof tiles
  const roofSet = createNoiseCanvasPair(
    s,
    3,
    3,
    maxAnisotropy,
    5,
    3,
    73.8,
    (n, _n2, u, v) => {
      const rows = 8;
      const cols = 6;
      const r = Math.floor(v * rows);
      const rf = (v * rows) - r;
      const cu = (u * cols + (r % 2) * 0.5) % 1;
      const tileVar = hash2(Math.floor(u * cols + (r % 2) * 0.5), r, 3.3);
      const gap = rf < 0.08 || cu < 0.04;
      let lum = 76 + tileVar * 26 + n * 22 + (1 - rf) * 14;
      if (gap) lum *= 0.5;
      return [lum - 2, lum + 3, lum + 9];
    },
    (n) => 0.68 + n * 0.22,
    (_n, _n2, u, v) => {
      const rows = 8;
      const cols = 6;
      const r = Math.floor(v * rows);
      const rf = (v * rows) - r;
      const cu = (u * cols + (r % 2) * 0.5) % 1;
      return rf < 0.08 || cu < 0.04 ? 0.1 : 0.35 + (1 - rf) * 0.65;
    }
  );

  // 9. Furrowed pine bark
  const barkSet = createNoiseCanvasPair(
    s,
    1,
    2,
    maxAnisotropy,
    6,
    3,
    88.4,
    (n, n2, u) => {
      const furrow = Math.sin(u * Math.PI * 18 + n * 5.0) * 0.5 + 0.5;
      const lum = 0.58 + furrow * 0.42 + (n2 - 0.5) * 0.16;
      return [102 * lum, 76 * lum, 56 * lum];
    },
    () => 0.94,
    (n, n2, u) => {
      const furrow = Math.sin(u * Math.PI * 18 + n * 5.0) * 0.5 + 0.5;
      return Math.min(1, furrow * 0.7 + n2 * 0.3);
    }
  );

  // 10. Rich multi-blade grass tuft cluster (soft alpha-tested blades)
  const grassBlade = createCanvasTexture(
    128,
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const blades = 13;
      for (let i = 0; i < blades; i++) {
        const bx = (i + 0.5) * (size / blades);
        const h = size * (0.44 + hash2(i, 2, 1.9) * 0.5);
        const lean = (i % 2 === 0 ? 1 : -1) * (5 + hash2(i, 5, 3.1) * 14);
        const width = 5 + hash2(i, 9, 4.7) * 4;
        const grad = ctx.createLinearGradient(bx, size, bx + lean, size - h);
        grad.addColorStop(0, '#314420');
        grad.addColorStop(0.55, '#597434');
        grad.addColorStop(1, '#8ea454');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bx - width, size);
        ctx.quadraticCurveTo(bx + lean * 0.35, size - h * 0.6, bx + lean, size - h);
        ctx.quadraticCurveTo(bx + lean * 0.4 + width * 0.4, size - h * 0.55, bx + width, size);
        ctx.closePath();
        ctx.fill();
      }
    },
    1,
    1,
    maxAnisotropy
  );
  grassBlade.wrapS = THREE.ClampToEdgeWrapping;
  grassBlade.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Seamless fBM volumetric cloud canopy texture (alpha softness built into RGBA)
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 256;
  cloudCanvas.height = 256;
  const cCtx = cloudCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const n = periodicFbm(u, v, 4, 4, 17.5);
      const density = Math.max(0, Math.min(1, (n - 0.44) / 0.36));
      const shade = 225 + Math.round(density * 30);
      const idx = (y * 256 + x) * 4;
      cImg.data[idx] = shade;
      cImg.data[idx + 1] = shade;
      cImg.data[idx + 2] = 255;
      cImg.data[idx + 3] = Math.round(density * density * 235);
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  const cloudMap = new THREE.CanvasTexture(cloudCanvas);
  cloudMap.colorSpace = THREE.SRGBColorSpace;
  cloudMap.wrapS = THREE.RepeatWrapping;
  cloudMap.wrapT = THREE.RepeatWrapping;
  cloudMap.repeat.set(2.5, 2.5);
  cloudMap.needsUpdate = true;

  // 12. Shared micro-bump textures for characters (fabric weave) and aircraft (riveted panels)
  const fabricBump = createCanvasTexture(
    128,
    (ctx, size) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 2) {
        for (let x = 0; x < size; x += 2) {
          ctx.fillStyle = ((x + y) / 2) % 2 === 0 ? '#9c9c9c' : '#646464';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    },
    6,
    6,
    maxAnisotropy,
    true
  );

  const metalBump = createCanvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = '#888888';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#383838';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const p = (i * size) / 4;
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.stroke();
        // Rivets along seams
        ctx.fillStyle = '#c8c8c8';
        for (let r = 8; r < size; r += 16) {
          ctx.fillRect(r, p + 4, 2, 2);
          ctx.fillRect(p + 4, r, 2, 2);
        }
      }
    },
    2,
    2,
    maxAnisotropy,
    true
  );

  const all = [
    terrainSet.map,
    terrainSet.bumpMap,
    terrainSet.roughnessMap,
    concreteSet.map,
    concreteSet.bumpMap,
    concreteSet.roughnessMap,
    containerRib,
    containerBump,
    crateWood,
    crateBump,
    rockSet.map,
    rockSet.bumpMap,
    rockSet.roughnessMap,
    asphaltSet.map,
    asphaltSet.bumpMap,
    asphaltSet.roughnessMap,
    woodSet.map,
    woodSet.bumpMap,
    woodSet.roughnessMap,
    roofSet.map,
    roofSet.bumpMap,
    roofSet.roughnessMap,
    barkSet.map,
    barkSet.bumpMap,
    barkSet.roughnessMap,
    grassBlade,
    cloudMap,
    fabricBump,
    metalBump,
  ];

  return {
    terrain: terrainSet.map,
    terrainBump: terrainSet.bumpMap,
    terrainRough: terrainSet.roughnessMap,
    concrete: concreteSet.map,
    concreteBump: concreteSet.bumpMap,
    concreteRough: concreteSet.roughnessMap,
    containerRib,
    containerBump,
    crateWood,
    crateBump,
    rock: rockSet.map,
    rockBump: rockSet.bumpMap,
    asphalt: asphaltSet.map,
    asphaltBump: asphaltSet.bumpMap,
    asphaltRough: asphaltSet.roughnessMap,
    woodPlank: woodSet.map,
    woodBump: woodSet.bumpMap,
    roofTile: roofSet.map,
    roofBump: roofSet.bumpMap,
    bark: barkSet.map,
    barkBump: barkSet.bumpMap,
    grassBlade,
    cloudMap,
    fabricBump,
    metalBump,
    dispose: () => {
      for (const tex of all) tex.dispose();
    },
  };
}
