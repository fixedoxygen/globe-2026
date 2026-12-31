import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CATEGORY_MAP, type EventCategory, type GlobalEvent2026 } from '../data/events2026';
import type { GlobeTheme } from '../data/themes';
import { createGlobeTextures, loadNasaBlueMarblePack, type GlobeTexturePack } from '../globe/GlobeTextures';
import type { SceneViewController, ViewCallbacks } from './ViewTypes';
import { attachRoomEnv, createMilkyWayBand, createRichStarfield, createSoftGlowTexture } from './ScenePolish';

function makeDialBezelTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 2048, 64);
  for (let i = 0; i < 360; i += 1) {
    const x = (i / 360) * 2048;
    const major = i % 30 === 0;
    const mid = i % 10 === 0;
    ctx.strokeStyle = color;
    ctx.globalAlpha = major ? 0.95 : mid ? 0.55 : 0.25;
    ctx.lineWidth = major ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x, major ? 6 : mid ? 18 : 26);
    ctx.lineTo(x, major ? 58 : mid ? 46 : 38);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeEventCardTexture(ev: GlobalEvent2026, isLight: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 300;
  const ctx = c.getContext('2d')!;
  const cat = CATEGORY_MAP[ev.category];

  const bg = ctx.createLinearGradient(0, 0, 0, 300);
  bg.addColorStop(0, isLight ? '#ffffff' : '#111c33');
  bg.addColorStop(1, isLight ? '#eff3f9' : '#091122');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 300);

  // Crisp top accent bar
  ctx.fillStyle = cat.color;
  ctx.fillRect(0, 0, 512, 9);

  // Subtle corner bevel marks
  ctx.strokeStyle = isLight ? 'rgba(20,36,58,0.12)' : 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 18, 492, 272);

  // Category & date
  ctx.fillStyle = cat.color;
  ctx.font = '700 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(cat.label, 28, 56);
  ctx.fillStyle = isLight ? 'rgba(18,32,51,0.65)' : 'rgba(202,218,240,0.75)';
  ctx.font = '500 20px "PingFang SC", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(ev.date, 484, 56);
  ctx.textAlign = 'left';

  // Wrapped title
  ctx.fillStyle = isLight ? '#101d30' : '#f5f8ff';
  ctx.font = '700 32px "PingFang SC", "Microsoft YaHei", sans-serif';
  let line = '';
  let y = 114;
  for (const ch of Array.from(ev.title)) {
    const test = line + ch;
    if (ctx.measureText(test).width > 452) {
      ctx.fillText(line, 28, y);
      line = ch;
      y += 44;
      if (y > 205) break;
    } else line = test;
  }
  if (line && y <= 215) ctx.fillText(line, 28, y);

  // Highlight footer pill
  ctx.fillStyle = isLight ? 'rgba(30,110,196,0.08)' : 'rgba(255,255,255,0.06)';
  ctx.fillRect(28, 224, 456, 48);
  ctx.fillStyle = isLight ? '#1b4f8c' : '#ffe3a6';
  ctx.font = '600 21px "PingFang SC", sans-serif';
  ctx.fillText(ev.highlight.slice(0, 22), 42, 256);

  // Crisp outer accent border
  ctx.strokeStyle = cat.color;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 508, 296);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeMonthLabelTexture(month: number, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 160, 64);
  ctx.fillStyle = color;
  ctx.font = '700 34px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${month}月`, 80, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface RingCard {
  event: GlobalEvent2026;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  frameMat: THREE.LineBasicMaterial;
  cardMat: THREE.MeshBasicMaterial;
  basePos: THREE.Vector3;
  angle: number;
  visible: boolean;
}

export class TimeRingScene implements SceneViewController {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly disposeEnv: () => void;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();
  private readonly cards: RingCard[] = [];
  private readonly textures: THREE.CanvasTexture[] = [];
  private readonly metalMat: THREE.MeshStandardMaterial;
  private readonly accentMat: THREE.MeshStandardMaterial;
  private readonly dialMat: THREE.MeshBasicMaterial;
  private readonly monthLabelMats: THREE.MeshBasicMaterial[] = [];
  private readonly starfield: ReturnType<typeof createRichStarfield>;
  private readonly milkyWay: ReturnType<typeof createMilkyWayBand>;
  private readonly glowTex: THREE.CanvasTexture;

  private readonly miniPivot = new THREE.Group();
  private readonly miniGlobeMat: THREE.MeshStandardMaterial;
  private readonly miniCloudMesh: THREE.Mesh;
  private readonly gimbalA: THREE.Mesh;
  private readonly gimbalB: THREE.Mesh;
  private miniTextures: GlobeTexturePack;
  private nasaPack: GlobeTexturePack | null = null;
  private currentTheme: GlobeTheme;

  private active = false;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private isLight = false;
  private autoOrbit = true;

  private flyActive = false;
  private flyProgress = 0;
  private readonly flyStartPos = new THREE.Vector3();
  private readonly flyEndPos = new THREE.Vector3();
  private readonly flyStartTarget = new THREE.Vector3();
  private readonly flyEndTarget = new THREE.Vector3();
  private pointerDown = { x: 0, y: 0 };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: GlobalEvent2026[],
    initialTheme: GlobeTheme,
    private readonly callbacks: ViewCallbacks,
  ) {
    this.currentTheme = initialTheme;
    this.isLight = initialTheme.isLight;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.disposeEnv = attachRoomEnv(this.renderer, this.scene, initialTheme.isLight ? 0.85 : 0.65);
    this.scene.background = new THREE.Color(initialTheme.spaceBg);

    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 180);
    this.camera.position.set(0, 7.6, 28.5);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 2.2, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 5.0;
    this.controls.maxDistance = 44;
    this.controls.addEventListener('start', () => {
      this.flyActive = false;
      this.autoOrbit = false;
    });

    this.scene.add(new THREE.AmbientLight('#c8daf5', 0.48));
    const key = new THREE.DirectionalLight('#fff2dc', 2.0);
    key.position.set(14, 12, 16);
    this.scene.add(key);

    // Rich deep-space starfield & galactic band
    this.milkyWay = createMilkyWayBand(56, initialTheme.isLight ? '#9eb2c8' : '#4a6ea8', initialTheme.isLight ? 0.0 : 0.14);
    this.scene.add(this.milkyWay.mesh);
    this.starfield = createRichStarfield(1300, 26, 52, initialTheme.isLight ? 0.22 : 0.82, initialTheme.isLight);
    this.scene.add(this.starfield.points);
    this.glowTex = createSoftGlowTexture(48, 2.2);

    // Brushed metallic observatory timeline rings + graduated tick bezel
    const radius = 13.8;
    this.metalMat = new THREE.MeshStandardMaterial({
      color: initialTheme.id === 'obsidian-gold' ? '#eab95c' : initialTheme.isLight ? '#7889a2' : '#7a9ec8',
      metalness: 0.9,
      roughness: 0.24,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: initialTheme.ringA,
      metalness: 0.86,
      roughness: 0.22,
    });

    const mainRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.075, 16, 180), this.accentMat);
    mainRing.rotation.x = Math.PI / 2;
    this.scene.add(mainRing);

    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.55, 0.032, 10, 180), this.metalMat);
    outerRim.rotation.x = Math.PI / 2;
    this.scene.add(outerRim);

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(radius - 1.5, 0.042, 12, 180), this.metalMat);
    innerRing.rotation.x = Math.PI / 2;
    this.scene.add(innerRing);

    // Engraved degree tick cylinder right on the main orbital dial
    const dialTex = makeDialBezelTexture(initialTheme.ringA);
    this.textures.push(dialTex);
    this.dialMat = new THREE.MeshBasicMaterial({ map: dialTex, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const dialBand = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.82, radius - 0.82, 0.22, 160, 1, true), this.dialMat);
    dialBand.position.y = 0.02;
    this.scene.add(dialBand);

    // Centerpiece Hero: real miniature rotating Earth (NASA Blue Marble on dark-blue!) inside precision astrolabe gimbals
    this.miniTextures = createGlobeTextures(initialTheme, 1024, 512);
    this.miniGlobeMat = new THREE.MeshStandardMaterial({
      map: this.miniTextures.albedo,
      roughnessMap: this.miniTextures.roughness,
      roughness: 1.0,
      metalness: 0.08,
      bumpMap: this.miniTextures.bump ?? null,
      bumpScale: 0.03,
      emissive: '#ffffff',
      emissiveMap: this.miniTextures.emissive,
      emissiveIntensity: initialTheme.isLight ? 0.0 : 0.82,
    });
    this.miniPivot.position.y = 2.05;
    this.miniPivot.add(new THREE.Mesh(new THREE.SphereGeometry(2.15, 64, 42), this.miniGlobeMat));
    this.miniCloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.19, 48, 32),
      new THREE.MeshStandardMaterial({ map: this.miniTextures.clouds, transparent: true, opacity: initialTheme.isLight ? 0.42 : 0.82, depthWrite: false }),
    );
    this.miniPivot.add(this.miniCloudMesh);
    this.scene.add(this.miniPivot);
    void loadNasaBlueMarblePack().then((pack) => {
      if (!pack) return;
      this.nasaPack = pack;
      if (this.currentTheme.id === 'dark-blue') {
        this.applyMiniPack(pack, this.currentTheme);
      }
    });

    this.gimbalA = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.045, 12, 128), this.metalMat);
    this.gimbalA.position.y = 2.05;
    this.gimbalA.rotation.x = 0.45;
    this.scene.add(this.gimbalA);

    this.gimbalB = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.032, 12, 128), this.accentMat);
    this.gimbalB.position.y = 2.05;
    this.gimbalB.rotation.x = 1.15;
    this.gimbalB.rotation.y = 0.55;
    this.scene.add(this.gimbalB);

    // 66 Beveled Glass Floating Event Cards distributed evenly across 3 clean tiers around the 360° ring
    const cardGeo = new THREE.PlaneGeometry(1.92, 1.12);
    const backingGeo = new THREE.BoxGeometry(1.98, 1.18, 0.055);
    const backingMat = new THREE.MeshStandardMaterial({
      color: initialTheme.isLight ? '#cdd6e4' : '#121d32',
      metalness: 0.72,
      roughness: 0.28,
    });
    const hitGeo = new THREE.PlaneGeometry(2.08, 1.28);
    const frameGeo = new THREE.EdgesGeometry(cardGeo);

    const sorted = [...this.events].sort((a, b) => a.date.localeCompare(b.date));
    const total = sorted.length;
    const monthAngleSums = new Map<number, { sinSum: number; cosSum: number }>();

    sorted.forEach((ev, i) => {
      const ang = (i / total) * Math.PI * 2;
      const tier = i % 3;
      const rOff = radius + (tier === 1 ? 0.55 : tier === 2 ? -0.4 : 0);
      const yOff = 1.2 + tier * 1.48 + (ev.importance === 3 ? 0.12 : 0);

      const ms = monthAngleSums.get(ev.month) ?? { sinSum: 0, cosSum: 0 };
      ms.sinSum += Math.sin(ang);
      ms.cosSum += Math.cos(ang);
      monthAngleSums.set(ev.month, ms);

      const group = new THREE.Group();
      const basePos = new THREE.Vector3(Math.sin(ang) * rOff, yOff, Math.cos(ang) * rOff);
      group.position.copy(basePos);
      group.lookAt(basePos.x * 2, yOff, basePos.z * 2);

      // Subtle beveled metallic glass backing plate
      const back = new THREE.Mesh(backingGeo, backingMat);
      back.position.z = -0.032;
      group.add(back);

      const tex = makeEventCardTexture(ev, this.isLight);
      this.textures.push(tex);
      const cardMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.96, side: THREE.DoubleSide });
      group.add(new THREE.Mesh(cardGeo, cardMat));

      const frameMat = new THREE.LineBasicMaterial({ color: CATEGORY_MAP[ev.category].color, transparent: true, opacity: 0.8 });
      group.add(new THREE.LineSegments(frameGeo, frameMat));

      // Vertical brushed stem + glowing anchor node on the equatorial ring
      const stemGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -0.58, 0),
        new THREE.Vector3(0, -yOff, 0),
      ]);
      group.add(new THREE.Line(stemGeo, new THREE.LineBasicMaterial({ color: CATEGORY_MAP[ev.category].color, transparent: true, opacity: 0.34 })));

      const anchor = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: CATEGORY_MAP[ev.category].color,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      anchor.position.set(0, -yOff, 0);
      anchor.scale.setScalar(0.32);
      group.add(anchor);

      const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.userData.eventId = ev.id;
      group.add(hitMesh);

      this.scene.add(group);
      this.cards.push({ event: ev, group, hitMesh, frameMat, cardMat, basePos, angle: ang, visible: true });
    });

    // 12 Month dial labels at actual event-density centroid angle
    const labelGeo = new THREE.PlaneGeometry(1.5, 0.6);
    for (let m = 1; m <= 12; m += 1) {
      const ms = monthAngleSums.get(m);
      const ang = ms ? Math.atan2(ms.sinSum, ms.cosSum) : ((m - 1) / 12) * Math.PI * 2;
      const tex = makeMonthLabelTexture(m, initialTheme.ringA);
      this.textures.push(tex);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
      this.monthLabelMats.push(mat);
      const lbl = new THREE.Mesh(labelGeo, mat);
      lbl.position.set(Math.sin(ang) * (radius - 2.35), 0.14, Math.cos(ang) * (radius - 2.35));
      lbl.rotation.x = -Math.PI / 2.6;
      lbl.rotation.y = ang;
      this.scene.add(lbl);
    }

    this.bindEvents();
    this.handleResize();
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  setFilters(category: EventCategory | 'all', month: number | null): void {
    for (const c of this.cards) {
      c.visible = (category === 'all' || c.event.category === category) && (month === null || c.event.month === month);
      c.group.visible = c.visible;
    }
  }

  setSelectedEvent(eventId: string | null, flyTo = true): void {
    this.selectedId = eventId;
    if (!eventId) {
      this.autoOrbit = true;
      return;
    }
    const target = this.cards.find((c) => c.event.id === eventId);
    if (!target || !flyTo) return;
    this.autoOrbit = false;
    this.flyActive = true;
    this.flyProgress = 0;
    this.flyStartPos.copy(this.camera.position);
    this.flyStartTarget.copy(this.controls.target);
    this.flyEndTarget.copy(target.basePos);
    const outDir = new THREE.Vector3(target.basePos.x, 0, target.basePos.z).normalize();
    this.flyEndPos.copy(target.basePos).addScaledVector(outDir, 4.9).add(new THREE.Vector3(0, 0.45, 0));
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
    this.miniGlobeMat.emissiveIntensity = theme.isLight ? 0.0 : 0.82;
    this.miniGlobeMat.needsUpdate = true;
    (this.miniCloudMesh.material as THREE.MeshStandardMaterial).map = pack.clouds;
    (this.miniCloudMesh.material as THREE.MeshStandardMaterial).opacity = theme.isLight ? 0.42 : 0.82;
  }

  setTheme(theme: GlobeTheme): void {
    this.currentTheme = theme;
    this.isLight = theme.isLight;
    (this.scene.background as THREE.Color).set(theme.spaceBg);
    this.metalMat.color.set(theme.id === 'obsidian-gold' ? '#eab95c' : theme.isLight ? '#7889a2' : '#7a9ec8');
    this.accentMat.color.set(theme.ringA);

    const oldMini = this.miniTextures;
    this.miniTextures = theme.id === 'dark-blue' && this.nasaPack ? this.nasaPack : createGlobeTextures(theme, 1024, 512);
    this.applyMiniPack(this.miniTextures, theme);
    if (oldMini !== this.nasaPack && oldMini !== this.miniTextures) oldMini.dispose();

    const oldDial = this.dialMat.map;
    this.dialMat.map = makeDialBezelTexture(theme.ringA);
    this.dialMat.needsUpdate = true;
    oldDial?.dispose();

    this.starfield.material.opacity = theme.isLight ? 0.22 : 0.82;
    this.milkyWay.mat.opacity = theme.isLight ? 0.0 : 0.14;

    for (const c of this.cards) {
      const oldMap = c.cardMat.map;
      const next = makeEventCardTexture(c.event, theme.isLight);
      c.cardMat.map = next;
      c.cardMat.needsUpdate = true;
      oldMap?.dispose();
    }
    if (this.active) this.renderer.render(this.scene, this.camera);
  }

  resetView(): void {
    this.selectedId = null;
    this.autoOrbit = true;
    this.flyActive = true;
    this.flyProgress = 0;
    this.flyStartPos.copy(this.camera.position);
    this.flyStartTarget.copy(this.controls.target);
    this.flyEndPos.set(0, 7.6, 28.5);
    this.flyEndTarget.set(0, 2.2, 0);
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.handleResize();
      this.lastTime = performance.now();
      this.renderer.render(this.scene, this.camera);
    }
  }

  private pick(clientX: number, clientY: number): RingCard | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.cards.filter((c) => c.visible).map((c) => c.hitMesh), false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData.eventId as string;
    return this.cards.find((c) => c.event.id === id) ?? null;
  }

  private readonly handleDown = (e: PointerEvent) => { this.pointerDown = { x: e.clientX, y: e.clientY }; };
  private readonly handleMove = (e: PointerEvent) => {
    if (!this.active || e.buttons > 0 || e.pointerType === 'touch') return;
    const hit = this.pick(e.clientX, e.clientY);
    this.hoveredId = hit?.event.id ?? null;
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

    // Living central Earth orrery
    this.miniPivot.rotation.y += dt * 0.1;
    this.miniCloudMesh.rotation.y += dt * 0.024;
    this.gimbalA.rotation.z = this.elapsed * 0.18;
    this.gimbalB.rotation.y = 0.55 - this.elapsed * 0.11;

    if (this.autoOrbit && !this.flyActive) {
      const dist = Math.hypot(this.camera.position.x, this.camera.position.z);
      const ang = Math.atan2(this.camera.position.x, this.camera.position.z) + dt * 0.085;
      this.camera.position.x = Math.sin(ang) * dist;
      this.camera.position.z = Math.cos(ang) * dist;
    }

    if (this.flyActive) {
      this.flyProgress = Math.min(1, this.flyProgress + dt * 1.4);
      const k = 1 - Math.pow(1 - this.flyProgress, 3);
      this.camera.position.lerpVectors(this.flyStartPos, this.flyEndPos, k);
      this.controls.target.lerpVectors(this.flyStartTarget, this.flyEndTarget, k);
      if (this.flyProgress >= 1) this.flyActive = false;
    }

    for (const c of this.cards) {
      if (!c.visible) continue;
      const sel = c.event.id === this.selectedId;
      const hov = c.event.id === this.hoveredId;
      c.group.position.y = c.basePos.y + Math.sin(this.elapsed * 1.2 + c.angle * 3) * 0.07;
      c.group.scale.setScalar(sel ? 1.22 : hov ? 1.1 : 1.0);
      c.cardMat.opacity = this.selectedId ? (sel ? 1 : 0.44) : 0.96;
      c.frameMat.opacity = sel ? 1 : hov ? 0.95 : 0.72;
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
    this.starfield.dispose();
    this.milkyWay.dispose();
    this.miniTextures.dispose();
    this.glowTex.dispose();
    for (const t of this.textures) t.dispose();
    this.disposeEnv();
    this.renderer.dispose();
  }
}
