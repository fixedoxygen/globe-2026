import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CATEGORY_MAP, type EventCategory, type GlobalEvent2026 } from '../data/events2026';
import type { GlobeTheme } from '../data/themes';
import { createGlobeTextures, loadNasaBlueMarblePack, type GlobeTexturePack } from '../globe/GlobeTextures';
import { OFFICIAL_MEDIA_MAP } from '../data/officialMedia';
import type { SceneViewController, ViewCallbacks } from './ViewTypes';
import { attachRoomEnv, createSoftGlowTexture, periodicFbm2D } from './ScenePolish';

function makeMarbleFloorTextures(isLight: boolean): { map: THREE.CanvasTexture; roughMap: THREE.CanvasTexture; dispose: () => void } {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rCtx = rc.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const base = isLight ? [218, 224, 232] : [13, 19, 31];
  const vein = isLight ? [168, 178, 192] : [38, 52, 74];
  const d = img.data;
  const rd = rImg.data;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const n = periodicFbm2D(x / 128, y / 128, 8, 4);
      const streak = Math.abs(Math.sin((x * 0.015 + y * 0.008) + n * 5.2));
      const v = Math.pow(1 - streak, 5);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round(base[0] + (vein[0] - base[0]) * v * 0.65);
      d[idx + 1] = Math.round(base[1] + (vein[1] - base[1]) * v * 0.65);
      d[idx + 2] = Math.round(base[2] + (vein[2] - base[2]) * v * 0.65);
      d[idx + 3] = 255;
      const rv = Math.round(52 + n * 48 - v * 16); // Polished stone (~0.20-0.39 roughness!)
      rd[idx] = rd[idx + 1] = rd[idx + 2] = Math.max(28, Math.min(130, rv));
      rd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle architectural radial bay lines & concentric inlaid stone rings
  const cx = size / 2;
  const cy = size / 2;
  ctx.strokeStyle = isLight ? 'rgba(60, 82, 112, 0.16)' : 'rgba(196, 174, 128, 0.14)';
  ctx.lineWidth = 2;
  for (const r of [140, 250, 360, 445]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140);
    ctx.lineTo(cx + Math.cos(a) * 485, cy + Math.sin(a) * 485);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const roughMap = new THREE.CanvasTexture(rc);
  return {
    map,
    roughMap,
    dispose: () => { map.dispose(); roughMap.dispose(); },
  };
}

function makeExhibitTexture(ev: GlobalEvent2026, isLight: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d')!;
  const cat = CATEGORY_MAP[ev.category];

  // Archival gallery matte paper backdrop
  ctx.fillStyle = isLight ? '#f8f9fc' : '#0d1525';
  ctx.fillRect(0, 0, 512, 640);

  // Subtle top editorial gradient header
  const g = ctx.createLinearGradient(0, 0, 512, 240);
  g.addColorStop(0, cat.color);
  g.addColorStop(1, isLight ? '#e4ebf5' : '#101d35');
  ctx.globalAlpha = isLight ? 0.24 : 0.34;
  ctx.fillRect(0, 0, 512, 232);
  ctx.globalAlpha = 1;

  // Fine museum hairline border & inner mat
  ctx.strokeStyle = isLight ? 'rgba(20, 36, 58, 0.16)' : 'rgba(226, 200, 146, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 476, 604);

  // Giant month numeral watermark
  ctx.fillStyle = isLight ? 'rgba(18,32,51,0.12)' : 'rgba(255,255,255,0.11)';
  ctx.font = '800 132px "PingFang SC", sans-serif';
  ctx.fillText(String(ev.month).padStart(2, '0'), 34, 168);

  // Category pill
  ctx.fillStyle = cat.color;
  ctx.fillRect(36, 260, 128, 36);
  ctx.fillStyle = '#07101f';
  ctx.font = '800 20px "PingFang SC", sans-serif';
  ctx.fillText(cat.label, 48, 286);

  ctx.fillStyle = isLight ? 'rgba(18,32,51,0.68)' : 'rgba(202,218,240,0.78)';
  ctx.font = '500 20px "PingFang SC", sans-serif';
  ctx.fillText(ev.displayDate, 36, 336);

  // Thin editorial brass rule
  ctx.strokeStyle = cat.color;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(36, 356);
  ctx.lineTo(476, 356);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Title wrapping
  ctx.fillStyle = isLight ? '#101d30' : '#f7f9ff';
  ctx.font = '700 32px "PingFang SC", sans-serif';
  let line = '';
  let y = 408;
  for (const ch of Array.from(ev.title)) {
    if (ctx.measureText(line + ch).width > 436) {
      ctx.fillText(line, 36, y);
      line = ch;
      y += 46;
      if (y > 530) break;
    } else line += ch;
  }
  if (line && y <= 540) ctx.fillText(line, 36, y);

  // Location & verified archive footer
  ctx.fillStyle = isLight ? '#2b4f7a' : '#a7d8ff';
  ctx.font = '600 20px "PingFang SC", sans-serif';
  ctx.fillText(ev.location, 36, 594);
  ctx.fillStyle = isLight ? 'rgba(20,36,58,0.45)' : 'rgba(255,255,255,0.35)';
  ctx.textAlign = 'right';
  ctx.font = '600 17px "PingFang SC", sans-serif';
  ctx.fillText('2026 ARCHIVE', 474, 594);
  ctx.textAlign = 'left';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface ExhibitSlot {
  event: GlobalEvent2026;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  panelMat: THREE.MeshBasicMaterial;
  washMat: THREE.SpriteMaterial;
  angle: number;
  visible: boolean;
}

export class MuseumGalleryScene implements SceneViewController {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly disposeEnv: () => void;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();

  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly wallMat: THREE.MeshStandardMaterial;
  private readonly pilasterMat: THREE.MeshStandardMaterial;
  private readonly brassMat: THREE.MeshStandardMaterial;
  private readonly frameMetalMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshBasicMaterial;
  private readonly godRayMat: THREE.ShaderMaterial;
  private readonly miniGlobeMat: THREE.MeshStandardMaterial;
  private readonly miniCloudMesh: THREE.Mesh;
  private readonly miniGlobePivot = new THREE.Group();
  private readonly armillaryA: THREE.Mesh;
  private readonly armillaryB: THREE.Mesh;
  private readonly washTex: THREE.CanvasTexture;

  private floorTexPack: ReturnType<typeof makeMarbleFloorTextures>;
  private miniTextures: GlobeTexturePack;
  private currentTheme: GlobeTheme;
  private nasaPack: GlobeTexturePack | null = null;
  private readonly exhibits: ExhibitSlot[] = [];

  private active = false;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private selectedId: string | null = null;
  private flyActive = false;
  private flyProgress = 0;
  private readonly flyStartPos = new THREE.Vector3();
  private readonly flyEndPos = new THREE.Vector3();
  private readonly flyStartTarget = new THREE.Vector3();
  private readonly flyEndTarget = new THREE.Vector3();
  private pointerDown = { x: 0, y: 0 };

  private readonly hallRadius = 27.5;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: GlobalEvent2026[],
    initialTheme: GlobeTheme,
    private readonly callbacks: ViewCallbacks,
  ) {
    this.currentTheme = initialTheme;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.disposeEnv = attachRoomEnv(this.renderer, this.scene, initialTheme.isLight ? 0.9 : 0.72);
    this.scene.background = new THREE.Color(initialTheme.spaceBg);
    this.scene.fog = new THREE.Fog(initialTheme.spaceBg, 30, 76);

    this.camera = new THREE.PerspectiveCamera(54, 1, 0.1, 130);
    this.camera.position.set(0, 4.3, 17.8);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 2.75, -20);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 38;
    this.controls.maxPolarAngle = Math.PI * 0.51;
    this.controls.addEventListener('start', () => { this.flyActive = false; });

    // Museum architectural lighting
    this.scene.add(new THREE.HemisphereLight(initialTheme.isLight ? '#ffffff' : '#9cc0f0', initialTheme.isLight ? '#b8c4d4' : '#141a28', 0.9));
    const oculusKey = new THREE.DirectionalLight('#fff2da', 1.85);
    oculusKey.position.set(0, 22, 4);
    this.scene.add(oculusKey);
    const fillLight = new THREE.PointLight(initialTheme.ringA, 4.5, 45, 1.5);
    fillLight.position.set(0, 7.5, 0);
    this.scene.add(fillLight);

    // Polished veined marble / terrazzo rotunda floor
    this.floorTexPack = makeMarbleFloorTextures(initialTheme.isLight);
    this.floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTexPack.map,
      roughnessMap: this.floorTexPack.roughMap,
      roughness: 0.72,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(this.hallRadius + 2.8, 96), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // Architectural rotunda wall & dark bronze / alabaster pilasters
    this.wallMat = new THREE.MeshStandardMaterial({
      color: initialTheme.isLight ? '#e8edf4' : '#0c1322',
      roughness: 0.82,
      metalness: 0.06,
      side: THREE.BackSide,
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(this.hallRadius + 2.0, this.hallRadius + 2.0, 10.6, 96, 1, true), this.wallMat);
    wall.position.y = 5.3;
    this.scene.add(wall);

    // 33 fluted architectural pilasters (1 InstancedMesh draw call!)
    this.pilasterMat = new THREE.MeshStandardMaterial({
      color: initialTheme.isLight ? '#cbd4e2' : '#152034',
      roughness: 0.45,
      metalness: 0.38,
    });
    const pilCount = 33;
    const pilGeo = new THREE.BoxGeometry(0.55, 10.4, 0.72);
    const pilasters = new THREE.InstancedMesh(pilGeo, this.pilasterMat, pilCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pilCount; i += 1) {
      const a = ((i + 0.5) / pilCount) * Math.PI * 2;
      dummy.position.set(Math.sin(a) * (this.hallRadius + 1.55), 5.2, -Math.cos(a) * (this.hallRadius + 1.55));
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      pilasters.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(pilasters);

    // Brushed-brass architectural trims, baseboard & skylight oculus dome
    this.brassMat = new THREE.MeshStandardMaterial({
      color: initialTheme.id === 'obsidian-gold' ? '#eab95c' : initialTheme.isLight ? '#9e8860' : '#c8a96e',
      metalness: 0.9,
      roughness: 0.28,
    });
    this.frameMetalMat = new THREE.MeshStandardMaterial({
      color: initialTheme.isLight ? '#2c3c52' : '#1b2638',
      metalness: 0.85,
      roughness: 0.32,
    });
    this.trimMat = new THREE.MeshBasicMaterial({ color: initialTheme.ringA, transparent: true, opacity: 0.58 });

    const baseboard = new THREE.Mesh(new THREE.TorusGeometry(this.hallRadius + 1.1, 0.08, 10, 128), this.brassMat);
    baseboard.rotation.x = Math.PI / 2;
    baseboard.position.y = 0.08;
    this.scene.add(baseboard);

    const cornice = new THREE.Mesh(new THREE.TorusGeometry(this.hallRadius + 0.9, 0.14, 12, 128), this.brassMat);
    cornice.rotation.x = Math.PI / 2;
    cornice.position.y = 9.2;
    this.scene.add(cornice);

    const oculus = new THREE.Mesh(new THREE.TorusGeometry(this.hallRadius * 0.58, 0.1, 14, 128), this.trimMat);
    oculus.rotation.x = Math.PI / 2;
    oculus.position.y = 9.95;
    this.scene.add(oculus);

    const innerFloorInlay = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.055, 8, 96), this.brassMat);
    innerFloorInlay.rotation.x = Math.PI / 2;
    innerFloorInlay.position.y = 0.02;
    this.scene.add(innerFloorInlay);

    const midFloorInlay = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.045, 8, 128), this.trimMat);
    midFloorInlay.rotation.x = Math.PI / 2;
    midFloorInlay.position.y = 0.02;
    this.scene.add(midFloorInlay);

    // Subtle volumetric skylight shaft descending onto the hero Earth plinth
    this.godRayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(initialTheme.isLight ? '#b8d0ee' : initialTheme.ringA) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform vec3 uColor;
        void main() {
          float fade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
          gl_FragColor = vec4(uColor * fade * 0.085, fade * 0.09);
        }
      `,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 3.2, 10.2, 48, 1, true), this.godRayMat);
    shaft.position.y = 5.1;
    this.scene.add(shaft);

    // Multi-tiered marble plinth + real miniature rotating Earth inside a brass armillary sphere!
    const plinthBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.85, 3.15, 0.42, 48),
      new THREE.MeshStandardMaterial({ color: initialTheme.isLight ? '#cdd5e0' : '#111a2c', roughness: 0.28, metalness: 0.25 }),
    );
    plinthBase.position.y = 0.21;
    this.scene.add(plinthBase);
    const plinthTop = new THREE.Mesh(
      new THREE.CylinderGeometry(2.05, 2.28, 0.52, 48),
      new THREE.MeshStandardMaterial({ color: initialTheme.isLight ? '#dfe6ef' : '#18243b', roughness: 0.26, metalness: 0.35 }),
    );
    plinthTop.position.y = 0.68;
    this.scene.add(plinthTop);
    const plinthTrim = new THREE.Mesh(new THREE.TorusGeometry(2.06, 0.04, 10, 64), this.brassMat);
    plinthTrim.rotation.x = Math.PI / 2;
    plinthTrim.position.y = 0.94;
    this.scene.add(plinthTrim);

    // Mini rotating Earth sculpture (upgraded to real NASA Blue Marble on dark-blue!)
    this.miniTextures = createGlobeTextures(initialTheme, 1024, 512);
    this.miniGlobeMat = new THREE.MeshStandardMaterial({
      map: this.miniTextures.albedo,
      roughnessMap: this.miniTextures.roughness,
      roughness: 1.0,
      metalness: 0.08,
      bumpMap: this.miniTextures.bump ?? null,
      bumpScale: 0.02,
      emissive: '#ffffff',
      emissiveMap: this.miniTextures.emissive,
      emissiveIntensity: initialTheme.isLight ? 0.0 : 0.78,
    });
    this.miniGlobePivot.position.y = 2.05;
    this.miniGlobePivot.add(new THREE.Mesh(new THREE.SphereGeometry(0.76, 48, 32), this.miniGlobeMat));
    this.miniCloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.778, 36, 24),
      new THREE.MeshStandardMaterial({ map: this.miniTextures.clouds, transparent: true, opacity: initialTheme.isLight ? 0.42 : 0.78, depthWrite: false }),
    );
    this.miniGlobePivot.add(this.miniCloudMesh);
    this.scene.add(this.miniGlobePivot);
    void loadNasaBlueMarblePack().then((pack) => {
      if (!pack) return;
      this.nasaPack = pack;
      if (this.currentTheme.id === 'dark-blue') {
        this.applyMiniPack(pack, this.currentTheme);
      }
    });

    this.armillaryA = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.018, 10, 96), this.brassMat);
    this.armillaryA.position.y = 2.05;
    this.armillaryA.rotation.x = 0.65;
    this.scene.add(this.armillaryA);

    this.armillaryB = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.014, 10, 96), this.brassMat);
    this.armillaryB.position.y = 2.05;
    this.armillaryB.rotation.y = 0.8;
    this.armillaryB.rotation.x = 1.1;
    this.scene.add(this.armillaryB);

    // 66 Framed Museum Exhibits with 3D dark-bronze backing, brass plaque, and warm overhead spotlight wash
    this.washTex = createSoftGlowTexture(64, 2.0);
    const panelGeo = new THREE.PlaneGeometry(2.08, 2.6);
    const frameBackGeo = new THREE.BoxGeometry(2.22, 2.74, 0.14);
    const plaqueGeo = new THREE.BoxGeometry(0.86, 0.12, 0.08);
    const hitGeo = new THREE.PlaneGeometry(2.3, 2.85);

    this.events.forEach((ev, idx) => {
      const ang = (idx / this.events.length) * Math.PI * 2;
      const group = new THREE.Group();
      const px = Math.sin(ang) * this.hallRadius;
      const pz = -Math.cos(ang) * this.hallRadius;
      group.position.set(px, 3.05, pz);
      group.lookAt(0, 3.05, 0);

      // 3D beveled frame backing behind poster
      const frame = new THREE.Mesh(frameBackGeo, this.frameMetalMat);
      frame.position.z = -0.08;
      group.add(frame);

      const tex = makeExhibitTexture(ev, initialTheme.isLight);
      const panelMat = new THREE.MeshBasicMaterial({ map: tex });
      const panel = new THREE.Mesh(panelGeo, panelMat);
      group.add(panel);

      // Mount real verified official photo inside the upper exhibit frame window on the museum wall!
      const official = OFFICIAL_MEDIA_MAP[ev.id];
      if (official?.status === 'verified_local' && official.localPath && /\.(jpe?g|png|webp)$/i.test(official.localPath)) {
        const loader = new THREE.TextureLoader();
        loader.load(official.localPath, (pTex) => {
          pTex.colorSpace = THREE.SRGBColorSpace;
          const imgW = pTex.image?.width || 16;
          const imgH = pTex.image?.height || 9;
          const aspect = imgW / Math.max(1, imgH);
          let w = 1.9;
          let h = w / aspect;
          if (h > 1.05) { h = 1.05; w = h * aspect; }
          const photoMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ map: pTex }),
          );
          photoMesh.position.set(0, 0.7, 0.015);
          group.add(photoMesh);
        });
      }

      // Colored accent light bar beneath frame + engraved brass museum plaque
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(2.08, 0.06, 0.12),
        new THREE.MeshBasicMaterial({ color: CATEGORY_MAP[ev.category].color }),
      );
      strip.position.set(0, -1.48, 0.04);
      group.add(strip);

      const plaque = new THREE.Mesh(plaqueGeo, this.brassMat);
      plaque.position.set(0, -1.64, 0.04);
      group.add(plaque);

      // Soft warm gallery downlight wash halo above the frame
      const washMat = new THREE.SpriteMaterial({
        map: this.washTex,
        color: initialTheme.isLight ? '#fff7e8' : CATEGORY_MAP[ev.category].color,
        transparent: true,
        opacity: initialTheme.isLight ? 0.18 : 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const wash = new THREE.Sprite(washMat);
      wash.position.set(0, 1.55, 0.12);
      wash.scale.set(2.5, 1.4, 1);
      group.add(wash);

      const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.userData.eventId = ev.id;
      group.add(hitMesh);

      this.scene.add(group);
      this.exhibits.push({ event: ev, group, hitMesh, panelMat, washMat, angle: ang, visible: true });
    });

    this.bindEvents();
    this.handleResize();
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  setFilters(category: EventCategory | 'all', month: number | null): void {
    for (const ex of this.exhibits) {
      ex.visible = (category === 'all' || ex.event.category === category) && (month === null || ex.event.month === month);
      ex.group.visible = ex.visible;
    }
  }

  setSelectedEvent(eventId: string | null, flyTo = true): void {
    this.selectedId = eventId;
    if (!eventId || !flyTo) return;
    const ex = this.exhibits.find((e) => e.event.id === eventId);
    if (!ex) return;
    this.flyActive = true;
    this.flyProgress = 0;
    this.flyStartPos.copy(this.camera.position);
    this.flyStartTarget.copy(this.controls.target);
    this.flyEndTarget.copy(ex.group.position);
    const inward = new THREE.Vector3(-Math.sin(ex.angle), 0, Math.cos(ex.angle));
    this.flyEndPos.copy(ex.group.position).addScaledVector(inward, 5.4);
  }

  private applyMiniPack(pack: GlobeTexturePack, theme: GlobeTheme): void {
    this.miniGlobeMat.map = pack.albedo;
    this.miniGlobeMat.roughnessMap = pack.roughness;
    if (pack.normal) {
      this.miniGlobeMat.normalMap = pack.normal;
      this.miniGlobeMat.bumpMap = null;
    } else {
      this.miniGlobeMat.normalMap = null;
      this.miniGlobeMat.bumpMap = pack.bump ?? null;
    }
    this.miniGlobeMat.emissiveMap = pack.emissive;
    this.miniGlobeMat.emissiveIntensity = theme.isLight ? 0.0 : 0.78;
    this.miniGlobeMat.needsUpdate = true;
    (this.miniCloudMesh.material as THREE.MeshStandardMaterial).map = pack.clouds;
    (this.miniCloudMesh.material as THREE.MeshStandardMaterial).opacity = theme.isLight ? 0.42 : 0.78;
  }

  setTheme(theme: GlobeTheme): void {
    this.currentTheme = theme;
    (this.scene.background as THREE.Color).set(theme.spaceBg);
    (this.scene.fog as THREE.Fog).color.set(theme.spaceBg);

    const oldFloor = this.floorTexPack;
    this.floorTexPack = makeMarbleFloorTextures(theme.isLight);
    this.floorMat.map = this.floorTexPack.map;
    this.floorMat.roughnessMap = this.floorTexPack.roughMap;
    this.floorMat.needsUpdate = true;
    oldFloor.dispose();

    const oldMini = this.miniTextures;
    this.miniTextures = theme.id === 'dark-blue' && this.nasaPack ? this.nasaPack : createGlobeTextures(theme, 1024, 512);
    this.applyMiniPack(this.miniTextures, theme);
    if (oldMini !== this.nasaPack && oldMini !== this.miniTextures) oldMini.dispose();

    this.wallMat.color.set(theme.isLight ? '#e8edf4' : '#0c1322');
    this.pilasterMat.color.set(theme.isLight ? '#cbd4e2' : '#152034');
    this.brassMat.color.set(theme.id === 'obsidian-gold' ? '#eab95c' : theme.isLight ? '#9e8860' : '#c8a96e');
    this.frameMetalMat.color.set(theme.isLight ? '#2c3c52' : '#1b2638');
    this.trimMat.color.set(theme.ringA);
    this.godRayMat.uniforms.uColor.value.set(theme.isLight ? '#b8d0ee' : theme.ringA);

    for (const ex of this.exhibits) {
      const old = ex.panelMat.map;
      ex.panelMat.map = makeExhibitTexture(ex.event, theme.isLight);
      ex.panelMat.needsUpdate = true;
      old?.dispose();
    }
    if (this.active) this.renderer.render(this.scene, this.camera);
  }

  resetView(): void {
    this.selectedId = null;
    this.flyActive = true;
    this.flyProgress = 0;
    this.flyStartPos.copy(this.camera.position);
    this.flyStartTarget.copy(this.controls.target);
    this.flyEndPos.set(0, 4.3, 17.8);
    this.flyEndTarget.set(0, 2.75, -20);
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.handleResize();
      this.lastTime = performance.now();
      this.renderer.render(this.scene, this.camera);
    }
  }

  private pick(clientX: number, clientY: number): ExhibitSlot | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.exhibits.filter((e) => e.visible).map((e) => e.hitMesh), false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData.eventId as string;
    return this.exhibits.find((e) => e.event.id === id) ?? null;
  }

  private readonly handleDown = (e: PointerEvent) => { this.pointerDown = { x: e.clientX, y: e.clientY }; };
  private readonly handleMove = (e: PointerEvent) => {
    if (!this.active || e.buttons > 0 || e.pointerType === 'touch') return;
    const hit = this.pick(e.clientX, e.clientY);
    this.canvas.style.cursor = hit ? 'pointer' : 'grab';
    this.callbacks.onHoverEvent(hit?.event ?? null, e.clientX, e.clientY);
  };
  private readonly handleUp = (e: PointerEvent) => {
    if (!this.active || Math.hypot(e.clientX - this.pointerDown.x, e.clientY - this.pointerDown.y) > 7) return;
    const hit = this.pick(e.clientX, e.clientY);
    if (hit) this.callbacks.onSelectEvent(hit.event);
  };
  private readonly handleResize = () => {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handleDown);
    this.canvas.addEventListener('pointermove', this.handleMove);
    this.canvas.addEventListener('pointerup', this.handleUp);
    window.addEventListener('resize', this.handleResize);
  }

  private readonly loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    if (!this.active) return;
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    // Gentle living centerpiece rotation
    this.miniGlobePivot.rotation.y += dt * 0.14;
    this.miniCloudMesh.rotation.y += dt * 0.03;
    this.armillaryA.rotation.z = this.elapsed * 0.16;
    this.armillaryB.rotation.z = -this.elapsed * 0.12;

    if (this.flyActive) {
      this.flyProgress = Math.min(1, this.flyProgress + dt * 1.45);
      const k = 1 - Math.pow(1 - this.flyProgress, 3);
      this.camera.position.lerpVectors(this.flyStartPos, this.flyEndPos, k);
      this.controls.target.lerpVectors(this.flyStartTarget, this.flyEndTarget, k);
      if (this.flyProgress >= 1) this.flyActive = false;
    }

    for (const ex of this.exhibits) {
      const sel = ex.event.id === this.selectedId;
      ex.panelMat.opacity = this.selectedId ? (sel ? 1 : 0.45) : 1;
      ex.panelMat.transparent = Boolean(this.selectedId);
      ex.washMat.opacity = sel ? 0.52 : 0.22;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.handleDown);
    this.canvas.removeEventListener('pointermove', this.handleMove);
    this.canvas.removeEventListener('pointerup', this.handleUp);
    window.removeEventListener('resize', this.handleResize);
    this.controls.dispose();
    this.floorTexPack.dispose();
    this.miniTextures.dispose();
    this.washTex.dispose();
    for (const ex of this.exhibits) ex.panelMat.map?.dispose();
    this.disposeEnv();
    this.renderer.dispose();
  }
}
