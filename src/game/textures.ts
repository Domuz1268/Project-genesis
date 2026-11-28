import * as THREE from 'three';

export interface ProceduralTextureSet {
  seabedColor: THREE.CanvasTexture;
  seabedNormal: THREE.CanvasTexture;
  seabedRoughness: THREE.CanvasTexture;
  coralNormal: THREE.CanvasTexture;
  cellMembraneMap: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  sunbeamMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number, period: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const x0 = ((ix % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((iy % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2(x0, y0);
  const b = hash2(x1, y0);
  const c = hash2(x0, y1);
  const d = hash2(x1, y1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileableFbm(u: number, v: number, baseFreq: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(u * freq, v * freq, freq);
    freq *= 2;
    amp *= 0.5;
  }
  return sum;
}

function tileableVoronoi(u: number, v: number, cells: number): number {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let minD = 9;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (((ix + dx) % cells) + cells) % cells;
      const cy = (((iy + dy) % cells) + cells) % cells;
      const px = ix + dx + hash2(cx * 1.37, cy * 2.13);
      const py = iy + dy + hash2(cx * 3.11, cy * 1.79);
      const d = Math.hypot(px - x, py - y);
      if (d < minD) minD = d;
    }
  }
  return Math.min(1, minD);
}

function heightToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, nz);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const size = 512;

  // 1. High-Res Seabed Sand Ripples & Organic Granular Albedo / Normal / Roughness
  const sandHeights = new Float32Array(size * size);
  const [sandCanvas, sctx] = makeCanvas(size);
  const sandImg = sctx.createImageData(size, size);
  const [roughCanvas, rctx] = makeCanvas(size);
  const roughImg = rctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fbm = tileableFbm(u, v, 8, 5);
      const ripple = Math.sin((u * 7 + fbm * 0.9) * Math.PI * 2) * 0.5 + 0.5;
      const grain = hash2(x * 1.3, y * 1.7) * 0.18;
      const h = fbm * 0.56 + ripple * 0.34 + grain * 0.1;
      sandHeights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const shade = 0.8 + h * 0.32;
      sandImg.data[idx] = Math.min(255, Math.round(216 * shade));
      sandImg.data[idx + 1] = Math.min(255, Math.round(200 * shade));
      sandImg.data[idx + 2] = Math.min(255, Math.round(166 * shade));
      sandImg.data[idx + 3] = 255;

      const roughVal = Math.round((0.72 + (1 - h) * 0.24) * 255);
      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }
  sctx.putImageData(sandImg, 0, 0);
  rctx.putImageData(roughImg, 0, 0);

  const seabedColor = new THREE.CanvasTexture(sandCanvas);
  seabedColor.colorSpace = THREE.SRGBColorSpace;
  seabedColor.wrapS = seabedColor.wrapT = THREE.RepeatWrapping;
  seabedColor.repeat.set(42, 42);
  seabedColor.anisotropy = maxAnisotropy;

  const seabedNormal = new THREE.CanvasTexture(heightToNormalCanvas(sandHeights, size, 4.2));
  seabedNormal.wrapS = seabedNormal.wrapT = THREE.RepeatWrapping;
  seabedNormal.repeat.set(42, 42);
  seabedNormal.anisotropy = maxAnisotropy;

  const seabedRoughness = new THREE.CanvasTexture(roughCanvas);
  seabedRoughness.wrapS = seabedRoughness.wrapT = THREE.RepeatWrapping;
  seabedRoughness.repeat.set(42, 42);

  // 2. Natural Chiseled Reef Limestone & Coral Cellular Normal Map (zero sinusoidal grid!)
  const coralHeights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 6, 5);
      const cell = 1 - tileableVoronoi(u + macro * 0.08, v - macro * 0.08, 12);
      const crag = tileableFbm(u, v, 24, 3);
      coralHeights[y * size + x] = macro * 0.52 + cell * 0.34 + crag * 0.14;
    }
  }
  const coralNormal = new THREE.CanvasTexture(heightToNormalCanvas(coralHeights, size, 5.4));
  coralNormal.wrapS = coralNormal.wrapT = THREE.RepeatWrapping;
  coralNormal.repeat.set(2, 2);
  coralNormal.anisotropy = maxAnisotropy;

  // 3. Multi-Scale Ocean Surface Swell & Capillary Normal Map
  const waterHeights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = tileableFbm(u, v, 6, 5);
      const w2 = tileableVoronoi(u + 0.2, v - 0.1, 8) * 0.28;
      const w3 = Math.sin((u * 3 + v * 2 + w1 * 0.7) * Math.PI * 2) * 0.2;
      waterHeights[y * size + x] = w1 * 0.62 + w2 + w3;
    }
  }
  const waterNormal = new THREE.CanvasTexture(heightToNormalCanvas(waterHeights, size, 3.4));
  waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.repeat.set(46, 46);
  waterNormal.anisotropy = maxAnisotropy;

  // 4. Translucent Cell Membrane Radial Striations (matching concept art)
  const [cellCanvas, cctx] = makeCanvas(256);
  const grad = cctx.createRadialGradient(128, 128, 18, 128, 128, 126);
  grad.addColorStop(0, 'rgba(255, 212, 118, 0.94)');
  grad.addColorStop(0.36, 'rgba(130, 198, 192, 0.36)');
  grad.addColorStop(0.78, 'rgba(195, 238, 232, 0.68)');
  grad.addColorStop(0.95, 'rgba(232, 248, 244, 0.94)');
  grad.addColorStop(1, 'rgba(160, 220, 215, 0.08)');
  cctx.fillStyle = grad;
  cctx.fillRect(0, 0, 256, 256);
  cctx.strokeStyle = 'rgba(255, 250, 232, 0.36)';
  cctx.lineWidth = 1.0;
  for (let a = 0; a < 96; a++) {
    const ang = (a / 96) * Math.PI * 2;
    cctx.beginPath();
    cctx.moveTo(128 + Math.cos(ang) * 34, 128 + Math.sin(ang) * 34);
    cctx.lineTo(128 + Math.cos(ang) * 124, 128 + Math.sin(ang) * 124);
    cctx.stroke();
  }
  const cellMembraneMap = new THREE.CanvasTexture(cellCanvas);
  cellMembraneMap.colorSpace = THREE.SRGBColorSpace;
  cellMembraneMap.anisotropy = maxAnisotropy;

  // 5. Bark Bump Texture
  const [barkCanvas, kctx] = makeCanvas(128);
  kctx.fillStyle = '#7f7f7f';
  kctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    kctx.fillStyle = x % 8 === 0 ? '#4d4d4d' : '#a8a8a8';
    kctx.fillRect(x, 0, 2, 128);
  }
  const barkBump = new THREE.CanvasTexture(barkCanvas);
  barkBump.wrapS = barkBump.wrapT = THREE.RepeatWrapping;

  // 6. Soft Edge-Free Volumetric Sunbeam Gradient
  const [beamCanvas, bmctx] = makeCanvas(128);
  const bmImg = bmctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    const v = y / 127;
    const vFade = Math.sin(Math.min(1, v * 1.12) * Math.PI) * (1 - v * 0.7);
    for (let x = 0; x < 128; x++) {
      const u = (x / 127) * 2 - 1;
      const hFade = Math.pow(Math.max(0, 1 - u * u), 2.8);
      const alpha = Math.max(0, Math.min(255, Math.round(hFade * vFade * 255)));
      const idx = (y * 128 + x) * 4;
      bmImg.data[idx] = 190;
      bmImg.data[idx + 1] = 248;
      bmImg.data[idx + 2] = 255;
      bmImg.data[idx + 3] = alpha;
    }
  }
  bmctx.putImageData(bmImg, 0, 0);
  const sunbeamMap = new THREE.CanvasTexture(beamCanvas);
  sunbeamMap.colorSpace = THREE.SRGBColorSpace;

  return {
    seabedColor,
    seabedNormal,
    seabedRoughness,
    coralNormal,
    cellMembraneMap,
    waterNormal,
    barkBump,
    sunbeamMap,
    dispose: () => {
      seabedColor.dispose();
      seabedNormal.dispose();
      seabedRoughness.dispose();
      coralNormal.dispose();
      cellMembraneMap.dispose();
      waterNormal.dispose();
      barkBump.dispose();
      sunbeamMap.dispose();
    },
  };
}
