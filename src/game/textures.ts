import * as THREE from 'three';

function createCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const terrain = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#7b8053';
      ctx.fillRect(0, 0, s, s);
      // Organic sunbaked grass & soil speckles
      for (let i = 0; i < 2200; i++) {
        const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
        const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
        const px = Math.abs(x) * s;
        const py = Math.abs(y) * s;
        const tone = i % 3 === 0 ? '#687042' : i % 3 === 1 ? '#8c8f5e' : '#736a4a';
        ctx.fillStyle = tone;
        ctx.fillRect(px, py, 3, 3);
      }
    },
    28,
    28,
    maxAnisotropy
  );

  const concrete = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#a3a5a1';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1600; i++) {
        const px = Math.abs((Math.sin(i * 91.17) * 29834.12) % 1) * s;
        const py = Math.abs((Math.cos(i * 37.43) * 19482.77) % 1) * s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(20,24,28,0.08)';
        ctx.fillRect(px, py, 2, 2);
      }
      // Subtle concrete form panel seams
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
      // Horizontal wear grime along bottom edge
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
      // Horizontal planks
      const planks = 6;
      const ph = s / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#a68254' : '#947044';
        ctx.fillRect(0, i * ph, s, ph - 2);
        ctx.fillStyle = '#5c4226';
        ctx.fillRect(0, (i + 1) * ph - 2, s, 2);
      }
      // Outer wooden frame border
      ctx.strokeStyle = '#755632';
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, s - 18, s - 18);
      // Diagonal brace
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

  return {
    terrain,
    concrete,
    containerRib,
    crateWood,
    rock,
    dispose: () => {
      terrain.dispose();
      concrete.dispose();
      containerRib.dispose();
      crateWood.dispose();
      rock.dispose();
    },
  };
}
