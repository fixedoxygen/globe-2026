import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** Configure renderer colorspace, ACES tone mapping, and attach neutral studio IBL via RoomEnvironment. */
export function attachRoomEnv(renderer: THREE.WebGLRenderer, scene: THREE.Scene, intensity = 0.85): () => void {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = intensity;
  pmrem.dispose();
  return () => {
    envTex.dispose();
  };
}

/** Deterministic fast 2D hash in [0, 1]. */
export function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth 2D value noise in [0, 1]. */
export function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Seamless horizontally periodic fBM noise (x wraps at `periodX`, zero seam at 180° meridian!). */
export function periodicFbm2D(x: number, y: number, periodX: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o += 1) {
    const px = periodX * freq;
    const sx = x * freq;
    const sy = y * freq;
    const ix = Math.floor(sx);
    const iy = Math.floor(sy);
    const fx = sx - ix;
    const fy = sy - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const ix0 = ((ix % px) + px) % px;
    const ix1 = ((ix0 + 1) % px + px) % px;
    const a = hash2D(ix0, iy);
    const b = hash2D(ix1, iy);
    const c = hash2D(ix0, iy + 1);
    const d = hash2D(ix1, iy + 1);
    sum += (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** Soft round radial glow sprite texture (reusable across stars, beacons, constellations). */
export function createSoftGlowTexture(size = 64, power = 2.4): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.82)');
  grad.addColorStop(0.55, `rgba(255,255,255,${Math.pow(0.45, power).toFixed(3)})`);
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Deep space multi-temperature starfield with soft round optical sprites (zero harsh square dots). */
export function createRichStarfield(
  count: number,
  innerR: number,
  outerR: number,
  baseOpacity: number,
  isLight: boolean,
): { points: THREE.Points; material: THREE.PointsMaterial; dispose: () => void } {
  const pos = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = isLight
    ? [new THREE.Color('#647996'), new THREE.Color('#7f94b0'), new THREE.Color('#8e9cb2')]
    : [new THREE.Color('#cce4ff'), new THREE.Color('#f7faff'), new THREE.Color('#ffe2b8'), new THREE.Color('#9ec4ff')];

  for (let i = 0; i < count; i += 1) {
    const u = (i * 0.7548776662) % 1;
    const v = (i * 0.5698402909) % 1;
    const w = (i * 0.4319175341) % 1;
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = innerR + w * (outerR - innerR);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const col = palette[i % palette.length];
    const bright = 0.55 + ((i * 0.3183) % 1) * 0.45;
    colors[i * 3] = col.r * bright;
    colors[i * 3 + 1] = col.g * bright;
    colors[i * 3 + 2] = col.b * bright;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const tex = createSoftGlowTexture(48, 2.2);
  const material = new THREE.PointsMaterial({
    map: tex,
    size: isLight ? 0.16 : 0.24,
    vertexColors: true,
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
    blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, material);
  return {
    points,
    material,
    dispose: () => {
      geo.dispose();
      material.dispose();
      tex.dispose();
    },
  };
}

/** Subtle Milky Way galactic band sphere (no external skybox file needed). */
export function createMilkyWayBand(radius: number, tintHex: string, opacity: number): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; dispose: () => void } {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(1024, 512);
  const d = img.data;
  for (let y = 0; y < 512; y += 1) {
    const ny = (y / 512) * 2 - 1;
    const band = Math.exp(-ny * ny * 14);
    for (let x = 0; x < 1024; x += 1) {
      const n = periodicFbm2D(x / 64, y / 64, 16, 4);
      const wisp = Math.max(0, n - 0.36) * 1.55;
      const a = Math.min(1, band * wisp);
      const idx = (y * 1024 + x) * 4;
      d[idx] = 185;
      d[idx + 1] = 212;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(radius, 32, 24);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: tintHex,
    side: THREE.BackSide,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.z = 0.65;
  mesh.rotation.x = 0.35;
  return {
    mesh,
    mat,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}
