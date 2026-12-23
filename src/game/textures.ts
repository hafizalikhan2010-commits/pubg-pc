import * as THREE from 'three';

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
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextureSet {
  terrain: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  containerRib: THREE.CanvasTexture;
  crateWood: THREE.CanvasTexture;
  rock: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  grassBlade: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const terrain = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#9ea182';
      ctx.fillRect(0, 0, s, s);
      // Organic grass, soil, and pebble micro-variation
      for (let i = 0; i < 2400; i++) {
        const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * s;
        const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * s;
        const tone = i % 3 === 0 ? '#8c9271' : i % 3 === 1 ? '#b2b494' : '#948a6b';
        ctx.fillStyle = tone;
        ctx.fillRect(x, y, 3, 3);
      }
    },
    52,
    52,
    maxAnisotropy
  );

  const concrete = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#a6a8a3';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1600; i++) {
        const px = Math.abs((Math.sin(i * 91.17) * 29834.12) % 1) * s;
        const py = Math.abs((Math.cos(i * 37.43) * 19482.77) % 1) * s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(20,24,28,0.08)';
        ctx.fillRect(px, py, 2, 2);
      }
      ctx.strokeStyle = 'rgba(40,45,50,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, s - 4, s / 2 - 4);
      ctx.strokeRect(2, s / 2 + 2, s - 4, s / 2 - 4);
    },
    2,
    2,
    maxAnisotropy
  );

  const containerRib = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d4d8dc';
      ctx.fillRect(0, 0, s, s);
      const ribs = 16;
      const step = s / ribs;
      for (let i = 0; i < ribs; i++) {
        const x = i * step;
        const grad = ctx.createLinearGradient(x, 0, x + step, 0);
        grad.addColorStop(0, '#a8aeb4');
        grad.addColorStop(0.35, '#e8ecf0');
        grad.addColorStop(0.7, '#b5bbc2');
        grad.addColorStop(1, '#8c9299');
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, step, s);
      }
      const wear = ctx.createLinearGradient(0, s * 0.75, 0, s);
      wear.addColorStop(0, 'rgba(30,25,20,0)');
      wear.addColorStop(1, 'rgba(30,25,20,0.28)');
      ctx.fillStyle = wear;
      ctx.fillRect(0, s * 0.75, s, s * 0.25);
    },
    1,
    1,
    maxAnisotropy
  );

  const crateWood = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#9c784c';
      ctx.fillRect(0, 0, s, s);
      const planks = 6;
      const ph = s / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#a68254' : '#947044';
        ctx.fillRect(0, i * ph, s, ph - 2);
        ctx.fillStyle = '#5c4226';
        ctx.fillRect(0, (i + 1) * ph - 2, s, 2);
      }
      ctx.strokeStyle = '#755632';
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, s - 18, s - 18);
      ctx.beginPath();
      ctx.moveTo(16, s - 16);
      ctx.lineTo(s - 16, 16);
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#84623a';
      ctx.stroke();
    },
    1,
    1,
    maxAnisotropy
  );

  const rock = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#7c7870';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1400; i++) {
        const px = Math.abs((Math.sin(i * 45.21) * 32145.7) % 1) * s;
        const py = Math.abs((Math.cos(i * 19.87) * 51234.3) % 1) * s;
        ctx.fillStyle = i % 3 === 0 ? '#918d84' : i % 3 === 1 ? '#646058' : '#746f67';
        ctx.fillRect(px, py, 5, 4);
      }
    },
    2,
    2,
    maxAnisotropy
  );

  const asphalt = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#40454c';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2000; i++) {
        const px = Math.abs((Math.sin(i * 63.7) * 19283.1) % 1) * s;
        const py = Math.abs((Math.cos(i * 21.3) * 41827.5) % 1) * s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
        ctx.fillRect(px, py, 2, 2);
      }
      // Subtle center dashed lane marker
      ctx.fillStyle = 'rgba(234, 198, 96, 0.55)';
      ctx.fillRect(s * 0.48, s * 0.1, s * 0.04, s * 0.3);
      ctx.fillRect(s * 0.48, s * 0.6, s * 0.04, s * 0.3);
    },
    1,
    4,
    maxAnisotropy
  );

  const woodPlank = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#6f5136';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 8; i++) {
        const x = i * (s / 8);
        ctx.fillStyle = i % 2 === 0 ? '#78583b' : '#654930';
        ctx.fillRect(x, 0, s / 8 - 2, s);
        ctx.fillStyle = '#3f2d1d';
        ctx.fillRect(x + s / 8 - 2, 0, 2, s);
      }
      // Recessed door panel trim
      ctx.strokeStyle = 'rgba(42, 28, 16, 0.45)';
      ctx.lineWidth = 10;
      ctx.strokeRect(20, 20, s - 40, s - 40);
    },
    1,
    1,
    maxAnisotropy
  );

  const roofTile = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#535b62';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 8;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const offset = (r % 2) * (cw * 0.5);
          const tone = (r + c) % 3 === 0 ? '#5b646c' : (r + c) % 3 === 1 ? '#4a5259' : '#616a72';
          ctx.fillStyle = tone;
          ctx.fillRect((c * cw + offset) % s, r * rh, cw - 2, rh - 2);
        }
      }
    },
    3,
    3,
    maxAnisotropy
  );

  const grassBlade = createCanvasTexture(
    128,
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      const blades = 9;
      for (let i = 0; i < blades; i++) {
        const bx = (i + 0.5) * (s / blades);
        const h = s * (0.48 + ((i * 37) % 10) * 0.045);
        const lean = ((i % 2 === 0 ? 1 : -1) * (4 + (i % 4) * 3));
        const grad = ctx.createLinearGradient(bx, s, bx + lean, s - h);
        grad.addColorStop(0, '#3e542a');
        grad.addColorStop(0.6, '#657d3e');
        grad.addColorStop(1, '#93a55c');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bx - 6, s);
        ctx.lineTo(bx + lean, s - h);
        ctx.lineTo(bx + 6, s);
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

  return {
    terrain,
    concrete,
    containerRib,
    crateWood,
    rock,
    asphalt,
    woodPlank,
    roofTile,
    grassBlade,
    dispose: () => {
      terrain.dispose();
      concrete.dispose();
      containerRib.dispose();
      crateWood.dispose();
      rock.dispose();
      asphalt.dispose();
      woodPlank.dispose();
      roofTile.dispose();
      grassBlade.dispose();
    },
  };
}
