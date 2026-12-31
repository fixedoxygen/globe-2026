import * as THREE from 'three';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-50m.json';
import type { GlobeTheme } from '../data/themes';
import { hash2D, periodicFbm2D } from '../views/ScenePolish';

export const GLOBE_RADIUS = 2.0;

/**
 * Exact match to Three.js SphereGeometry equirectangular UV mapping:
 *   canvas x = ((lng + 180) / 360) * width
 *   canvas y = ((90 - lat) / 180) * height
 */
export function latLngToVector3(
  lat: number,
  lng: number,
  radius = GLOBE_RADIUS,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const phi = ((lng + 180) * Math.PI) / 180;
  const theta = ((90 - lat) * Math.PI) / 180;
  return out.set(
    -radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.cos(theta),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

type RingCoords = number[][];

function traceRing(ctx: CanvasRenderingContext2D, ring: RingCoords, width: number, height: number): void {
  if (ring.length < 2) return;
  let prevX = ((ring[0][0] + 180) / 360) * width;
  let prevY = ((90 - ring[0][1]) / 180) * height;
  ctx.moveTo(prevX, prevY);
  for (let i = 1; i < ring.length; i += 1) {
    const x = ((ring[i][0] + 180) / 360) * width;
    const y = ((90 - ring[i][1]) / 180) * height;
    if (Math.abs(x - prevX) > width * 0.5) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    prevX = x;
    prevY = y;
  }
}

interface LandFeatureCollection {
  features: Array<{
    geometry:
      | { type: 'Polygon'; coordinates: number[][][] }
      | { type: 'MultiPolygon'; coordinates: number[][][][] }
      | { type: string; coordinates?: unknown }
      | null;
  }>;
}

function drawLandPaths(
  ctx: CanvasRenderingContext2D,
  countries: LandFeatureCollection,
  width: number,
  height: number,
): void {
  ctx.beginPath();
  for (const geom of countries.features) {
    const g = geom.geometry;
    if (!g) continue;
    if (g.type === 'Polygon') {
      for (const ring of g.coordinates as number[][][]) traceRing(ctx, ring, width, height);
    } else if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates as number[][][][]) {
        for (const ring of poly) traceRing(ctx, ring, width, height);
      }
    }
  }
}

// Real major desert belts [lat, lng, latSpan, lngSpan, weight]
const DESERT_ZONES: Array<[number, number, number, number, number]> = [
  [23, 12, 11, 30, 1.0],   // Sahara
  [24, 46, 10, 16, 0.95],  // Arabian
  [41, 96, 8, 22, 0.8],    // Gobi / Taklamakan
  [-24, 134, 9, 18, 0.85], // Australian Outback
  [33, -112, 7, 9, 0.65],  // Sonora / Mojave
  [27, 70, 6, 8, 0.7],     // Thar
  [-24, 16, 8, 7, 0.6],    // Namib / Kalahari
];

// Real major mountain belts for subtle topographic bump + highland tint
const MOUNTAIN_BELTS: Array<[number, number, number, number, number]> = [
  [33, 86, 7, 19, 1.0],    // Himalayas / Tibet
  [-22, -68, 26, 5, 0.9],  // Andes
  [46, -112, 16, 7, 0.8],  // Rockies
  [46, 10, 4, 10, 0.7],    // Alps
  [36, 48, 6, 12, 0.6],    // Zagros / Caucasus
];

// Real dense night-light urban corridors [lat, lng, radiusDeg, density]
const CITY_CORRIDORS: Array<[number, number, number, number]> = [
  [31.2, 121.4, 9, 1.0], [39.9, 116.4, 8, 1.0], [22.8, 113.5, 6, 0.95], [35.6, 139.7, 5, 1.0],
  [37.5, 127.0, 4, 0.95], [24.2, 120.8, 2.5, 0.9], [28.6, 77.2, 8, 0.95], [19.0, 72.8, 6, 0.85],
  [13.0, 80.2, 5, 0.7], [51.5, -0.1, 6, 1.0], [50.8, 6.5, 8, 1.0], [48.8, 2.3, 6, 0.9],
  [45.5, 9.2, 5, 0.95], [40.4, -3.7, 4, 0.78], [55.7, 37.6, 5, 0.8], [40.7, -74.0, 8, 1.0],
  [41.8, -87.6, 7, 0.85], [34.0, -118.2, 6, 0.95], [37.5, -122.2, 4, 0.9], [29.8, -95.4, 5, 0.82],
  [25.7, -80.2, 4, 0.82], [19.4, -99.1, 4, 0.78], [-23.5, -46.6, 5, 0.86], [-34.6, -58.4, 4, 0.72],
  [30.0, 31.2, 5, 0.92], [25.2, 55.3, 5, 0.88], [35.7, 51.4, 5, 0.78], [-6.2, 106.8, 4, 0.82],
  [1.3, 103.8, 3, 0.9], [13.7, 100.5, 4, 0.75], [-33.9, 151.2, 4, 0.75], [-26.2, 28.0, 4, 0.7],
];

function gaussian2D(lat: number, lng: number, cLat: number, cLng: number, sLat: number, sLng: number): number {
  const dy = (lat - cLat) / sLat;
  const dx = (lng - cLng) / sLng;
  return Math.exp(-(dx * dx + dy * dy));
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

export interface GlobeTexturePack {
  albedo: THREE.Texture;
  roughness: THREE.Texture;
  bump?: THREE.Texture;
  normal?: THREE.Texture;
  emissive: THREE.Texture;
  clouds: THREE.Texture;
  isNasaPhoto?: boolean;
  dispose: () => void;
}

let nasaCache: Promise<GlobeTexturePack | null> | null = null;

function invertSpecularToRoughness(img: HTMLImageElement): THREE.CanvasTexture {
  const w = img.naturalWidth || 2048;
  const h = img.naturalHeight || 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    // specular=255 (ocean) -> rough ~58 (0.23 shiny water); specular=0 (land) -> rough ~228 (0.89 matte)
    const spec = d[i] / 255;
    const rough = Math.round(228 - spec * 170);
    d[i] = d[i + 1] = d[i + 2] = rough;
    d[i + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/**
 * Load public-domain NASA Blue Marble + Normal + Specular + Black Marble Night Lights + Clouds
 * strictly from local /media/earth/ (cached singleton across Globe, Museum, and Time Ring!).
 */
export function loadNasaBlueMarblePack(): Promise<GlobeTexturePack | null> {
  if (nasaCache) return nasaCache;
  nasaCache = (async () => {
    try {
      const [atmosImg, normalImg, specImg, lightsImg, cloudsImg] = await Promise.all([
        loadImage('/media/earth/earth_atmos_2048.jpg'),
        loadImage('/media/earth/earth_normal_2048.jpg'),
        loadImage('/media/earth/earth_specular_2048.jpg'),
        loadImage('/media/earth/earth_lights_2048.png'),
        loadImage('/media/earth/earth_clouds_1024.png'),
      ]);

      // Subtle country-border whisper texture overlaid cleanly on top of real NASA Blue Marble? No, keep pure satellite photo!
      const albedo = new THREE.Texture(atmosImg);
      albedo.colorSpace = THREE.SRGBColorSpace;
      albedo.anisotropy = 8;
      albedo.needsUpdate = true;

      const normal = new THREE.Texture(normalImg);
      normal.anisotropy = 4;
      normal.needsUpdate = true;

      const roughness = invertSpecularToRoughness(specImg);

      // Composite NASA night lights cleanly onto solid black so terminator math behaves identically
      const lc = document.createElement('canvas');
      lc.width = lightsImg.naturalWidth || 2048;
      lc.height = lightsImg.naturalHeight || 1024;
      const lCtx = lc.getContext('2d')!;
      lCtx.fillStyle = '#000000';
      lCtx.fillRect(0, 0, lc.width, lc.height);
      lCtx.drawImage(lightsImg, 0, 0, lc.width, lc.height);
      const emissive = new THREE.CanvasTexture(lc);
      emissive.colorSpace = THREE.SRGBColorSpace;
      emissive.anisotropy = 8;

      const clouds = new THREE.Texture(cloudsImg);
      clouds.colorSpace = THREE.SRGBColorSpace;
      clouds.anisotropy = 4;
      clouds.needsUpdate = true;

      return {
        albedo,
        roughness,
        normal,
        emissive,
        clouds,
        isNasaPhoto: true,
        // Cached singleton reused by Globe/Museum/TimeRing; dispose kept no-op to prevent tearing down shared textures
        dispose: () => {},
      };
    } catch {
      return null;
    }
  })();
  return nasaCache;
}

/** Generate high-resolution realistic satellite PBR textures from real 50m Natural Earth vector outlines. */
export function createGlobeTextures(theme: GlobeTheme, width = 2048, height = 1024): GlobeTexturePack {
  const topology = worldAtlas as unknown as Topology<{ countries: GeometryCollection }>;
  const countries = feature(topology, topology.objects.countries);

  // 1. Exact binary land mask + soft coastal shelf blur
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext('2d')!;
  maskCtx.fillStyle = '#000000';
  maskCtx.fillRect(0, 0, width, height);
  maskCtx.fillStyle = '#ffffff';
  drawLandPaths(maskCtx, countries, width, height);
  maskCtx.fill();

  const shelfCanvas = document.createElement('canvas');
  shelfCanvas.width = width / 2;
  shelfCanvas.height = height / 2;
  const shelfCtx = shelfCanvas.getContext('2d')!;
  shelfCtx.fillStyle = '#000000';
  shelfCtx.fillRect(0, 0, shelfCanvas.width, shelfCanvas.height);
  shelfCtx.filter = `blur(${Math.max(4, Math.round(width / 220))}px)`;
  shelfCtx.drawImage(maskCanvas, 0, 0, shelfCanvas.width, shelfCanvas.height);
  shelfCtx.filter = 'none';

  // Upscale blurred shelf map to full size
  const shelfFull = document.createElement('canvas');
  shelfFull.width = width;
  shelfFull.height = height;
  const sfCtx = shelfFull.getContext('2d')!;
  sfCtx.drawImage(shelfCanvas, 0, 0, width, height);

  const maskData = maskCtx.getImageData(0, 0, width, height).data;
  const shelfData = sfCtx.getImageData(0, 0, width, height).data;

  // 2. Output PBR canvases
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(width, height);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(width, height);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(width, height);

  const emCanvas = document.createElement('canvas');
  emCanvas.width = width;
  emCanvas.height = height;
  const eCtx = emCanvas.getContext('2d')!;
  const eImg = eCtx.createImageData(width, height);

  // Theme-calibrated satellite palettes
  const deepOcean: [number, number, number] =
    theme.id === 'dark-blue' ? [8, 28, 62] :
    theme.id === 'obsidian-gold' ? [18, 17, 15] :
    theme.id === 'emerald-press' ? [6, 31, 27] : [182, 206, 228];

  const midOcean: [number, number, number] =
    theme.id === 'dark-blue' ? [16, 56, 108] :
    theme.id === 'obsidian-gold' ? [34, 30, 23] :
    theme.id === 'emerald-press' ? [12, 62, 53] : [206, 223, 238];

  const shallowOcean: [number, number, number] =
    theme.id === 'dark-blue' ? [30, 112, 162] :
    theme.id === 'obsidian-gold' ? [78, 62, 34] :
    theme.id === 'emerald-press' ? [26, 122, 98] : [224, 236, 245];

  const lushForest: [number, number, number] =
    theme.id === 'dark-blue' ? [26, 68, 42] :
    theme.id === 'obsidian-gold' ? [66, 56, 38] :
    theme.id === 'emerald-press' ? [22, 76, 56] : [178, 194, 180];

  const tempLand: [number, number, number] =
    theme.id === 'dark-blue' ? [48, 86, 52] :
    theme.id === 'obsidian-gold' ? [92, 74, 46] :
    theme.id === 'emerald-press' ? [34, 100, 74] : [192, 204, 190];

  const desertCol: [number, number, number] =
    theme.id === 'dark-blue' ? [156, 132, 92] :
    theme.id === 'obsidian-gold' ? [146, 114, 62] :
    theme.id === 'emerald-press' ? [82, 118, 92] : [214, 204, 184];

  const mountainCol: [number, number, number] =
    theme.id === 'dark-blue' ? [116, 110, 102] :
    theme.id === 'obsidian-gold' ? [178, 144, 82] :
    theme.id === 'emerald-press' ? [78, 142, 116] : [156, 164, 174];

  const iceCol: [number, number, number] =
    theme.id === 'dark-blue' ? [220, 232, 242] :
    theme.id === 'obsidian-gold' ? [216, 204, 180] :
    theme.id === 'emerald-press' ? [196, 232, 220] : [242, 246, 250];

  const aD = aImg.data;
  const rD = rImg.data;
  const bD = bImg.data;
  const eD = eImg.data;

  const baseFreqX = 10;
  for (let y = 0; y < height; y += 1) {
    const lat = 90 - (y / height) * 180;
    const absLat = Math.abs(lat);
    const ny = y / (height / 5);
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const isLand = maskData[idx] > 127;
      const shelf = shelfData[idx] / 255; // 0 abyss -> ~0.6 coastline
      const nx = (x / width) * baseFreqX;
      const n1 = periodicFbm2D(nx, ny, baseFreqX, 4);
      const n2 = periodicFbm2D(nx * 2.4 + 3.1, ny * 2.4 + 1.7, baseFreqX * 2.4, 3);

      let rgb: [number, number, number];
      let rough: number;
      let bump: number;
      let emR = 0;
      let emG = 0;
      let emB = 0;

      if (!isLand) {
        // Real continental shelf bathymetry + subtle ocean current modulation
        const oceanT = Math.min(1, Math.max(0, (n1 - 0.35) * 0.65));
        rgb = mixRgb(deepOcean, midOcean, oceanT * 0.55 + Math.min(1, shelf * 1.45) * 0.45);
        if (shelf > 0.28) {
          rgb = mixRgb(rgb, shallowOcean, Math.min(1, (shelf - 0.28) * 1.9));
        }
        // Polar sea ice near Antarctica / Arctic edge
        if (absLat > 78 + n1 * 7) {
          rgb = mixRgb(rgb, iceCol, 0.7);
          rough = 128;
        } else {
          rough = Math.round(58 + n2 * 18); // Glossy specular water (~0.23-0.30)!
        }
        bump = Math.round(92 + n2 * 18);
      } else {
        const lng = (x / width) * 360 - 180;
        let desert = 0;
        for (let i = 0; i < DESERT_ZONES.length; i += 1) {
          const z = DESERT_ZONES[i];
          const w = gaussian2D(lat, lng, z[0], z[1], z[2], z[3]) * z[4];
          if (w > desert) desert = w;
        }
        let mtn = 0;
        for (let i = 0; i < MOUNTAIN_BELTS.length; i += 1) {
          const m = MOUNTAIN_BELTS[i];
          const w = gaussian2D(lat, lng, m[0], m[1], m[2], m[3]) * m[4];
          if (w > mtn) mtn = w;
        }

        // Biome blend by real latitude + noise
        const trop = Math.max(0, 1 - absLat / 26);
        rgb = mixRgb(tempLand, lushForest, trop * 0.8 + n1 * 0.28);
        // Subtle texture contrast inside continents
        rgb = mixRgb(rgb, [rgb[0] * 0.74, rgb[1] * 0.78, rgb[2] * 0.72], Math.max(0, n2 - 0.45) * 0.7);

        if (desert > 0.14) {
          rgb = mixRgb(rgb, desertCol, Math.min(1, (desert - 0.12) * 1.4 + (n1 - 0.45) * 0.25));
        }

        const elev = mtn * 0.78 + Math.max(0, n2 - 0.42) * 0.6;
        if (elev > 0.28) {
          rgb = mixRgb(rgb, mountainCol, Math.min(1, (elev - 0.28) * 1.7));
        }
        if (elev > 0.76 || absLat > 67 + (n1 - 0.5) * 10 || (lat > 61 && lng > -60 && lng < -18)) {
          const iceAmt = absLat > 73 ? 0.92 : Math.min(0.88, Math.max(0, (absLat - 64) * 0.11 + (elev - 0.72) * 1.2));
          rgb = mixRgb(rgb, iceCol, iceAmt);
          rough = Math.round(138 + n1 * 28);
        } else {
          rough = Math.round(212 + n2 * 30); // Matte realistic continents (~0.83-0.95)
        }
        bump = Math.min(255, Math.round(138 + elev * 95 + n2 * 22));

        // Night-side city lights masked strictly inside real continents (skip light theme)
        if (!theme.isLight) {
          let urban = 0;
          for (let i = 0; i < CITY_CORRIDORS.length; i += 1) {
            const c = CITY_CORRIDORS[i];
            const dLat = (lat - c[0]) / c[2];
            const dLng = (lng - c[1]) / c[2];
            const w = Math.exp(-(dLat * dLat + dLng * dLng) * 1.65) * c[3];
            if (w > urban) urban = w;
          }
          if (urban > 0.08) {
            const spark = hash2D(x * 0.93, y * 1.07);
            const cluster = periodicFbm2D(nx * 6, ny * 6, baseFreqX * 6, 2);
            const lit = spark > 0.84 - urban * 0.34 ? urban * (0.45 + cluster * 0.9) : urban * cluster * 0.22;
            const boost = theme.id === 'obsidian-gold' ? 1.05 : theme.id === 'emerald-press' ? 0.8 : 0.95;
            const gRgb = hexToRgb(theme.id === 'emerald-press' ? '#8fffd4' : '#ffcf78');
            emR = Math.min(255, Math.round(gRgb[0] * lit * boost));
            emG = Math.min(255, Math.round(gRgb[1] * lit * boost));
            emB = Math.min(255, Math.round(gRgb[2] * lit * boost));
          }
        }
      }

      aD[idx] = Math.min(255, Math.max(0, Math.round(rgb[0])));
      aD[idx + 1] = Math.min(255, Math.max(0, Math.round(rgb[1])));
      aD[idx + 2] = Math.min(255, Math.max(0, Math.round(rgb[2])));
      aD[idx + 3] = 255;

      rD[idx] = rD[idx + 1] = rD[idx + 2] = rough;
      rD[idx + 3] = 255;

      bD[idx] = bD[idx + 1] = bD[idx + 2] = bump;
      bD[idx + 3] = 255;

      eD[idx] = emR;
      eD[idx + 1] = emG;
      eD[idx + 2] = emB;
      eD[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  eCtx.putImageData(eImg, 0, 0);

  // 3. Subtle crisp borders, coastlines & faint astronomical graticule layered atop real terrain
  aCtx.strokeStyle = theme.gridColor;
  aCtx.lineWidth = 0.8;
  aCtx.globalAlpha = theme.isLight ? 0.55 : 0.35;
  for (let lat = -60; lat <= 60; lat += 30) {
    const gy = ((90 - lat) / 180) * height;
    aCtx.beginPath();
    aCtx.moveTo(0, gy);
    aCtx.lineTo(width, gy);
    aCtx.stroke();
  }
  for (let lng = -180; lng < 180; lng += 30) {
    const gx = ((lng + 180) / 360) * width;
    aCtx.beginPath();
    aCtx.moveTo(gx, 0);
    aCtx.lineTo(gx, height);
    aCtx.stroke();
  }
  aCtx.globalAlpha = 1;

  const innerBorders = mesh(topology, topology.objects.countries, (a, b) => a !== b);
  aCtx.strokeStyle = theme.borderInner;
  aCtx.lineWidth = theme.isLight ? 1.0 : 0.85;
  aCtx.beginPath();
  for (const line of innerBorders.coordinates) traceRing(aCtx, line, width, height);
  aCtx.stroke();

  const coastlines = mesh(topology, topology.objects.countries, (a, b) => a === b);
  aCtx.strokeStyle = theme.coastline;
  aCtx.globalAlpha = theme.id === 'dark-blue' ? 0.34 : 0.68;
  aCtx.lineWidth = theme.id === 'dark-blue' ? 1.1 : 1.4;
  aCtx.beginPath();
  for (const line of coastlines.coordinates) traceRing(aCtx, line, width, height);
  aCtx.stroke();
  aCtx.globalAlpha = 1;

  // Faint luminous coastline trace only on stylized dark themes (restrained on dark-blue so real Earth pops!)
  if (!theme.isLight && theme.id !== 'dark-blue') {
    eCtx.strokeStyle = theme.coastEmissive;
    eCtx.globalAlpha = 0.28;
    eCtx.lineWidth = 1.2;
    eCtx.beginPath();
    for (const line of coastlines.coordinates) traceRing(eCtx, line, width, height);
    eCtx.stroke();
    eCtx.globalAlpha = 1;
  }

  // 4. Independent volumetric cloud layer texture (swirling zonal trade-wind bands)
  const cw = Math.max(512, Math.round(width / 2));
  const ch = Math.max(256, Math.round(height / 2));
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = cw;
  cloudCanvas.height = ch;
  const cCtx = cloudCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(cw, ch);
  const cD = cImg.data;
  for (let y = 0; y < ch; y += 1) {
    const lat = 90 - (y / ch) * 180;
    const absLat = Math.abs(lat);
    // Real ITCZ + mid-latitude storm tracks!
    const belt = 0.22 + 0.35 * Math.exp(-Math.pow((absLat - 4) / 14, 2)) + 0.36 * Math.exp(-Math.pow((absLat - 48) / 18, 2));
    const swirl = Math.sin((lat / 180) * Math.PI * 5) * 0.45;
    for (let x = 0; x < cw; x += 1) {
      const nx = (x / cw) * 8 + swirl;
      const ny = (y / ch) * 4.5;
      const nA = periodicFbm2D(nx, ny, 8, 4);
      const nB = periodicFbm2D(nx * 2 + 4.3, ny * 2, 16, 3);
      const raw = nA * 0.65 + nB * 0.35;
      const threshold = 0.56 - belt * 0.22;
      const alpha = Math.max(0, Math.min(1, (raw - threshold) / 0.26));
      const idx = (y * cw + x) * 4;
      const tint = theme.id === 'obsidian-gold' ? [252, 232, 195] : theme.id === 'emerald-press' ? [210, 250, 238] : [248, 251, 255];
      cD[idx] = tint[0];
      cD[idx + 1] = tint[1];
      cD[idx + 2] = tint[2];
      cD[idx + 3] = Math.round(alpha * alpha * (theme.isLight ? 145 : 198));
    }
  }
  cCtx.putImageData(cImg, 0, 0);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 8;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.anisotropy = 4;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.anisotropy = 4;

  const emissive = new THREE.CanvasTexture(emCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.anisotropy = 8;

  const clouds = new THREE.CanvasTexture(cloudCanvas);
  clouds.colorSpace = THREE.SRGBColorSpace;
  clouds.anisotropy = 4;

  return {
    albedo,
    roughness,
    bump,
    emissive,
    clouds,
    dispose: () => {
      albedo.dispose();
      roughness.dispose();
      bump.dispose();
      emissive.dispose();
      clouds.dispose();
    },
  };
}
