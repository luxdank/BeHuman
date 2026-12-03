import * as THREE from 'three';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePixelCanvas(
  size: number,
  painter: (ctx: CanvasRenderingContext2D, rng: () => number) => void,
  seed = 1337,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  painter(ctx, mulberry32(seed));
  return canvas;
}

function toVoxelTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  isColor = true,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function drawNoiseGrid(
  ctx: CanvasRenderingContext2D,
  size: number,
  palette: string[],
  rng: () => number,
) {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

export interface VoxelTextureSet {
  grassTop: THREE.CanvasTexture;
  grassSide: THREE.CanvasTexture;
  dirt: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  stoneBrick: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  oakLogSide: THREE.CanvasTexture;
  oakLogTop: THREE.CanvasTexture;
  oakPlanks: THREE.CanvasTexture;
  oakLeaves: THREE.CanvasTexture;
  cherryLeaves: THREE.CanvasTexture;
  diamondOre: THREE.CanvasTexture;
  coalOre: THREE.CanvasTexture;
  waterRipple: THREE.CanvasTexture;
  waterfall: THREE.CanvasTexture;
  torchEmissive: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  bumpNoise: THREE.CanvasTexture;
  dispose: () => void;
}

export function createVoxelTextures(maxAnisotropy: number): VoxelTextureSet {
  const created: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    created.push(t);
    return t;
  };

  // Vibrant grass top (16x16)
  const grassTop = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        drawNoiseGrid(
          ctx,
          16,
          ['#57b83b', '#63c743', '#4ea834', '#70d24d', '#54b039'],
          rng,
        );
      }, 101),
      maxAnisotropy,
    ),
  );

  // Dirt (warm terracotta-ochre inspired by promo Minecraft art)
  const dirtCanvas = makePixelCanvas(16, (ctx, rng) => {
    drawNoiseGrid(
      ctx,
      16,
      ['#9e6238', '#8d552f', '#ab6c40', '#7b4927', '#965d35'],
      rng,
    );
    // Small pebbles
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = rng() > 0.5 ? '#6d4429' : '#b87b4c';
      ctx.fillRect(Math.floor(rng() * 15), Math.floor(rng() * 15), 1, 1);
    }
  }, 202);
  const dirt = track(toVoxelTexture(dirtCanvas, maxAnisotropy));

  // Grass Side (dirt base + lush jagged overhanging green edge)
  const grassSide = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        ctx.drawImage(dirtCanvas, 0, 0);
        const greens = ['#57b83b', '#63c743', '#4ea834', '#70d24d'];
        for (let x = 0; x < 16; x++) {
          const drop = 2 + Math.floor(rng() * 3);
          for (let y = 0; y < drop; y++) {
            ctx.fillStyle = greens[Math.floor(rng() * greens.length)];
            ctx.fillRect(x, y, 1, 1);
          }
          // Subtle shadow under grass overhang
          ctx.fillStyle = 'rgba(40, 22, 10, 0.25)';
          ctx.fillRect(x, drop, 1, 1);
        }
      }, 303),
      maxAnisotropy,
    ),
  );

  // Stone
  const stoneCanvas = makePixelCanvas(16, (ctx, rng) => {
    drawNoiseGrid(
      ctx,
      16,
      ['#7e848d', '#8b919b', '#727881', '#959ba6', '#696f78'],
      rng,
    );
    // Horizontal strata lines
    for (let i = 0; i < 5; i++) {
      const y = Math.floor(rng() * 16);
      const x = Math.floor(rng() * 11);
      ctx.fillStyle = '#60666f';
      ctx.fillRect(x, y, 4, 1);
    }
  }, 404);
  const stone = track(toVoxelTexture(stoneCanvas, maxAnisotropy));

  // Stone Brick (for watchtower & bridge)
  const stoneBrick = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        drawNoiseGrid(ctx, 16, ['#787e88', '#848b96', '#6f757f', '#8e95a0'], rng);
        ctx.fillStyle = '#535861';
        ctx.fillRect(0, 0, 16, 1);
        ctx.fillRect(0, 8, 16, 1);
        ctx.fillRect(0, 0, 1, 8);
        ctx.fillRect(8, 8, 1, 8);
        ctx.fillStyle = '#9aa1ac';
        ctx.fillRect(1, 1, 14, 1);
        ctx.fillRect(1, 9, 6, 1);
        ctx.fillRect(9, 9, 6, 1);
      }, 505),
      maxAnisotropy,
    ),
  );

  // Sand
  const sand = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        drawNoiseGrid(
          ctx,
          16,
          ['#ead89b', '#e2ce8b', '#f0e0a8', '#d9c37d', '#efe1ad'],
          rng,
        );
      }, 606),
      maxAnisotropy,
    ),
  );

  // Oak Log Side
  const oakLogSide = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        for (let x = 0; x < 16; x++) {
          const streak = ['#6c4e30', '#5c4127', '#7a5938', '#4f3720'][
            Math.floor(rng() * 4)
          ];
          for (let y = 0; y < 16; y++) {
            ctx.fillStyle = rng() > 0.72 ? '#4a331d' : streak;
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }, 707),
      maxAnisotropy,
    ),
  );

  // Oak Log Top
  const oakLogTop = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx) => {
        ctx.fillStyle = '#5c4127';
        ctx.fillRect(0, 0, 16, 16);
        ctx.fillStyle = '#c49b66';
        ctx.fillRect(2, 2, 12, 12);
        ctx.fillStyle = '#ad8450';
        ctx.fillRect(4, 4, 8, 8);
        ctx.fillStyle = '#c9a16d';
        ctx.fillRect(6, 6, 4, 4);
      }, 808),
      maxAnisotropy,
    ),
  );

  // Oak Planks
  const oakPlanks = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        drawNoiseGrid(ctx, 16, ['#b88a54', '#c5965e', '#a97d48', '#cf9f66'], rng);
        ctx.fillStyle = '#7e5930';
        for (let y = 0; y < 16; y += 4) {
          ctx.fillRect(0, y, 16, 1);
        }
        ctx.fillRect(7, 0, 1, 4);
        ctx.fillRect(13, 4, 1, 4);
        ctx.fillRect(4, 8, 1, 4);
        ctx.fillRect(10, 12, 1, 4);
      }, 909),
      maxAnisotropy,
    ),
  );

  // Oak Leaves
  const oakLeaves = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        drawNoiseGrid(
          ctx,
          16,
          ['#48a133', '#3b8d28', '#5bb842', '#317620', '#63c448'],
          rng,
        );
      }, 1010),
      maxAnisotropy,
    ),
  );

  // Cherry Blossom Leaves (vibrant sakura pinks like Image 1!)
  const cherryLeaves = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        drawNoiseGrid(
          ctx,
          16,
          ['#f694c1', '#f9add0', '#e873a8', '#fbc4df', '#df649b'],
          rng,
        );
      }, 1111),
      maxAnisotropy,
    ),
  );

  // Diamond Ore
  const diamondOre = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx) => {
        ctx.drawImage(stoneCanvas, 0, 0);
        const spots = [
          [3, 4], [4, 4], [4, 5],
          [10, 3], [11, 3], [11, 4],
          [6, 10], [7, 10], [7, 11],
          [11, 12], [12, 12],
        ];
        spots.forEach(([x, y], idx) => {
          ctx.fillStyle = idx % 2 === 0 ? '#4ae7e0' : '#8ef8f3';
          ctx.fillRect(x, y, 1, 1);
        });
      }, 1212),
      maxAnisotropy,
    ),
  );

  // Coal Ore
  const coalOre = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx) => {
        ctx.drawImage(stoneCanvas, 0, 0);
        const spots = [
          [2, 3], [3, 3], [3, 4],
          [9, 5], [10, 5], [10, 6],
          [5, 11], [6, 11], [6, 12],
          [11, 10], [12, 10],
        ];
        spots.forEach(([x, y]) => {
          ctx.fillStyle = '#24272d';
          ctx.fillRect(x, y, 1, 1);
        });
      }, 1313),
      maxAnisotropy,
    ),
  );

  // Water ripple texture (32x32 smooth pixel pattern)
  const waterRipple = track(
    toVoxelTexture(
      makePixelCanvas(32, (ctx, rng) => {
        ctx.fillStyle = '#2596ea';
        ctx.fillRect(0, 0, 32, 32);
        for (let y = 0; y < 32; y += 2) {
          for (let x = 0; x < 32; x += 2) {
            const v = rng();
            if (v > 0.78) {
              ctx.fillStyle = '#53b7f8';
              ctx.fillRect(x, y, 2, 1);
            } else if (v < 0.18) {
              ctx.fillStyle = '#1b7ac9';
              ctx.fillRect(x, y, 2, 1);
            }
          }
        }
      }, 1414),
      maxAnisotropy,
      true,
      6,
      6,
    ),
  );

  // Waterfall scrolling texture
  const waterfall = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        ctx.fillStyle = '#2a9cf2';
        ctx.fillRect(0, 0, 16, 16);
        for (let x = 0; x < 16; x++) {
          const colColor = x % 3 === 0 ? '#5ec2ff' : x % 2 === 0 ? '#2387db' : '#3ca8f7';
          ctx.fillStyle = colColor;
          ctx.fillRect(x, 0, 1, 16);
          for (let y = 0; y < 16; y++) {
            if (rng() > 0.72) {
              ctx.fillStyle = '#b4e7ff';
              ctx.fillRect(x, y, 1, 2);
            }
          }
        }
      }, 1515),
      maxAnisotropy,
      true,
      1,
      2,
    ),
  );

  // Torch / Brazier Emissive Flame
  const torchEmissive = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx) => {
        ctx.fillStyle = '#ff8a1e';
        ctx.fillRect(0, 0, 16, 16);
        ctx.fillStyle = '#ffd147';
        ctx.fillRect(3, 2, 10, 11);
        ctx.fillStyle = '#fff7b2';
        ctx.fillRect(5, 5, 6, 7);
      }, 1616),
      maxAnisotropy,
    ),
  );

  // Soft Radial Contact Shadow
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext('2d')!;
  const grad = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(10, 18, 28, 0.55)');
  grad.addColorStop(0.55, 'rgba(10, 18, 28, 0.25)');
  grad.addColorStop(1, 'rgba(10, 18, 28, 0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;
  created.push(contactShadow);

  // Subtle linear bump noise (NoColorSpace)
  const bumpNoise = track(
    toVoxelTexture(
      makePixelCanvas(16, (ctx, rng) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const g = Math.floor(110 + rng() * 60);
            ctx.fillStyle = `rgb(${g},${g},${g})`;
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }, 1717),
      maxAnisotropy,
      false,
    ),
  );

  return {
    grassTop,
    grassSide,
    dirt,
    stone,
    stoneBrick,
    sand,
    oakLogSide,
    oakLogTop,
    oakPlanks,
    oakLeaves,
    cherryLeaves,
    diamondOre,
    coalOre,
    waterRipple,
    waterfall,
    torchEmissive,
    contactShadow,
    bumpNoise,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}

export function createMobFaceTexture(
  drawFn: (ctx: CanvasRenderingContext2D) => void,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  drawFn(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}
