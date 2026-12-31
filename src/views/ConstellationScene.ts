import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CATEGORIES, CATEGORY_MAP, type EventCategory, type GlobalEvent2026 } from '../data/events2026';
import type { GlobeTheme } from '../data/themes';
import type { SceneViewController, ViewCallbacks } from './ViewTypes';
import { createMilkyWayBand, createRichStarfield, createSoftGlowTexture } from './ScenePolish';

// Real verified 2026 cross-domain causal storylines!
const CAUSAL_LINKS: Array<[string, string]> = [
  ['mil-iran-war', 'mil-hormuz-ceasefire'],
  ['mil-hormuz-ceasefire', 'fin-ecb-hike'],
  ['mil-hormuz-ceasefire', 'fin-fed-hike-dec'],
  ['fin-fed-chair', 'fin-fed-hike-dec'],
  ['fin-fed-hike-dec', 'fin-gold-record'],
  ['fin-fed-hike-dec', 'fin-btc-crash'],
  ['fin-boj-hike', 'fin-idx-nikkei'],
  // AI infrastructure -> semiconductors -> frontier models -> IPO -> stocks boom chain
  ['fin-tsmc-az-n2', 'tech-nvidia-rubin'],
  ['fin-tsmc-az-n2', 'tech-amd-mi400'],
  ['fin-tsmc-az-n2', 'tech-iphone18-meta'],
  ['fin-tsmc-az-n2', 'tech-intel-18a'],
  ['fin-skhynix-hbm4e', 'tech-nvidia-rubin'],
  ['fin-skhynix-hbm4e', 'fin-idx-kospi'],
  ['fin-samsung-hbm4', 'tech-nvidia-rubin'],
  ['fin-samsung-hbm4', 'fin-idx-kospi'],
  ['tech-broadcom-ocp', 'tech-aws-reinvent'],
  ['tech-nvidia-rubin', 'tech-deepseek-v4'],
  ['tech-nvidia-rubin', 'tech-gpt6-astra'],
  ['tech-nvidia-rubin', 'tech-gemini4-elements'],
  ['tech-nvidia-rubin', 'fin-idx-kospi'],
  ['tech-gpt6-astra', 'tech-claude-fable5'],
  ['tech-gemini4-elements', 'tech-gpt6-astra'],
  ['tech-claude-fable5', 'fin-anthropic-ipo'],
  ['tech-zhipu-glm5', 'tech-deepseek-v4'],
  ['tech-deepseek-v4', 'tech-kimi-k3'],
  ['tech-kimi-k3', 'tech-qwen4-max'],
  ['tech-deepseek-v4', 'tech-waic-shanghai'],
  ['tech-india-ai-summit', 'tech-eu-ai-act'],
  ['tech-google-io-2026', 'tech-wwdc-2026'],
  ['tech-wwdc-2026', 'tech-iphone18-meta'],
  ['tech-iphone18-meta', 'tech-apple-iphone-duo'],
  ['tech-iphone18-meta', 'tech-meta-muse'],
  // Space & capital markets
  ['fin-xai-spacex-merger', 'fin-spacex-ipo'],
  ['space-artemis-ii', 'space-starship-16'],
  ['fin-spacex-ipo', 'space-starship-16'],
  ['space-zhuque3', 'space-china-99'],
  // Great-power summit diplomacy
  ['pol-trump-china', 'pol-putin-china'],
  ['pol-trump-china', 'pol-xi-usa'],
  ['pol-xi-usa', 'pol-apec-shenzhen'],
  ['pol-apec-shenzhen', 'pol-g20-miami'],
  ['pol-g7-evian', 'pol-g20-miami'],
  ['mil-new-start', 'pol-apec-shenzhen'],
  ['mil-abudhabi-talks', 'pol-g20-miami'],
  // ACG & Sports cultural resonance
  ['acg-zelda-oot', 'acg-gta6'],
  ['acg-frieren-jjk', 'acg-chiikawa-movie'],
  ['sports-winter-olympics', 'sports-world-cup'],
  ['sports-world-cup', 'sports-asian-games'],
  ['sports-asian-games', 'sports-lol-worlds'],
];

interface StarNode {
  event: GlobalEvent2026;
  mesh: THREE.Mesh;
  halo: THREE.Sprite;
  hitMesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  basePos: THREE.Vector3;
  baseColor: THREE.Color;
  visible: boolean;
}

interface LinkEdge {
  a: string;
  b: string;
  curve: THREE.QuadraticBezierCurve3;
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  pulseBead: THREE.Sprite;
  pulsePhase: number;
}

function makeClusterSprite(label: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 72);
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.fillStyle = color;
  ctx.font = '700 30px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.92, depthWrite: false }));
}

export class ConstellationScene implements SceneViewController {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();
  private readonly nodes: StarNode[] = [];
  private readonly edges: LinkEdge[] = [];
  private readonly labels: THREE.Sprite[] = [];
  private readonly eclipticMat: THREE.MeshBasicMaterial;
  private readonly starfield: ReturnType<typeof createRichStarfield>;
  private readonly milkyWay: ReturnType<typeof createMilkyWayBand>;
  private readonly glowTex: THREE.CanvasTexture;

  private active = false;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private selectedId: string | null = null;
  private autoRotate = true;
  private pointerDown = { x: 0, y: 0 };
  private flyActive = false;
  private flyProgress = 0;
  private readonly flyStartPos = new THREE.Vector3();
  private readonly flyEndPos = new THREE.Vector3();
  private readonly flyStartTarget = new THREE.Vector3();
  private readonly flyEndTarget = new THREE.Vector3();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: GlobalEvent2026[],
    initialTheme: GlobeTheme,
    private readonly callbacks: ViewCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene.background = new THREE.Color(initialTheme.spaceBg);

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 140);
    this.camera.position.set(11.5, 5.4, 19.2);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 38;
    this.controls.addEventListener('start', () => { this.flyActive = false; this.autoRotate = false; });

    // Rich deep-space backdrop + subtle Milky Way + celestial meridian astrolabe rings
    this.milkyWay = createMilkyWayBand(52, initialTheme.isLight ? '#8ca0ba' : '#4d74b0', initialTheme.isLight ? 0.0 : 0.2);
    this.scene.add(this.milkyWay.mesh);
    this.starfield = createRichStarfield(1400, 22, 48, initialTheme.isLight ? 0.22 : 0.88, initialTheme.isLight);
    this.scene.add(this.starfield.points);

    this.eclipticMat = new THREE.MeshBasicMaterial({ color: initialTheme.ringA, transparent: true, opacity: 0.11, depthWrite: false });
    const e1 = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.018, 8, 128), this.eclipticMat);
    e1.rotation.x = Math.PI / 2;
    this.scene.add(e1);
    const e2 = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.012, 8, 128), this.eclipticMat);
    e2.rotation.y = Math.PI / 4;
    this.scene.add(e2);
    const e3 = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.012, 8, 128), this.eclipticMat);
    e3.rotation.y = -Math.PI / 4;
    this.scene.add(e3);

    this.glowTex = createSoftGlowTexture(64, 2.2);

    // 7 category clusters cleanly arranged in 3D space
    const clusterCenters = new Map<EventCategory, THREE.Vector3>();
    CATEGORIES.forEach((cat, i) => {
      const ang = (i / CATEGORIES.length) * Math.PI * 2;
      const center = new THREE.Vector3(Math.cos(ang) * 7.8, Math.sin(i * 1.9) * 1.25 - 0.35, Math.sin(ang) * 7.8);
      clusterCenters.set(cat.id, center);
      const sprite = makeClusterSprite(cat.label, cat.color);
      sprite.position.copy(center).add(new THREE.Vector3(0, 1.85, 0));
      sprite.scale.set(2.75, 0.78, 1);
      this.labels.push(sprite);
      this.scene.add(sprite);
    });

    const nodeGeo = new THREE.SphereGeometry(0.115, 16, 14);
    const hitGeo = new THREE.SphereGeometry(0.45, 10, 10);
    const byCat = new Map<EventCategory, GlobalEvent2026[]>();
    for (const ev of this.events) {
      const list = byCat.get(ev.category) ?? [];
      list.push(ev);
      byCat.set(ev.category, list);
    }

    const posMap = new Map<string, THREE.Vector3>();
    for (const [cat, list] of byCat.entries()) {
      const center = clusterCenters.get(cat)!;
      const col = new THREE.Color(CATEGORY_MAP[cat].color);
      list.forEach((ev, idx) => {
        const a = (idx / list.length) * Math.PI * 2;
        const r = 1.15 + (idx % 3) * 0.72;
        const y = ((idx % 4) - 1.5) * 0.65;
        const pos = new THREE.Vector3(center.x + Math.cos(a) * r, center.y + y, center.z + Math.sin(a) * r);
        posMap.set(ev.id, pos);

        // Hot star core + luminous corona halo sprite!
        const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.96 });
        const mesh = new THREE.Mesh(nodeGeo, mat);
        mesh.position.copy(pos);
        mesh.scale.setScalar(0.68 + ev.importance * 0.2);
        this.scene.add(mesh);

        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.glowTex,
            color: col,
            transparent: true,
            opacity: initialTheme.isLight ? 0.55 : 0.88,
            depthWrite: false,
            blending: initialTheme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
          }),
        );
        halo.position.copy(pos);
        halo.scale.setScalar(0.75 + ev.importance * 0.28);
        this.scene.add(halo);

        const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
        hitMesh.position.copy(pos);
        hitMesh.userData.eventId = ev.id;
        this.scene.add(hitMesh);

        this.nodes.push({ event: ev, mesh, halo, hitMesh, mat, basePos: pos, baseColor: col, visible: true });
      });
    }

    // Build curved causal storyline edges + animated traveling light beads
    CAUSAL_LINKS.forEach(([idA, idB], idx) => {
      const pA = posMap.get(idA);
      const pB = posMap.get(idB);
      if (!pA || !pB) return;
      const mid = pA.clone().add(pB).multiplyScalar(0.5);
      mid.y += 1.45;
      const curve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(32));
      const mat = new THREE.LineBasicMaterial({ color: initialTheme.ringA, transparent: true, opacity: 0.26, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      this.scene.add(line);

      const pulseBead = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: '#ffffff',
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      pulseBead.scale.setScalar(0.45);
      this.scene.add(pulseBead);

      this.edges.push({ a: idA, b: idB, curve, line, mat, pulseBead, pulsePhase: (idx * 0.31) % 1 });
    });

    this.bindEvents();
    this.handleResize();
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  setFilters(category: EventCategory | 'all', month: number | null): void {
    const activeIds = new Set<string>();
    for (const n of this.nodes) {
      n.visible = (category === 'all' || n.event.category === category) && (month === null || n.event.month === month);
      n.mesh.visible = n.visible;
      n.halo.visible = n.visible;
      n.hitMesh.visible = n.visible;
      if (n.visible) activeIds.add(n.event.id);
    }
    for (const e of this.edges) {
      e.line.visible = activeIds.has(e.a) || activeIds.has(e.b);
      e.pulseBead.visible = e.line.visible;
      e.mat.opacity = category === 'all' ? 0.24 : 0.42;
    }
  }

  setSelectedEvent(eventId: string | null, flyTo = true): void {
    this.selectedId = eventId;
    if (!eventId) {
      this.autoRotate = true;
      for (const n of this.nodes) {
        n.mat.opacity = 0.96;
        n.halo.material.opacity = 0.88;
      }
      for (const e of this.edges) {
        e.mat.opacity = 0.26;
        e.pulseBead.material.opacity = 0.0;
      }
      return;
    }
    const connected = new Set<string>([eventId]);
    for (const e of this.edges) {
      if (e.a === eventId) connected.add(e.b);
      if (e.b === eventId) connected.add(e.a);
    }
    for (const n of this.nodes) {
      const hit = connected.has(n.event.id);
      n.mat.opacity = hit ? 1 : 0.16;
      n.halo.material.opacity = hit ? 0.95 : 0.14;
    }
    for (const e of this.edges) {
      const hit = e.a === eventId || e.b === eventId;
      e.mat.opacity = hit ? 0.92 : 0.07;
      e.pulseBead.material.opacity = hit ? 0.95 : 0.0;
    }
    const target = this.nodes.find((n) => n.event.id === eventId);
    if (target && flyTo) {
      this.autoRotate = false;
      this.flyActive = true;
      this.flyProgress = 0;
      this.flyStartPos.copy(this.camera.position);
      this.flyStartTarget.copy(this.controls.target);
      this.flyEndTarget.copy(target.basePos);
      const out = target.basePos.clone().normalize();
      this.flyEndPos.copy(target.basePos).addScaledVector(out, 14.5).add(new THREE.Vector3(0, 1.8, 0));
    }
  }

  setTheme(theme: GlobeTheme): void {
    (this.scene.background as THREE.Color).set(theme.spaceBg);
    this.eclipticMat.color.set(theme.ringA);
    this.starfield.material.opacity = theme.isLight ? 0.22 : 0.88;
    this.milkyWay.mat.opacity = theme.isLight ? 0.0 : 0.2;
    for (const e of this.edges) e.mat.color.set(theme.ringA);
    for (const n of this.nodes) {
      n.halo.material.blending = theme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
    }
    if (this.active) this.renderer.render(this.scene, this.camera);
  }

  resetView(): void {
    this.selectedId = null;
    this.autoRotate = true;
    for (const n of this.nodes) {
      n.mat.opacity = 0.96;
      n.halo.material.opacity = 0.88;
    }
    for (const e of this.edges) {
      e.mat.opacity = 0.26;
      e.pulseBead.material.opacity = 0.0;
    }
    this.flyActive = true;
    this.flyProgress = 0;
    this.flyStartPos.copy(this.camera.position);
    this.flyStartTarget.copy(this.controls.target);
    this.flyEndPos.set(11.5, 5.4, 19.2);
    this.flyEndTarget.set(0, 0, 0);
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.handleResize();
      this.lastTime = performance.now();
      this.renderer.render(this.scene, this.camera);
    }
  }

  private pick(clientX: number, clientY: number): StarNode | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.nodes.filter((n) => n.visible).map((n) => n.hitMesh), false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData.eventId as string;
    return this.nodes.find((n) => n.event.id === id) ?? null;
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

    if (this.autoRotate && !this.flyActive) {
      const dist = Math.hypot(this.camera.position.x, this.camera.position.z);
      const ang = Math.atan2(this.camera.position.x, this.camera.position.z) + dt * 0.08;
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

    for (const n of this.nodes) {
      const sel = n.event.id === this.selectedId;
      const pulse = sel ? 1.28 + Math.sin(this.elapsed * 4.2) * 0.1 : 1.0 + Math.sin(this.elapsed * 1.8 + n.basePos.x) * 0.06;
      n.mesh.scale.setScalar((0.68 + n.event.importance * 0.2) * pulse);
      n.halo.scale.setScalar((0.75 + n.event.importance * 0.28) * (sel ? 1.7 : pulse));
    }

    // Traveling light pulses along edges connected to selected star
    if (this.selectedId) {
      for (const e of this.edges) {
        if (e.a === this.selectedId || e.b === this.selectedId) {
          const t = (this.elapsed * 0.55 + e.pulsePhase) % 1;
          e.curve.getPoint(t, e.pulseBead.position);
        }
      }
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
    this.glowTex.dispose();
    for (const s of this.labels) s.material.map?.dispose();
    this.renderer.dispose();
  }
}
