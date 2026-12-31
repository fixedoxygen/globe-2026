import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CATEGORY_MAP, type EventCategory, type GlobalEvent2026 } from '../data/events2026';
import type { GlobeTheme } from '../data/themes';
import {
  attachRoomEnv,
  createMilkyWayBand,
  createRichStarfield,
  createSoftGlowTexture,
} from '../views/ScenePolish';
import type { SceneViewController, ViewCallbacks } from '../views/ViewTypes';
import { createGlobeTextures, GLOBE_RADIUS, latLngToVector3, loadNasaBlueMarblePack, type GlobeTexturePack } from './GlobeTextures';

interface BeaconEntry {
  event: GlobalEvent2026;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  pulseRing: THREE.Mesh;
  headMesh: THREE.Mesh;
  haloSprite: THREE.Sprite;
  pillarMesh: THREE.Mesh;
  baseColor: THREE.Color;
  localDir: THREE.Vector3;
  phase: number;
  visibleByFilter: boolean;
}

interface ArcEntry {
  fromId: string;
  toId: string;
  line: THREE.Line;
  material: THREE.LineBasicMaterial;
  category: EventCategory;
}

export class GlobeScene implements SceneViewController {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly disposeEnv: () => void;

  /** Rotating planetary rig holding globe, clouds, pins, and arcs so real Earth turns through sunlight! */
  private readonly earthPivot = new THREE.Group();
  private readonly globeMat: THREE.MeshStandardMaterial;
  private readonly cloudMat: THREE.MeshStandardMaterial;
  private readonly cloudMesh: THREE.Mesh;
  private readonly atmoMat: THREE.ShaderMaterial;
  private readonly innerRimMat: THREE.ShaderMaterial;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly sunDir = new THREE.Vector3(7.5, 3.2, 6.2).normalize();
  private readonly orbitRingA: THREE.Mesh;
  private readonly orbitRingB: THREE.Mesh;
  private readonly satA: THREE.Mesh;
  private readonly satB: THREE.Mesh;
  private readonly starfield: ReturnType<typeof createRichStarfield>;
  private readonly milkyWay: ReturnType<typeof createMilkyWayBand>;
  private readonly glowTex: THREE.CanvasTexture;

  private globeTextures: GlobeTexturePack;
  private nasaPack: GlobeTexturePack | null = null;
  private readonly beacons: BeaconEntry[] = [];
  private readonly arcs: ArcEntry[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();

  private currentTheme: GlobeTheme;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private activeCategory: EventCategory | 'all' = 'all';
  private activeMonth: number | null = null;
  private autoRotate = true;
  private active = true;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private frameCount = 0;

  private flyActive = false;
  private flyProgress = 0;
  private readonly flyStartDir = new THREE.Vector3();
  private readonly flyEndDir = new THREE.Vector3();
  private flyStartDist = 6.25;
  private flyEndDist = 6.25;

  private pointerDownPos = { x: 0, y: 0 };
  private isDragging = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: GlobalEvent2026[],
    initialTheme: GlobeTheme,
    private readonly callbacks: ViewCallbacks,
  ) {
    this.currentTheme = initialTheme;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.disposeEnv = attachRoomEnv(this.renderer, this.scene, initialTheme.isLight ? 0.72 : 0.42);
    this.renderer.toneMappingExposure = initialTheme.isLight ? 0.96 : 1.12;
    this.scene.background = new THREE.Color(initialTheme.spaceBg);

    this.camera = new THREE.PerspectiveCamera(41, 1, 0.1, 120);
    latLngToVector3(24, 108, this.isMobile() ? 8.3 : 6.25, this.camera.position);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 2.95;
    this.controls.maxDistance = 10.5;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.8;
    this.controls.addEventListener('start', () => {
      this.flyActive = false;
      this.autoRotate = false;
    });

    // Dramatic orbital sunlight + subtle cool fill so real relief & water glint read vividly
    this.ambientLight = new THREE.AmbientLight(initialTheme.ambientHex, initialTheme.isLight ? 1.15 : 0.28);
    this.sunLight = new THREE.DirectionalLight(initialTheme.sunHex, initialTheme.isLight ? 1.45 : 2.35);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(14);
    this.rimLight = new THREE.DirectionalLight(initialTheme.rimHex, initialTheme.isLight ? 0.45 : 0.55);
    this.rimLight.position.set(-9, -3, -7);
    this.scene.add(this.ambientLight, this.sunLight, this.rimLight);

    // Rich deep-space backdrop: soft multi-temp optical stars + tilted Milky Way band
    this.milkyWay = createMilkyWayBand(42, initialTheme.isLight ? '#8ea6c2' : '#4a6ea8', initialTheme.isLight ? 0.0 : 0.18);
    this.scene.add(this.milkyWay.mesh);
    this.starfield = createRichStarfield(1600, 18, 40, initialTheme.isLight ? 0.24 : 0.88, initialTheme.isLight);
    this.scene.add(this.starfield.points);

    this.glowTex = createSoftGlowTexture(64, 2.5);

    // Planetary Rig (subtle 0° upright axis so coordinates feel natural; real surface + clouds spin inside!)
    this.scene.add(this.earthPivot);

    // High-resolution Earth Globe (instant 50m procedural base, then seamlessly upgrades to real NASA Blue Marble on dark-blue!)
    this.globeTextures = createGlobeTextures(initialTheme, 2048, 1024);
    this.globeMat = new THREE.MeshStandardMaterial({
      map: this.globeTextures.albedo,
      roughnessMap: this.globeTextures.roughness,
      roughness: 1.0, // Driven directly by roughnessMap (ocean ~0.23 glint vs land ~0.89 matte!)
      metalness: initialTheme.isLight ? 0.04 : 0.08,
      bumpMap: this.globeTextures.bump ?? null,
      bumpScale: 0.042,
      emissive: '#ffffff',
      emissiveMap: this.globeTextures.emissive,
      emissiveIntensity: initialTheme.isLight ? 0.0 : 1.05,
    });
    this.attachTerminatorShader(this.globeMat);

    // Asynchronously swap in real NASA Blue Marble satellite photographs for dark-blue theme
    void loadNasaBlueMarblePack().then((pack) => {
      if (!pack) return;
      this.nasaPack = pack;
      if (this.currentTheme.id === 'dark-blue') {
        this.applyTexturePack(pack, this.currentTheme);
      }
    });

    const globeMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS, 96, 64), this.globeMat);
    globeMesh.name = 'EarthGlobe';
    this.earthPivot.add(globeMesh);

    // Independent swirling 3D Cloud Layer drifting gently faster than the surface
    this.cloudMat = new THREE.MeshStandardMaterial({
      map: this.globeTextures.clouds,
      transparent: true,
      opacity: initialTheme.isLight ? 0.45 : 0.88,
      roughness: 0.92,
      metalness: 0.0,
      depthWrite: false,
    });
    this.cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS * 1.016, 72, 48), this.cloudMat);
    this.cloudMesh.name = 'EarthClouds';
    this.earthPivot.add(this.cloudMesh);

    // Sun-biased Outer Rayleigh Atmosphere Halo
    this.atmoMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: initialTheme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(...initialTheme.atmoColor) },
        uStrength: { value: initialTheme.atmoStrength },
        uSunDir: { value: this.sunDir.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal + vec3(1e-5));
          vec4 mv = viewMatrix * worldPos;
          vNormal = normalize(normalMatrix * normal + vec3(1e-5));
          vView = normalize(-mv.xyz + vec3(1e-5));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vNormal;
        varying vec3 vView;
        uniform vec3 uColor;
        uniform float uStrength;
        uniform vec3 uSunDir;
        void main() {
          float ndv = max(0.0, dot(-normalize(vNormal + vec3(1e-5)), normalize(vView + vec3(1e-5))));
          float rim = pow(max(0.0001, ndv), 4.2) * smoothstep(0.02, 0.42, ndv);
          float sunSide = smoothstep(-0.35, 0.65, dot(normalize(vWorldNormal + vec3(1e-5)), normalize(uSunDir + vec3(1e-5))));
          float glow = rim * uStrength * (0.38 + 0.82 * sunSide);
          gl_FragColor = vec4(uColor * glow * 1.15, min(1.0, glow * 0.72));
        }
      `,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS * 1.12, 72, 48), this.atmoMat));

    // Inner atmospheric limb haze (subtle blue scatter right at the horizon edge)
    this.innerRimMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: initialTheme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(...initialTheme.atmoColor) },
        uSunDir: { value: this.sunDir.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal + vec3(1e-5));
          vec4 mv = viewMatrix * worldPos;
          vNormal = normalize(normalMatrix * normal + vec3(1e-5));
          vView = normalize(-mv.xyz + vec3(1e-5));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vNormal;
        varying vec3 vView;
        uniform vec3 uColor;
        uniform vec3 uSunDir;
        void main() {
          float fres = pow(max(0.0001, 1.0 - max(0.0, dot(normalize(vNormal + vec3(1e-5)), normalize(vView + vec3(1e-5))))), 3.8);
          float sunBias = 0.35 + 0.85 * smoothstep(-0.25, 0.7, dot(normalize(vWorldNormal + vec3(1e-5)), normalize(uSunDir + vec3(1e-5))));
          vec3 sunset = vec3(1.0, 0.56, 0.28);
          float td = dot(normalize(vWorldNormal + vec3(1e-5)), normalize(uSunDir + vec3(1e-5))) * 5.0;
          float term = exp(-(td * td));
          vec3 col = mix(uColor, sunset, term * 0.28);
          gl_FragColor = vec4(col * fres * sunBias * 0.78, min(1.0, fres * 0.52 * sunBias));
        }
      `,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS * 1.02, 72, 48), this.innerRimMat));

    // Precision brushed-metal equatorial satellite tracks + tiny orbiting beacon sats
    const ringMatA = new THREE.MeshStandardMaterial({
      color: initialTheme.ringA,
      metalness: 0.85,
      roughness: 0.28,
      transparent: true,
      opacity: 0.42,
    });
    this.orbitRingA = new THREE.Mesh(new THREE.TorusGeometry(2.58, 0.006, 10, 160), ringMatA);
    this.orbitRingA.rotation.x = Math.PI * 0.43;
    this.orbitRingA.rotation.y = 0.22;
    this.satA = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), new THREE.MeshBasicMaterial({ color: initialTheme.ringA }));
    this.satA.position.set(2.58, 0, 0);
    this.orbitRingA.add(this.satA);
    this.scene.add(this.orbitRingA);

    const ringMatB = new THREE.MeshStandardMaterial({
      color: initialTheme.ringB,
      metalness: 0.85,
      roughness: 0.28,
      transparent: true,
      opacity: 0.3,
    });
    this.orbitRingB = new THREE.Mesh(new THREE.TorusGeometry(2.78, 0.0045, 10, 160), ringMatB);
    this.orbitRingB.rotation.x = Math.PI * 0.56;
    this.orbitRingB.rotation.y = -0.38;
    this.satB = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), new THREE.MeshBasicMaterial({ color: initialTheme.ringB }));
    this.satB.position.set(-2.78, 0, 0);
    this.orbitRingB.add(this.satB);
    this.scene.add(this.orbitRingB);

    this.buildBeacons();
    this.buildChronologyArcs();
    this.bindEvents();
    this.handleResize();
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  /** Inject physical day/night city-light terminator + subtle amber sunset glow into MeshStandardMaterial. */
  private attachTerminatorShader(mat: THREE.MeshStandardMaterial): void {
    mat.userData.uSunDir = { value: this.sunDir.clone() };
    mat.userData.uNightLights = { value: this.currentTheme.isLight ? 0.0 : 1.0 };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = mat.userData.uSunDir;
      shader.uniforms.uNightLights = mat.userData.uNightLights;
      shader.vertexShader =
        'varying vec3 vEarthWorldNorm;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vEarthWorldNorm = normalize(mat3(modelMatrix) * objectNormal + vec3(1e-5));`,
        );
      shader.fragmentShader =
        'uniform vec3 uSunDir;\nuniform float uNightLights;\nvarying vec3 vEarthWorldNorm;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           float ndl = dot(normalize(vEarthWorldNorm + vec3(1e-5)), normalize(uSunDir + vec3(1e-5)));
           float nightMask = 1.0 - smoothstep(-0.3, 0.04, ndl);
           totalEmissiveRadiance *= mix(0.0, 0.04 + 1.25 * nightMask, uNightLights);
           float td = ndl * 7.5;
           float dusk = exp(-(td * td)) * uNightLights;
           totalEmissiveRadiance += vec3(0.18, 0.075, 0.02) * dusk * 0.4;`,
        );
    };
    mat.customProgramCacheKey = () => 'earth-terminator-v1';
  }

  private isMobile(): boolean {
    return window.innerWidth <= 720;
  }

  private buildBeacons(): void {
    const pillarGeo = new THREE.CylinderGeometry(0.0045, 0.011, 1, 10);
    pillarGeo.translate(0, 0.5, 0);
    const collarGeo = new THREE.CylinderGeometry(0.028, 0.036, 0.014, 14);
    const headGeo = new THREE.SphereGeometry(0.028, 16, 12);
    const hitGeo = new THREE.SphereGeometry(0.14, 10, 10);
    const ringGeo = new THREE.RingGeometry(0.038, 0.056, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const upAxis = new THREE.Vector3(0, 1, 0);
    const stalkMat = new THREE.MeshStandardMaterial({
      color: '#d8e4f4',
      metalness: 0.9,
      roughness: 0.22,
    });

    const coordCount = new Map<string, number>();

    this.events.forEach((ev, idx) => {
      const bucket = `${Math.round(ev.lat * 1.2)}_${Math.round(ev.lng * 1.2)}`;
      const seen = coordCount.get(bucket) ?? 0;
      coordCount.set(bucket, seen + 1);
      const ring = seen === 0 ? 0 : 1 + Math.floor((seen - 1) / 6);
      const angle = seen === 0 ? 0 : ((seen - 1) % 6) * (Math.PI / 3) + ring * 0.45;
      const jitterDeg = ring * 2.1;
      const adjLat = ev.lat + Math.sin(angle) * jitterDeg;
      const adjLng = ev.lng + Math.cos(angle) * jitterDeg;

      const surfacePos = latLngToVector3(adjLat, adjLng, GLOBE_RADIUS + 0.008);
      const localDir = surfacePos.clone().normalize();
      const baseColor = new THREE.Color(CATEGORY_MAP[ev.category].color);
      const height = 0.14 + ev.importance * 0.09;

      const group = new THREE.Group();
      group.position.copy(surfacePos);
      group.quaternion.setFromUnitVectors(upAxis, localDir);

      // Architectural brushed-metal anchor collar hugging the terrain
      const collar = new THREE.Mesh(collarGeo, stalkMat);
      collar.position.y = 0.005;
      group.add(collar);

      const pulseRing = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: baseColor, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
      );
      pulseRing.position.y = 0.012;
      group.add(pulseRing);

      // Tapered metallic stalk tinted faintly with category emission
      const pillarMesh = new THREE.Mesh(pillarGeo, stalkMat);
      pillarMesh.scale.y = height;
      group.add(pillarMesh);

      const headMesh = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ color: baseColor }));
      headMesh.position.y = height + 0.022;
      group.add(headMesh);

      const haloSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: baseColor,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      haloSprite.position.y = height + 0.022;
      haloSprite.scale.setScalar(0.14 + ev.importance * 0.03);
      group.add(haloSprite);

      const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = height * 0.65 + 0.03;
      hitMesh.userData.eventId = ev.id;
      group.add(hitMesh);

      this.earthPivot.add(group);
      this.beacons.push({
        event: ev,
        group,
        hitMesh,
        pulseRing,
        headMesh,
        haloSprite,
        pillarMesh,
        baseColor,
        localDir,
        phase: idx * 0.65,
        visibleByFilter: true,
      });
    });
  }

  private buildChronologyArcs(): void {
    const byCat = new Map<EventCategory, GlobalEvent2026[]>();
    for (const ev of this.events) {
      const list = byCat.get(ev.category) ?? [];
      list.push(ev);
      byCat.set(ev.category, list);
    }

    for (const [cat, list] of byCat.entries()) {
      const color = CATEGORY_MAP[cat].color;
      for (let i = 0; i < list.length - 1; i += 1) {
        const a = list[i];
        const b = list[i + 1];
        const pStart = latLngToVector3(a.lat, a.lng, GLOBE_RADIUS + 0.02);
        const pEnd = latLngToVector3(b.lat, b.lng, GLOBE_RADIUS + 0.02);
        const dist = pStart.distanceTo(pEnd);
        if (dist < 0.08) continue;

        const mid = pStart.clone().add(pEnd).multiplyScalar(0.5);
        const lift = GLOBE_RADIUS + 0.16 + Math.min(0.68, dist * 0.24);
        mid.normalize().multiplyScalar(lift);

        const curve = new THREE.QuadraticBezierCurve3(pStart, mid, pEnd);
        const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(40));
        const mat = new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
        });
        const line = new THREE.Line(geo, mat);
        this.earthPivot.add(line);
        this.arcs.push({ fromId: a.id, toId: b.id, line, material: mat, category: cat });
      }
    }
  }

  private applyTexturePack(pack: GlobeTexturePack, theme: GlobeTheme): void {
    this.globeMat.map = pack.albedo;
    this.globeMat.roughnessMap = pack.roughness;
    if (pack.normal) {
      this.globeMat.normalMap = pack.normal;
      this.globeMat.normalScale = new THREE.Vector2(0.85, 0.85);
      this.globeMat.bumpMap = null;
    } else {
      this.globeMat.normalMap = null;
      this.globeMat.bumpMap = pack.bump ?? null;
      this.globeMat.bumpScale = 0.042;
    }
    this.globeMat.emissiveMap = pack.emissive;
    this.globeMat.emissiveIntensity = theme.isLight ? 0.0 : pack.isNasaPhoto ? 1.15 : 1.05;
    this.globeMat.metalness = theme.isLight ? 0.04 : 0.08;
    this.globeMat.userData.uNightLights.value = theme.isLight ? 0.0 : 1.0;
    this.globeMat.needsUpdate = true;

    this.cloudMat.map = pack.clouds;
    this.cloudMat.opacity = theme.isLight ? 0.45 : pack.isNasaPhoto ? 0.82 : 0.88;
    this.cloudMat.needsUpdate = true;
    if (this.active) this.renderer.render(this.scene, this.camera);
  }

  setTheme(theme: GlobeTheme): void {
    this.currentTheme = theme;
    const prev = this.globeTextures;
    if (theme.id === 'dark-blue' && this.nasaPack) {
      this.globeTextures = this.nasaPack;
    } else {
      this.globeTextures = createGlobeTextures(theme, 2048, 1024);
    }
    this.applyTexturePack(this.globeTextures, theme);
    if (prev !== this.nasaPack && prev !== this.globeTextures) prev.dispose();

    (this.scene.background as THREE.Color).set(theme.spaceBg);
    this.scene.environmentIntensity = theme.isLight ? 0.72 : 0.42;
    this.atmoMat.uniforms.uColor.value.setRGB(...theme.atmoColor);
    this.atmoMat.uniforms.uStrength.value = theme.atmoStrength;
    this.atmoMat.blending = theme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
    this.innerRimMat.uniforms.uColor.value.setRGB(...theme.atmoColor);
    this.innerRimMat.blending = theme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;

    (this.orbitRingA.material as THREE.MeshStandardMaterial).color.set(theme.ringA);
    (this.orbitRingB.material as THREE.MeshStandardMaterial).color.set(theme.ringB);
    (this.satA.material as THREE.MeshBasicMaterial).color.set(theme.ringA);
    (this.satB.material as THREE.MeshBasicMaterial).color.set(theme.ringB);

    this.starfield.material.opacity = theme.isLight ? 0.24 : 0.88;
    this.starfield.material.blending = theme.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
    this.milkyWay.mat.opacity = theme.isLight ? 0.0 : 0.18;

    this.ambientLight.color.set(theme.ambientHex);
    this.ambientLight.intensity = theme.isLight ? 1.15 : 0.28;
    this.sunLight.color.set(theme.sunHex);
    this.sunLight.intensity = theme.isLight ? 1.45 : 2.35;
    this.rimLight.color.set(theme.rimHex);
    this.rimLight.intensity = theme.isLight ? 0.45 : 0.55;
    this.renderer.toneMappingExposure = theme.isLight ? 0.96 : 1.12;
    if (this.active) this.renderer.render(this.scene, this.camera);
  }

  setFilters(category: EventCategory | 'all', month: number | null): void {
    this.activeCategory = category;
    this.activeMonth = month;
    const activeIds = new Set<string>();
    for (const b of this.beacons) {
      const catOk = category === 'all' || b.event.category === category;
      const monthOk = month === null || b.event.month === month;
      b.visibleByFilter = catOk && monthOk;
      b.group.visible = b.visibleByFilter;
      if (b.visibleByFilter) activeIds.add(b.event.id);
    }
    for (const arc of this.arcs) {
      const show = activeIds.has(arc.fromId) && activeIds.has(arc.toId);
      arc.line.visible = show;
      arc.material.opacity = category === 'all' ? 0.18 : 0.46;
    }
  }

  setSelectedEvent(eventId: string | null, flyTo = true): void {
    this.selectedId = eventId;
    if (!eventId) {
      this.autoRotate = true;
      return;
    }
    const target = this.beacons.find((b) => b.event.id === eventId);
    if (!target) return;
    this.autoRotate = false;
    if (flyTo) {
      this.earthPivot.updateMatrixWorld(true);
      const offsetLng = this.isMobile() ? 0 : 12;
      const offsetLat = this.isMobile() ? -14 : 2;
      const localTarget = latLngToVector3(target.event.lat + offsetLat, target.event.lng + offsetLng, 1);
      const worldTarget = localTarget.applyQuaternion(this.earthPivot.quaternion).normalize();

      this.flyActive = true;
      this.flyProgress = 0;
      this.flyStartDir.copy(this.camera.position).normalize();
      this.flyStartDist = this.camera.position.length();
      this.flyEndDist = this.isMobile() ? 5.65 : 4.75;
      this.flyEndDir.copy(worldTarget);
    }
  }

  resetView(): void {
    this.selectedId = null;
    this.autoRotate = true;
    this.flyActive = true;
    this.flyProgress = 0;
    this.flyStartDir.copy(this.camera.position).normalize();
    this.flyStartDist = this.camera.position.length();
    this.flyEndDist = this.isMobile() ? 8.3 : 6.25;
    const localHome = latLngToVector3(24, 108, 1);
    this.flyEndDir.copy(localHome.applyQuaternion(this.earthPivot.quaternion)).normalize();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.handleResize();
      this.lastTime = performance.now();
      this.renderer.render(this.scene, this.camera);
    }
  }

  getDiagnostics() {
    return {
      frame: this.frameCount,
      theme: this.currentTheme.id,
      selectedId: this.selectedId,
      activeCategory: this.activeCategory,
      activeMonth: this.activeMonth,
      visibleBeacons: this.beacons.filter((b) => b.visibleByFilter).length,
      isNasaPhoto: Boolean(this.globeTextures.isNasaPhoto),
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }

  getEventScreenPoint(eventId: string): { x: number; y: number } | null {
    const b = this.beacons.find((item) => item.event.id === eventId);
    if (!b || !b.visibleByFilter) return null;
    const worldPos = new THREE.Vector3();
    b.headMesh.getWorldPosition(worldPos);
    const proj = worldPos.project(this.camera);
    if (proj.z > 1) return null;
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (proj.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-proj.y * 0.5 + 0.5) * rect.height,
    };
  }

  private pickEvent(clientX: number, clientY: number): BeaconEntry | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const targets = this.beacons.filter((b) => b.visibleByFilter).map((b) => b.hitMesh);
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData.eventId as string | undefined;
    return this.beacons.find((b) => b.event.id === id) ?? null;
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.isDragging = false;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.active) return;
    const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (e.buttons > 0 && moveDist > 5) {
      this.isDragging = true;
      this.callbacks.onHoverEvent(null, 0, 0);
      return;
    }
    if (e.pointerType === 'touch') return;
    const hit = this.pickEvent(e.clientX, e.clientY);
    this.hoveredId = hit?.event.id ?? null;
    this.canvas.style.cursor = hit ? 'pointer' : 'grab';
    this.callbacks.onHoverEvent(hit?.event ?? null, e.clientX, e.clientY);
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.active) return;
    const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (this.isDragging || moveDist > 7) return;
    const hit = this.pickEvent(e.clientX, e.clientY);
    if (hit) this.callbacks.onSelectEvent(hit.event);
  };

  private readonly handleResize = (): void => {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('resize', this.handleResize);
  }

  private readonly loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    if (!this.active) return;
    const delta = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += delta;
    this.frameCount += 1;

    // Real planetary rotation through fixed sunlight + independent swirling clouds!
    if (this.autoRotate && !this.flyActive) {
      this.earthPivot.rotation.y += delta * 0.065;
    }
    this.cloudMesh.rotation.y += delta * 0.014;

    if (this.flyActive) {
      this.flyProgress = Math.min(1, this.flyProgress + delta * 1.15);
      const ease = 1 - Math.pow(1 - this.flyProgress, 3);
      const curDir = new THREE.Vector3().copy(this.flyStartDir).lerp(this.flyEndDir, ease).normalize();
      const curDist = THREE.MathUtils.lerp(this.flyStartDist, this.flyEndDist, ease);
      this.camera.position.copy(curDir).multiplyScalar(curDist);
      if (this.flyProgress >= 1) this.flyActive = false;
    }

    this.controls.update();
    this.orbitRingA.rotation.z = this.elapsed * 0.14;
    this.orbitRingB.rotation.z = -this.elapsed * 0.11;
    this.starfield.points.rotation.y = this.elapsed * 0.004;

    for (const b of this.beacons) {
      if (!b.visibleByFilter) continue;
      const isSelected = b.event.id === this.selectedId;
      const isHovered = b.event.id === this.hoveredId;
      const t = (this.elapsed * (isSelected ? 1.5 : 0.7) + b.phase) % 1;
      b.pulseRing.scale.setScalar(0.8 + t * (isSelected ? 2.8 : 1.75));
      (b.pulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * (isSelected ? 0.95 : 0.55);
      const headScale = isSelected ? 1.48 : isHovered ? 1.25 : 1.0;
      b.headMesh.scale.setScalar(headScale);
      (b.headMesh.material as THREE.MeshBasicMaterial).color.set(isSelected ? this.currentTheme.selectedPinColor : b.baseColor);
      b.haloSprite.scale.setScalar((0.14 + b.event.importance * 0.03) * (isSelected ? 1.85 : isHovered ? 1.35 : 1.0));
      b.haloSprite.material.opacity = isSelected ? 0.95 : 0.65;
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('resize', this.handleResize);
    this.controls.dispose();
    this.globeTextures.dispose();
    this.starfield.dispose();
    this.milkyWay.dispose();
    this.glowTex.dispose();
    this.disposeEnv();
    this.renderer.dispose();
  }
}
