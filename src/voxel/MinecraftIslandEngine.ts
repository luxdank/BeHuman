import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { voxelAudio } from './audio';
import {
  createInitialEcoState,
  EcoMetrics,
  getOreRewardForBlock,
  HumanGender,
  HumanPersonality,
  MapTool,
  MobRoutine,
  OreCounts,
  Season,
  SEASON_ORDER,
  SocialRole,
  stepEcosystem,
} from './ecoSimulation';
import { buildMinecraftIsland, IslandSceneData } from './islandBuilder';
import { DeathCause, MobActor, MobManager, MobType } from './mobs';
import { SeaFishManager } from './seaFish';
import { createVoxelTextures, VoxelTextureSet } from './textures';

export type TimePreset = 'day' | 'sunset' | 'night';
export type CameraPreset = 'overview' | 'tower' | 'waterfall' | 'pond' | 'dock';

export interface SelectedMobInfo {
  id: string;
  type: MobType;
  label: string;
  gender?: HumanGender;
  routine: MobRoutine;
  following: boolean;
  level: 1 | 2 | 3;
  xp: number;
  maxXp: number;
  hp: number;
  energy: number;
  hydration: number;
  happiness: number;
  mood: string;
  isBaby: boolean;
  isSheltered: boolean;
  shelterKind?: 'house' | 'fence';
  wood: number;
  stone: number;
  personality?: HumanPersonality;
  socialRole: SocialRole;
  familyName: string;
  familySize: number;
  partnerLabel?: string;
  parentLabels: string[];
  childrenCount: number;
  isManualLeader?: boolean;
}

export interface EngineCallbacks {
  onSelectMob: (info: SelectedMobInfo | null) => void;
  onMobCountChange: (count: number) => void;
  onEcoUpdate: (metrics: EcoMetrics) => void;
  onOreEarned: (ore: keyof OreCounts, amount: number) => void;
  onTimePresetAutoChange?: (preset: TimePreset) => void;
  onSeasonAutoChange?: (season: Season) => void;
  onStormAutoChange?: (active: boolean) => void;
  onContextLost: (lost: boolean) => void;
}

interface TimeConfig {
  sky: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPos: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  torchIntensity: number;
  starOpacity: number;
  cloudColor: THREE.Color;
}

const TIME_CONFIGS: Record<TimePreset, TimeConfig> = {
  day: {
    sky: new THREE.Color(0x4caeff),
    fogDensity: 0.0085,
    sunColor: new THREE.Color(0xfff4d6),
    sunIntensity: 2.35,
    sunPos: new THREE.Vector3(18, 28, 16),
    hemiSky: new THREE.Color(0x9be0ff),
    hemiGround: new THREE.Color(0x4f7836),
    hemiIntensity: 0.95,
    torchIntensity: 0.6,
    starOpacity: 0.0,
    cloudColor: new THREE.Color(0xffffff),
  },
  sunset: {
    sky: new THREE.Color(0x524c78),
    fogDensity: 0.011,
    sunColor: new THREE.Color(0xff9c5c),
    sunIntensity: 1.85,
    sunPos: new THREE.Vector3(-24, 11, 14),
    hemiSky: new THREE.Color(0xd8879e),
    hemiGround: new THREE.Color(0x3a2d3d),
    hemiIntensity: 0.78,
    torchIntensity: 4.8,
    starOpacity: 0.35,
    cloudColor: new THREE.Color(0xf2b5ba),
  },
  night: {
    sky: new THREE.Color(0x0b1429),
    fogDensity: 0.013,
    sunColor: new THREE.Color(0x88b4ff),
    sunIntensity: 0.85,
    sunPos: new THREE.Vector3(-16, 26, -14),
    hemiSky: new THREE.Color(0x284378),
    hemiGround: new THREE.Color(0x131d2b),
    hemiIntensity: 0.55,
    torchIntensity: 6.5,
    starOpacity: 0.95,
    cloudColor: new THREE.Color(0x415375),
  },
};

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: THREE.Vector3; target: THREE.Vector3 }
> = {
  overview: {
    pos: new THREE.Vector3(19, 13.5, 20),
    target: new THREE.Vector3(0, 2.4, 0),
  },
  tower: {
    pos: new THREE.Vector3(4.5, 11.2, 4.5),
    target: new THREE.Vector3(-5, 7.6, -5),
  },
  waterfall: {
    pos: new THREE.Vector3(15.5, 6.2, 6.2),
    target: new THREE.Vector3(7.2, 2.3, -2.0),
  },
  pond: {
    pos: new THREE.Vector3(10.8, 9.2, 3.2),
    target: new THREE.Vector3(4.8, 4.0, -3.0),
  },
  dock: {
    pos: new THREE.Vector3(10.2, 4.8, 17.5),
    target: new THREE.Vector3(3.2, 1.5, 11.2),
  },
};

const TOOL_CURSOR_COLORS: Record<MapTool, number> = {
  inspect: 0xffffff,
  grass: 0x55ff55,
  oak_tree: 0x3da832,
  cherry_tree: 0xf89bd3,
  flower: 0xffde3b,
  food: 0xf59e0b,
  water: 0x55ffff,
  stone: 0xcccccc,
  sand: 0xead89b,
  torch: 0xffd700,
  mine: 0xffaa33,
  fire: 0xff5500,
  lightning: 0x7df9ff,
  expand: 0x4ade80,
};

const STORM_SKY = new THREE.Color(0x28354a);
const WINTER_STORM_SKY = new THREE.Color(0x6e85a3);
const STORM_SUN = new THREE.Color(0x7a92b8);
const STORM_CLOUD = new THREE.Color(0x4b5a70);
const WINTER_CLOUD = new THREE.Color(0xd7e4f2);
const RAIN_COLOR = new THREE.Color(0x99dcff);
const SNOW_COLOR = new THREE.Color(0xf0f8ff);

const SEASON_SKY_DAY: Record<Season, THREE.Color> = {
  spring: new THREE.Color(0x4caeff),
  summer: new THREE.Color(0x3ea4ff),
  autumn: new THREE.Color(0x6b8eb8),
  winter: new THREE.Color(0xaecce6),
};
const SEASON_SKY_SUNSET: Record<Season, THREE.Color> = {
  spring: new THREE.Color(0x524c78),
  summer: new THREE.Color(0x634b70),
  autumn: new THREE.Color(0x705168),
  winter: new THREE.Color(0x4c5d7d),
};
const SEASON_SKY_NIGHT: Record<Season, THREE.Color> = {
  spring: new THREE.Color(0x0b1429),
  summer: new THREE.Color(0x0b162e),
  autumn: new THREE.Color(0x111626),
  winter: new THREE.Color(0x142238),
};

// Module-scope pre-allocated scratch math objects (zero GC in loop)
const _dummy = new THREE.Object3D();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _color = new THREE.Color();

interface BurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: number;
}

export class MinecraftIslandEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;

  private textures: VoxelTextureSet;
  private island: IslandSceneData;
  private mobs: MobManager;
  private seaFish: SeaFishManager;
  private envRT: THREE.WebGLRenderTarget;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private starPoints: THREE.Points;
  private starMat: THREE.PointsMaterial;

  // Hover block cursor
  private hoverCursor: THREE.LineSegments;
  private hoverCursorMat: THREE.LineBasicMaterial;
  private expandTargets: THREE.Object3D[];
  private lastHoverCheck = 0;

  // Burst particle pool
  private burstInstanced: THREE.InstancedMesh;
  private burstPool: BurstParticle[];

  // Weather: 3D Rain/Snow & Lightning Strike FX + Seasonal Ambient Particles
  private rainInstanced: THREE.InstancedMesh;
  private rainMat: THREE.MeshBasicMaterial;
  private rainDrops: Array<{ x: number; y: number; z: number; speed: number }>;
  private seasonParticlesInstanced: THREE.InstancedMesh;
  private seasonParticles: Array<{
    x: number;
    y: number;
    z: number;
    phase: number;
    speedY: number;
    drift: number;
  }>;
  private lightningGroup: THREE.Group;
  private lightningMat: THREE.MeshBasicMaterial;
  private lightningLight: THREE.PointLight;
  private lightningFlash = 0;
  private stormActive = false;
  private stormLightningTimer = 4.5;

  // State
  private timePreset: TimePreset = 'day';
  private autoCycle = true;
  private cycleAccumulator = 0;
  private season: Season = 'spring';
  private autoSeason = true;
  private seasonAccumulator = 0;
  private ecoMetrics: EcoMetrics;
  private ecoTimer = 0;
  private activeTool: MapTool = 'inspect';
  private cameraTransitionActive = false;
  private targetCamPos = new THREE.Vector3();
  private targetLookAt = new THREE.Vector3();
  private followingMobId: string | null = null;
  private selectedMobId: string | null = null;

  // Loop
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.ecoMetrics = createInitialEcoState().metrics;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Scene & Studio Environment
    this.scene = new THREE.Scene();
    const dayCfg = TIME_CONFIGS.day;
    this.scene.background = dayCfg.sky.clone();
    this.fog = new THREE.FogExp2(dayCfg.sky.getHex(), dayCfg.fogDensity);
    this.scene.fog = this.fog;

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmremGenerator.dispose();

    // Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.25, 240);
    this.camera.position.copy(CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(CAMERA_PRESETS.overview.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 62;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minPolarAngle = 0.12;
    this.controls.autoRotateSpeed = 0.75;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });

    // Lighting Rig
    this.sunLight = new THREE.DirectionalLight(
      dayCfg.sunColor.getHex(),
      dayCfg.sunIntensity,
    );
    this.sunLight.position.copy(dayCfg.sunPos);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 70;
    const d = 26;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight(
      dayCfg.hemiSky.getHex(),
      dayCfg.hemiGround.getHex(),
      dayCfg.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0xa3d2ff, 0.45);
    this.rimLight.position.set(-20, 14, -22);
    this.scene.add(this.rimLight);

    // Night Sky Stars
    const starCount = 260;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 95;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi) + 8;
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(starPositions, 3),
    );
    this.starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.9,
      transparent: true,
      opacity: 0,
      fog: false,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.scene.add(this.starPoints);

    // Procedural Textures, Island & Mobs
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createVoxelTextures(maxAniso);
    this.island = buildMinecraftIsland(this.textures, this.isSoftwareGl);
    this.scene.add(this.island.root);
    this.expandTargets = [...this.island.interactiveBlocks, this.island.oceanMesh];

    // Hover wireframe block cursor
    const cursorGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04));
    this.hoverCursorMat = new THREE.LineBasicMaterial({
      color: 0x55ff55,
      transparent: true,
      opacity: 0.95,
    });
    this.hoverCursor = new THREE.LineSegments(cursorGeo, this.hoverCursorMat);
    this.hoverCursor.visible = false;
    this.scene.add(this.hoverCursor);

    this.mobs = new MobManager(this.textures, maxAniso, this.isSoftwareGl);
    this.mobs.spawnInitialPopulation(
      this.island.walkableCells,
      this.island.pondCells,
    );
    this.scene.add(this.mobs.group);

    this.seaFish = new SeaFishManager(this.isSoftwareGl);
    this.seaFish.spawnInitialSchool(16);
    this.scene.add(this.seaFish.group);

    this.callbacks.onMobCountChange(this.mobs.actors.length);
    this.callbacks.onEcoUpdate(this.ecoMetrics);

    // Burst particle pool for click feedback
    const burstCount = 48;
    const burstGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const burstMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      emissive: 0x222222,
    });
    this.burstInstanced = new THREE.InstancedMesh(
      burstGeo,
      burstMat,
      burstCount,
    );
    this.burstInstanced.frustumCulled = false;
    this.burstPool = Array.from({ length: burstCount }, () => ({
      active: false,
      x: 0,
      y: -50,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.7,
      color: 0xffffff,
    }));
    _dummy.position.set(0, -50, 0);
    _dummy.scale.setScalar(0.001);
    _dummy.updateMatrix();
    _color.setHex(0xffffff);
    for (let i = 0; i < burstCount; i++) {
      this.burstInstanced.setMatrixAt(i, _dummy.matrix);
      this.burstInstanced.setColorAt(i, _color);
    }
    this.burstInstanced.instanceMatrix.needsUpdate = true;
    if (this.burstInstanced.instanceColor) {
      this.burstInstanced.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.burstInstanced);

    // 3D Rain / Blizzard Streaks (InstancedMesh)
    const rainCount = 240;
    const rainGeo = new THREE.BoxGeometry(0.045, 0.72, 0.045);
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0x99dcff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.rainInstanced = new THREE.InstancedMesh(rainGeo, this.rainMat, rainCount);
    this.rainInstanced.frustumCulled = false;
    this.rainInstanced.visible = false;
    this.rainDrops = Array.from({ length: rainCount }, () => ({
      x: (Math.random() - 0.5) * 28,
      y: 2 + Math.random() * 20,
      z: (Math.random() - 0.5) * 28,
      speed: 20 + Math.random() * 8,
    }));
    this.scene.add(this.rainInstanced);

    // 3D Seasonal Ambient Particles (snowflakes / autumn leaves / summer fireflies / spring blossoms)
    const seasonPCount = 150;
    const seasonPGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const seasonPMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.seasonParticlesInstanced = new THREE.InstancedMesh(
      seasonPGeo,
      seasonPMat,
      seasonPCount,
    );
    this.seasonParticlesInstanced.frustumCulled = false;
    this.seasonParticles = Array.from({ length: seasonPCount }, () => ({
      x: (Math.random() - 0.5) * 24,
      y: 2 + Math.random() * 14,
      z: (Math.random() - 0.5) * 24,
      phase: Math.random() * Math.PI * 2,
      speedY: 1.0 + Math.random() * 1.4,
      drift: 0.4 + Math.random() * 0.8,
    }));
    _color.setHex(0xffffff);
    for (let i = 0; i < seasonPCount; i++) {
      _dummy.position.set(
        this.seasonParticles[i].x,
        this.seasonParticles[i].y,
        this.seasonParticles[i].z,
      );
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.seasonParticlesInstanced.setMatrixAt(i, _dummy.matrix);
      this.seasonParticlesInstanced.setColorAt(i, _color);
    }
    this.seasonParticlesInstanced.instanceMatrix.needsUpdate = true;
    if (this.seasonParticlesInstanced.instanceColor) {
      this.seasonParticlesInstanced.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.seasonParticlesInstanced);

    // 3D Jagged Lightning Bolt & Flash Light
    this.lightningGroup = new THREE.Group();
    this.lightningGroup.visible = false;
    this.lightningMat = new THREE.MeshBasicMaterial({
      color: 0xb8f8ff,
      transparent: true,
      opacity: 0.95,
    });
    const segGeo = new THREE.BoxGeometry(0.28, 2.2, 0.28);
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(segGeo, this.lightningMat);
      seg.position.set(
        (i % 2 === 0 ? 1 : -1) * (i === 0 ? 0 : 0.35),
        i * 2.0 + 1.0,
        ((i % 3) - 1) * 0.22,
      );
      seg.rotation.z = (i % 2 === 0 ? -1 : 1) * 0.18;
      this.lightningGroup.add(seg);
    }
    this.lightningLight = new THREE.PointLight(0x9beeff, 0, 32, 1.4);
    this.lightningLight.position.set(0, 4, 0);
    this.lightningGroup.add(this.lightningLight);
    this.scene.add(this.lightningGroup);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.tick();
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private handleContextRestored = () => {
    this.callbacks.onContextLost(false);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.activeTool === 'inspect') {
      this.hoverCursor.visible = false;
      return;
    }
    const now = performance.now();
    if (now - this.lastHoverCheck < 40) return;
    this.lastHoverCheck = now;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_pointer, this.camera);

    const targets =
      this.activeTool === 'expand'
        ? this.expandTargets
        : this.island.interactiveBlocks;
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const hit = hits[0];
      if (hit.object === this.island.oceanMesh) {
        const gx = Math.round(hit.point.x);
        const gz = Math.round(hit.point.z);
        if (Math.hypot(gx, gz) <= 21) {
          this.hoverCursor.position.set(gx, 0.5, gz);
          this.hoverCursor.visible = true;
          return;
        }
        this.hoverCursor.visible = false;
        return;
      }
      const block = this.island.lookupBlockFromHit(hit.object, hit.instanceId);
      if (block) {
        this.hoverCursor.position.set(block.x, block.y - 0.5, block.z);
        this.hoverCursor.visible = true;
        return;
      }
    }
    this.hoverCursor.visible = false;
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (dist > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(_pointer, this.camera);

    // If tool is 'inspect', prioritize clicking mobs & sea fish
    if (this.activeTool === 'inspect') {
      const mobHits = this.raycaster.intersectObjects(this.mobs.hitProxies, false);
      if (mobHits.length > 0) {
        const mobId = mobHits[0].object.userData.mobId as string;
        const actor = this.mobs.triggerMobReaction(mobId);
        if (actor) {
          this.selectedMobId = actor.id;
          this.emitBurst(actor.x, actor.y + 0.9, actor.z, 0xffe066, 10);
          voxelAudio.playMobSound(actor.type);
          this.emitSelectedMob(actor);
        }
        return;
      }

      const fishHits = this.raycaster.intersectObjects(
        this.seaFish.hitProxies,
        false,
      );
      if (fishHits.length > 0) {
        const fishId = fishHits[0].object.userData.fishId as string;
        const f = this.seaFish.triggerJump(fishId);
        if (f) {
          this.emitBurst(f.x, 0.45, f.z, 0x7dd3fc, 12);
          voxelAudio.playSplash();
        }
        return;
      }
    }

    // Check terrain blocks (and ocean surface when expanding land)
    const blockTargets =
      this.activeTool === 'expand'
        ? this.expandTargets
        : this.island.interactiveBlocks;
    const blockHits = this.raycaster.intersectObjects(blockTargets, false);
    if (blockHits.length > 0) {
      const hit = blockHits[0];

      if (this.activeTool === 'expand' && hit.object === this.island.oceanMesh) {
        const gx = Math.round(hit.point.x);
        const gz = Math.round(hit.point.z);
        const res = this.island.expandAtWorldPoint(gx, gz);
        if (res.expanded) {
          this.mobs.disperseAcrossIsland(
            this.island.walkableCells,
            this.island.maxLandRadius,
            res.x,
            res.z,
          );
          this.emitBurst(res.x, res.y + 0.45, res.z, 0x4ade80, 14);
          voxelAudio.playBlockTap();
          this.ecoMetrics = {
            ...this.ecoMetrics,
            lastEvent: `Ilha expandida (+${res.addedBlocks} blocos)`,
          };
          this.syncEcoImmediate();
        }
        return;
      }

      const block = this.island.lookupBlockFromHit(hit.object, hit.instanceId);

      if (this.activeTool !== 'inspect' && block) {
        if (this.activeTool === 'lightning') {
          this.triggerLightningAt(block.x, block.y, block.z);
          return;
        }

        const res = this.island.applyToolAt(
          block.x,
          block.y,
          block.z,
          this.activeTool,
        );
        if (res.changed) {
          this.emitBurst(res.x, res.y + 0.35, res.z, res.particleColor, 12);
          voxelAudio.playBlockTap();
          if (this.activeTool === 'expand') {
            this.mobs.disperseAcrossIsland(
              this.island.walkableCells,
              this.island.maxLandRadius,
              res.x,
              res.z,
            );
            this.ecoMetrics = {
              ...this.ecoMetrics,
              lastEvent: 'Costa da ilha expandida',
            };
          } else if (this.activeTool === 'mine' && res.minedKind) {
            if (res.minedKind === 'stone' || res.minedKind === 'stoneBrick' || res.minedKind === 'coalOre') {
              const builder = this.mobs.actors.find((a) => a.type === 'human' && !a.isBaby);
              if (builder) builder.stone += 1;
            } else if (res.minedKind === 'oakLog') {
              const builder = this.mobs.actors.find((a) => a.type === 'human' && !a.isBaby);
              if (builder) builder.wood += 1;
            }
            const ore = getOreRewardForBlock(res.minedKind);
            if (ore) {
              this.callbacks.onOreEarned(ore, 2);
            }
          }
          this.syncEcoImmediate();
        }
        return;
      }

      const pt = hit.point;
      this.emitBurst(pt.x, pt.y + 0.15, pt.z, 0x72e053, 8);
      voxelAudio.playBlockTap();
      if (this.selectedMobId) {
        this.selectedMobId = null;
        this.followingMobId = null;
        this.callbacks.onSelectMob(null);
      }
    }
  };

  private getHumanResourceTotals(): { wood: number; stone: number } {
    let wood = 0;
    let stone = 0;
    for (let i = 0; i < this.mobs.actors.length; i++) {
      const a = this.mobs.actors[i];
      if (a.type === 'human') {
        wood += a.wood;
        stone += a.stone;
      }
    }
    return { wood, stone };
  }

  private syncEcoImmediate() {
    const resTotals = this.getHumanResourceTotals();
    this.ecoMetrics = stepEcosystem(
      this.ecoMetrics,
      0.8,
      this.island.getTerrainSummary(),
      this.mobs.actors,
      this.timePreset === 'night',
      this.stormActive,
      this.season,
      0,
      this.seaFish.fish.length,
      resTotals.wood,
      resTotals.stone,
    );
    this.callbacks.onEcoUpdate(this.ecoMetrics);
  }

  private recordDeath(mob: MobActor, cause: DeathCause) {
    const causeText: Record<DeathCause, string> = {
      starvation: 'morreu de fome',
      dehydration: 'morreu de sede',
      fire: 'morreu no fogo',
      conflict: 'caiu em conflito',
      old_age: 'faleceu de velhice',
      hunt: 'foi caçado(a)',
    };
    this.island.addGraveAt(mob.x, mob.y, mob.z);
    this.emitBurst(mob.x, mob.y + 0.75, mob.z, 0xd6d3d1, 14);
    voxelAudio.playDeath();
    this.ecoMetrics = {
      ...this.ecoMetrics,
      deathCount: this.ecoMetrics.deathCount + 1,
      lastEvent: `${mob.label} ${causeText[cause]}`,
    };
    if (this.selectedMobId === mob.id) {
      this.selectedMobId = null;
      this.followingMobId = null;
      this.callbacks.onSelectMob(null);
    }
    this.callbacks.onMobCountChange(this.mobs.actors.length);
    this.syncEcoImmediate();
  }

  private emitSelectedMob(actor: MobActor) {
    const familySize = this.mobs.actors.filter(
      (a) => a.familyId === actor.familyId,
    ).length;
    const partnerLabel = actor.partnerId
      ? this.mobs.getActorById(actor.partnerId)?.label
      : undefined;
    const parentLabels = actor.parentIds
      .map((pid) => this.mobs.getActorById(pid)?.label)
      .filter((lbl): lbl is string => Boolean(lbl));

    this.callbacks.onSelectMob({
      id: actor.id,
      type: actor.type,
      label: actor.label,
      gender: actor.gender,
      routine: actor.routine,
      following: this.followingMobId === actor.id,
      level: actor.level,
      xp: Math.round(actor.xp),
      maxXp: actor.maxXp,
      hp: Math.round(actor.hp),
      energy: Math.round(actor.energy),
      hydration: Math.round(actor.hydration),
      happiness: Math.round(actor.happiness),
      mood: actor.mood,
      isBaby: actor.isBaby,
      isSheltered: actor.isSheltered,
      shelterKind: actor.shelterKind,
      wood: actor.wood,
      stone: actor.stone,
      personality: actor.personality,
      socialRole: actor.socialRole,
      familyName: actor.familyName,
      familySize,
      partnerLabel,
      parentLabels,
      childrenCount: actor.childrenIds.length,
      isManualLeader: actor.isManualLeader,
    });
  }

  private emitBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
  ) {
    let spawned = 0;
    for (let i = 0; i < this.burstPool.length && spawned < count; i++) {
      const p = this.burstPool[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.3;
        p.y = y;
        p.z = z + (Math.random() - 0.5) * 0.3;
        p.vx = (Math.random() - 0.5) * 3.4;
        p.vy = 2.0 + Math.random() * 2.5;
        p.vz = (Math.random() - 0.5) * 3.4;
        p.life = 0;
        p.maxLife = 0.55 + Math.random() * 0.25;
        p.color = colorHex;
        spawned++;
      }
    }
  }

  public setActiveTool(tool: MapTool) {
    this.activeTool = tool;
    this.hoverCursorMat.color.setHex(TOOL_CURSOR_COLORS[tool]);
    if (tool === 'inspect') {
      this.hoverCursor.visible = false;
    }
  }

  public setAutoCycle(enabled: boolean) {
    this.autoCycle = enabled;
  }

  public setTimePreset(preset: TimePreset) {
    this.timePreset = preset;
  }

  public setAutoSeason(enabled: boolean) {
    this.autoSeason = enabled;
  }

  public setSeason(season: Season, triggerWeather = true) {
    this.season = season;
    if (triggerWeather) {
      this.applySeasonalWeatherTransition(season);
    }
    this.syncEcoImmediate();
  }

  private applySeasonalWeatherTransition(season: Season) {
    let nextStorm = this.stormActive;
    if (season === 'spring') {
      this.island.bloomIsland();
      nextStorm = Math.random() < 0.35;
    } else if (season === 'summer') {
      nextStorm = false;
    } else if (season === 'autumn') {
      nextStorm = Math.random() < 0.5;
    } else if (season === 'winter') {
      nextStorm = true;
    }
    if (nextStorm !== this.stormActive) {
      this.stormActive = nextStorm;
      this.rainInstanced.visible = nextStorm;
      this.callbacks.onStormAutoChange?.(nextStorm);
    }
  }

  public setCameraPreset(preset: CameraPreset) {
    this.followingMobId = null;
    const cfg = CAMERA_PRESETS[preset];
    this.targetCamPos.copy(cfg.pos);
    this.targetLookAt.copy(cfg.target);
    this.cameraTransitionActive = true;
    if (this.selectedMobId) {
      const a = this.mobs.getActorById(this.selectedMobId);
      if (a) this.emitSelectedMob(a);
    }
  }

  public setAutoRotate(enabled: boolean) {
    this.controls.autoRotate = this.isSoftwareGl ? false : enabled;
  }

  public toggleFollowSelectedMob() {
    if (!this.selectedMobId) return;
    if (this.followingMobId === this.selectedMobId) {
      this.followingMobId = null;
    } else {
      this.followingMobId = this.selectedMobId;
      this.cameraTransitionActive = false;
    }
    const actor = this.mobs.getActorById(this.selectedMobId);
    if (actor) this.emitSelectedMob(actor);
  }

  public deselectMob() {
    this.selectedMobId = null;
    this.followingMobId = null;
    this.callbacks.onSelectMob(null);
  }

  public jumpSelectedMob() {
    if (!this.selectedMobId) return;
    const actor = this.mobs.triggerMobReaction(this.selectedMobId);
    if (actor) {
      this.emitBurst(actor.x, actor.y + 0.9, actor.z, 0xffe066, 10);
      voxelAudio.playMobSound(actor.type);
    }
  }

  public feedSelectedMob() {
    if (!this.selectedMobId) return;
    const res = this.mobs.feedMob(this.selectedMobId);
    if (res) {
      this.emitBurst(res.actor.x, res.actor.y + 0.95, res.actor.z, 0xf59e0b, 14);
      voxelAudio.playFeed();
      if (res.evolved) {
        this.emitBurst(res.actor.x, res.actor.y + 1.2, res.actor.z, 0xffd700, 14);
        voxelAudio.playEvolve();
      }
      this.emitSelectedMob(res.actor);
      this.syncEcoImmediate();
    }
  }

  public setSelectedMobRoutine(routine: MobRoutine, applyToSpecies = false) {
    if (!this.selectedMobId) return;
    const actor = this.mobs.setMobRoutine(
      this.selectedMobId,
      routine,
      applyToSpecies,
    );
    if (actor) {
      this.emitBurst(actor.x, actor.y + 1.0, actor.z, 0x55ffff, 12);
      voxelAudio.playMobSound(actor.type);
      this.emitSelectedMob(actor);
    }
  }

  public setSelectedMobPersonality(
    personality: HumanPersonality,
    applyToAll = false,
  ) {
    if (!this.selectedMobId) return;
    const actor = this.mobs.setHumanPersonality(
      this.selectedMobId,
      personality,
      applyToAll,
    );
    if (actor) {
      this.emitBurst(actor.x, actor.y + 1.1, actor.z, 0xffd166, 12);
      voxelAudio.playMobSound('human');
      this.emitSelectedMob(actor);
      this.syncEcoImmediate();
    }
  }

  public encourageSelectedMobBreeding() {
    if (!this.selectedMobId) return;
    const res = this.mobs.encourageBreeding(this.selectedMobId);
    if (res.baby) {
      this.emitBurst(res.baby.x, res.baby.y + 0.9, res.baby.z, 0xff5599, 16);
      voxelAudio.playBreed();
      this.callbacks.onMobCountChange(this.mobs.actors.length);
      this.syncEcoImmediate();
    } else if (res.paired) {
      const actor = this.mobs.getActorById(this.selectedMobId);
      if (actor) {
        this.emitBurst(actor.x, actor.y + 0.9, actor.z, 0xff88bb, 10);
        voxelAudio.playMobSound(actor.type);
      }
    }
    const actor = this.mobs.getActorById(this.selectedMobId);
    if (actor) this.emitSelectedMob(actor);
  }

  public setGlobalRoutinePreset(
    mode: 'all_graze' | 'all_rest' | 'all_roam' | 'safe_mode',
  ) {
    this.mobs.setRoutinePreset(mode);
    voxelAudio.playBlockTap();
    if (this.selectedMobId) {
      const actor = this.mobs.getActorById(this.selectedMobId);
      if (actor) this.emitSelectedMob(actor);
    }
  }

  public setStormActive(active: boolean) {
    this.stormActive = active;
    this.rainInstanced.visible = active;
    if (active) {
      this.stormLightningTimer = 1.6;
      const c =
        this.island.walkableCells[
          Math.floor(Math.random() * this.island.walkableCells.length)
        ];
      if (c) {
        this.triggerLightningAt(c.x, c.y, c.z);
      }
    }
    this.syncEcoImmediate();
  }

  public triggerLightningAt(x: number, y: number, z: number) {
    this.lightningGroup.position.set(x, y, z);
    this.lightningGroup.rotation.y = Math.random() * Math.PI * 2;
    this.lightningGroup.visible = true;
    this.lightningFlash = 1.0;
    this.lightningLight.intensity = 18;
    this.emitBurst(x, y + 0.6, z, 0x88f4ff, 18);
    voxelAudio.playThunder();

    if (!this.stormActive && Math.random() < 0.72) {
      this.island.igniteAt(Math.round(x), Math.round(z));
    }

    const { evolvedMobs } = this.mobs.shockMobsNear(x, z, 4.4);
    for (const ev of evolvedMobs) {
      this.emitBurst(ev.x, ev.y + 1.2, ev.z, 0xffd700, 16);
      voxelAudio.playEvolve();
    }
    if (this.selectedMobId) {
      const a = this.mobs.getActorById(this.selectedMobId);
      if (a) this.emitSelectedMob(a);
    }
    this.syncEcoImmediate();
  }

  public triggerLightningStorm() {
    const cells = this.island.walkableCells;
    if (cells.length === 0) return;
    const c = cells[Math.floor(Math.random() * cells.length)];
    this.triggerLightningAt(c.x, c.y, c.z);
  }

  public extinguishAllFires() {
    const count = this.island.extinguishAllFires();
    if (count > 0) {
      this.emitBurst(0, 4.5, 0, 0x55ffff, 18);
      voxelAudio.playBlockTap();
      this.syncEcoImmediate();
    }
  }

  public triggerBloom() {
    const added = this.island.bloomIsland();
    if (added > 0) {
      this.emitBurst(0, 4.5, 0, 0xf89bd3, 20);
      voxelAudio.playEvolve();
      this.syncEcoImmediate();
    }
  }

  public expandIslandRing() {
    const res = this.island.expandIslandRing();
    if (res.expanded) {
      const r = res.newRadius;
      this.mobs.disperseAcrossIsland(this.island.walkableCells, r);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        this.emitBurst(Math.cos(angle) * r, 1.3, Math.sin(angle) * r, 0x4ade80, 8);
      }
      voxelAudio.playEvolve();
      this.ecoMetrics = {
        ...this.ecoMetrics,
        lastEvent: `Ilha expandida (+${res.addedBlocks} blocos)`,
      };
      this.syncEcoImmediate();
    }
  }

  public evolveSelectedMob() {
    if (!this.selectedMobId) return;
    const res = this.mobs.grantMobXp(this.selectedMobId, 55);
    if (res) {
      this.emitBurst(
        res.actor.x,
        res.actor.y + 1.1,
        res.actor.z,
        res.evolved ? 0xffd700 : 0x55ffaa,
        res.evolved ? 18 : 10,
      );
      if (res.evolved) {
        voxelAudio.playEvolve();
      } else {
        voxelAudio.playMobSound(res.actor.type);
      }
      this.emitSelectedMob(res.actor);
      this.syncEcoImmediate();
    }
  }

  public evolveAllMobs() {
    const evolved = this.mobs.evolveAll();
    voxelAudio.playEvolve();
    for (const m of this.mobs.actors) {
      this.emitBurst(m.x, m.y + 1.1, m.z, evolved > 0 ? 0xffd700 : 0x55ffaa, 8);
    }
    if (this.selectedMobId) {
      const a = this.mobs.getActorById(this.selectedMobId);
      if (a) this.emitSelectedMob(a);
    }
    this.syncEcoImmediate();
  }

  public promoteSelectedMobToLeader() {
    if (!this.selectedMobId) return;
    const actor = this.mobs.promoteToLeader(this.selectedMobId);
    if (actor) {
      this.emitBurst(actor.x, actor.y + 1.25, actor.z, 0xfacc15, 18);
      voxelAudio.playEvolve();
      this.ecoMetrics = {
        ...this.ecoMetrics,
        lastEvent: `${actor.label} agora lidera ${actor.familyName}`,
      };
      this.emitSelectedMob(actor);
      this.syncEcoImmediate();
    }
  }

  public gatherFamilies() {
    this.mobs.gatherFamilies();
    voxelAudio.playMobSound('human');
    for (const a of this.mobs.actors) {
      if (a.socialRole === 'leader') {
        this.emitBurst(a.x, a.y + 1.2, a.z, 0xfacc15, 12);
      }
    }
    this.ecoMetrics = {
      ...this.ecoMetrics,
      lastEvent: 'Famílias reunidas na ilha!',
    };
    if (this.selectedMobId) {
      const a = this.mobs.getActorById(this.selectedMobId);
      if (a) this.emitSelectedMob(a);
    }
    this.syncEcoImmediate();
  }

  public spawnMob(
    type: MobType,
    personality?: HumanPersonality,
    gender?: HumanGender,
  ): MobActor {
    let x = 0;
    let y = 3;
    let z = 0;

    if (type === 'bee') {
      const angle = Math.random() * Math.PI * 2;
      const dist = 2 + Math.random() * Math.max(4, this.island.maxLandRadius * 0.65);
      x = Math.cos(angle) * dist;
      y = 4.2 + Math.random() * 0.8;
      z = Math.sin(angle) * dist;
    } else if (type === 'frog' && this.island.pondCells.length > 0) {
      const c =
        this.island.pondCells[
          Math.floor(Math.random() * this.island.pondCells.length)
        ];
      x = c.x;
      y = c.y;
      z = c.z;
    } else {
      const cells = this.island.walkableCells;
      let chosen = cells[Math.floor(Math.random() * cells.length)];
      let bestSep = -1;
      const tries = Math.min(18, cells.length);
      for (let t = 0; t < tries; t++) {
        const cand = cells[Math.floor(Math.random() * cells.length)];
        if (!cand) continue;
        let minSep = 20;
        for (const a of this.mobs.actors) {
          const ds = Math.hypot(a.x - cand.x, a.z - cand.z);
          if (ds < minSep) minSep = ds;
        }
        if (minSep > bestSep) {
          bestSep = minSep;
          chosen = cand;
        }
      }
      if (chosen) {
        x = chosen.x;
        y = chosen.y;
        z = chosen.z;
      }
    }

    const actor = this.mobs.spawnMob(type, x, y, z, { personality, gender });
    actor.hopVelY = 3.4;
    this.emitBurst(x, y + 0.7, z, 0xffd166, 12);
    voxelAudio.playMobSound(type);
    this.callbacks.onMobCountChange(this.mobs.actors.length);

    this.selectedMobId = actor.id;
    this.emitSelectedMob(actor);
    this.syncEcoImmediate();
    return actor;
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 0. Auto Day/Sunset/Night Cycle (28s full day)
    let dayDelta = 0;
    if (this.autoCycle) {
      this.cycleAccumulator += dt;
      const cycleLen = 28;
      const phase = (this.cycleAccumulator % cycleLen) / cycleLen;
      const nextPreset: TimePreset =
        phase < 0.55 ? 'day' : phase < 0.75 ? 'sunset' : 'night';
      if (nextPreset !== this.timePreset) {
        this.timePreset = nextPreset;
        this.callbacks.onTimePresetAutoChange?.(nextPreset);
      }
      dayDelta = dt / cycleLen;
    }

    // 0b. Auto Seasonal Cycle (every 24s -> Primavera -> Verão -> Outono -> Inverno)
    if (this.autoSeason) {
      this.seasonAccumulator += dt;
      const seasonLen = 24;
      const idx =
        Math.floor(this.seasonAccumulator / seasonLen) % SEASON_ORDER.length;
      const nextSeason = SEASON_ORDER[idx];
      if (nextSeason !== this.season) {
        this.season = nextSeason;
        this.applySeasonalWeatherTransition(nextSeason);
        this.callbacks.onSeasonAutoChange?.(nextSeason);
        this.syncEcoImmediate();
      }
    }

    // 0c. Ecosystem step at 2Hz (outside React render hot-path)
    this.ecoTimer += dt;
    if (this.ecoTimer >= 0.5) {
      const stepDt = this.ecoTimer;
      this.ecoTimer = 0;
      const resTotals = this.getHumanResourceTotals();
      this.ecoMetrics = stepEcosystem(
        this.ecoMetrics,
        stepDt,
        this.island.getTerrainSummary(),
        this.mobs.actors,
        this.timePreset === 'night',
        this.stormActive,
        this.season,
        dayDelta * 14,
        this.seaFish.fish.length,
        resTotals.wood,
        resTotals.stone,
      );
      this.callbacks.onEcoUpdate(this.ecoMetrics);

      if (this.selectedMobId) {
        const sel = this.mobs.getActorById(this.selectedMobId);
        if (sel) this.emitSelectedMob(sel);
      }
    }

    // 1. Update Ocean Waves, Seasonal Foliage Tint, Graves & Waterfall Texture Scroll
    this.island.oceanUniforms.uTime.value = elapsed;
    this.island.waterfallTexture.offset.y = -(elapsed * 1.4) % 1;
    this.island.stepSeasonFoliage(dt, this.season);
    this.island.stepGraves(dt);

    // 1b. Update Active Fires & Storm Rain / Winter Snow Blizzard & Lightning
    this.island.stepFires(dt, elapsed, this.stormActive && this.season !== 'winter');

    if (this.stormActive) {
      const isWinter = this.season === 'winter';
      this.rainMat.color.lerp(isWinter ? SNOW_COLOR : RAIN_COLOR, 1 - Math.exp(-5 * dt));
      const speedMult = isWinter ? 0.36 : 1.0;

      for (let i = 0; i < this.rainDrops.length; i++) {
        const rd = this.rainDrops[i];
        rd.y -= rd.speed * speedMult * dt;
        if (isWinter) {
          rd.x += Math.sin(elapsed * 1.8 + i) * 0.8 * dt;
        }
        if (rd.y < 0.3) {
          rd.y = 18 + Math.random() * 6;
          rd.x = (Math.random() - 0.5) * 26;
          rd.z = (Math.random() - 0.5) * 26;
        }
        _dummy.position.set(rd.x, rd.y, rd.z);
        _dummy.rotation.set(0, 0, isWinter ? 0.22 : 0.08);
        _dummy.scale.set(isWinter ? 2.1 : 1, isWinter ? 0.28 : 1, isWinter ? 2.1 : 1);
        _dummy.updateMatrix();
        this.rainInstanced.setMatrixAt(i, _dummy.matrix);
      }
      this.rainInstanced.instanceMatrix.needsUpdate = true;

      if (!isWinter) {
        this.stormLightningTimer -= dt;
        if (this.stormLightningTimer <= 0) {
          this.stormLightningTimer = 5.5 + Math.random() * 5.0;
          const cells = this.island.walkableCells;
          if (cells.length > 0) {
            const c = cells[Math.floor(Math.random() * cells.length)];
            this.triggerLightningAt(c.x, c.y, c.z);
          }
        }
      }
    }

    // 1c. Seasonal Ambient Particles (Snow / Falling Autumn Leaves / Fireflies / Blossoms)
    for (let i = 0; i < this.seasonParticles.length; i++) {
      const sp = this.seasonParticles[i];
      if (this.season === 'winter') {
        sp.y -= sp.speedY * 1.45 * dt;
        sp.x += Math.sin(elapsed * 1.5 + sp.phase) * sp.drift * dt;
        if (sp.y < 0.4) sp.y = 15 + (i % 4);
        _dummy.scale.set(0.95, 0.95, 0.95);
        _color.setHex(i % 2 === 0 ? 0xffffff : 0xd6efff);
      } else if (this.season === 'autumn') {
        sp.y -= sp.speedY * 1.15 * dt;
        sp.x += Math.cos(elapsed * 1.8 + sp.phase) * sp.drift * 1.5 * dt;
        sp.z += Math.sin(elapsed * 1.4 + sp.phase) * sp.drift * 0.9 * dt;
        if (sp.y < 0.6) {
          sp.y = 13 + (i % 5);
          sp.x = (Math.random() - 0.5) * 22;
        }
        _dummy.scale.set(1.2, 0.45, 0.9);
        _color.setHex(i % 3 === 0 ? 0xe67e22 : i % 3 === 1 ? 0xd35400 : 0xf1c40f);
      } else if (this.season === 'summer') {
        sp.y += Math.sin(elapsed * 1.8 + sp.phase) * 0.6 * dt;
        sp.x += Math.cos(elapsed * 0.9 + sp.phase) * 0.5 * dt;
        const visibleInSummer = i < 65 ? 0.68 : 0.001;
        _dummy.scale.setScalar(visibleInSummer);
        _color.setHex(i % 2 === 0 ? 0xffe46b : 0xffb347);
      } else {
        // Spring blossoms
        sp.y -= sp.speedY * 0.85 * dt;
        sp.x += Math.sin(elapsed * 1.3 + sp.phase) * 0.5 * dt;
        if (sp.y < 0.8) sp.y = 13 + (i % 4);
        const visibleInSpring = i < 75 ? 0.82 : 0.001;
        _dummy.scale.set(visibleInSpring, visibleInSpring * 0.45, visibleInSpring);
        _color.setHex(i % 2 === 0 ? 0xffb3dc : 0xa6f29b);
      }
      _dummy.position.set(sp.x, sp.y, sp.z);
      _dummy.rotation.set(elapsed + sp.phase, elapsed * 0.7, sp.phase);
      _dummy.updateMatrix();
      this.seasonParticlesInstanced.setMatrixAt(i, _dummy.matrix);
      this.seasonParticlesInstanced.setColorAt(i, _color);
    }
    this.seasonParticlesInstanced.instanceMatrix.needsUpdate = true;
    if (this.seasonParticlesInstanced.instanceColor) {
      this.seasonParticlesInstanced.instanceColor.needsUpdate = true;
    }

    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
      this.lightningMat.opacity = this.lightningFlash;
      this.lightningLight.intensity = this.lightningFlash * 18;
      if (this.lightningFlash <= 0.01) {
        this.lightningGroup.visible = false;
      }
    }

    // 2. Bobbing Rowboat & Drifting Clouds
    this.island.boatGroup.position.y = 0.4 + Math.sin(elapsed * 1.9) * 0.06;
    this.island.boatGroup.rotation.z = Math.sin(elapsed * 1.4) * 0.045;
    this.island.boatGroup.rotation.x = Math.cos(elapsed * 1.6) * 0.035;

    const cloudChildren = this.island.cloudsGroup.children;
    const cloudSpeedMult = this.stormActive ? 2.4 : 1.0;
    for (let i = 0; i < cloudChildren.length; i++) {
      const c = cloudChildren[i];
      c.position.x += dt * (0.45 + (i % 3) * 0.12) * cloudSpeedMult;
      if (c.position.x > 42) c.position.x = -42;
    }

    // 3. Cherry Blossom Petals
    for (let i = 0; i < this.island.petalStates.length; i++) {
      const p = this.island.petalStates[i];
      p.y -= p.speedY * dt;
      p.x = p.baseX + Math.sin(elapsed * 1.4 + p.phase) * 0.6;
      p.z = p.baseZ + Math.cos(elapsed * 1.1 + p.phase) * 0.5;
      if (p.y < 1.2) {
        p.y = 5.6 + (i % 4) * 0.4;
      }
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(elapsed + p.phase, elapsed * 0.8, p.phase);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.island.petalsInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.island.petalsInstanced.instanceMatrix.needsUpdate = true;

    // 4. Waterfall Splash Mist
    for (let i = 0; i < this.island.splashStates.length; i++) {
      const s = this.island.splashStates[i];
      s.life += dt * 1.4;
      if (s.life > 1) {
        s.life = 0;
        s.x = 8.1 + (Math.random() - 0.5) * 0.7;
        s.y = 0.42;
        s.z = -2 + (Math.random() - 0.5) * 0.9;
        s.vx = (Math.random() - 0.25) * 1.1;
        s.vy = 1.2 + Math.random() * 1.0;
        s.vz = (Math.random() - 0.5) * 1.0;
      }
      s.vy -= 4.2 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.35, s.y + s.vy * dt);
      s.z += s.vz * dt;
      const sc = Math.sin(s.life * Math.PI) * 1.1;
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(s.life * 2, s.life * 2, 0);
      _dummy.scale.setScalar(Math.max(0.01, sc));
      _dummy.updateMatrix();
      this.island.splashInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.island.splashInstanced.instanceMatrix.needsUpdate = true;

    // 5. Burst Particle Pool
    let burstDirty = false;
    for (let i = 0; i < this.burstPool.length; i++) {
      const b = this.burstPool[i];
      if (!b.active) continue;
      burstDirty = true;
      b.life += dt;
      if (b.life >= b.maxLife) {
        b.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.burstInstanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      b.vy -= 9.5 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      const s = 1 - b.life / b.maxLife;
      _dummy.position.set(b.x, b.y, b.z);
      _dummy.rotation.set(b.life * 6, b.life * 4, 0);
      _dummy.scale.setScalar(Math.max(0.01, s));
      _dummy.updateMatrix();
      this.burstInstanced.setMatrixAt(i, _dummy.matrix);
      _color.setHex(b.color);
      this.burstInstanced.setColorAt(i, _color);
    }
    if (burstDirty) {
      this.burstInstanced.instanceMatrix.needsUpdate = true;
      if (this.burstInstanced.instanceColor) {
        this.burstInstanced.instanceColor.needsUpdate = true;
      }
    }

    // 6. Update Sea Fish & Island Mobs (Survival, Death, Breeding, Human Personalities & Evolution)
    this.seaFish.update(
      dt,
      elapsed,
      this.stormActive,
      (fx, fy, fz) => {
        this.emitBurst(fx, fy, fz, 0x99dcff, 5);
      },
      this.island.maxLandRadius + 1.4,
    );

    this.mobs.update(
      dt,
      elapsed,
      this.island.walkableCells,
      this.island.grassCells,
      this.island.pondCells,
      this.island.flowerCells,
      this.island.foodCells,
      this.island.treeCells,
      this.island.stoneCells,
      this.island.shoreCells,
      this.island.plantableCells,
      this.island.shelters,
      this.island.torchPositions,
      this.island.firePositions,
      this.stormActive,
      this.season,
      this.island.maxLandRadius,
      this.island.getSurfaceHeight,
      {
        onAutoEvolve: (evolvedActor) => {
          this.emitBurst(
            evolvedActor.x,
            evolvedActor.y + 1.2,
            evolvedActor.z,
            0xffd700,
            14,
          );
          voxelAudio.playEvolve();
          if (this.selectedMobId === evolvedActor.id) {
            this.emitSelectedMob(evolvedActor);
          }
        },
        onBreed: (_parent, baby) => {
          this.emitBurst(baby.x, baby.y + 0.9, baby.z, 0xff5599, 14);
          voxelAudio.playBreed();
          this.ecoMetrics = {
            ...this.ecoMetrics,
            lastEvent: `Nasceu ${baby.label}!`,
          };
          this.callbacks.onMobCountChange(this.mobs.actors.length);
          this.syncEcoImmediate();
        },
        onMobDeath: (deadMob, cause) => {
          this.recordDeath(deadMob, cause);
        },
        onChopTree: (human) => {
          const res = this.island.harvestTreeNear(human.x, human.z);
          if (res.chopped) {
            this.emitBurst(res.x, res.y, res.z, res.color, 14);
            voxelAudio.playClash();
            this.syncEcoImmediate();
          }
          return res.chopped;
        },
        onGatherResource: (human, resource) => {
          const res = this.island.gatherResourceNear(human.x, human.z, resource);
          if (res.collected) {
            this.emitBurst(res.x, res.y, res.z, res.color, 10);
            voxelAudio.playBlockTap();
            this.syncEcoImmediate();
          }
          return res.collected ? res.amount : 1;
        },
        onHumanBuild: (human, structureType) => {
          const res = this.island.buildByHumanAt(human.x, human.z, structureType);
          if (res.built) {
            this.emitBurst(res.x, res.y, res.z, res.color, 16);
            voxelAudio.playBlockTap();
            this.ecoMetrics = {
              ...this.ecoMetrics,
              lastEvent: `${human.label} construiu ${res.kind}`,
            };
            this.syncEcoImmediate();
          }
          return res.built;
        },
        onHumanPlant: (human) => {
          const res = this.island.plantByHumanAt(human.x, human.z);
          if (res.planted) {
            this.emitBurst(res.x, res.y, res.z, res.color, 14);
            voxelAudio.playFeed();
            this.ecoMetrics = {
              ...this.ecoMetrics,
              lastEvent: `${human.label} plantou ${res.kind}`,
            };
            this.syncEcoImmediate();
          }
          return res.planted;
        },
        onHumanFish: (human) => {
          const fish = this.seaFish.catchFishNear(human.x, human.z, 10.5);
          if (fish) {
            this.emitBurst(fish.x, fish.y, fish.z, 0x7dd3fc, 14);
            this.emitBurst(human.x, human.y + 1.0, human.z, 0xfbbf24, 10);
            voxelAudio.playSplash();
            this.ecoMetrics = {
              ...this.ecoMetrics,
              lastEvent: `${human.label} pescou ${fish.label}`,
            };
            this.syncEcoImmediate();
            return true;
          }
          return false;
        },
        onHuntCatch: (hunter, prey) => {
          this.recordDeath(prey, 'hunt');
          if (this.selectedMobId === hunter.id) {
            this.emitSelectedMob(hunter);
          }
        },
        onConflictClash: (attacker, rival) => {
          this.emitBurst(
            (attacker.x + rival.x) * 0.5,
            (attacker.y + rival.y) * 0.5 + 1.0,
            (attacker.z + rival.z) * 0.5,
            0xff4444,
            12,
          );
          voxelAudio.playClash();
          if (
            this.selectedMobId === attacker.id ||
            this.selectedMobId === rival.id
          ) {
            const a = this.mobs.getActorById(this.selectedMobId);
            if (a) this.emitSelectedMob(a);
          }
        },
        onHumanDiscover: (human) => {
          const ores: Array<keyof OreCounts> = [
            'diamantes',
            'ouro',
            'ferro',
            'esmeraldas',
            'redstone',
          ];
          const ore = ores[Math.floor(Math.random() * ores.length)];
          this.callbacks.onOreEarned(ore, 2);
          this.emitBurst(human.x, human.y + 1.2, human.z, 0x55ffff, 14);
          voxelAudio.playFeed();
          if (this.selectedMobId === human.id) {
            this.emitSelectedMob(human);
          }
        },
        onSocietyEvent: (message) => {
          this.ecoMetrics = {
            ...this.ecoMetrics,
            lastEvent: message,
          };
          this.syncEcoImmediate();
        },
      },
    );

    // 7. Smooth Time-of-Day + Seasonal + Storm Atmosphere Interpolation
    const tCfg = TIME_CONFIGS[this.timePreset];
    const lightLerp = 1 - Math.exp(-3.2 * dt);
    const seasonalBaseSky =
      this.timePreset === 'day'
        ? SEASON_SKY_DAY[this.season]
        : this.timePreset === 'sunset'
          ? SEASON_SKY_SUNSET[this.season]
          : SEASON_SKY_NIGHT[this.season];
    const targetSky = this.stormActive
      ? this.season === 'winter'
        ? WINTER_STORM_SKY
        : STORM_SKY
      : seasonalBaseSky;
    const targetSun = this.stormActive ? STORM_SUN : tCfg.sunColor;
    const targetCloud = this.stormActive
      ? this.season === 'winter'
        ? WINTER_CLOUD
        : STORM_CLOUD
      : tCfg.cloudColor;
    const targetFog = this.stormActive
      ? 0.0155
      : this.season === 'winter'
        ? tCfg.fogDensity + 0.0028
        : tCfg.fogDensity;
    const flashBoost = this.lightningFlash * 2.2;
    const targetSunIntensity =
      (this.stormActive ? tCfg.sunIntensity * 0.5 : tCfg.sunIntensity) + flashBoost;

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(targetSky, lightLerp);
    }
    this.fog.color.lerp(targetSky, lightLerp);
    this.fog.density = THREE.MathUtils.damp(this.fog.density, targetFog, 3.2, dt);
    this.sunLight.color.lerp(targetSun, lightLerp);
    this.sunLight.intensity = THREE.MathUtils.damp(
      this.sunLight.intensity,
      targetSunIntensity,
      8,
      dt,
    );
    this.sunLight.position.lerp(tCfg.sunPos, lightLerp);
    this.hemiLight.color.lerp(tCfg.hemiSky, lightLerp);
    this.hemiLight.groundColor.lerp(tCfg.hemiGround, lightLerp);
    this.hemiLight.intensity = THREE.MathUtils.damp(
      this.hemiLight.intensity,
      this.stormActive ? tCfg.hemiIntensity * 0.72 : tCfg.hemiIntensity,
      3.2,
      dt,
    );
    this.starMat.opacity = THREE.MathUtils.damp(
      this.starMat.opacity,
      this.stormActive ? 0 : tCfg.starOpacity,
      3.0,
      dt,
    );
    this.island.cloudMaterial.color.lerp(targetCloud, lightLerp);

    const flicker = 1 + Math.sin(elapsed * 14) * 0.08 + Math.cos(elapsed * 23) * 0.05;
    for (let i = 0; i < this.island.torchLights.length; i++) {
      const pl = this.island.torchLights[i];
      pl.intensity =
        THREE.MathUtils.damp(pl.intensity, tCfg.torchIntensity, 4, dt) *
        flicker;
    }
    for (let i = 0; i < this.island.flameMeshes.length; i++) {
      const fm = this.island.flameMeshes[i];
      fm.scale.y = 0.9 + Math.sin(elapsed * 16 + i) * 0.16;
    }

    // 8. Smooth Camera Presets & Mob Follow
    if (this.followingMobId) {
      const mob = this.mobs.getActorById(this.followingMobId);
      if (mob) {
        _vecA.set(mob.x, mob.y + 0.75, mob.z);
        _vecB.copy(_vecA).sub(this.controls.target);
        const followFactor = 1 - Math.exp(-5.5 * dt);
        _vecB.multiplyScalar(followFactor);
        this.controls.target.add(_vecB);
        this.camera.position.add(_vecB);
      }
    } else if (this.cameraTransitionActive) {
      const dampLambda = 4.8;
      const alpha = 1 - Math.exp(-dampLambda * dt);
      this.camera.position.lerp(this.targetCamPos, alpha);
      this.controls.target.lerp(this.targetLookAt, alpha);
      if (
        this.camera.position.distanceTo(this.targetCamPos) < 0.06 &&
        this.controls.target.distanceTo(this.targetLookAt) < 0.04
      ) {
        this.cameraTransitionActive = false;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointermove', this.handlePointerMove);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
    );

    this.controls.dispose();
    this.island.dispose();
    this.mobs.dispose();
    this.seaFish.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.starPoints.geometry.dispose();
    this.starMat.dispose();
    this.hoverCursor.geometry.dispose();
    this.hoverCursorMat.dispose();
    this.burstInstanced.geometry.dispose();
    (this.burstInstanced.material as THREE.Material).dispose();
    this.rainInstanced.geometry.dispose();
    this.rainMat.dispose();
    this.seasonParticlesInstanced.geometry.dispose();
    (this.seasonParticlesInstanced.material as THREE.Material).dispose();
    this.lightningGroup.children.forEach((c) => {
      if (c instanceof THREE.Mesh) c.geometry.dispose();
    });
    this.lightningMat.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
