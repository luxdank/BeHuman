import * as THREE from 'three';
import {
  HUMAN_PERSONALITY_ORDER,
  HumanGender,
  HumanPersonality,
  MobRoutine,
  Season,
  SocialRole,
} from './ecoSimulation';
import { ShelterSpot, WalkableCell } from './islandBuilder';
import { createMobFaceTexture, VoxelTextureSet } from './textures';

export type MobType =
  | 'sheep'
  | 'pig'
  | 'cow'
  | 'chicken'
  | 'bee'
  | 'frog'
  | 'human';

export const MOB_LABELS: Record<MobType, string> = {
  sheep: 'Ovelha',
  pig: 'Porco',
  cow: 'Vaca',
  chicken: 'Galinha',
  bee: 'Abelha',
  frog: 'Sapo',
  human: 'Humano',
};

const MAX_POPULATION = 28;

const HUMAN_CLAN_NAMES = [
  'Clã Aurora',
  'Clã Carvalho',
  'Clã Rocha',
  'Clã Brisa',
  'Clã Estrela',
  'Clã Horizonte',
];

const ANIMAL_HERD_NAMES: Record<MobType, string> = {
  sheep: 'Rebanho Nuvem',
  pig: 'Vara Lama',
  cow: 'Manada Vale',
  chicken: 'Bando Pena',
  bee: 'Enxame Flor',
  frog: 'Lagoa Viva',
  human: 'Clã Aurora',
};

const FAMILY_COLORS = [
  0x38bdf8,
  0xfbbf24,
  0x34d399,
  0xf472b6,
  0xa78bfa,
  0xfb923c,
];

const PERSONALITY_COLORS: Record<
  HumanPersonality,
  { tunic: number; tool: number }
> = {
  discover: { tunic: 0x25a9b5, tool: 0x55ffff },
  build: { tunic: 0x3b82f6, tool: 0xfbbf24 },
  plant: { tunic: 0x2ea043, tool: 0x86efac },
  fish: { tunic: 0x0284c7, tool: 0xe2e8f0 },
  deforest: { tunic: 0x99582a, tool: 0x9aa6b5 },
  hunt: { tunic: 0x45753b, tool: 0xe6b86a },
  conflict: { tunic: 0xc23636, tool: 0xff6b6b },
};

export type DeathCause =
  | 'starvation'
  | 'dehydration'
  | 'fire'
  | 'conflict'
  | 'old_age'
  | 'hunt';

export interface MobUpdateCallbacks {
  onAutoEvolve?: (actor: MobActor) => void;
  onBreed?: (parent: MobActor, baby: MobActor) => void;
  onMobDeath?: (mob: MobActor, cause: DeathCause) => void;
  onChopTree?: (human: MobActor) => boolean;
  onGatherResource?: (human: MobActor, resource: 'wood' | 'stone') => number;
  onHumanBuild?: (human: MobActor, structureType: 'house' | 'fence') => boolean;
  onHumanPlant?: (human: MobActor) => boolean;
  onHumanFish?: (human: MobActor) => boolean;
  onHuntCatch?: (hunter: MobActor, prey: MobActor) => void;
  onConflictClash?: (attacker: MobActor, rival: MobActor) => void;
  onHumanDiscover?: (human: MobActor) => void;
  onSocietyEvent?: (message: string) => void;
}

export interface MobActor {
  id: string;
  type: MobType;
  label: string;
  gender?: HumanGender;
  group: THREE.Group;
  headPivot?: THREE.Object3D;
  legs: THREE.Object3D[];
  arms?: THREE.Object3D[];
  wings?: THREE.Object3D[];
  bodyMesh?: THREE.Object3D;
  tunicMat?: THREE.MeshStandardMaterial;
  toolMat?: THREE.MeshStandardMaterial;
  fishingRodMesh?: THREE.Object3D;
  hitProxy: THREE.Mesh;
  contactShadow: THREE.Mesh;
  // Evolution, reproduction, health & survival status
  level: 1 | 2 | 3;
  xp: number;
  maxXp: number;
  hp: number;
  age: number;
  maxAge: number;
  energy: number;
  hydration: number;
  happiness: number;
  mood: string;
  isBaby: boolean;
  growthProgress: number;
  breedCooldown: number;
  actionCooldown: number;
  isFishingNow?: boolean;
  isSheltered: boolean;
  shelterKind?: 'house' | 'fence';
  wood: number;
  stone: number;
  personality?: HumanPersonality;
  // Society, Family & Leadership
  familyId: string;
  familyName: string;
  familyColor: number;
  socialRole: SocialRole;
  partnerId?: string;
  parentIds: string[];
  childrenIds: string[];
  leaderId?: string;
  isManualLeader?: boolean;
  socialCooldown: number;
  baseScale: number;
  evoTier2Mesh?: THREE.Object3D;
  evoTier3Mesh?: THREE.Object3D;
  evoAuraMesh?: THREE.Mesh;
  leaderCrestMesh?: THREE.Object3D;
  leaderRingMesh?: THREE.Mesh;
  needIndicatorMesh?: THREE.Mesh;
  // AI & kinematics
  routine: MobRoutine;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  speed: number;
  walkPhase: number;
  idleTimer: number;
  hopVelY: number;
  hopOffsetY: number;
  excitedTimer: number;
  baseFlyingY?: number;
  orbitPhase?: number;
}

const _vec3 = new THREE.Vector3();

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export class MobManager {
  public readonly group = new THREE.Group();
  public readonly actors: MobActor[] = [];
  public readonly hitProxies: THREE.Mesh[] = [];

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private idCounter = 0;
  private familyCounter = 0;
  private societyEvalTimer = 0;

  // Shared materials by mob part
  private shadowMat: THREE.MeshBasicMaterial;
  private shadowGeo: THREE.PlaneGeometry;
  private hitMat: THREE.MeshBasicMaterial;
  private tier2Mat: THREE.MeshStandardMaterial;
  private tier3Mat: THREE.MeshStandardMaterial;
  private auraRingMat: THREE.MeshBasicMaterial;
  private leaderRingMat: THREE.MeshBasicMaterial;
  private leaderHaloGeo: THREE.TorusGeometry;
  private leaderRingGeo: THREE.RingGeometry;
  private tier2Geo: THREE.OctahedronGeometry;
  private tier3CrownGeo: THREE.BoxGeometry;
  private auraRingGeo: THREE.RingGeometry;
  private needGeo: THREE.OctahedronGeometry;
  private needHungryMat: THREE.MeshBasicMaterial;
  private needThirstyMat: THREE.MeshBasicMaterial;

  // Face textures
  private sheepFaceTex: THREE.CanvasTexture;
  private pigFaceTex: THREE.CanvasTexture;
  private cowFaceTex: THREE.CanvasTexture;
  private humanFaceTex: THREE.CanvasTexture;
  private humanFemaleFaceTex: THREE.CanvasTexture;
  private chickenFaceTex: THREE.CanvasTexture;
  private beeFaceTex: THREE.CanvasTexture;
  private frogFaceTex: THREE.CanvasTexture;

  constructor(
    voxelTextures: VoxelTextureSet,
    maxAnisotropy: number,
    private isSoftwareGl: boolean,
  ) {
    this.group.name = 'MinecraftMobs';

    this.shadowGeo = this.trackGeo(new THREE.PlaneGeometry(1.15, 1.15));
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: voxelTextures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.52,
      }),
    );

    this.hitMat = this.trackMat(
      new THREE.MeshBasicMaterial({ visible: false }),
    );

    this.tier2Geo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    this.tier2Mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3bf5b4,
        emissive: 0x188f68,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.4,
      }),
    );

    this.tier3CrownGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.1, 0.32));
    this.tier3Mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd700,
        emissive: 0x6b4d00,
        emissiveIntensity: 0.7,
        roughness: 0.22,
        metalness: 0.78,
      }),
    );

    this.auraRingGeo = this.trackGeo(new THREE.RingGeometry(0.46, 0.62, 16));
    this.auraRingGeo.rotateX(-Math.PI / 2);
    this.auraRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x55ffaa,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    this.leaderHaloGeo = this.trackGeo(new THREE.TorusGeometry(0.24, 0.045, 6, 12));
    this.leaderHaloGeo.rotateX(Math.PI / 2);
    this.leaderRingGeo = this.trackGeo(new THREE.RingGeometry(0.64, 0.78, 20));
    this.leaderRingGeo.rotateX(-Math.PI / 2);
    this.leaderRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    this.needGeo = this.trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    this.needHungryMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    this.needThirstyMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );

    // Crisp pixel-art mob faces
    this.sheepFaceTex = this.trackTex(
      createMobFaceTexture((ctx) => {
        ctx.fillStyle = '#f2d0be';
        ctx.fillRect(0, 0, 16, 16);
        // Eyes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(2, 6, 3, 2);
        ctx.fillRect(11, 6, 3, 2);
        ctx.fillStyle = '#1b1d24';
        ctx.fillRect(3, 6, 2, 2);
        ctx.fillRect(11, 6, 2, 2);
        // Mouth/Nose
        ctx.fillStyle = '#e5a49c';
        ctx.fillRect(5, 11, 6, 3);
      }, maxAnisotropy),
    );

    this.pigFaceTex = this.trackTex(
      createMobFaceTexture((ctx) => {
        ctx.fillStyle = '#f29aa7';
        ctx.fillRect(0, 0, 16, 16);
        // Eyes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(1, 6, 3, 2);
        ctx.fillRect(12, 6, 3, 2);
        ctx.fillStyle = '#1d1c21';
        ctx.fillRect(2, 6, 2, 2);
        ctx.fillRect(12, 6, 2, 2);
      }, maxAnisotropy),
    );

    this.cowFaceTex = this.trackTex(
      createMobFaceTexture((ctx) => {
        ctx.fillStyle = '#4f3928';
        ctx.fillRect(0, 0, 16, 16);
        // White patch
        ctx.fillStyle = '#dedede';
        ctx.fillRect(9, 1, 5, 5);
        // Eyes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(2, 6, 3, 2);
        ctx.fillRect(11, 6, 3, 2);
        ctx.fillStyle = '#141418';
        ctx.fillRect(3, 6, 2, 2);
        ctx.fillRect(11, 6, 2, 2);
        // Muzzle
        ctx.fillStyle = '#c8b2a6';
        ctx.fillRect(3, 10, 10, 5);
        ctx.fillStyle = '#3c2c23';
        ctx.fillRect(4, 11, 2, 2);
        ctx.fillRect(10, 11, 2, 2);
      }, maxAnisotropy),
    );

    this.humanFaceTex = this.trackTex(
      createMobFaceTexture((ctx) => {
        // Warm skin
        ctx.fillStyle = '#e8b692';
        ctx.fillRect(0, 0, 16, 16);
        // Hair fringe
        ctx.fillStyle = '#3f2818';
        ctx.fillRect(0, 0, 16, 4);
        ctx.fillRect(0, 4, 2, 2);
        ctx.fillRect(14, 4, 2, 2);
        // Eyes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(2, 7, 4, 2);
        ctx.fillRect(10, 7, 4, 2);
        ctx.fillStyle = '#2563a8';
        ctx.fillRect(4, 7, 2, 2);
        ctx.fillRect(10, 7, 2, 2);
        // Nose & smile
        ctx.fillStyle = '#c48664';
        ctx.fillRect(7, 9, 2, 2);
        ctx.fillStyle = '#7c452d';
        ctx.fillRect(5, 12, 6, 2);
      }, maxAnisotropy),
    );

    this.humanFemaleFaceTex = this.trackTex(
      createMobFaceTexture((ctx) => {
        ctx.fillStyle = '#eec0a0';
        ctx.fillRect(0, 0, 16, 16);
        // Auburn hair framing sides & fringe
        ctx.fillStyle = '#6b2f1d';
        ctx.fillRect(0, 0, 16, 4);
        ctx.fillRect(0, 4, 2, 10);
        ctx.fillRect(14, 4, 2, 10);
        // Eyes & lashes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(3, 7, 3, 2);
        ctx.fillRect(10, 7, 3, 2);
        ctx.fillStyle = '#2f855a';
        ctx.fillRect(4, 7, 2, 2);
        ctx.fillRect(10, 7, 2, 2);
        // Soft blush & smile
        ctx.fillStyle = '#eb8d96';
        ctx.fillRect(2, 10, 2, 1);
        ctx.fillRect(12, 10, 2, 1);
        ctx.fillStyle = '#b95c68';
        ctx.fillRect(6, 12, 4, 2);
      }, maxAnisotropy),
    );

    this.chickenFaceTex = this.trackTex(
      createMobFaceTexture((ctx) => {
        ctx.fillStyle = '#f8f8f5';
        ctx.fillRect(0, 0, 16, 16);
        ctx.fillStyle = '#1a1b20';
        ctx.fillRect(3, 5, 2, 2);
        ctx.fillRect(11, 5, 2, 2);
      }, maxAnisotropy),
    );

    this.beeFaceTex = this.trackTex(
      createMobFaceTexture((ctx) => {
        ctx.fillStyle = '#f3bf33';
        ctx.fillRect(0, 0, 16, 16);
        // Big cute cyan-black eyes
        ctx.fillStyle = '#1b1d24';
        ctx.fillRect(2, 5, 4, 5);
        ctx.fillRect(10, 5, 4, 5);
        ctx.fillStyle = '#6ce2ff';
        ctx.fillRect(3, 6, 2, 2);
        ctx.fillRect(11, 6, 2, 2);
      }, maxAnisotropy),
    );

    this.frogFaceTex = this.trackTex(
      createMobFaceTexture((ctx) => {
        ctx.fillStyle = '#e87e35';
        ctx.fillRect(0, 0, 16, 16);
        ctx.fillStyle = '#f2ca7e';
        ctx.fillRect(2, 10, 12, 5);
        ctx.fillStyle = '#874316';
        ctx.fillRect(2, 10, 12, 1);
      }, maxAnisotropy),
    );
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  public spawnInitialPopulation(
    walkableCells: WalkableCell[],
    pondCells: WalkableCell[],
  ) {
    const pickCell = (idx: number) =>
      walkableCells[
        Math.min(
          walkableCells.length - 1,
          Math.floor((((idx - 1) % 9) + 0.5) / 9 * walkableCells.length),
        )
      ];

    const c1 = pickCell(1);
    const c2 = pickCell(2);
    const c3 = pickCell(3);
    const c4 = pickCell(4);
    const c5 = pickCell(5);
    const c6 = pickCell(6);
    const c7 = pickCell(7);
    const c8 = pickCell(8);
    const c9 = pickCell(9);

    const sheepA = this.spawnMob('sheep', c1.x, c1.y, c1.z);
    const sheepB = this.spawnMob('sheep', c2.x, c2.y, c2.z, {
      familyId: sheepA.familyId,
      familyName: sheepA.familyName,
      familyColor: sheepA.familyColor,
    });
    sheepA.partnerId = sheepB.id;
    sheepB.partnerId = sheepA.id;

    const pigA = this.spawnMob('pig', c3.x, c3.y, c3.z);
    const pigB = this.spawnMob('pig', c4.x, c4.y, c4.z, {
      familyId: pigA.familyId,
      familyName: pigA.familyName,
      familyColor: pigA.familyColor,
    });
    pigA.partnerId = pigB.id;
    pigB.partnerId = pigA.id;

    this.spawnMob('cow', c5.x, c5.y, c5.z);
    const chickenA = this.spawnMob('chicken', c6.x, c6.y, c6.z);
    const chickenB = this.spawnMob('chicken', c7.x, c7.y, c7.z, {
      familyId: chickenA.familyId,
      familyName: chickenA.familyName,
      familyColor: chickenA.familyColor,
    });
    chickenA.partnerId = chickenB.id;
    chickenB.partnerId = chickenA.id;

    // 2 Founding Humans (Male & Female) forming Clã Aurora
    const humanMale = this.spawnMob('human', c8.x, c8.y, c8.z, {
      personality: 'build',
      gender: 'male',
      familyName: HUMAN_CLAN_NAMES[0],
      familyColor: FAMILY_COLORS[1],
    });
    const humanFemale = this.spawnMob('human', c9.x, c9.y, c9.z, {
      personality: 'plant',
      gender: 'female',
      familyId: humanMale.familyId,
      familyName: humanMale.familyName,
      familyColor: humanMale.familyColor,
    });
    humanMale.partnerId = humanFemale.id;
    humanFemale.partnerId = humanMale.id;
    humanMale.socialRole = 'leader';
    humanFemale.socialRole = 'parent';

    // 2 Bees buzzing near the cherry blossom tree (2, 4.5, 2)
    const beeA = this.spawnMob('bee', 2.4, 4.6, 2.2);
    this.spawnMob('bee', 1.2, 4.2, 3.0, {
      familyId: beeA.familyId,
      familyName: beeA.familyName,
      familyColor: beeA.familyColor,
    });

    // Frog near the spring pond
    const pCell = pondCells[0] ?? { x: 4.5, y: 3.85, z: -3.2 };
    this.spawnMob('frog', pCell.x, 3.88, pCell.z);

    this.refreshSocietyHierarchy();
  }

  public spawnMob(
    type: MobType,
    x: number,
    y: number,
    z: number,
    options?: {
      isBaby?: boolean;
      personality?: HumanPersonality;
      gender?: HumanGender;
      familyId?: string;
      familyName?: string;
      familyColor?: number;
      parentIds?: string[];
      socialRole?: SocialRole;
    },
  ): MobActor {
    const id = `${type}_${++this.idCounter}`;
    const mobGroup = new THREE.Group();
    mobGroup.name = `Mob_${id}`;
    mobGroup.position.set(x, y, z);

    const legs: THREE.Object3D[] = [];
    const arms: THREE.Object3D[] = [];
    const wings: THREE.Object3D[] = [];
    let headPivot: THREE.Object3D | undefined;
    let bodyMesh: THREE.Object3D | undefined;
    let tunicMat: THREE.MeshStandardMaterial | undefined;
    let toolMat: THREE.MeshStandardMaterial | undefined;
    let fishingRodMesh: THREE.Object3D | undefined;
    const personality: HumanPersonality | undefined =
      type === 'human' ? options?.personality ?? 'discover' : undefined;
    const gender: HumanGender | undefined =
      type === 'human' ? options?.gender ?? 'male' : undefined;

    const addShadow = (scale = 1) => {
      const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      sh.position.y = 0.018;
      sh.scale.setScalar(scale);
      mobGroup.add(sh);
      return sh;
    };

    const makeLeg = (
      w: number,
      h: number,
      d: number,
      lx: number,
      ly: number,
      lz: number,
      mat: THREE.Material,
    ) => {
      const pivot = new THREE.Group();
      pivot.position.set(lx, ly, lz);
      const leg = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      leg.position.y = -h / 2;
      leg.castShadow = !this.isSoftwareGl;
      leg.receiveShadow = true;
      pivot.add(leg);
      mobGroup.add(pivot);
      legs.push(pivot);
      return pivot;
    };

    const hitProxy = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.05, 1.45, 1.05)),
      this.hitMat,
    );
    hitProxy.position.y = 0.72;
    hitProxy.userData.mobId = id;
    mobGroup.add(hitProxy);

    let contactShadow: THREE.Mesh;

    if (type === 'sheep') {
      contactShadow = addShadow(1.05);
      const woolMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.94 }),
      );
      const skinMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe8c4b0, roughness: 0.68 }),
      );
      const hoofMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.55 }),
      );
      const faceMat = this.trackMat(
        new THREE.MeshStandardMaterial({ map: this.sheepFaceTex, roughness: 0.65 }),
      );

      // Wool coat + inner torso
      const wool = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.68, 0.56, 0.88)),
        woolMat,
      );
      wool.position.set(0, 0.64, 0);
      wool.castShadow = !this.isSoftwareGl;
      wool.receiveShadow = true;
      mobGroup.add(wool);
      bodyMesh = wool;

      // Head pivot
      const head = new THREE.Group();
      head.position.set(0, 0.78, 0.44);
      const headBox = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.42, 0.4, 0.46)),
        [skinMat, skinMat, woolMat, skinMat, faceMat, woolMat],
      );
      headBox.position.set(0, 0, 0.16);
      headBox.castShadow = !this.isSoftwareGl;
      head.add(headBox);
      // Ears
      const earGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.1, 0.08));
      [-0.24, 0.24].forEach((ex) => {
        const ear = new THREE.Mesh(earGeo, skinMat);
        ear.position.set(ex, 0.06, 0.14);
        head.add(ear);
      });
      mobGroup.add(head);
      headPivot = head;

      // 4 legs with hooves
      const legCoords = [
        [-0.18, 0.4, 0.28],
        [0.18, 0.4, 0.28],
        [-0.18, 0.4, -0.28],
        [0.18, 0.4, -0.28],
      ];
      legCoords.forEach(([lx, ly, lz]) => {
        const p = makeLeg(0.18, 0.4, 0.18, lx, ly, lz, skinMat);
        const hoof = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.19, 0.1, 0.19)),
          hoofMat,
        );
        hoof.position.y = -0.35;
        p.add(hoof);
      });
    } else if (type === 'pig') {
      contactShadow = addShadow(0.95);
      const pigMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf29aa7, roughness: 0.74 }),
      );
      const snoutMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf7b2bd, roughness: 0.52 }),
      );
      const faceMat = this.trackMat(
        new THREE.MeshStandardMaterial({ map: this.pigFaceTex, roughness: 0.72 }),
      );

      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.62, 0.5, 0.86)),
        pigMat,
      );
      body.position.set(0, 0.56, 0);
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = true;
      mobGroup.add(body);
      bodyMesh = body;

      // Tail
      const tail = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.1, 0.12, 0.14)),
        snoutMat,
      );
      tail.position.set(0, 0.66, -0.46);
      mobGroup.add(tail);

      const head = new THREE.Group();
      head.position.set(0, 0.66, 0.44);
      const headBox = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.46, 0.44, 0.44)),
        [pigMat, pigMat, pigMat, pigMat, faceMat, pigMat],
      );
      headBox.position.set(0, 0, 0.16);
      headBox.castShadow = !this.isSoftwareGl;
      head.add(headBox);

      const snout = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.1)),
        snoutMat,
      );
      snout.position.set(0, -0.06, 0.41);
      head.add(snout);
      mobGroup.add(head);
      headPivot = head;

      [
        [-0.18, 0.34, 0.28],
        [0.18, 0.34, 0.28],
        [-0.18, 0.34, -0.28],
        [0.18, 0.34, -0.28],
      ].forEach(([lx, ly, lz]) => {
        makeLeg(0.18, 0.34, 0.18, lx, ly, lz, pigMat);
      });
    } else if (type === 'cow') {
      contactShadow = addShadow(1.18);
      const hideMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4f3928, roughness: 0.84 }),
      );
      const patchMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.88 }),
      );
      const hornMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xd4ccb8,
          roughness: 0.42,
          metalness: 0.12,
        }),
      );
      const faceMat = this.trackMat(
        new THREE.MeshStandardMaterial({ map: this.cowFaceTex, roughness: 0.78 }),
      );

      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.7, 0.62, 1.02)),
        hideMat,
      );
      body.position.set(0, 0.74, 0);
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = true;
      mobGroup.add(body);
      bodyMesh = body;

      // White cow patches
      const patch1 = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.72, 0.3, 0.38)),
        patchMat,
      );
      patch1.position.set(0, 0.82, -0.15);
      mobGroup.add(patch1);

      const udder = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.32, 0.12, 0.3)),
        this.trackMat(
          new THREE.MeshStandardMaterial({ color: 0xf4b6c2, roughness: 0.65 }),
        ),
      );
      udder.position.set(0, 0.4, -0.24);
      mobGroup.add(udder);

      const head = new THREE.Group();
      head.position.set(0, 0.9, 0.52);
      const headBox = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.48, 0.48, 0.42)),
        [hideMat, hideMat, hideMat, hideMat, faceMat, hideMat],
      );
      headBox.position.set(0, 0, 0.18);
      headBox.castShadow = !this.isSoftwareGl;
      head.add(headBox);

      const hornGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.18, 0.08));
      [-0.25, 0.25].forEach((hx) => {
        const horn = new THREE.Mesh(hornGeo, hornMat);
        horn.position.set(hx, 0.25, 0.12);
        head.add(horn);
      });
      mobGroup.add(head);
      headPivot = head;

      [
        [-0.22, 0.46, 0.34],
        [0.22, 0.46, 0.34],
        [-0.22, 0.46, -0.34],
        [0.22, 0.46, -0.34],
      ].forEach(([lx, ly, lz]) => {
        makeLeg(0.2, 0.46, 0.2, lx, ly, lz, hideMat);
      });
    } else if (type === 'human') {
      contactShadow = addShadow(0.92);
      const isFemale = gender === 'female';
      const pCfg = PERSONALITY_COLORS[personality ?? 'discover'];
      const skinMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: isFemale ? 0xeec0a0 : 0xe8b692,
          roughness: 0.68,
        }),
      );
      const hairMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: isFemale ? 0x6b2f1d : 0x3f2818,
          roughness: 0.88,
        }),
      );
      tunicMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: pCfg.tunic, roughness: 0.78 }),
      );
      const pantsMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: isFemale ? 0x3b4d7a : 0x2f4d8c,
          roughness: 0.84,
        }),
      );
      const bootMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x2b292e, roughness: 0.6 }),
      );
      const beltMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: isFemale ? 0x5c3724 : 0x3a2819,
          roughness: 0.65,
        }),
      );
      const faceMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: isFemale ? this.humanFemaleFaceTex : this.humanFaceTex,
          roughness: 0.65,
        }),
      );
      toolMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: pCfg.tool,
          roughness: 0.35,
          metalness: 0.45,
        }),
      );

      // Torso tunic + leather belt (+ female tunic skirt)
      const torsoW = isFemale ? 0.42 : 0.46;
      const torso = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(torsoW, 0.56, 0.24)),
        tunicMat,
      );
      torso.position.set(0, 0.82, 0);
      torso.castShadow = !this.isSoftwareGl;
      torso.receiveShadow = true;
      mobGroup.add(torso);
      bodyMesh = torso;

      const belt = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(torsoW + 0.02, 0.08, 0.26)),
        beltMat,
      );
      belt.position.set(0, 0.58, 0);
      mobGroup.add(belt);

      if (isFemale) {
        const skirt = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.46, 0.19, 0.28)),
          tunicMat,
        );
        skirt.position.set(0, 0.46, 0);
        skirt.castShadow = !this.isSoftwareGl;
        mobGroup.add(skirt);
      }

      // Head + Hair Cap (+ long hair for female)
      const head = new THREE.Group();
      head.position.set(0, 1.12, 0);
      const headBox = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.42, 0.42, 0.42)),
        [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat],
      );
      headBox.position.set(0, 0.21, 0);
      headBox.castShadow = !this.isSoftwareGl;
      head.add(headBox);

      const hairCap = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.44, 0.12, 0.44)),
        hairMat,
      );
      hairCap.position.set(0, 0.39, -0.01);
      head.add(hairCap);

      if (isFemale) {
        const hairBack = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.44, 0.38, 0.12)),
          hairMat,
        );
        hairBack.position.set(0, 0.12, -0.2);
        head.add(hairBack);
        [-0.2, 0.2].forEach((hx) => {
          const strand = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.08, 0.26, 0.14)),
            hairMat,
          );
          strand.position.set(hx, 0.06, -0.08);
          head.add(strand);
        });
      }
      mobGroup.add(head);
      headPivot = head;

      // 2 Articulated Legs with boots
      [
        [-0.11, 0.54, 0],
        [0.11, 0.54, 0],
      ].forEach(([lx, ly, lz]) => {
        const legPivot = makeLeg(
          isFemale ? 0.16 : 0.18,
          0.54,
          0.2,
          lx,
          ly,
          lz,
          pantsMat,
        );
        const boot = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(isFemale ? 0.17 : 0.19, 0.14, 0.22)),
          bootMat,
        );
        boot.position.set(0, -0.47, 0.01);
        legPivot.add(boot);
      });

      // 2 Articulated Arms (right arm holds personality tool or fishing pole)
      const armW = isFemale ? 0.13 : 0.16;
      const armOffset = isFemale ? 0.285 : 0.32;
      [-armOffset, armOffset].forEach((ax, idx) => {
        const armPivot = new THREE.Group();
        armPivot.position.set(ax, 1.04, 0);
        const sleeve = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(armW, 0.24, 0.18)),
          tunicMat!,
        );
        sleeve.position.y = -0.12;
        sleeve.castShadow = !this.isSoftwareGl;
        armPivot.add(sleeve);

        const forearm = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(armW - 0.01, 0.28, 0.16)),
          skinMat,
        );
        forearm.position.y = -0.36;
        forearm.castShadow = !this.isSoftwareGl;
        armPivot.add(forearm);

        if (idx === 1) {
          const handle = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.06, 0.06, 0.36)),
            beltMat,
          );
          handle.position.set(0, -0.45, 0.16);
          armPivot.add(handle);

          const headTool = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.12, 0.16, 0.14)),
            toolMat!,
          );
          headTool.position.set(0, -0.42, 0.32);
          armPivot.add(headTool);

          // Extended fishing pole + line when personality === 'fish'
          const rodGroup = new THREE.Group();
          const pole = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.04, 0.04, 0.72)),
            beltMat,
          );
          pole.position.set(0, -0.4, 0.56);
          pole.rotation.x = -0.28;
          rodGroup.add(pole);

          const line = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(0.02, 0.42, 0.02)),
            this.trackMat(
              new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }),
            ),
          );
          line.position.set(0, -0.52, 0.9);
          rodGroup.add(line);
          rodGroup.visible = personality === 'fish';
          armPivot.add(rodGroup);
          fishingRodMesh = rodGroup;
        }

        mobGroup.add(armPivot);
        arms.push(armPivot);
      });

      hitProxy.scale.y = 1.25;
      hitProxy.position.y = 0.92;
    } else if (type === 'chicken') {
      contactShadow = addShadow(0.65);
      const featherMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf8f8f5, roughness: 0.85 }),
      );
      const beakMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf39c22, roughness: 0.55 }),
      );
      const wattleMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd93636, roughness: 0.6 }),
      );
      const faceMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.chickenFaceTex,
          roughness: 0.8,
        }),
      );

      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.38, 0.34, 0.48)),
        featherMat,
      );
      body.position.set(0, 0.42, 0);
      body.castShadow = !this.isSoftwareGl;
      mobGroup.add(body);
      bodyMesh = body;

      const head = new THREE.Group();
      head.position.set(0, 0.58, 0.22);
      const headBox = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.26, 0.32, 0.26)),
        [
          featherMat,
          featherMat,
          featherMat,
          featherMat,
          faceMat,
          featherMat,
        ],
      );
      headBox.position.set(0, 0.1, 0.04);
      headBox.castShadow = !this.isSoftwareGl;
      head.add(headBox);

      const beak = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.18, 0.1, 0.14)),
        beakMat,
      );
      beak.position.set(0, 0.06, 0.22);
      head.add(beak);

      const wattle = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.1, 0.1, 0.08)),
        wattleMat,
      );
      wattle.position.set(0, -0.02, 0.18);
      head.add(wattle);
      mobGroup.add(head);
      headPivot = head;

      // Wings
      const wingGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.24, 0.34));
      [-0.23, 0.23].forEach((wx) => {
        const pivot = new THREE.Group();
        pivot.position.set(wx, 0.48, 0);
        const w = new THREE.Mesh(wingGeo, featherMat);
        w.position.y = -0.08;
        pivot.add(w);
        mobGroup.add(pivot);
        wings.push(pivot);
      });

      makeLeg(0.08, 0.26, 0.08, -0.1, 0.26, 0, beakMat);
      makeLeg(0.08, 0.26, 0.08, 0.1, 0.26, 0, beakMat);
    } else if (type === 'bee') {
      contactShadow = addShadow(0.55);
      contactShadow.visible = false; // Flying mob

      const yellowMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf4c236, roughness: 0.6 }),
      );
      const stripeMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.72 }),
      );
      const faceMat = this.trackMat(
        new THREE.MeshStandardMaterial({ map: this.beeFaceTex, roughness: 0.5 }),
      );
      const wingMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xe6f8ff,
          roughness: 0.2,
          metalness: 0.1,
          transparent: true,
          opacity: 0.72,
        }),
      );

      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.36, 0.34, 0.48)),
        [yellowMat, yellowMat, yellowMat, yellowMat, faceMat, stripeMat],
      );
      body.position.y = 0.22;
      body.castShadow = !this.isSoftwareGl;
      mobGroup.add(body);
      bodyMesh = body;

      const stripe = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.37, 0.35, 0.14)),
        stripeMat,
      );
      stripe.position.set(0, 0.22, -0.04);
      mobGroup.add(stripe);

      const wingGeo = this.trackGeo(new THREE.BoxGeometry(0.34, 0.03, 0.22));
      [-0.22, 0.22].forEach((wx) => {
        const pivot = new THREE.Group();
        pivot.position.set(wx * 0.6, 0.4, 0.02);
        const w = new THREE.Mesh(wingGeo, wingMat);
        w.position.x = wx > 0 ? 0.14 : -0.14;
        pivot.add(w);
        mobGroup.add(pivot);
        wings.push(pivot);
      });
      hitProxy.position.y = 0.25;
    } else {
      // Frog
      contactShadow = addShadow(0.68);
      const frogMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe87e35, roughness: 0.55 }),
      );
      const bellyMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf2ca7e, roughness: 0.65 }),
      );
      const faceMat = this.trackMat(
        new THREE.MeshStandardMaterial({ map: this.frogFaceTex, roughness: 0.55 }),
      );

      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.46, 0.26, 0.48)),
        [frogMat, frogMat, frogMat, bellyMat, faceMat, frogMat],
      );
      body.position.y = 0.2;
      body.castShadow = !this.isSoftwareGl;
      mobGroup.add(body);
      bodyMesh = body;

      // Bulging eyes
      const eyeGeo = this.trackGeo(new THREE.BoxGeometry(0.12, 0.12, 0.12));
      const pupilMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x181818, roughness: 0.25 }),
      );
      [-0.14, 0.14].forEach((ex) => {
        const eye = new THREE.Mesh(eyeGeo, pupilMat);
        eye.position.set(ex, 0.36, 0.12);
        mobGroup.add(eye);
      });

      makeLeg(0.12, 0.18, 0.14, -0.22, 0.18, 0.16, frogMat);
      makeLeg(0.12, 0.18, 0.14, 0.22, 0.18, 0.16, frogMat);
      makeLeg(0.14, 0.18, 0.22, -0.24, 0.18, -0.14, frogMat);
      makeLeg(0.14, 0.18, 0.22, 0.24, 0.18, -0.14, frogMat);
      hitProxy.position.y = 0.28;
    }

    // Evolution visual attachments (hidden at level 1)
    const evoHeight =
      type === 'human'
        ? 1.66
        : type === 'cow'
          ? 1.32
          : type === 'bee'
            ? 0.58
            : type === 'frog'
              ? 0.52
              : type === 'chicken'
                ? 0.92
                : 1.18;

    const evoTier2Mesh = new THREE.Mesh(this.tier2Geo, this.tier2Mat);
    evoTier2Mesh.position.set(0, evoHeight, 0);
    evoTier2Mesh.visible = false;
    mobGroup.add(evoTier2Mesh);

    const evoTier3Mesh = new THREE.Group();
    evoTier3Mesh.position.set(0, evoHeight + 0.04, 0);
    const crownBase = new THREE.Mesh(this.tier3CrownGeo, this.tier3Mat);
    evoTier3Mesh.add(crownBase);
    const crownGem = new THREE.Mesh(this.tier2Geo, this.tier2Mat);
    crownGem.scale.setScalar(0.75);
    crownGem.position.y = 0.12;
    evoTier3Mesh.add(crownGem);
    evoTier3Mesh.visible = false;
    mobGroup.add(evoTier3Mesh);

    const evoAuraMesh = new THREE.Mesh(this.auraRingGeo, this.auraRingMat);
    evoAuraMesh.position.y = type === 'bee' ? 0.02 : 0.035;
    evoAuraMesh.visible = false;
    mobGroup.add(evoAuraMesh);

    const leaderCrestMesh = new THREE.Group();
    leaderCrestMesh.position.set(0, evoHeight + 0.14, 0);
    const leaderHalo = new THREE.Mesh(this.leaderHaloGeo, this.tier3Mat);
    leaderCrestMesh.add(leaderHalo);
    const leaderGem = new THREE.Mesh(this.tier2Geo, this.tier3Mat);
    leaderGem.scale.setScalar(0.62);
    leaderGem.position.y = 0.08;
    leaderCrestMesh.add(leaderGem);
    leaderCrestMesh.visible = false;
    mobGroup.add(leaderCrestMesh);

    const leaderRingMesh = new THREE.Mesh(this.leaderRingGeo, this.leaderRingMat);
    leaderRingMesh.position.y = type === 'bee' ? 0.022 : 0.04;
    leaderRingMesh.visible = false;
    mobGroup.add(leaderRingMesh);

    const needIndicatorMesh = new THREE.Mesh(this.needGeo, this.needHungryMat);
    needIndicatorMesh.position.set(0, evoHeight + 0.34, 0);
    needIndicatorMesh.visible = false;
    mobGroup.add(needIndicatorMesh);

    const isBaby = Boolean(options?.isBaby);
    const growthProgress = isBaby ? 0.58 : 1.0;

    let assignedFamilyId = options?.familyId;
    let assignedFamilyName = options?.familyName;
    let assignedFamilyColor = options?.familyColor;

    if (!assignedFamilyId) {
      // Join an existing small family of the same species (< 4 members), or create a new clan/herd
      const familySizes = new Map<string, { name: string; color: number; count: number }>();
      for (const existing of this.actors) {
        if (existing.type !== type) continue;
        const entry = familySizes.get(existing.familyId);
        if (entry) entry.count++;
        else {
          familySizes.set(existing.familyId, {
            name: existing.familyName,
            color: existing.familyColor,
            count: 1,
          });
        }
      }
      for (const [fid, info] of familySizes.entries()) {
        if (info.count < 4) {
          assignedFamilyId = fid;
          assignedFamilyName = info.name;
          assignedFamilyColor = info.color;
          break;
        }
      }
      if (!assignedFamilyId) {
        const fIdx = ++this.familyCounter;
        assignedFamilyId = `fam_${type}_${fIdx}`;
        assignedFamilyName =
          options?.familyName ??
          (type === 'human'
            ? HUMAN_CLAN_NAMES[(fIdx - 1) % HUMAN_CLAN_NAMES.length]
            : `${ANIMAL_HERD_NAMES[type]}${familySizes.size > 0 ? ` ${familySizes.size + 1}` : ''}`);
        assignedFamilyColor =
          options?.familyColor ?? FAMILY_COLORS[fIdx % FAMILY_COLORS.length];
      }
    }

    this.group.add(mobGroup);
    this.hitProxies.push(hitProxy);

    const actor: MobActor = {
      id,
      type,
      label:
        type === 'human'
          ? gender === 'female'
            ? 'Humana'
            : 'Humano'
          : MOB_LABELS[type],
      gender,
      group: mobGroup,
      headPivot,
      legs,
      arms: arms.length > 0 ? arms : undefined,
      wings: wings.length > 0 ? wings : undefined,
      bodyMesh,
      tunicMat,
      toolMat,
      fishingRodMesh,
      hitProxy,
      contactShadow,
      level: 1,
      xp: 0,
      maxXp: 100,
      hp: 100,
      age: isBaby ? 0 : 12 + Math.random() * 24,
      maxAge:
        type === 'human'
          ? 240 + Math.random() * 60
          : 195 + Math.random() * 55,
      energy: isBaby ? 86 : 78 + Math.random() * 18,
      hydration: isBaby ? 86 : 78 + Math.random() * 18,
      happiness: isBaby ? 92 : 84 + Math.random() * 12,
      mood: isBaby
        ? type === 'human'
          ? gender === 'female'
            ? 'Menina recém-nascida'
            : 'Menino recém-nascido'
          : 'Filhote recém-nascido'
        : 'Tranquilo',
      isBaby,
      growthProgress,
      breedCooldown: isBaby ? 24 : 10 + Math.random() * 6,
      actionCooldown: type === 'human' ? 5 + Math.random() * 4 : 0,
      isSheltered: false,
      wood: type === 'human' && !isBaby ? 2 : 0,
      stone: type === 'human' && !isBaby ? 1 : 0,
      personality,
      familyId: assignedFamilyId,
      familyName: assignedFamilyName ?? ANIMAL_HERD_NAMES[type],
      familyColor: assignedFamilyColor ?? FAMILY_COLORS[0],
      socialRole: options?.socialRole ?? (isBaby ? 'child' : 'member'),
      parentIds: options?.parentIds ? [...options.parentIds] : [],
      childrenIds: [],
      socialCooldown: 2 + Math.random() * 3,
      baseScale: 1,
      evoTier2Mesh,
      evoTier3Mesh,
      evoAuraMesh,
      leaderCrestMesh,
      leaderRingMesh,
      needIndicatorMesh,
      routine:
        type === 'human'
          ? personality === 'discover'
            ? 'roam'
            : 'graze'
          : 'graze',
      x,
      y,
      z,
      targetX: x,
      targetZ: z,
      yaw: Math.random() * Math.PI * 2,
      speed:
        type === 'human'
          ? 1.32
          : type === 'chicken'
            ? 1.55
            : type === 'bee'
              ? 1.9
              : 1.05,
      walkPhase: Math.random() * Math.PI * 2,
      idleTimer: Math.random() * 1.4,
      hopVelY: 0,
      hopOffsetY: 0,
      excitedTimer: 0,
      baseFlyingY: type === 'bee' ? y : undefined,
      orbitPhase: Math.random() * Math.PI * 2,
    };

    mobGroup.scale.setScalar(actor.baseScale * actor.growthProgress);
    this.actors.push(actor);
    if (!options?.socialRole) {
      this.refreshSocietyHierarchy();
    }
    return actor;
  }

  public removeMob(mobId: string): boolean {
    const idx = this.actors.findIndex((a) => a.id === mobId);
    if (idx === -1) return false;
    const actor = this.actors[idx];
    this.group.remove(actor.group);
    const proxyIdx = this.hitProxies.indexOf(actor.hitProxy);
    if (proxyIdx !== -1) this.hitProxies.splice(proxyIdx, 1);
    this.actors.splice(idx, 1);

    // Clean up family references on surviving members
    for (const other of this.actors) {
      if (other.partnerId === mobId) other.partnerId = undefined;
      if (other.leaderId === mobId) other.leaderId = undefined;
      if (other.childrenIds.length > 0) {
        other.childrenIds = other.childrenIds.filter((cid) => cid !== mobId);
      }
      if (other.parentIds.length > 0) {
        other.parentIds = other.parentIds.filter((pid) => pid !== mobId);
      }
    }
    this.refreshSocietyHierarchy();
    return true;
  }

  private applyEvolutionVisuals(actor: MobActor) {
    actor.baseScale = actor.level === 3 ? 1.28 : actor.level === 2 ? 1.14 : 1.0;
    actor.group.scale.setScalar(actor.baseScale * actor.growthProgress);
    if (actor.evoTier2Mesh) {
      actor.evoTier2Mesh.visible = actor.level === 2;
    }
    if (actor.evoTier3Mesh) {
      actor.evoTier3Mesh.visible = actor.level === 3;
    }
    if (actor.evoAuraMesh) {
      actor.evoAuraMesh.visible = actor.level >= 2;
    }
  }

  public setHumanPersonality(
    mobId: string,
    personality: HumanPersonality,
    applyToAllHumans = false,
  ): MobActor | undefined {
    const actor = this.actors.find((a) => a.id === mobId);
    if (!actor || actor.type !== 'human') return undefined;
    const applyOne = (h: MobActor) => {
      h.personality = personality;
      h.actionCooldown = 1.5;
      h.idleTimer = 0.1;
      h.hopVelY = 2.6;
      h.isFishingNow = false;
      const pCfg = PERSONALITY_COLORS[personality];
      h.tunicMat?.color.setHex(pCfg.tunic);
      h.toolMat?.color.setHex(pCfg.tool);
      if (h.fishingRodMesh) {
        h.fishingRodMesh.visible = personality === 'fish';
      }
    };
    if (applyToAllHumans) {
      for (const a of this.actors) {
        if (a.type === 'human') applyOne(a);
      }
    } else {
      applyOne(actor);
    }
    return actor;
  }

  private isCompatibleMate(a: MobActor, b: MobActor): boolean {
    if (a === b || a.type !== b.type || a.isBaby || b.isBaby) return false;
    if (a.type === 'human') {
      return (a.gender ?? 'male') !== (b.gender ?? 'male');
    }
    return true;
  }

  private tryBreedPair(
    parentA: MobActor,
    parentB: MobActor,
    onBreed?: (parent: MobActor, baby: MobActor) => void,
  ): MobActor | null {
    if (this.actors.length >= MAX_POPULATION) return null;
    parentA.breedCooldown = 26;
    parentB.breedCooldown = 26;
    parentA.energy = Math.max(25, parentA.energy - 16);
    parentB.energy = Math.max(25, parentB.energy - 16);
    parentA.hopVelY = 3.2;
    parentB.hopVelY = 3.2;
    parentA.excitedTimer = 1.2;
    parentB.excitedTimer = 1.2;
    parentA.mood = 'Teve filhote!';
    parentB.mood = 'Teve filhote!';

    // Bond parents into the same family if they weren't already paired
    if (!parentA.partnerId && !parentB.partnerId) {
      parentA.partnerId = parentB.id;
      parentB.partnerId = parentA.id;
      parentB.familyId = parentA.familyId;
      parentB.familyName = parentA.familyName;
      parentB.familyColor = parentA.familyColor;
    }

    const midX = (parentA.x + parentB.x) * 0.5 + (Math.random() - 0.5) * 0.4;
    const midY = (parentA.y + parentB.y) * 0.5;
    const midZ = (parentA.z + parentB.z) * 0.5 + (Math.random() - 0.5) * 0.4;
    const inheritedPersonality =
      parentA.type === 'human'
        ? Math.random() < 0.7
          ? parentA.personality ?? 'discover'
          : HUMAN_PERSONALITY_ORDER[
              Math.floor(Math.random() * HUMAN_PERSONALITY_ORDER.length)
            ]
        : undefined;
    const childGender: HumanGender | undefined =
      parentA.type === 'human'
        ? Math.random() < 0.5
          ? 'female'
          : 'male'
        : undefined;

    const baby = this.spawnMob(parentA.type, midX, midY, midZ, {
      isBaby: true,
      personality: inheritedPersonality,
      gender: childGender,
      familyId: parentA.familyId,
      familyName: parentA.familyName,
      familyColor: parentA.familyColor,
      parentIds: [parentA.id, parentB.id],
      socialRole: 'child',
    });
    parentA.childrenIds.push(baby.id);
    parentB.childrenIds.push(baby.id);
    baby.hopVelY = 3.5;
    this.grantMobXp(parentA.id, 18);
    this.grantMobXp(parentB.id, 18);
    this.refreshSocietyHierarchy();
    onBreed?.(parentA, baby);
    return baby;
  }

  public refreshSocietyHierarchy(onSocietyEvent?: (message: string) => void) {
    const byType = new Map<MobType, MobActor[]>();
    for (const a of this.actors) {
      const list = byType.get(a.type);
      if (list) list.push(a);
      else byType.set(a.type, [a]);
    }

    for (const [type, list] of byType.entries()) {
      const adults = list.filter((m) => !m.isBaby);
      let chosenLeader: MobActor | null = null;

      // Humans always elect a leader if >= 1 adult; animals elect a herd leader when >= 2 members or level >= 2 or manual
      const eligibleForLeadership =
        type === 'human'
          ? adults.length >= 1
          : list.length >= 2 || adults.some((a) => a.isManualLeader || a.level >= 2);

      if (eligibleForLeadership && adults.length > 0) {
        const manual = adults.find((a) => a.isManualLeader);
        if (manual) {
          chosenLeader = manual;
        } else {
          let bestScore = -Infinity;
          for (const a of adults) {
            const score =
              a.level * 40 +
              a.xp * 0.35 +
              a.age * 0.12 +
              (a.wood + a.stone) * 2.2 +
              a.childrenIds.length * 10 +
              (a.personality === 'build' || a.personality === 'discover' ? 12 : 0) -
              (a.personality === 'conflict' ? 20 : 0);
            if (score > bestScore) {
              bestScore = score;
              chosenLeader = a;
            }
          }
        }
      }

      const prevLeader = list.find((a) => a.socialRole === 'leader');
      if (chosenLeader && prevLeader && prevLeader.id !== chosenLeader.id) {
        onSocietyEvent?.(
          `${chosenLeader.label} assumiu a liderança (${chosenLeader.familyName})`,
        );
      }

      for (const m of list) {
        m.leaderId = chosenLeader?.id;
        if (m.isBaby) {
          m.socialRole = 'child';
        } else if (chosenLeader && m.id === chosenLeader.id) {
          m.socialRole = 'leader';
        } else if (m.partnerId || m.childrenIds.length > 0) {
          m.socialRole = 'parent';
        } else {
          m.socialRole = 'member';
        }

        const isLeader = m.socialRole === 'leader';
        if (m.leaderCrestMesh) m.leaderCrestMesh.visible = isLeader;
        if (m.leaderRingMesh) m.leaderRingMesh.visible = isLeader;
      }
    }
  }

  public promoteToLeader(mobId: string): MobActor | undefined {
    const actor = this.actors.find((a) => a.id === mobId);
    if (!actor || actor.isBaby) return undefined;
    for (const a of this.actors) {
      if (a.type === actor.type) {
        a.isManualLeader = a.id === actor.id;
      }
    }
    actor.hopVelY = 3.8;
    actor.excitedTimer = 1.6;
    actor.happiness = Math.min(100, actor.happiness + 20);
    actor.mood = 'Coroado(a) Líder!';
    this.refreshSocietyHierarchy();
    return actor;
  }

  public gatherFamilies(): number {
    let moved = 0;
    for (const a of this.actors) {
      const anchor =
        (a.socialRole !== 'leader' && a.leaderId
          ? this.getActorById(a.leaderId)
          : undefined) ??
        (a.partnerId ? this.getActorById(a.partnerId) : undefined);
      if (anchor && anchor.id !== a.id) {
        const angle = (moved * 1.4) % (Math.PI * 2);
        a.targetX = anchor.x + Math.cos(angle) * 1.6;
        a.targetZ = anchor.z + Math.sin(angle) * 1.6;
        a.idleTimer = 0;
        a.hopVelY = 2.4;
        a.happiness = Math.min(100, a.happiness + 10);
        a.mood = 'Reunido em família!';
        moved++;
      } else if (a.socialRole === 'leader') {
        a.hopVelY = 3.0;
        a.excitedTimer = 1.2;
        a.mood = 'Chamando a sociedade!';
      }
    }
    return moved;
  }

  public encourageBreeding(
    mobId: string,
  ): { baby: MobActor | null; paired: boolean } {
    const actor = this.actors.find((a) => a.id === mobId);
    if (!actor || actor.isBaby || this.actors.length >= MAX_POPULATION) {
      return { baby: null, paired: false };
    }
    let bestPartner: MobActor | null = null;
    let bestDist = Infinity;
    for (const other of this.actors) {
      if (this.isCompatibleMate(actor, other)) {
        const d = Math.hypot(other.x - actor.x, other.z - actor.z);
        if (d < bestDist) {
          bestDist = d;
          bestPartner = other;
        }
      }
    }
    if (!bestPartner) {
      actor.mood =
        actor.type === 'human'
          ? actor.gender === 'female'
            ? 'Sem Humano adulto na ilha'
            : 'Sem Humana adulta na ilha'
          : 'Sem par adulto na ilha';
      actor.hopVelY = 2.0;
      return { baby: null, paired: false };
    }

    actor.energy = Math.max(actor.energy, 82);
    actor.hydration = Math.max(actor.hydration, 82);
    actor.happiness = Math.max(actor.happiness, 82);
    actor.breedCooldown = 0;

    bestPartner.energy = Math.max(bestPartner.energy, 82);
    bestPartner.hydration = Math.max(bestPartner.hydration, 82);
    bestPartner.happiness = Math.max(bestPartner.happiness, 82);
    bestPartner.breedCooldown = 0;

    if (bestDist <= 2.6) {
      const baby = this.tryBreedPair(actor, bestPartner);
      return { baby, paired: true };
    }

    actor.targetX = bestPartner.x;
    actor.targetZ = bestPartner.z;
    actor.idleTimer = 0;
    actor.mood = 'Indo reproduzir!';
    bestPartner.targetX = actor.x;
    bestPartner.targetZ = actor.z;
    bestPartner.idleTimer = 0;
    bestPartner.mood = 'Indo reproduzir!';
    return { baby: null, paired: true };
  }

  public grantMobXp(
    mobId: string,
    amount: number,
  ): { actor: MobActor; evolved: boolean } | undefined {
    const actor = this.actors.find((a) => a.id === mobId);
    if (!actor) return undefined;

    if (actor.level >= 3) {
      actor.xp = actor.maxXp;
      actor.hopVelY = 2.8;
      actor.excitedTimer = 0.8;
      return { actor, evolved: false };
    }

    actor.xp += amount;
    let evolved = false;
    while (actor.xp >= actor.maxXp && actor.level < 3) {
      actor.xp -= actor.maxXp;
      actor.level = (actor.level + 1) as 2 | 3;
      actor.maxXp = 140;
      if (actor.level === 3) actor.xp = actor.maxXp;
      actor.hopVelY = 3.8;
      actor.excitedTimer = 1.6;
      actor.mood = actor.level === 3 ? 'Ancião Luminoso' : 'Evoluído!';
      this.applyEvolutionVisuals(actor);
      evolved = true;
    }
    return { actor, evolved };
  }

  public evolveAll(): number {
    let evolvedCount = 0;
    for (const a of this.actors) {
      const res = this.grantMobXp(a.id, 100);
      if (res?.evolved) evolvedCount++;
    }
    return evolvedCount;
  }

  public shockMobsNear(
    x: number,
    z: number,
    radius = 4.2,
  ): { evolvedMobs: MobActor[] } {
    const evolvedMobs: MobActor[] = [];
    for (const m of this.actors) {
      const d = Math.hypot(m.x - x, m.z - z);
      if (d <= radius) {
        m.hopVelY = 4.0;
        m.excitedTimer = 1.8;
        m.mood = 'Energia do raio';
        const res = this.grantMobXp(m.id, 55);
        if (res?.evolved) evolvedMobs.push(m);
      }
    }
    return { evolvedMobs };
  }

  public setMobRoutine(
    mobId: string,
    routine: MobRoutine,
    applyToSpecies = false,
  ): MobActor | undefined {
    const actor = this.actors.find((a) => a.id === mobId);
    if (!actor) return undefined;
    if (applyToSpecies) {
      for (const a of this.actors) {
        if (a.type === actor.type) {
          a.routine = routine;
          a.idleTimer = 0.1;
          a.hopVelY = 2.4;
        }
      }
    } else {
      actor.routine = routine;
      actor.idleTimer = 0.1;
      actor.hopVelY = 2.6;
    }
    return actor;
  }

  public setRoutinePreset(mode: 'all_graze' | 'all_rest' | 'all_roam' | 'safe_mode') {
    for (const a of this.actors) {
      if (mode === 'all_graze') {
        a.routine = 'graze';
      } else if (mode === 'all_rest') {
        a.routine = 'rest';
      } else if (mode === 'all_roam') {
        a.routine = 'roam';
      } else {
        // safe_mode: calm humans into discovery & animals into peaceful grazing
        if (a.type === 'human') {
          if (a.personality === 'conflict' || a.personality === 'hunt') {
            this.setHumanPersonality(a.id, 'discover', false);
          }
          a.routine = 'guard';
        } else {
          a.routine = 'graze';
        }
      }
      a.idleTimer = 0.1;
    }
  }

  public triggerMobReaction(mobId: string): MobActor | undefined {
    const actor = this.actors.find((a) => a.id === mobId);
    if (!actor) return undefined;
    actor.hopVelY = actor.type === 'frog' ? 4.2 : 3.2;
    actor.excitedTimer = 1.4;
    return actor;
  }

  public feedMob(mobId: string): { actor: MobActor; evolved: boolean } | undefined {
    const actor = this.actors.find((a) => a.id === mobId);
    if (!actor) return undefined;
    actor.energy = Math.min(100, actor.energy + 45);
    actor.hydration = Math.min(100, actor.hydration + 38);
    actor.happiness = Math.min(100, actor.happiness + 28);
    actor.hp = Math.min(100, actor.hp + 30);
    actor.mood = 'Alimentado & feliz!';
    actor.hopVelY = 3.2;
    actor.excitedTimer = 1.2;
    return this.grantMobXp(mobId, 20);
  }

  public getActorById(mobId: string): MobActor | undefined {
    return this.actors.find((a) => a.id === mobId);
  }

  private findNearestCell(
    x: number,
    z: number,
    cells: WalkableCell[],
  ): { cell: WalkableCell; dist: number } | null {
    if (cells.length === 0) return null;
    let best: WalkableCell | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const dx = c.x - x;
      const dz = c.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = c;
      }
    }
    return best ? { cell: best, dist: Math.sqrt(bestDistSq) } : null;
  }

  private findDispersedCell(
    actor: MobActor,
    pool: WalkableCell[],
    options: {
      minDist?: number;
      maxDist?: number;
      islandRadius: number;
      firePositions: THREE.Vector3[];
      torchPositions?: THREE.Vector3[];
      preferNearTorch?: boolean;
      preferOuter?: boolean;
      maxCenterRadius?: number;
      avoidShelters?: ShelterSpot[];
    },
  ): WalkableCell | undefined {
    if (pool.length === 0) return undefined;
    const minDist = options.minDist ?? 1.5;
    const maxDist = options.maxDist ?? Math.max(8, options.islandRadius * 1.9);
    let bestCell: WalkableCell | undefined;
    let bestScore = -Infinity;

    const samples = Math.min(28, pool.length);
    for (let s = 0; s < samples; s++) {
      const candidate = pool[Math.floor(Math.random() * pool.length)];
      if (!candidate) continue;

      const d = Math.hypot(candidate.x - actor.x, candidate.z - actor.z);
      if (d < minDist || d > maxDist) {
        if (s < samples - 6) continue;
      }

      // Skip huge vertical cliffs if candidate isn't reachable on same/adjacent elevation band
      if (Math.abs(candidate.y - actor.y) > 2.4 && s < samples - 4) continue;

      const nearFire = options.firePositions.some(
        (fp) => Math.hypot(fp.x - candidate.x, fp.z - candidate.z) < 2.8,
      );
      if (nearFire) continue;

      if (
        options.avoidShelters &&
        options.avoidShelters.some(
          (sh) => Math.hypot(sh.x - candidate.x, sh.z - candidate.z) < 3.2,
        )
      ) {
        continue;
      }

      if (options.maxCenterRadius !== undefined) {
        if (Math.hypot(candidate.x, candidate.z) > options.maxCenterRadius && s < samples - 5) {
          continue;
        }
      }

      // Measure crowding against other mobs and their current targets
      let nearestPeer = 10;
      for (let p = 0; p < this.actors.length; p++) {
        const peer = this.actors[p];
        if (peer === actor || peer.type === 'bee') continue;
        const dPos = Math.hypot(peer.x - candidate.x, peer.z - candidate.z);
        const dTgt = Math.hypot(peer.targetX - candidate.x, peer.targetZ - candidate.z);
        const dMin = Math.min(dPos, dTgt);
        if (dMin < nearestPeer) nearestPeer = dMin;
      }

      let score = Math.min(7.5, nearestPeer) * 2.4;
      if (nearestPeer < 2.2) score -= 8;

      if (options.preferOuter) {
        const radialRatio =
          Math.hypot(candidate.x, candidate.z) / Math.max(8, options.islandRadius);
        score += radialRatio * 5.2;
      } else {
        score += Math.min(1.2, d / Math.max(6, options.islandRadius)) * 1.4;
      }

      if (options.preferNearTorch && options.torchPositions && options.torchPositions.length > 0) {
        const nearTorch = options.torchPositions.some(
          (tp) => Math.hypot(tp.x - candidate.x, tp.z - candidate.z) < 4.8,
        );
        if (nearTorch) score += 6.0;
      }

      score += Math.random() * 2.2;
      if (score > bestScore) {
        bestScore = score;
        bestCell = candidate;
      }
    }

    return bestCell ?? pool[Math.floor(Math.random() * pool.length)];
  }

  public disperseAcrossIsland(
    walkableCells: WalkableCell[],
    islandRadius: number,
    focusX?: number,
    focusZ?: number,
  ) {
    if (walkableCells.length === 0) return;
    const outerThreshold = Math.max(8.5, islandRadius - 4.2);
    const outerCells = walkableCells.filter(
      (c) => Math.hypot(c.x, c.z) >= outerThreshold,
    );
    const nearFocusCells =
      focusX !== undefined && focusZ !== undefined
        ? walkableCells.filter((c) => Math.hypot(c.x - focusX, c.z - focusZ) <= 5.5)
        : [];

    const assigned: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < this.actors.length; i++) {
      const m = this.actors[i];
      if (m.type === 'bee') {
        m.orbitPhase = (i * 1.9) % (Math.PI * 2);
        continue;
      }
      if (m.isBaby) continue;

      const useFocus = nearFocusCells.length > 0 && i % 3 === 0;
      const useOuter = !useFocus && outerCells.length > 0 && i % 2 === 0;
      const pool = useFocus
        ? nearFocusCells
        : useOuter
          ? outerCells
          : walkableCells;

      let best: WalkableCell | undefined;
      let bestScore = -Infinity;
      const tries = Math.min(20, pool.length);
      for (let t = 0; t < tries; t++) {
        const cand = pool[Math.floor(Math.random() * pool.length)];
        if (!cand) continue;
        let minSep = 12;
        for (const pt of assigned) {
          const ds = Math.hypot(pt.x - cand.x, pt.z - cand.z);
          if (ds < minSep) minSep = ds;
        }
        const score = Math.min(6, minSep) * 2.5 + Math.random() * 1.5;
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      }

      if (best) {
        assigned.push({ x: best.x, z: best.z });
        m.targetX = best.x + (Math.random() - 0.5) * 0.4;
        m.targetZ = best.z + (Math.random() - 0.5) * 0.4;
        m.idleTimer = 0;
      }
    }
  }

  public update(
    dt: number,
    elapsed: number,
    walkableCells: WalkableCell[],
    grassCells: WalkableCell[],
    pondCells: WalkableCell[],
    flowerCells: WalkableCell[],
    foodCells: WalkableCell[],
    treeCells: WalkableCell[],
    stoneCells: WalkableCell[],
    shoreCells: WalkableCell[],
    plantableCells: WalkableCell[],
    shelters: ShelterSpot[],
    torchPositions: THREE.Vector3[],
    firePositions: THREE.Vector3[],
    stormActive: boolean,
    season: Season,
    islandRadius: number,
    getSurfaceHeight: (x: number, z: number) => number,
    callbacks?: MobUpdateCallbacks,
  ) {
    const clampedDt = Math.min(dt, 0.05);
    const energySeasonMult =
      season === 'winter'
        ? 1.4
        : season === 'autumn'
          ? 1.15
          : season === 'spring'
            ? 0.85
            : 1.0;
    const hydrationSeasonMult =
      season === 'summer' ? 1.65 : season === 'winter' ? 0.65 : 1.0;
    const thirstThreshold = season === 'summer' ? 58 : 46;
    const hungerThreshold =
      season === 'autumn' ? 64 : season === 'winter' ? 58 : 50;

    // Evaluate dynamic leadership & family roles every ~1.5s
    this.societyEvalTimer += clampedDt;
    if (this.societyEvalTimer >= 1.5) {
      this.societyEvalTimer = 0;
      this.refreshSocietyHierarchy(callbacks?.onSocietyEvent);
    }

    // Count species for smart hunting balance
    const speciesCount: Record<string, number> = {};
    for (let k = 0; k < this.actors.length; k++) {
      const t = this.actors[k].type;
      speciesCount[t] = (speciesCount[t] ?? 0) + 1;
    }

    for (let i = 0; i < this.actors.length; i++) {
      const m = this.actors[i];
      if (!m) continue;

      if (m.excitedTimer > 0) {
        m.excitedTimer = Math.max(0, m.excitedTimer - clampedDt);
      }
      if (m.breedCooldown > 0) {
        m.breedCooldown = Math.max(0, m.breedCooldown - clampedDt);
      }
      if (m.actionCooldown > 0) {
        m.actionCooldown = Math.max(0, m.actionCooldown - clampedDt);
      }
      if (m.socialCooldown > 0) {
        m.socialCooldown = Math.max(0, m.socialCooldown - clampedDt);
      }
      m.age += clampedDt;
      m.isFishingNow = false;

      // Shelter Proximity Check
      let nearestShelter: ShelterSpot | null = null;
      let nearestShelterDist = Infinity;
      let activeShelter: ShelterSpot | null = null;
      for (let s = 0; s < shelters.length; s++) {
        const sh = shelters[s];
        const sd = Math.hypot(sh.x - m.x, sh.z - m.z);
        const weighted = sh.kind === 'house' ? sd * 0.8 : sd;
        if (weighted < nearestShelterDist) {
          nearestShelterDist = weighted;
          nearestShelter = sh;
        }
        if (sd <= sh.radius && (!activeShelter || sh.protection > activeShelter.protection)) {
          activeShelter = sh;
        }
      }
      m.isSheltered = Boolean(activeShelter);
      m.shelterKind = activeShelter?.kind;

      if (m.isBaby) {
        m.growthProgress = Math.min(1.0, m.growthProgress + clampedDt * 0.024);
        if (m.growthProgress >= 1.0) {
          m.isBaby = false;
          m.socialRole = m.partnerId || m.childrenIds.length > 0 ? 'parent' : 'member';
          m.mood = 'Cresceu!';
        }
      }
      const targetScale = m.baseScale * m.growthProgress;
      if (Math.abs(m.group.scale.x - targetScale) > 0.005) {
        m.group.scale.setScalar(
          THREE.MathUtils.damp(m.group.scale.x, targetScale, 8, clampedDt),
        );
      }

      // Spin evolution crest/crown & leader halo gently
      if (m.evoTier2Mesh && m.evoTier2Mesh.visible) {
        m.evoTier2Mesh.rotation.y = elapsed * 2.2 + i;
      }
      if (m.evoTier3Mesh && m.evoTier3Mesh.visible) {
        m.evoTier3Mesh.rotation.y = elapsed * 1.6 + i;
      }
      if (m.evoAuraMesh && m.evoAuraMesh.visible) {
        const pulse = 1 + Math.sin(elapsed * 4 + i) * 0.08;
        m.evoAuraMesh.scale.setScalar(pulse);
      }
      if (m.leaderCrestMesh && m.leaderCrestMesh.visible) {
        m.leaderCrestMesh.rotation.y = elapsed * 1.9 + i;
        m.leaderCrestMesh.position.y =
          (m.type === 'human' ? 1.82 : m.type === 'cow' ? 1.48 : 1.32) +
          Math.sin(elapsed * 3 + i) * 0.04;
      }
      if (m.leaderRingMesh && m.leaderRingMesh.visible) {
        const lPulse = 1 + Math.sin(elapsed * 3.2 + i) * 0.06;
        m.leaderRingMesh.scale.setScalar(lPulse);
      }

      // Leader Aura Check & Cooperative Society Interactions (Parental Care, Clan Sharing, Mediation)
      const speciesLeader =
        m.leaderId && m.leaderId !== m.id ? this.getActorById(m.leaderId) : undefined;
      const nearLeaderAura = Boolean(
        m.socialRole === 'leader' ||
          (speciesLeader && Math.hypot(speciesLeader.x - m.x, speciesLeader.z - m.z) <= 4.8),
      );

      if (!m.isBaby && m.socialCooldown <= 0) {
        // 1. Parental Care & Family Food Sharing
        if (m.energy > 72 && (m.childrenIds.length > 0 || m.partnerId)) {
          for (let c = 0; c < this.actors.length; c++) {
            const kin = this.actors[c];
            if (
              kin.id !== m.id &&
              kin.familyId === m.familyId &&
              kin.energy < 52 &&
              Math.hypot(kin.x - m.x, kin.z - m.z) <= 2.6
            ) {
              m.energy = Math.max(45, m.energy - 10);
              kin.energy = Math.min(100, kin.energy + 24);
              kin.happiness = Math.min(100, kin.happiness + 14);
              m.happiness = Math.min(100, m.happiness + 10);
              kin.hopVelY = 2.4;
              m.hopVelY = 2.0;
              m.mood = 'Cuidando da família';
              kin.mood = 'Alimentado pela família';
              m.socialCooldown = 7.5;
              break;
            }
          }
        }

        // 2. Human Society Cooperation (Resource Sharing to Builders & Leader Mediation)
        if (m.type === 'human' && m.socialCooldown <= 0) {
          for (let h = 0; h < this.actors.length; h++) {
            const fellow = this.actors[h];
            if (fellow.id === m.id || fellow.type !== 'human' || fellow.isBaby) continue;
            const hd = Math.hypot(fellow.x - m.x, fellow.z - m.z);
            if (hd > 3.2) continue;

            // Share wood/stone with a fellow builder
            if (fellow.personality === 'build' && (m.wood > 1 || m.stone > 0)) {
              if (fellow.wood < 4 && m.wood > 0) {
                m.wood -= 1;
                fellow.wood += 1;
                m.mood = 'Apoio da família';
                fellow.happiness = Math.min(100, fellow.happiness + 8);
                m.socialCooldown = 6.5;
                break;
              } else if (fellow.stone < 2 && m.stone > 0) {
                m.stone -= 1;
                fellow.stone += 1;
                m.mood = 'Apoio da família';
                fellow.happiness = Math.min(100, fellow.happiness + 8);
                m.socialCooldown = 6.5;
                break;
              }
            }

            // Peaceful Leader mediates nearby conflict human
            if (
              m.socialRole === 'leader' &&
              m.personality !== 'conflict' &&
              fellow.personality === 'conflict'
            ) {
              fellow.actionCooldown = 14.0;
              fellow.happiness = Math.min(100, fellow.happiness + 18);
              fellow.mood = 'Acalmado pelo Líder';
              m.mood = 'Mediando conflito';
              m.hopVelY = 2.4;
              if (m.level >= 2 && Math.random() < 0.45) {
                this.setHumanPersonality(fellow.id, 'discover', false);
                callbacks?.onSocietyEvent?.(
                  `Líder ${m.label} pacificou ${fellow.label}!`,
                );
              }
              m.socialCooldown = 10.0;
              break;
            }
          }
        }
      }

      // Survival Drain: Energy & Hydration (weather & shelter sensitive)
      const weatherExposure = stormActive
        ? season === 'winter'
          ? 1.48
          : 1.24
        : 1.0;
      const shelterEnergyFactor = activeShelter
        ? activeShelter.kind === 'house'
          ? 0.35
          : 0.62
        : weatherExposure;
      const energyDrain =
        (m.routine === 'roam'
          ? 1.45
          : m.routine === 'guard'
            ? 1.05
            : m.routine === 'graze'
              ? 0.85
              : 0.42) *
        energySeasonMult *
        shelterEnergyFactor;
      const hydrationDrain = stormActive
        ? season === 'winter'
          ? activeShelter
            ? -0.4
            : -1.0
          : activeShelter
            ? -1.8
            : -4.0
        : (m.routine === 'roam'
            ? 1.15
            : m.type === 'frog'
              ? 0.35
              : 0.78) * hydrationSeasonMult;

      m.energy = Math.max(0, Math.min(100, m.energy - energyDrain * clampedDt));
      m.hydration = Math.max(
        0,
        Math.min(100, m.hydration - hydrationDrain * clampedDt),
      );

      // Proximity Survival Check: Drinking & Eating
      const nearWater = this.findNearestCell(m.x, m.z, pondCells);
      const nearFood = this.findNearestCell(m.x, m.z, foodCells);
      const nearFlower = this.findNearestCell(m.x, m.z, flowerCells);

      const isDrinking = Boolean(nearWater && nearWater.dist <= 1.85 && m.hydration < 94);
      const isEatingFood = Boolean(nearFood && nearFood.dist <= 1.35 && m.energy < 95);
      const isEatingFlower = Boolean(
        m.type !== 'human' && nearFlower && nearFlower.dist <= 1.25 && m.energy < 88,
      );
      const isGrazingGrass = Boolean(
        !isEatingFood &&
          !isEatingFlower &&
          m.type !== 'human' &&
          m.type !== 'frog' &&
          m.energy < 65 &&
          m.routine === 'graze' &&
          grassCells.length > 0 &&
          Math.abs(m.targetX - m.x) + Math.abs(m.targetZ - m.z) < 0.7,
      );

      if (isDrinking) {
        m.hydration = Math.min(100, m.hydration + 24 * clampedDt);
      }
      if (isEatingFood) {
        const foodGain = season === 'autumn' || season === 'winter' ? 32 : 28;
        m.energy = Math.min(100, m.energy + foodGain * clampedDt);
      } else if (isEatingFlower) {
        const flowerGain = season === 'spring' ? 22 : season === 'winter' ? 12 : 18;
        m.energy = Math.min(100, m.energy + flowerGain * clampedDt);
      } else if (isGrazingGrass) {
        const grassGain = season === 'winter' ? 5 : season === 'spring' ? 14 : 12;
        m.energy = Math.min(100, m.energy + grassGain * clampedDt);
      }

      // Floating 3D survival alert diamond when hungry, thirsty or low HP
      if (m.needIndicatorMesh) {
        const alertY = m.type === 'human' ? 1.98 : m.type === 'cow' ? 1.66 : 1.48;
        if (m.hydration < 38 || m.hp < 35) {
          m.needIndicatorMesh.visible = true;
          m.needIndicatorMesh.material = this.needThirstyMat;
          m.needIndicatorMesh.rotation.y = elapsed * 3.2;
          m.needIndicatorMesh.position.y = alertY + Math.sin(elapsed * 4 + i) * 0.08;
        } else if (m.energy < 38) {
          m.needIndicatorMesh.visible = true;
          m.needIndicatorMesh.material = this.needHungryMat;
          m.needIndicatorMesh.rotation.y = elapsed * 3.2;
          m.needIndicatorMesh.position.y = alertY + Math.sin(elapsed * 4 + i) * 0.08;
        } else {
          m.needIndicatorMesh.visible = false;
        }
      }

      // Death check: Fire proximity, Starvation, Dehydration, Old Age
      let minFireDist = Infinity;
      for (let f = 0; f < firePositions.length; f++) {
        const fp = firePositions[f];
        const fd = Math.hypot(m.x - fp.x, m.z - fp.z);
        if (fd < minFireDist) minFireDist = fd;
      }
      if (minFireDist < 1.35) {
        m.hp -= 24 * clampedDt;
      } else if (m.energy <= 1 || m.hydration <= 1) {
        m.hp -= 7.5 * clampedDt;
      } else if (m.energy > 45 && m.hydration > 45) {
        m.hp = Math.min(100, m.hp + 2.4 * clampedDt);
      }

      if (m.hp <= 0 || m.age >= m.maxAge) {
        const cause: DeathCause =
          minFireDist < 1.6
            ? 'fire'
            : m.hydration <= 1
              ? 'dehydration'
              : m.energy <= 1
                ? 'starvation'
                : 'old_age';
        const dead = m;
        this.removeMob(dead.id);
        speciesCount[dead.type] = Math.max(0, (speciesCount[dead.type] ?? 1) - 1);
        i--;
        callbacks?.onMobDeath?.(dead, cause);
        continue;
      }

      // Passive XP progression gated by basic survival, happiness & leader aura
      if (m.level < 3 && m.energy >= 25 && m.hydration >= 25) {
        const xpRate =
          m.routine === 'graze' || m.routine === 'guard' ? 2.4 : 1.5;
        const seasonXpBoost =
          season === 'spring' && (m.type === 'bee' || m.routine === 'graze')
            ? 1.25
            : 1.0;
        const leaderXpBoost = nearLeaderAura ? 1.25 : 1.0;
        const harmonyBoost =
          (stormActive ? 1.25 : 1.0) *
          seasonXpBoost *
          leaderXpBoost *
          (m.energy > 65 && m.hydration > 65 && m.happiness > 70 ? 1.3 : 1.0);
        m.xp += clampedDt * xpRate * harmonyBoost;
        if (m.xp >= m.maxXp) {
          const res = this.grantMobXp(m.id, 0);
          if (res?.evolved) {
            callbacks?.onAutoEvolve?.(m);
          }
        }
      }

      // Autonomous Reproduction Check (Animals & Humans)
      let matePartner: MobActor | null = null;
      if (
        !m.isBaby &&
        m.breedCooldown <= 0 &&
        this.actors.length < MAX_POPULATION &&
        m.energy >= 66 &&
        m.hydration >= 66 &&
        m.happiness >= 64 &&
        m.personality !== 'conflict'
      ) {
        let bestMateDist = 4.5;
        for (let p = 0; p < this.actors.length; p++) {
          const other = this.actors[p];
          if (
            this.isCompatibleMate(m, other) &&
            other.breedCooldown <= 0 &&
            other.energy >= 62 &&
            other.hydration >= 62 &&
            other.happiness >= 60 &&
            other.personality !== 'conflict'
          ) {
            const d = Math.hypot(other.x - m.x, other.z - m.z);
            if (d < bestMateDist) {
              bestMateDist = d;
              matePartner = other;
            }
          }
        }
        if (matePartner && bestMateDist <= 1.75) {
          this.tryBreedPair(m, matePartner, callbacks?.onBreed);
          matePartner = null;
        }
      }

      // Flying Bee Logic adapted by Routine, Survival Needs, Season, Reproduction & Storm
      if (m.type === 'bee') {
        const wantsWater = m.hydration < thirstThreshold && nearWater;
        const wantsFood =
          !wantsWater && m.energy < hungerThreshold && (nearFood || nearFlower);

        const seasonBeeMult =
          season === 'spring' ? 1.25 : season === 'winter' ? 0.75 : 1.0;
        const speedMult =
          (stormActive
            ? 0.55
            : m.routine === 'roam'
              ? 1.45
              : m.routine === 'rest'
                ? 0.45
                : m.routine === 'guard'
                  ? 1.1
                  : 0.95) * seasonBeeMult;

        let desiredX: number;
        let desiredZ: number;
        let desiredY: number;

        if (wantsWater && nearWater) {
          desiredX = nearWater.cell.x;
          desiredZ = nearWater.cell.z;
          desiredY = nearWater.cell.y + 0.65 + m.hopOffsetY;
          m.mood = isDrinking ? 'Bebendo água' : 'Buscando água';
        } else if (wantsFood && (nearFood || nearFlower)) {
          const target = (nearFood ?? nearFlower)!;
          desiredX = target.cell.x;
          desiredZ = target.cell.z;
          desiredY = target.cell.y + 0.72 + m.hopOffsetY;
          m.mood =
            isEatingFood || isEatingFlower
              ? 'Coletando néctar'
              : 'Buscando flores';
        } else if (matePartner) {
          desiredX = matePartner.x;
          desiredZ = matePartner.z;
          desiredY = matePartner.y + m.hopOffsetY;
          m.mood = 'Procurando par';
        } else {
          m.mood = m.isBaby
            ? 'Abelha filhote'
            : stormActive
              ? 'Abrigo na copa'
              : m.routine === 'graze'
                ? 'Polinizando'
                : m.routine === 'guard'
                  ? 'Patrulha aérea'
                  : 'Voando';
          m.orbitPhase = (m.orbitPhase ?? 0) + clampedDt * speedMult;
          const t = m.orbitPhase;
          const flowerAnchor =
            flowerCells.length > 0
              ? flowerCells[(i * 11 + 3) % flowerCells.length]
              : undefined;
          const centerX =
            m.routine === 'guard'
              ? -Math.max(4.5, islandRadius * 0.35)
              : flowerAnchor
                ? flowerAnchor.x * 0.55
                : (i % 2 === 0 ? 1 : -1) * Math.max(2.0, islandRadius * 0.28);
          const centerZ =
            m.routine === 'guard'
              ? -Math.max(4.5, islandRadius * 0.35)
              : flowerAnchor
                ? flowerAnchor.z * 0.55
                : (i % 3 === 0 ? -1 : 1) * Math.max(2.0, islandRadius * 0.25);
          const spreadFactor = Math.max(1.0, islandRadius / 11);
          const radiusX =
            (stormActive
              ? 1.5
              : m.routine === 'roam'
                ? 6.4
                : m.routine === 'rest'
                  ? 1.4
                  : 4.2) * spreadFactor;
          const radiusZ =
            (stormActive
              ? 1.3
              : m.routine === 'roam'
                ? 5.6
                : m.routine === 'rest'
                  ? 1.2
                  : 3.4) * spreadFactor;

          desiredX = centerX + Math.sin(t) * radiusX;
          desiredZ = centerZ + Math.sin(t * 2) * radiusZ;
          desiredY =
            (m.baseFlyingY ?? 4.3) +
            (m.routine === 'rest' || stormActive ? -0.6 : 0) +
            Math.sin(elapsed * 3.4 + i) * 0.35 +
            m.hopOffsetY;
        }

        const targetHappyBee =
          m.energy * 0.44 + m.hydration * 0.44 + (stormActive ? 6 : 12);
        m.happiness = THREE.MathUtils.damp(m.happiness, targetHappyBee, 1.8, clampedDt);

        const dx = desiredX - m.x;
        const dz = desiredZ - m.z;
        if (dx * dx + dz * dz > 0.0001) {
          const targetYaw = Math.atan2(dx, dz);
          m.yaw += shortestAngleDiff(m.yaw, targetYaw) * (1 - Math.exp(-8 * clampedDt));
        }

        m.x = THREE.MathUtils.damp(m.x, desiredX, 6, clampedDt);
        m.z = THREE.MathUtils.damp(m.z, desiredZ, 6, clampedDt);
        m.y = THREE.MathUtils.damp(m.y, desiredY, 7, clampedDt);

        if (m.hopVelY !== 0 || m.hopOffsetY > 0) {
          m.hopVelY -= 12 * clampedDt;
          m.hopOffsetY += m.hopVelY * clampedDt;
          if (m.hopOffsetY <= 0) {
            m.hopOffsetY = 0;
            m.hopVelY = 0;
          }
        }

        m.group.position.set(m.x, m.y, m.z);
        m.group.rotation.y = m.yaw;

        if (m.wings) {
          const flap = Math.sin(elapsed * 42 + i) * 0.65;
          m.wings[0].rotation.z = flap;
          m.wings[1].rotation.z = -flap;
        }
        continue;
      }

      // Environmental Smart AI: detect Fire, Conflict Human, or Active Hunter
      let threatX = 0;
      let threatZ = 0;
      let hasFireThreat = false;
      let hasHumanThreat = false;
      let threatReason = '';

      for (let f = 0; f < firePositions.length; f++) {
        const fp = firePositions[f];
        const fd = Math.hypot(m.x - fp.x, m.z - fp.z);
        if (fd < 3.2) {
          hasFireThreat = true;
          threatX = fp.x;
          threatZ = fp.z;
          break;
        }
      }

      if (!hasFireThreat && m.personality !== 'conflict') {
        for (let c = 0; c < this.actors.length; c++) {
          const other = this.actors[c];
          if (other === m || other.type !== 'human' || other.isBaby) continue;
          const distToHuman = Math.hypot(m.x - other.x, m.z - other.z);
          if (other.personality === 'conflict' && distToHuman < 3.1) {
            hasHumanThreat = true;
            threatX = other.x;
            threatZ = other.z;
            threatReason = 'Fugindo de conflito!';
            break;
          }
          if (
            other.personality === 'hunt' &&
            m.type !== 'human' &&
            other.actionCooldown < 4.0 &&
            distToHuman < 3.2
          ) {
            hasHumanThreat = true;
            threatX = other.x;
            threatZ = other.z;
            threatReason = 'Fugindo do caçador!';
            break;
          }
        }
      }

      // Survival Happiness Update (includes Shelter & Leader/Family aura vs Bad Weather)
      const safetyBonus = hasFireThreat || hasHumanThreat ? 0 : 14;
      const socialMoraleBonus = nearLeaderAura ? 5 : 0;
      const weatherSafetyAdj = activeShelter
        ? activeShelter.kind === 'house'
          ? 12
          : 7
        : stormActive && m.type !== 'frog'
          ? -10
          : 0;
      const targetHappiness = Math.max(
        0,
        Math.min(
          100,
          m.energy * 0.4 +
            m.hydration * 0.4 +
            safetyBonus +
            socialMoraleBonus +
            weatherSafetyAdj,
        ),
      );
      m.happiness = THREE.MathUtils.damp(m.happiness, targetHappiness, 1.8, clampedDt);

      const seekingWater =
        !hasFireThreat && !hasHumanThreat && m.hydration < thirstThreshold && pondCells.length > 0;
      const seekingFood =
        !hasFireThreat && !hasHumanThreat && !seekingWater && m.energy < hungerThreshold;
      const seekingShelter =
        !hasFireThreat &&
        !hasHumanThreat &&
        !seekingWater &&
        !seekingFood &&
        m.type !== 'frog' &&
        (stormActive || (season === 'winter' && m.routine === 'rest')) &&
        nearestShelter !== null &&
        !(m.type === 'human' && m.personality === 'build' && shelters.length === 0);
      const nearWarmTorch =
        season === 'winter' &&
        torchPositions.some((tp) => Math.hypot(tp.x - m.x, tp.z - m.z) < 4.0);

      // Human Personality Action Selection (Adult Humans when not in urgent survival/flee)
      let humanSpeedMult = 1.0;
      let performingHumanAction = false;

      if (
        m.type === 'human' &&
        !m.isBaby &&
        !hasFireThreat &&
        !hasHumanThreat &&
        !seekingWater &&
        !seekingFood &&
        !seekingShelter &&
        !matePartner
      ) {
        if (m.personality === 'build') {
          performingHumanAction = true;
          const houseCountBuilt = shelters.filter((s) => s.kind === 'house').length;
          const fenceCountBuilt = shelters.filter((s) => s.kind === 'fence').length;
          const targetStructure: 'house' | 'fence' =
            houseCountBuilt <= fenceCountBuilt ? 'house' : 'fence';
          const needWood = targetStructure === 'house' ? 4 : 2;
          const needStone = targetStructure === 'house' ? 2 : 0;

          if (m.wood < needWood && treeCells.length > 0) {
            m.mood = `Coletando madeira (${m.wood}/${needWood})`;
            const treeSpot = this.findNearestCell(m.x, m.z, treeCells);
            if (treeSpot) {
              if (treeSpot.dist <= 2.6 && m.actionCooldown <= 0) {
                const got = callbacks?.onGatherResource?.(m, 'wood') ?? 2;
                m.wood += got;
                m.actionCooldown = 6.2;
                m.hopVelY = 2.4;
                m.excitedTimer = 0.7;
                m.mood = `Coletou +${got} Madeira`;
              } else if (
                Math.hypot(m.targetX - treeSpot.cell.x, m.targetZ - treeSpot.cell.z) > 1.7
              ) {
                m.targetX = treeSpot.cell.x;
                m.targetZ = treeSpot.cell.z;
                m.idleTimer = 0;
              }
            }
          } else if (m.stone < needStone) {
            m.mood = `Coletando pedra (${m.stone}/${needStone})`;
            const rockPool = stoneCells.length > 0 ? stoneCells : walkableCells;
            const rockSpot = this.findNearestCell(m.x, m.z, rockPool);
            if (rockSpot) {
              if (rockSpot.dist <= 2.6 && m.actionCooldown <= 0) {
                const got = callbacks?.onGatherResource?.(m, 'stone') ?? 2;
                m.stone += got;
                m.actionCooldown = 6.2;
                m.hopVelY = 2.4;
                m.excitedTimer = 0.7;
                m.mood = `Coletou +${got} Pedra`;
              } else if (
                Math.hypot(m.targetX - rockSpot.cell.x, m.targetZ - rockSpot.cell.z) > 1.6
              ) {
                m.targetX = rockSpot.cell.x;
                m.targetZ = rockSpot.cell.z;
                m.idleTimer = 0;
              }
            }
          } else {
            m.mood =
              targetStructure === 'house'
                ? 'Construindo Pequena Casa'
                : 'Construindo Cerca de Abrigo';
            const tooCloseToShelterHere = shelters.some(
              (sh) => Math.hypot(sh.x - m.x, sh.z - m.z) < 3.0,
            );
            const buildSpot = this.findNearestCell(m.x, m.z, walkableCells);
            let builtHere = false;
            if (
              !tooCloseToShelterHere &&
              m.actionCooldown <= 0 &&
              buildSpot &&
              buildSpot.dist <= 2.6
            ) {
              const built = callbacks?.onHumanBuild?.(m, targetStructure) ?? false;
              builtHere = built;
              m.actionCooldown = built ? 12.0 : 2.0;
              if (built) {
                m.wood = Math.max(0, m.wood - needWood);
                m.stone = Math.max(0, m.stone - needStone);
                m.hopVelY = 2.8;
                m.excitedTimer = 1.0;
                m.happiness = Math.min(100, m.happiness + 18);
                m.mood =
                  targetStructure === 'house'
                    ? 'Construiu uma Casa!'
                    : 'Construiu uma Cerca!';
                const res = this.grantMobXp(m.id, 28);
                if (res?.evolved) callbacks?.onAutoEvolve?.(m);
              }
            }
            if (!builtHere && Math.hypot(m.targetX - m.x, m.targetZ - m.z) < 0.6) {
              const nextSite = this.findDispersedCell(m, walkableCells, {
                minDist: 3.5,
                maxDist: islandRadius * 1.8,
                islandRadius,
                firePositions,
                preferOuter: islandRadius > 12 || shelters.length >= 2,
                avoidShelters: shelters,
              });
              if (nextSite) {
                m.targetX = nextSite.x;
                m.targetZ = nextSite.z;
                m.idleTimer = 0;
              }
            }
          }
        } else if (m.personality === 'plant') {
          performingHumanAction = true;
          m.mood = 'Plantando na ilha';
          const plantPool =
            plantableCells.length > 0 ? plantableCells : walkableCells;
          const plantSpot = this.findNearestCell(m.x, m.z, plantPool);
          if (plantSpot) {
            if (plantSpot.dist <= 2.25 && m.actionCooldown <= 0) {
              const planted = callbacks?.onHumanPlant?.(m) ?? false;
              m.actionCooldown = planted ? 11.5 : 3.0;
              if (planted) {
                m.hopVelY = 2.5;
                m.excitedTimer = 0.85;
                m.happiness = Math.min(100, m.happiness + 14);
                m.mood = 'Plantou mudas!';
                const res = this.grantMobXp(m.id, 22);
                if (res?.evolved) callbacks?.onAutoEvolve?.(m);
              }
              // Move toward a new uncrowded spot across the island after planting
              const nextPlot = this.findDispersedCell(m, plantPool, {
                minDist: 3.5,
                maxDist: islandRadius * 1.8,
                islandRadius,
                firePositions,
                preferOuter: islandRadius > 12,
              });
              if (nextPlot) {
                m.targetX = nextPlot.x;
                m.targetZ = nextPlot.z;
                m.idleTimer = 0;
              }
            } else if (Math.hypot(m.targetX - m.x, m.targetZ - m.z) < 0.5) {
              const nextPlot =
                islandRadius > 12 && Math.random() < 0.55
                  ? this.findDispersedCell(m, plantPool, {
                      minDist: 3.2,
                      maxDist: islandRadius * 1.8,
                      islandRadius,
                      firePositions,
                      preferOuter: true,
                    })
                  : plantSpot.cell;
              if (nextPlot) {
                m.targetX = nextPlot.x;
                m.targetZ = nextPlot.z;
                m.idleTimer = 0;
              }
            }
          }
        } else if (m.personality === 'fish') {
          performingHumanAction = true;
          const shorePool = shoreCells.length > 0 ? shoreCells : pondCells;
          const fishSpot = this.findNearestCell(m.x, m.z, shorePool);
          if (fishSpot) {
            if (fishSpot.dist <= 1.85) {
              m.isFishingNow = true;
              m.mood = 'Pescando no mar';
              m.targetX = m.x;
              m.targetZ = m.z;
              const outwardYaw = Math.atan2(m.x, m.z);
              m.yaw += shortestAngleDiff(m.yaw, outwardYaw) * (1 - Math.exp(-6 * clampedDt));
              if (m.actionCooldown <= 0) {
                const caught = callbacks?.onHumanFish?.(m) ?? false;
                m.actionCooldown = caught ? 10.5 : 4.5;
                if (caught) {
                  m.hopVelY = 2.8;
                  m.excitedTimer = 0.95;
                  m.energy = Math.min(100, m.energy + 36);
                  m.happiness = Math.min(100, m.happiness + 16);
                  m.mood = 'Pescou um peixe!';
                  const res = this.grantMobXp(m.id, 24);
                  if (res?.evolved) callbacks?.onAutoEvolve?.(m);
                }
              }
            } else {
              m.mood = 'Indo pescar na costa';
              if (Math.hypot(m.targetX - m.x, m.targetZ - m.z) < 0.6) {
                const spreadShore = this.findDispersedCell(m, shorePool, {
                  minDist: 1.5,
                  maxDist: islandRadius * 2.2,
                  islandRadius,
                  firePositions,
                  preferOuter: true,
                });
                const chosenShore = spreadShore ?? fishSpot.cell;
                m.targetX = chosenShore.x;
                m.targetZ = chosenShore.z;
                m.idleTimer = 0;
              }
            }
          }
        } else if (m.personality === 'deforest') {
          const nearestTree = this.findNearestCell(m.x, m.z, treeCells);
          if (nearestTree) {
            performingHumanAction = true;
            m.mood = 'Desmatando árvores';
            if (nearestTree.dist <= 2.35 && m.actionCooldown <= 0) {
              const chopped = callbacks?.onChopTree?.(m) ?? false;
              m.actionCooldown = chopped ? 12.5 : 4.0;
              if (chopped) {
                m.wood += 3;
                m.hopVelY = 2.6;
                m.excitedTimer = 0.85;
                m.energy = Math.min(100, m.energy + 12);
                const res = this.grantMobXp(m.id, 22);
                if (res?.evolved) callbacks?.onAutoEvolve?.(m);
              }
            } else if (
              Math.hypot(m.targetX - nearestTree.cell.x, m.targetZ - nearestTree.cell.z) > 1.6
            ) {
              m.targetX = nearestTree.cell.x;
              m.targetZ = nearestTree.cell.z;
              m.idleTimer = 0;
            }
          }
        } else if (m.personality === 'conflict') {
          let rival: MobActor | null = null;
          let rivalDist = 9.5;
          for (let r = 0; r < this.actors.length; r++) {
            const candidate = this.actors[r];
            if (candidate === m || candidate.isBaby || candidate.type === 'bee') continue;
            const d = Math.hypot(candidate.x - m.x, candidate.z - m.z);
            const priorityDist = candidate.type === 'human' ? d * 0.65 : d;
            if (priorityDist < rivalDist) {
              rivalDist = priorityDist;
              rival = candidate;
            }
          }
          if (rival) {
            performingHumanAction = true;
            humanSpeedMult = 1.24;
            const actualDist = Math.hypot(rival.x - m.x, rival.z - m.z);
            m.mood = 'Gerando conflito!';
            if (actualDist <= 1.85 && m.actionCooldown <= 0) {
              m.actionCooldown = 8.0;
              m.hopVelY = 3.0;
              m.excitedTimer = 0.9;
              rival.hopVelY = 3.4;
              rival.excitedTimer = 1.0;
              rival.happiness = Math.max(12, rival.happiness - 18);
              rival.energy = Math.max(12, rival.energy - 10);
              rival.hp = Math.max(0, rival.hp - 26);
              rival.mood = 'Em conflito!';
              callbacks?.onConflictClash?.(m, rival);
              if (rival.hp <= 0) {
                const fallen = rival;
                const fallenIdx = this.actors.indexOf(fallen);
                this.removeMob(fallen.id);
                speciesCount[fallen.type] = Math.max(
                  0,
                  (speciesCount[fallen.type] ?? 1) - 1,
                );
                if (fallenIdx !== -1 && fallenIdx < i) i--;
                callbacks?.onMobDeath?.(fallen, 'conflict');
              }
            } else if (Math.hypot(m.targetX - rival.x, m.targetZ - rival.z) > 1.2) {
              m.targetX = rival.x;
              m.targetZ = rival.z;
              m.idleTimer = 0;
            }
          }
        } else if (m.personality === 'hunt') {
          let prey: MobActor | null = null;
          let bestScore = Infinity;
          for (let p = 0; p < this.actors.length; p++) {
            const candidate = this.actors[p];
            if (
              candidate.type === 'human' ||
              candidate.type === 'bee' ||
              candidate.isBaby
            ) {
              continue;
            }
            const d = Math.hypot(candidate.x - m.x, candidate.z - m.z);
            // Prefer species with 2+ members first so biodiversity survives longer
            const count = speciesCount[candidate.type] ?? 1;
            const score = count >= 2 ? d : d + 6;
            if (score < bestScore) {
              bestScore = score;
              prey = candidate;
            }
          }
          if (prey) {
            performingHumanAction = true;
            humanSpeedMult = 1.32;
            const dPrey = Math.hypot(prey.x - m.x, prey.z - m.z);
            m.mood = 'Caçando animais';
            if (dPrey <= 1.5 && m.actionCooldown <= 0) {
              m.actionCooldown = 15.0;
              m.hopVelY = 3.0;
              m.excitedTimer = 1.0;
              m.energy = Math.min(100, m.energy + 46);
              m.happiness = Math.min(100, m.happiness + 18);
              m.mood = 'Caça concluída!';
              const res = this.grantMobXp(m.id, 30);
              if (res?.evolved) callbacks?.onAutoEvolve?.(m);
              const preyRef = prey;
              const preyIdx = this.actors.indexOf(preyRef);
              this.removeMob(preyRef.id);
              speciesCount[preyRef.type] = Math.max(
                0,
                (speciesCount[preyRef.type] ?? 1) - 1,
              );
              if (preyIdx !== -1 && preyIdx < i) i--;
              callbacks?.onHuntCatch?.(m, preyRef);
            } else if (Math.hypot(m.targetX - prey.x, m.targetZ - prey.z) > 1.0) {
              m.targetX = prey.x;
              m.targetZ = prey.z;
              m.idleTimer = 0;
            }
          }
        } else {
          // 'discover'
          performingHumanAction = true;
          humanSpeedMult = 1.22;
          m.mood = 'Em descoberta';
          if (m.actionCooldown <= 0) {
            m.actionCooldown = 9.5;
            m.hopVelY = 2.6;
            m.excitedTimer = 0.8;
            m.happiness = Math.min(100, m.happiness + 10);
            m.mood = 'Descoberta na ilha!';
            const res = this.grantMobXp(m.id, 22);
            if (res?.evolved) callbacks?.onAutoEvolve?.(m);
            callbacks?.onHumanDiscover?.(m);
          }
        }
      }

      // Family & Herd Cohesion Targets
      const parentAnchor =
        m.isBaby && m.parentIds.length > 0
          ? this.getActorById(m.parentIds[0]) ?? this.getActorById(m.parentIds[1] ?? '')
          : undefined;
      const familyAnchor =
        parentAnchor ??
        (m.socialRole !== 'leader' && speciesLeader ? speciesLeader : undefined) ??
        (m.partnerId ? this.getActorById(m.partnerId) : undefined);

      const followingParent = Boolean(
        m.isBaby &&
          parentAnchor &&
          !hasFireThreat &&
          !hasHumanThreat &&
          !seekingWater &&
          !seekingFood &&
          !seekingShelter &&
          Math.hypot(parentAnchor.x - m.x, parentAnchor.z - m.z) > 2.6,
      );
      const maxHerdSpread = Math.max(13.5, islandRadius * 1.18);
      const rallyingToHerd = Boolean(
        !followingParent &&
          !performingHumanAction &&
          !matePartner &&
          !hasFireThreat &&
          !hasHumanThreat &&
          !seekingWater &&
          !seekingFood &&
          !seekingShelter &&
          familyAnchor &&
          m.routine !== 'roam' &&
          Math.hypot(familyAnchor.x - m.x, familyAnchor.z - m.z) > maxHerdSpread,
      );

      if (hasFireThreat || hasHumanThreat) {
        m.mood = hasFireThreat ? 'Fugindo do fogo!' : threatReason;
        const fleeDx = m.x - threatX;
        const fleeDz = m.z - threatZ;
        const fleeLen = Math.hypot(fleeDx, fleeDz) || 1;
        const candidateX = m.x + (fleeDx / fleeLen) * 3.8;
        const candidateZ = m.z + (fleeDz / fleeLen) * 3.8;
        const cg = getSurfaceHeight(candidateX, candidateZ);
        if (cg >= 0.9 && Math.abs(cg - m.y) <= 1.35) {
          m.targetX = candidateX;
          m.targetZ = candidateZ;
          m.idleTimer = 0;
        }
      } else if (isDrinking && m.hydration < 85) {
        m.mood = 'Bebendo água';
      } else if (isEatingFood) {
        m.mood = season === 'autumn' ? 'Estocando alimento' : 'Comendo alimento';
      } else if (isEatingFlower) {
        m.mood = season === 'spring' ? 'Saboreando flores' : 'Comendo flores';
      } else if (seekingWater) {
        m.mood = season === 'summer' ? 'Refrescando no verão' : 'Buscando água';
        if (nearWater && Math.hypot(m.targetX - nearWater.cell.x, m.targetZ - nearWater.cell.z) > 1.8) {
          m.targetX = nearWater.cell.x;
          m.targetZ = nearWater.cell.z;
          m.idleTimer = 0;
        }
      } else if (seekingFood) {
        m.mood =
          season === 'autumn'
            ? 'Estocando alimento'
            : season === 'winter'
              ? 'Procurando comida no frio'
              : 'Buscando alimento';
        const foodTarget = nearFood ?? nearFlower ?? this.findNearestCell(m.x, m.z, grassCells);
        if (foodTarget && Math.hypot(m.targetX - foodTarget.cell.x, m.targetZ - foodTarget.cell.z) > 1.4) {
          m.targetX = foodTarget.cell.x;
          m.targetZ = foodTarget.cell.z;
          m.idleTimer = 0;
        }
      } else if (seekingShelter && nearestShelter) {
        if (activeShelter) {
          m.mood =
            activeShelter.kind === 'house'
              ? season === 'winter'
                ? 'Aquecido na casa!'
                : 'Abrigo na casa!'
              : 'Protegido na cerca!';
        } else {
          m.mood =
            m.socialRole === 'leader'
              ? 'Guiando ao abrigo!'
              : nearestShelter.kind === 'house'
                ? 'Correndo para a casa!'
                : 'Buscando abrigo na cerca!';
          const angleOffset = (i * 1.35) % (Math.PI * 2);
          const standRadius = nearestShelter.kind === 'house' ? 1.55 : 0.75;
          const shelterTargetX =
            nearestShelter.x + Math.cos(angleOffset) * standRadius;
          const shelterTargetZ =
            nearestShelter.z + Math.sin(angleOffset) * standRadius;
          if (Math.hypot(m.targetX - shelterTargetX, m.targetZ - shelterTargetZ) > 1.2) {
            m.targetX = shelterTargetX;
            m.targetZ = shelterTargetZ;
            m.idleTimer = 0;
          }
        }
      } else if (matePartner) {
        m.mood = 'Procurando par';
        if (Math.hypot(m.targetX - matePartner.x, m.targetZ - matePartner.z) > 1.2) {
          m.targetX = matePartner.x;
          m.targetZ = matePartner.z;
          m.idleTimer = 0;
        }
      } else if (followingParent && parentAnchor) {
        m.mood = m.type === 'human' ? 'Com os pais' : 'Seguindo os pais';
        if (Math.hypot(m.targetX - parentAnchor.x, m.targetZ - parentAnchor.z) > 1.4) {
          m.targetX = parentAnchor.x + Math.cos(i) * 0.9;
          m.targetZ = parentAnchor.z + Math.sin(i) * 0.9;
          m.idleTimer = 0;
        }
      } else if (rallyingToHerd && familyAnchor) {
        m.mood = m.type === 'human' ? `Com ${m.familyName}` : `Em ${m.familyName}`;
        if (Math.hypot(m.targetX - familyAnchor.x, m.targetZ - familyAnchor.z) > 5.2) {
          m.targetX = familyAnchor.x + Math.cos(i * 1.7) * 4.2;
          m.targetZ = familyAnchor.z + Math.sin(i * 1.7) * 4.2;
          m.idleTimer = 0;
        }
      } else if (performingHumanAction) {
        // Mood already updated by human personality branch
      } else if (m.isBaby) {
        m.mood = m.type === 'human' ? 'Criança' : 'Filhote';
      } else if (activeShelter && (stormActive || season === 'winter')) {
        m.mood =
          activeShelter.kind === 'house' ? 'Abrigo na casa!' : 'Protegido na cerca!';
      } else if (stormActive && m.type !== 'frog') {
        m.mood = season === 'winter' ? 'Abrigo da nevasca' : 'Abrigo da tempestade';
      } else if (nearWarmTorch) {
        m.mood = 'Aquecendo na tocha';
      } else if (m.type === 'frog' && stormActive && season !== 'winter') {
        m.mood = 'Curtindo a chuva';
      } else if (m.socialRole === 'leader' && m.routine === 'guard') {
        m.mood = 'Protegendo a sociedade';
      } else if (m.routine === 'graze') {
        m.mood =
          m.type === 'human'
            ? 'Colhendo frutos'
            : season === 'spring'
              ? 'Pastando na primavera'
              : 'Pastando';
      } else if (m.routine === 'rest') {
        m.mood = 'Descansando';
      } else if (m.routine === 'guard') {
        m.mood = 'Vigiando';
      } else {
        m.mood = 'Explorando';
      }

      // Pause gently while drinking/eating/sheltering inside a structure during a storm
      const restingInShelter = Boolean(
        seekingShelter &&
          activeShelter &&
          Math.hypot(m.x - activeShelter.x, m.z - activeShelter.z) <= activeShelter.radius * 0.8,
      );
      const consumingNeed =
        restingInShelter ||
        (isDrinking && m.hydration < 86) ||
        (isEatingFood && m.energy < 88) ||
        (isEatingFlower && m.energy < 82);

      // Ground / Pond Mobs AI driven by MobRoutine + Survival + Threat + Season + Storm
      const dx = m.targetX - m.x;
      const dz = m.targetZ - m.z;
      const distSq = dx * dx + dz * dz;

      const levelSpeedBonus = m.level === 3 ? 1.18 : m.level === 2 ? 1.08 : 1.0;
      const threatSpeedBoost =
        hasFireThreat || hasHumanThreat
          ? 1.75
          : seekingFood && season === 'autumn'
            ? 1.38
            : seekingWater || seekingFood
              ? 1.25
              : 1.0;
      const fatigueFactor = !hasFireThreat && (m.energy < 20 || m.hydration < 20) ? 0.78 : 1.0;
      const routineSpeedMult =
        (m.routine === 'roam'
          ? 1.45
          : m.routine === 'rest'
            ? 0.65
            : m.routine === 'guard'
              ? 1.15
              : 0.95) *
        levelSpeedBonus *
        threatSpeedBoost *
        humanSpeedMult *
        fatigueFactor;

      if (consumingNeed) {
        // Stay at water/food spot while consuming
        m.targetX = m.x;
        m.targetZ = m.z;
      } else if (distSq < 0.05) {
        m.idleTimer -= clampedDt;
        if (m.idleTimer <= 0) {
          const exploreExpanded =
            m.routine === 'roam' ||
            m.personality === 'discover' ||
            (islandRadius > 12 && Math.random() < 0.55);

          let pool =
            seekingWater && pondCells.length > 0
              ? pondCells
              : seekingFood && foodCells.length > 0
                ? foodCells
                : seekingFood && flowerCells.length > 0
                  ? flowerCells
                  : m.type === 'frog' && pondCells.length > 0
                    ? pondCells
                    : m.routine === 'graze' &&
                        m.type !== 'human' &&
                        !exploreExpanded &&
                        grassCells.length > 0
                      ? grassCells
                      : walkableCells;

          if (pool.length === 0) pool = walkableCells;

          const minStep =
            m.routine === 'roam' || m.personality === 'discover'
              ? Math.max(3.2, islandRadius * 0.3)
              : 1.8;
          const maxStep =
            m.routine === 'roam' || m.personality === 'discover'
              ? islandRadius * 2.2
              : Math.max(6.8, islandRadius * 0.9);

          const chosen = this.findDispersedCell(m, pool, {
            minDist: minStep,
            maxDist: maxStep,
            islandRadius,
            firePositions,
            torchPositions,
            preferNearTorch:
              m.routine === 'rest' ||
              ((stormActive || season === 'winter') && m.type !== 'frog'),
            preferOuter: exploreExpanded,
            maxCenterRadius:
              m.routine === 'guard'
                ? Math.max(6.5, islandRadius * 0.88)
                : undefined,
          });

          if (chosen) {
            m.targetX = chosen.x + (Math.random() - 0.5) * 0.45;
            m.targetZ = chosen.z + (Math.random() - 0.5) * 0.45;
          }
          m.idleTimer =
            m.routine === 'rest'
              ? 2.8 + Math.random() * 2.2
              : m.routine === 'roam' || m.personality === 'discover'
                ? 0.25 + Math.random() * 0.75
                : 0.9 + Math.random() * 1.6;
        }
      } else {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const targetYaw = Math.atan2(nx, nz);
        m.yaw +=
          shortestAngleDiff(m.yaw, targetYaw) * (1 - Math.exp(-9 * clampedDt));

        const step = Math.min(dist, m.speed * routineSpeedMult * clampedDt);
        let movedOk = false;
        const detourAngles = [0, 0.75, -0.75, 1.45, -1.45];

        for (let aIdx = 0; aIdx < detourAngles.length; aIdx++) {
          const ang = detourAngles[aIdx];
          const cosA = Math.cos(ang);
          const sinA = Math.sin(ang);
          const dirX = nx * cosA - nz * sinA;
          const dirZ = nx * sinA + nz * cosA;
          const nextX = m.x + dirX * step;
          const nextZ = m.z + dirZ * step;
          const nextGround = getSurfaceHeight(nextX, nextZ);

          if (Math.abs(nextGround - m.y) <= 1.65 && nextGround >= 0.85) {
            // Subtle personal-space separation so mobs don't stack on top of each other
            let sepX = 0;
            let sepZ = 0;
            for (let p = 0; p < this.actors.length; p++) {
              const other = this.actors[p];
              if (other === m || other.type === 'bee') continue;
              if (m.isBaby && m.parentIds.includes(other.id)) continue;
              const pdx = nextX - other.x;
              const pdz = nextZ - other.z;
              const pDist = Math.hypot(pdx, pdz);
              if (pDist > 0.01 && pDist < 0.92) {
                const push = ((0.92 - pDist) / 0.92) * step * 0.55;
                sepX += (pdx / pDist) * push;
                sepZ += (pdz / pDist) * push;
              }
            }
            const finalX = nextX + sepX;
            const finalZ = nextZ + sepZ;
            const finalGround = getSurfaceHeight(finalX, finalZ);
            if (Math.abs(finalGround - m.y) <= 1.65 && finalGround >= 0.85) {
              m.x = finalX;
              m.z = finalZ;
            } else {
              m.x = nextX;
              m.z = nextZ;
            }
            m.walkPhase += clampedDt * (m.speed * routineSpeedMult * 7.2);
            if (
              m.type === 'frog' &&
              m.hopOffsetY === 0 &&
              Math.random() < (stormActive ? 0.16 : 0.08)
            ) {
              m.hopVelY = 2.6;
            }
            movedOk = true;
            break;
          }
        }

        if (!movedOk) {
          m.targetX = m.x;
          m.targetZ = m.z;
          m.idleTimer = 0.15;
        }
      }

      const groundY =
        m.type === 'frog'
          ? Math.max(getSurfaceHeight(m.x, m.z), 1.2)
          : getSurfaceHeight(m.x, m.z);
      m.y = THREE.MathUtils.damp(m.y, groundY, 14, clampedDt);

      if (m.hopVelY !== 0 || m.hopOffsetY > 0) {
        m.hopVelY -= 14 * clampedDt;
        m.hopOffsetY += m.hopVelY * clampedDt;
        if (m.hopOffsetY <= 0) {
          m.hopOffsetY = 0;
          m.hopVelY = 0;
        }
      }

      m.group.position.set(m.x, m.y + m.hopOffsetY, m.z);
      m.group.rotation.y = m.yaw;

      m.contactShadow.position.y = 0.018 - m.hopOffsetY;
      const shScale = Math.max(0.45, 1 - m.hopOffsetY * 0.35);
      m.contactShadow.scale.setScalar(shScale);

      const moving = !consumingNeed && distSq >= 0.05;
      const swingTarget = moving ? Math.sin(m.walkPhase) * 0.55 : 0;
      for (let l = 0; l < m.legs.length; l++) {
        const sign = l === 0 || l === 3 ? 1 : -1;
        m.legs[l].rotation.x = THREE.MathUtils.damp(
          m.legs[l].rotation.x,
          swingTarget * sign,
          12,
          clampedDt,
        );
      }

      if (m.arms && m.arms.length === 2) {
        const actionSwing =
          m.excitedTimer > 0
            ? -Math.abs(Math.sin(elapsed * 20)) * 1.15 - 0.3
            : m.isFishingNow
              ? -0.78 + Math.sin(elapsed * 2.6 + i) * 0.14
              : moving
                ? -Math.sin(m.walkPhase) * 0.55
                : 0;
        m.arms[0].rotation.x = THREE.MathUtils.damp(
          m.arms[0].rotation.x,
          moving ? Math.sin(m.walkPhase) * 0.55 : 0,
          12,
          clampedDt,
        );
        m.arms[1].rotation.x = THREE.MathUtils.damp(
          m.arms[1].rotation.x,
          actionSwing,
          14,
          clampedDt,
        );
      }

      if (m.wings && m.type === 'chicken') {
        const flap =
          m.hopOffsetY > 0.05 ? Math.sin(elapsed * 28) * 0.6 + 0.4 : 0.05;
        m.wings[0].rotation.z = -flap;
        m.wings[1].rotation.z = flap;
      }

      if (m.headPivot) {
        const consumeDip = consumingNeed
          ? 0.46 + Math.sin(elapsed * 9 + i) * 0.14
          : 0;
        const grazeDip =
          !moving && m.routine === 'graze' && m.type !== 'human' && !consumingNeed
            ? 0.38
            : 0;
        const headBob = consumingNeed
          ? consumeDip
          : moving
            ? Math.sin(m.walkPhase * 0.5) * 0.06
            : grazeDip + Math.sin(elapsed * 1.6 + i * 1.7) * 0.1;
        m.headPivot.rotation.x = THREE.MathUtils.damp(
          m.headPivot.rotation.x,
          headBob,
          8,
          clampedDt,
        );
        m.headPivot.rotation.y = THREE.MathUtils.damp(
          m.headPivot.rotation.y,
          moving || consumingNeed ? 0 : Math.sin(elapsed * 0.9 + i * 2.3) * 0.24,
          4,
          clampedDt,
        );
      }
    }
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
  }
}
