import * as THREE from 'three';
import { MapTool, Season, TerrainSummary } from './ecoSimulation';
import { VoxelTextureSet } from './textures';

export type SurfaceType = 'grass' | 'sand' | 'stone' | 'pond';

export interface WalkableCell {
  x: number;
  z: number;
  y: number;
  surface: SurfaceType;
}

export interface BlockPlacement {
  x: number;
  y: number; // Integer top Y (block center is y - 0.5)
  z: number;
  kind: BlockKind;
  tint?: number;
}

export interface ToolApplyResult {
  changed: boolean;
  x: number;
  y: number;
  z: number;
  particleColor: number;
  minedKind?: BlockKind;
}

export interface ShelterSpot {
  id: string;
  kind: 'house' | 'fence';
  x: number;
  y: number;
  z: number;
  radius: number;
  protection: number;
}

export interface IslandSceneData {
  root: THREE.Group;
  oceanMaterial: THREE.MeshPhysicalMaterial;
  oceanUniforms: { uTime: { value: number } };
  waterfallTexture: THREE.CanvasTexture;
  cloudsGroup: THREE.Group;
  cloudMaterial: THREE.MeshStandardMaterial;
  boatGroup: THREE.Group;
  petalsInstanced: THREE.InstancedMesh;
  petalStates: Array<{
    x: number;
    y: number;
    z: number;
    speedY: number;
    phase: number;
    baseX: number;
    baseZ: number;
  }>;
  splashInstanced: THREE.InstancedMesh;
  splashStates: Array<{
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
  }>;
  torchLights: THREE.PointLight[];
  flameMeshes: THREE.Mesh[];
  torchPositions: THREE.Vector3[];
  firePositions: THREE.Vector3[];
  shelters: ShelterSpot[];
  getSurfaceHeight: (x: number, z: number) => number;
  getSurfaceType: (x: number, z: number) => SurfaceType | 'water';
  walkableCells: WalkableCell[];
  grassCells: WalkableCell[];
  pondCells: WalkableCell[];
  flowerCells: WalkableCell[];
  foodCells: WalkableCell[];
  treeCells: WalkableCell[];
  stoneCells: WalkableCell[];
  shoreCells: WalkableCell[];
  plantableCells: WalkableCell[];
  interactiveBlocks: THREE.Object3D[];
  lookupBlockFromHit: (
    object: THREE.Object3D,
    instanceId?: number,
  ) => BlockPlacement | null;
  applyToolAt: (
    gx: number,
    gy: number,
    gz: number,
    tool: MapTool,
  ) => ToolApplyResult;
  harvestTreeNear: (
    x: number,
    z: number,
  ) => { chopped: boolean; x: number; y: number; z: number; color: number };
  gatherResourceNear: (
    x: number,
    z: number,
    resource: 'wood' | 'stone',
  ) => { collected: boolean; amount: number; x: number; y: number; z: number; color: number };
  buildByHumanAt: (
    x: number,
    z: number,
    structureType: 'house' | 'fence',
  ) => {
    built: boolean;
    kind: string;
    structureType: 'house' | 'fence';
    x: number;
    y: number;
    z: number;
    color: number;
  };
  plantByHumanAt: (
    x: number,
    z: number,
  ) => { planted: boolean; kind: string; x: number; y: number; z: number; color: number };
  addGraveAt: (x: number, y: number, z: number) => void;
  stepGraves: (dt: number) => void;
  igniteAt: (gx: number, gz: number) => boolean;
  extinguishAllFires: () => number;
  bloomIsland: () => number;
  stepFires: (dt: number, elapsed: number, stormActive: boolean) => void;
  stepSeasonFoliage: (dt: number, season: Season) => void;
  oceanMesh: THREE.Mesh;
  maxLandRadius: number;
  expandAtWorldPoint: (
    gx: number,
    gz: number,
  ) => { expanded: boolean; addedBlocks: number; x: number; y: number; z: number };
  expandIslandRing: () => {
    expanded: boolean;
    addedBlocks: number;
    newRadius: number;
  };
  getTerrainSummary: () => TerrainSummary;
  dispose: () => void;
}

export type BlockKind =
  | 'grass'
  | 'dirt'
  | 'stone'
  | 'stoneBrick'
  | 'sand'
  | 'oakLog'
  | 'oakPlanks'
  | 'oakLeaves'
  | 'cherryLeaves'
  | 'diamondOre'
  | 'coalOre';

const MAX_INSTANCES: Record<BlockKind, number> = {
  grass: 3400,
  dirt: 3200,
  stone: 3600,
  stoneBrick: 550,
  sand: 2200,
  oakLog: 340,
  oakPlanks: 420,
  oakLeaves: 950,
  cherryLeaves: 950,
  diamondOre: 240,
  coalOre: 240,
};

const MAX_ISLAND_RADIUS = 21;

function hash2D(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function buildMinecraftIsland(
  textures: VoxelTextureSet,
  isSoftwareGl: boolean,
): IslandSceneData {
  const root = new THREE.Group();
  root.name = 'MinecraftIslandRoot';

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materialsToDispose.push(m);
    return m;
  };

  // Voxel grid store: key = `${x},${y},${z}`
  const occupied = new Map<string, BlockPlacement>();
  const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const topHeightMap = new Map<string, number>();
  const topKindMap = new Map<string, SurfaceType>();
  const blockedCells = new Set<string>();
  const placedWaterSet = new Set<string>(); // "x,z" of player-placed water tiles
  const placedTorchSet = new Set<string>(); // "x,z" of torches

  const setBlock = (
    x: number,
    y: number,
    z: number,
    kind: BlockKind,
    tint?: number,
  ) => {
    occupied.set(keyOf(x, y, z), { x, y, z, kind, tint });
  };

  const getColumnKey = (x: number, z: number) => `${x},${z}`;

  // 1. Procedural Island Terrain Generation (Radius ~11.5 blocks)
  const GRID_MIN = -12;
  const GRID_MAX = 12;

  for (let gx = GRID_MIN; gx <= GRID_MAX; gx++) {
    for (let gz = GRID_MIN; gz <= GRID_MAX; gz++) {
      const warp =
        (valueNoise2D(gx * 0.22 + 3.1, gz * 0.22 + 7.4) - 0.5) * 3.4;
      const dist = Math.sqrt(gx * gx + gz * gz) + warp;

      if (dist > 11.4) {
        if (dist < 14.5) {
          setBlock(gx, -1, gz, 'sand');
        }
        continue;
      }

      let topY = 2;
      const cliffInfluence = Math.max(
        0,
        1 - Math.hypot(gx + 5.5, gz + 5.0) / 6.2,
      );
      const springRidge = Math.max(
        0,
        1 - Math.hypot(gx - 4.5, gz + 3.5) / 5.2,
      );
      const centerHill = Math.max(0, 1 - Math.hypot(gx - 0.5, gz - 0.5) / 7.5);
      const detail = valueNoise2D(gx * 0.35 + 11, gz * 0.35 + 5);

      if (dist > 9.3) {
        topY = 1;
      } else {
        const rawHeight =
          1.7 +
          centerHill * 1.4 +
          cliffInfluence * 3.4 +
          springRidge * 2.2 +
          detail * 0.9;
        topY = Math.max(1, Math.min(6, Math.round(rawHeight)));
      }

      if (gx >= -7 && gx <= -3 && gz >= -7 && gz <= -3) {
        topY = 5;
      }

      const isPond =
        gx >= 4 && gx <= 6 && gz >= -4 && gz <= -2 && !(gx === 6 && gz === -2);
      const isWaterChannel =
        (gx === 6 && gz === -2) || (gx === 7 && gz === -2);

      if (isPond || isWaterChannel) {
        topY = 3;
      }

      if (gx >= 1 && gx <= 4 && gz >= 7 && gz <= 9 && dist <= 11.4) {
        topY = 1;
      }

      for (let y = -1; y <= topY; y++) {
        let kind: BlockKind = 'stone';
        if (y === topY) {
          if (isPond || isWaterChannel) {
            kind = 'sand';
          } else if (topY === 1 && (dist > 8.6 || (gz >= 7 && gx >= 0))) {
            kind = 'sand';
          } else if (gx >= -7 && gx <= -3 && gz >= -7 && gz <= -3) {
            kind = hash2D(gx, gz) > 0.35 ? 'stoneBrick' : 'grass';
          } else {
            kind = 'grass';
          }
        } else if (y >= topY - 1) {
          kind = topY === 1 ? 'sand' : 'dirt';
        } else if (y >= 1 && hash2D(gx * 3 + y, gz * 5 - y) > 0.86) {
          kind = y <= 2 ? 'diamondOre' : 'coalOre';
        } else {
          kind = 'stone';
        }
        setBlock(gx, y, gz, kind);
      }

      const surfaceType: SurfaceType = isPond
        ? 'pond'
        : topY === 1 && (dist > 8.6 || (gz >= 7 && gx >= 0))
          ? 'sand'
          : gx >= -7 && gx <= -3 && gz >= -7 && gz <= -3
            ? 'stone'
            : 'grass';

      topHeightMap.set(getColumnKey(gx, gz), isPond ? 3.55 : topY);
      topKindMap.set(getColumnKey(gx, gz), surfaceType);
    }
  }

  // Pond rim
  const pondRim: Array<[number, number]> = [
    [3, -4],
    [3, -3],
    [3, -2],
    [4, -5],
    [5, -5],
    [6, -5],
    [7, -4],
    [7, -3],
    [4, -1],
    [5, -1],
    [6, -1],
  ];
  for (const [rx, rz] of pondRim) {
    const cur = topHeightMap.get(getColumnKey(rx, rz)) ?? 2;
    if (cur < 4) {
      for (let y = cur + 1; y <= 4; y++) {
        setBlock(rx, y, rz, y === 4 ? 'grass' : 'dirt');
      }
      topHeightMap.set(getColumnKey(rx, rz), 4);
      topKindMap.set(getColumnKey(rx, rz), 'grass');
    }
  }

  // 2. Hero Trees (Cherry Blossom Hero Tree & Oak Trees)
  const treeRegistry: Array<{
    x: number;
    z: number;
    baseY: number;
    height: number;
    type: 'cherry' | 'oak';
  }> = [];

  const addTree = (
    tx: number,
    tz: number,
    type: 'cherry' | 'oak',
    height: number,
  ) => {
    const baseY = Math.round(topHeightMap.get(getColumnKey(tx, tz)) ?? 2);
    for (let i = 1; i <= height; i++) {
      setBlock(tx, baseY + i, tz, 'oakLog');
    }
    blockedCells.add(getColumnKey(tx, tz));
    if (!treeRegistry.some((t) => t.x === tx && t.z === tz)) {
      treeRegistry.push({ x: tx, z: tz, baseY, height, type });
    }

    const leafKind: BlockKind = type === 'cherry' ? 'cherryLeaves' : 'oakLeaves';
    const crownBase = baseY + height - 1;
    for (let dy = 0; dy <= 2; dy++) {
      const r = dy === 2 ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (dx === 0 && dz === 0 && dy === 0) continue;
          if (Math.abs(dx) === r && Math.abs(dz) === r && hash2D(dx + dy, dz) > 0.35) {
            continue;
          }
          const tint =
            type === 'cherry'
              ? hash2D(tx + dx * 7, tz + dz * 11) > 0.5
                ? 0xffd2e8
                : 0xffffff
              : hash2D(tx + dx * 5, tz + dz * 9) > 0.5
                ? 0xdff7d4
                : 0xffffff;
          setBlock(tx + dx, crownBase + dy, tz + dz, leafKind, tint);
        }
      }
    }
    if (type === 'cherry') {
      setBlock(tx + 2, crownBase - 1, tz, 'cherryLeaves', 0xffc2e0);
      setBlock(tx - 2, crownBase - 1, tz + 1, 'cherryLeaves', 0xffd6eb);
      setBlock(tx, crownBase - 1, tz + 2, 'cherryLeaves', 0xffc8e3);
    }
  };

  addTree(2, 2, 'cherry', 4);
  addTree(-2, 5, 'oak', 3);
  addTree(6, 4, 'oak', 3);

  // 3. Pre-allocated InstancedMeshes for dynamic 60fps terraforming
  const blockBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const blockMats: Record<BlockKind, THREE.Material | THREE.Material[]> = {
    grass: [
      trackMat(new THREE.MeshStandardMaterial({ map: textures.grassSide, bumpMap: textures.bumpNoise, bumpScale: 0.015, roughness: 0.88 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.grassSide, bumpMap: textures.bumpNoise, bumpScale: 0.015, roughness: 0.88 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.grassTop, bumpMap: textures.bumpNoise, bumpScale: 0.02, roughness: 0.85 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.dirt, roughness: 0.95 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.grassSide, bumpMap: textures.bumpNoise, bumpScale: 0.015, roughness: 0.88 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.grassSide, bumpMap: textures.bumpNoise, bumpScale: 0.015, roughness: 0.88 })),
    ],
    dirt: trackMat(new THREE.MeshStandardMaterial({ map: textures.dirt, bumpMap: textures.bumpNoise, bumpScale: 0.02, roughness: 0.94 })),
    stone: trackMat(new THREE.MeshStandardMaterial({ map: textures.stone, bumpMap: textures.bumpNoise, bumpScale: 0.025, roughness: 0.78, metalness: 0.08 })),
    stoneBrick: trackMat(new THREE.MeshStandardMaterial({ map: textures.stoneBrick, bumpMap: textures.bumpNoise, bumpScale: 0.03, roughness: 0.72, metalness: 0.1 })),
    sand: trackMat(new THREE.MeshStandardMaterial({ map: textures.sand, bumpMap: textures.bumpNoise, bumpScale: 0.015, roughness: 0.92 })),
    oakLog: [
      trackMat(new THREE.MeshStandardMaterial({ map: textures.oakLogSide, roughness: 0.88 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.oakLogSide, roughness: 0.88 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.oakLogTop, roughness: 0.82 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.oakLogTop, roughness: 0.82 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.oakLogSide, roughness: 0.88 })),
      trackMat(new THREE.MeshStandardMaterial({ map: textures.oakLogSide, roughness: 0.88 })),
    ],
    oakPlanks: trackMat(new THREE.MeshStandardMaterial({ map: textures.oakPlanks, roughness: 0.8, metalness: 0.02 })),
    oakLeaves: trackMat(new THREE.MeshStandardMaterial({ map: textures.oakLeaves, roughness: 0.85 })),
    cherryLeaves: trackMat(new THREE.MeshStandardMaterial({ map: textures.cherryLeaves, roughness: 0.78 })),
    diamondOre: trackMat(new THREE.MeshStandardMaterial({ map: textures.diamondOre, roughness: 0.48, metalness: 0.35 })),
    coalOre: trackMat(new THREE.MeshStandardMaterial({ map: textures.coalOre, roughness: 0.72, metalness: 0.15 })),
  };

  const instancedMeshes = new Map<BlockKind, THREE.InstancedMesh>();
  const instanceLists = new Map<string, BlockPlacement[]>();
  const interactiveBlocks: THREE.Object3D[] = [];
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  (Object.keys(MAX_INSTANCES) as BlockKind[]).forEach((kind) => {
    const inst = new THREE.InstancedMesh(
      blockBoxGeo,
      blockMats[kind],
      MAX_INSTANCES[kind],
    );
    inst.castShadow = !isSoftwareGl;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.name = `Blocks_${kind}`;
    // Pre-initialize instanceColor for shader compilation stability
    colorTmp.setHex(0xffffff);
    for (let i = 0; i < MAX_INSTANCES[kind]; i++) {
      inst.setColorAt(i, colorTmp);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.count = 0;
    root.add(inst);
    instancedMeshes.set(kind, inst);

    if (
      kind === 'grass' ||
      kind === 'dirt' ||
      kind === 'stone' ||
      kind === 'stoneBrick' ||
      kind === 'oakPlanks' ||
      kind === 'sand' ||
      kind === 'diamondOre' ||
      kind === 'coalOre'
    ) {
      interactiveBlocks.push(inst);
    }
  });

  // Dynamic Placed Water Blocks InstancedMesh
  const placedWaterGeo = trackGeo(new THREE.BoxGeometry(1, 0.72, 1));
  const placedWaterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2ba4f5,
      map: textures.waterRipple,
      roughness: 0.14,
      metalness: 0.05,
      transparent: true,
      opacity: 0.84,
      ior: 1.33,
    }),
  );
  const placedWaterInst = new THREE.InstancedMesh(
    placedWaterGeo,
    placedWaterMat,
    180,
  );
  placedWaterInst.frustumCulled = false;
  placedWaterInst.receiveShadow = true;
  placedWaterInst.count = 0;
  root.add(placedWaterInst);
  const placedWaterBlocks: BlockPlacement[] = [];
  interactiveBlocks.push(placedWaterInst);

  // Dynamic Placed Torches group
  const torchLights: THREE.PointLight[] = [];
  const flameMeshes: THREE.Mesh[] = [];
  const torchPositions: THREE.Vector3[] = [];
  const darkOakMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b321d, roughness: 0.88, metalness: 0.04 }),
  );
  const flameMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.torchEmissive,
      emissive: 0xff8c1a,
      emissiveMap: textures.torchEmissive,
      emissiveIntensity: 2.2,
      roughness: 0.4,
    }),
  );

  // 4. Composite Hero Watchtower (Inspired by Attachment 2!)
  const watchtower = new THREE.Group();
  watchtower.name = 'Watchtower';
  watchtower.position.set(-5, 5, -5);
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      blockedCells.add(getColumnKey(-5 + dx, -5 + dz));
    }
  }

  const brickMat = blockMats.stoneBrick as THREE.MeshStandardMaterial;
  const plankMat = blockMats.oakPlanks as THREE.MeshStandardMaterial;
  const ironAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x404752, roughness: 0.35, metalness: 0.78 }),
  );

  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.3, 0.7, 3.3)), brickMat);
  plinth.position.set(0, 0.35, 0);
  plinth.castShadow = !isSoftwareGl;
  plinth.receiveShadow = true;
  watchtower.add(plinth);

  const shaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 3.6, 2.6)), brickMat);
  shaft.position.set(0, 2.5, 0);
  shaft.castShadow = !isSoftwareGl;
  shaft.receiveShadow = true;
  watchtower.add(shaft);

  const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.8, 1.5, 0.14)), plankMat);
  door.position.set(0, 0.95, 1.32);
  watchtower.add(door);

  const doorHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.12, 0.18)), ironAccentMat);
  doorHandle.position.set(0.24, 0.95, 1.38);
  watchtower.add(doorHandle);

  const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.55, 3.4)), brickMat);
  deck.position.set(0, 4.55, 0);
  deck.castShadow = !isSoftwareGl;
  deck.receiveShadow = true;
  watchtower.add(deck);

  const merlonGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.65, 0.68));
  [
    [-1.35, -1.35], [0, -1.35], [1.35, -1.35],
    [-1.35, 0], [1.35, 0],
    [-1.35, 1.35], [0, 1.35], [1.35, 1.35],
  ].forEach(([mx, mz]) => {
    const m = new THREE.Mesh(merlonGeo, brickMat);
    m.position.set(mx, 5.12, mz);
    m.castShadow = !isSoftwareGl;
    m.receiveShadow = true;
    watchtower.add(m);
  });

  const bannerGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.95, 0.08));
  const bannerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe86a17, roughness: 0.82, metalness: 0.05 }),
  );
  const banner1 = new THREE.Mesh(bannerGeo, bannerMat);
  banner1.position.set(0, 4.35, 1.72);
  watchtower.add(banner1);
  const banner2 = new THREE.Mesh(bannerGeo, bannerMat);
  banner2.position.set(1.72, 4.35, 0);
  banner2.rotation.y = Math.PI / 2;
  watchtower.add(banner2);

  const scaffoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdcb464, roughness: 0.78 }),
  );
  const poleGeo = trackGeo(new THREE.BoxGeometry(0.1, 4.2, 0.1));
  [-0.35, 0.35].forEach((pz) => {
    const pole = new THREE.Mesh(poleGeo, scaffoldMat);
    pole.position.set(1.65, 2.1, pz);
    watchtower.add(pole);
  });
  const rungGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.08, 0.76));
  for (let ry = 0.5; ry <= 3.8; ry += 0.55) {
    const rung = new THREE.Mesh(rungGeo, scaffoldMat);
    rung.position.set(1.65, ry, 0);
    watchtower.add(rung);
  }

  const torchStickGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.55, 0.14));
  const torchFlameGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.22, 0.18));

  const createTorch = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    withLight: boolean,
    scale = 1,
    worldPos?: THREE.Vector3,
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const stick = new THREE.Mesh(torchStickGeo, darkOakMat);
    stick.scale.setScalar(scale);
    stick.position.y = 0.275 * scale;
    g.add(stick);

    const flame = new THREE.Mesh(torchFlameGeo, flameMat);
    flame.scale.setScalar(scale);
    flame.position.y = 0.62 * scale;
    g.add(flame);
    flameMeshes.push(flame);

    if (withLight) {
      const pl = new THREE.PointLight(0xff9436, 3.2, 12, 1.8);
      pl.position.set(0, 0.85 * scale, 0);
      g.add(pl);
      torchLights.push(pl);
    }
    parent.add(g);
    if (worldPos) torchPositions.push(worldPos);
  };

  createTorch(watchtower, -1.35, 5.45, 1.35, true, 1.15, new THREE.Vector3(-6.35, 10.45, -3.65));
  createTorch(watchtower, 1.35, 5.45, -1.35, false, 1.15, new THREE.Vector3(-3.65, 10.45, -6.35));
  createTorch(watchtower, -0.58, 1.35, 1.36, false, 0.85, new THREE.Vector3(-5.58, 6.35, -3.64));
  root.add(watchtower);

  // 5. Wooden Dock & Bobbing Rowboat
  const dock = new THREE.Group();
  dock.name = 'WoodenDock';
  dock.position.set(2.5, 1.15, 9.5);
  const postGeo = trackGeo(new THREE.BoxGeometry(0.24, 1.8, 0.24));
  const dockDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.22, 4.4)), plankMat);
  dockDeck.position.set(0, 0, 1.4);
  dockDeck.castShadow = !isSoftwareGl;
  dockDeck.receiveShadow = true;
  dock.add(dockDeck);

  [[-0.95, -0.4], [0.95, -0.4], [-0.95, 1.4], [0.95, 1.4], [-0.95, 3.2], [0.95, 3.2]].forEach(([px, pz]) => {
    const post = new THREE.Mesh(postGeo, darkOakMat);
    post.position.set(px, -0.55, pz);
    post.castShadow = !isSoftwareGl;
    dock.add(post);
  });

  const lanternArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.12, 0.12)), darkOakMat);
  lanternArm.position.set(1.1, 0.85, 3.2);
  dock.add(lanternArm);
  const lanternCage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.36, 0.28)), ironAccentMat);
  lanternCage.position.set(1.28, 0.56, 3.2);
  dock.add(lanternCage);
  const lanternCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.22, 0.18)), flameMat);
  lanternCore.position.set(1.28, 0.56, 3.2);
  dock.add(lanternCore);
  flameMeshes.push(lanternCore);

  const dockLight = new THREE.PointLight(0xffa64d, 2.5, 10, 1.8);
  dockLight.position.set(1.28, 0.56, 3.2);
  dock.add(dockLight);
  torchLights.push(dockLight);
  torchPositions.push(new THREE.Vector3(3.78, 1.7, 12.7));
  root.add(dock);

  const boatGroup = new THREE.Group();
  boatGroup.name = 'Rowboat';
  boatGroup.position.set(5.2, 0.42, 12.2);
  boatGroup.rotation.y = -0.35;
  const boatHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.32, 2.1)), plankMat);
  boatHull.position.y = 0.16;
  boatHull.castShadow = !isSoftwareGl;
  boatGroup.add(boatHull);
  const boatSideGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.36, 2.1));
  [-0.57, 0.57].forEach((bx) => {
    const side = new THREE.Mesh(boatSideGeo, darkOakMat);
    side.position.set(bx, 0.38, 0);
    boatGroup.add(side);
  });
  const boatEndGeo = trackGeo(new THREE.BoxGeometry(1.3, 0.36, 0.16));
  [-0.97, 0.97].forEach((bz) => {
    const end = new THREE.Mesh(boatEndGeo, darkOakMat);
    end.position.set(0, 0.38, bz);
    boatGroup.add(end);
  });
  const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.0, 0.1, 0.32)), plankMat);
  seat.position.set(0, 0.36, 0.1);
  boatGroup.add(seat);
  root.add(boatGroup);

  // 6. Minecart Track
  const railGroup = new THREE.Group();
  railGroup.name = 'MinecartTrack';
  const railY = topHeightMap.get(getColumnKey(-1, 3)) ?? 3;
  railGroup.position.set(-1, railY, 3.5);
  blockedCells.add(getColumnKey(-1, 3));
  blockedCells.add(getColumnKey(-1, 4));
  blockedCells.add(getColumnKey(0, 3));

  const sleeperGeo = trackGeo(new THREE.BoxGeometry(0.8, 0.06, 0.14));
  const railBarGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.08, 2.4));
  for (let rz = -1.0; rz <= 1.0; rz += 0.4) {
    const sl = new THREE.Mesh(sleeperGeo, darkOakMat);
    sl.position.set(0, 0.03, rz);
    railGroup.add(sl);
  }
  [-0.28, 0.28].forEach((rx) => {
    const bar = new THREE.Mesh(railBarGeo, ironAccentMat);
    bar.position.set(rx, 0.08, 0);
    railGroup.add(bar);
  });
  const cart = new THREE.Group();
  cart.position.set(0, 0.12, 0.2);
  const cartBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.44, 0.92)), ironAccentMat);
  cartBody.position.y = 0.28;
  cartBody.castShadow = !isSoftwareGl;
  cart.add(cartBody);
  const cartRim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.62, 0.12, 0.78)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.7, metalness: 0.3 })),
  );
  cartRim.position.y = 0.48;
  cart.add(cartRim);
  const wheelGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.18, 0.18));
  [[-0.32, -0.28], [0.32, -0.28], [-0.32, 0.28], [0.32, 0.28]].forEach(([wx, wz]) => {
    const wh = new THREE.Mesh(wheelGeo, darkOakMat);
    wh.position.set(wx, 0.09, wz);
    cart.add(wh);
  });
  railGroup.add(cart);
  root.add(railGroup);

  // 7. Dynamic Flowers & Tall Grass (pre-allocated InstancedMeshes refreshed on rebuild)
  const grassBladeGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.42, 0.14));
  const grassBladeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x56c23b, roughness: 0.85 }));
  const tuftsMesh = new THREE.InstancedMesh(grassBladeGeo, grassBladeMat, 400);
  tuftsMesh.receiveShadow = true;
  tuftsMesh.frustumCulled = false;
  colorTmp.setHex(0xffffff);
  for (let i = 0; i < 400; i++) tuftsMesh.setColorAt(i, colorTmp);
  if (tuftsMesh.instanceColor) tuftsMesh.instanceColor.needsUpdate = true;
  root.add(tuftsMesh);

  const stemGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.28, 0.08));
  const stemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b8c29, roughness: 0.85 }));
  const petalGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.24));
  const petalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }));
  const stemsInst = new THREE.InstancedMesh(stemGeo, stemMat, 350);
  const flowerPetalsInst = new THREE.InstancedMesh(petalGeo, petalMat, 350);
  stemsInst.frustumCulled = false;
  flowerPetalsInst.frustumCulled = false;
  for (let i = 0; i < 350; i++) flowerPetalsInst.setColorAt(i, colorTmp);
  if (flowerPetalsInst.instanceColor) flowerPetalsInst.instanceColor.needsUpdate = true;
  root.add(stemsInst, flowerPetalsInst);

  // Player-placed flowers, food patches & active fires
  const playerFlowerMap = new Map<string, { x: number; z: number; color: number }>();
  const playerFoodMap = new Map<string, { x: number; z: number; variant: number }>();
  // Seed 3 starter natural wheat/berry food hubs on the island
  playerFoodMap.set('0,2', { x: 0, z: 2, variant: 0 });
  playerFoodMap.set('-3,3', { x: -3, z: 3, variant: 1 });
  playerFoodMap.set('4,2', { x: 4, z: 2, variant: 2 });

  const foodBaseGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.24, 0.68));
  const foodBaseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd9a741, roughness: 0.85 }),
  );
  const foodBerryGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.2, 0.26));
  const foodBerryMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe63b3b, roughness: 0.55 }),
  );
  const foodBaseInst = new THREE.InstancedMesh(foodBaseGeo, foodBaseMat, 120);
  const foodBerryInst = new THREE.InstancedMesh(foodBerryGeo, foodBerryMat, 240);
  foodBaseInst.castShadow = !isSoftwareGl;
  foodBaseInst.receiveShadow = true;
  foodBaseInst.frustumCulled = false;
  foodBerryInst.frustumCulled = false;
  for (let i = 0; i < 240; i++) foodBerryInst.setColorAt(i, colorTmp);
  if (foodBerryInst.instanceColor) foodBerryInst.instanceColor.needsUpdate = true;
  root.add(foodBaseInst, foodBerryInst);

  const activeFires = new Map<string, { x: number; y: number; z: number; age: number }>();
  const firePositions: THREE.Vector3[] = [];
  const fireGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.88, 0.76));
  const fireMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.torchEmissive,
      color: 0xff6b1a,
      emissive: 0xff5500,
      emissiveMap: textures.torchEmissive,
      emissiveIntensity: 2.4,
      roughness: 0.35,
      transparent: true,
      opacity: 0.92,
    }),
  );
  const fireInst = new THREE.InstancedMesh(fireGeo, fireMat, 80);
  fireInst.frustumCulled = false;
  fireInst.count = 0;
  root.add(fireInst);

  // Lily pads in spring pond
  const lilyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4ca832, roughness: 0.72 }));
  const lilyGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.05, 0.62));
  [[4.4, 3.85, -3.5], [5.6, 3.85, -2.8]].forEach(([lx, ly, lz]) => {
    const pad = new THREE.Mesh(lilyGeo, lilyMat);
    pad.position.set(lx, ly, lz);
    pad.rotation.y = lx * 0.4;
    root.add(pad);
  });

  // 8. Spring Pond, Waterfall & Ocean
  const pondWater = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 0.68, 3.0)), placedWaterMat);
  pondWater.position.set(5, 3.48, -3);
  pondWater.receiveShadow = true;
  root.add(pondWater);

  const waterfallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.waterfall,
      color: 0x6fd0ff,
      roughness: 0.18,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
    }),
  );
  const spout = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 0.28, 1.0)), waterfallMat);
  spout.position.set(6.9, 3.7, -2);
  root.add(spout);
  const curtain = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 3.45, 1.0)), waterfallMat);
  curtain.position.set(8.05, 2.02, -2);
  root.add(curtain);

  const oceanUniforms = { uTime: { value: 0 } };
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(180, 180, 96, 96));
  oceanGeo.rotateX(-Math.PI / 2);

  const oceanMaterial = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1b85d8,
      map: textures.waterRipple,
      roughness: 0.16,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
      transparent: true,
      opacity: 0.78,
    }),
  );
  oceanMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = oceanUniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float distFromCenter = length(transformed.xz);
        float waveA = sin(transformed.x * 0.45 + uTime * 1.8) * 0.09;
        float waveB = cos(transformed.z * 0.38 + uTime * 1.45) * 0.08;
        float shoreDamp = smoothstep(5.0, 16.0, distFromCenter);
        transformed.y += (waveA + waveB) * (0.4 + 0.6 * shoreDamp);
        `,
      );
  };
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMaterial);
  oceanMesh.position.y = 0.38;
  oceanMesh.receiveShadow = true;
  oceanMesh.name = 'Ocean';
  root.add(oceanMesh);

  const seabedMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(180, 180)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x0b3a68, roughness: 0.95 })),
  );
  seabedMesh.rotation.x = -Math.PI / 2;
  seabedMesh.position.y = -1.6;
  root.add(seabedMesh);

  // 9. Clouds
  const cloudsGroup = new THREE.Group();
  cloudsGroup.name = 'VoxelClouds';
  const cloudMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      emissive: 0x3b4d63,
      emissiveIntensity: 0.18,
    }),
  );
  [
    { x: -18, y: 21, z: -14, w: 9, d: 5 },
    { x: 14, y: 23, z: -18, w: 12, d: 6 },
    { x: -24, y: 20, z: 12, w: 8, d: 4 },
    { x: 18, y: 22, z: 15, w: 10, d: 5 },
    { x: 0, y: 25, z: -26, w: 14, d: 6 },
    { x: -4, y: 24, z: 22, w: 11, d: 5 },
  ].forEach((c) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(c.w, 1.3, c.d)), cloudMat);
    m.position.set(c.x, c.y, c.z);
    cloudsGroup.add(m);
  });
  root.add(cloudsGroup);

  // 10. Petals & Waterfall Splash
  const petalCount = 24;
  const petalBurstMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffa6d0, roughness: 0.65 }),
  );
  const petalsInstanced = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.04, 0.14)),
    petalBurstMat,
    petalCount,
  );
  petalsInstanced.frustumCulled = false;
  const petalStates = Array.from({ length: petalCount }, (_, i) => ({
    baseX: 2 + (hash2D(i, 1) - 0.5) * 4.2,
    baseZ: 2 + (hash2D(i, 2) - 0.5) * 4.2,
    x: 2,
    y: 3.5 + hash2D(i, 3) * 3.5,
    z: 2,
    speedY: 0.45 + hash2D(i, 4) * 0.4,
    phase: hash2D(i, 5) * Math.PI * 2,
  }));
  root.add(petalsInstanced);

  const splashCount = 24;
  const splashInstanced = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.18, 0.18)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xcbeeff, roughness: 0.3, transparent: true, opacity: 0.85 })),
    splashCount,
  );
  splashInstanced.frustumCulled = false;
  const splashStates = Array.from({ length: splashCount }, (_, i) => ({
    x: 8.1 + (hash2D(i, 10) - 0.5) * 0.8,
    y: 0.45 + hash2D(i, 11) * 0.7,
    z: -2 + (hash2D(i, 12) - 0.5) * 0.9,
    vx: (hash2D(i, 13) - 0.3) * 1.1,
    vy: 1.0 + hash2D(i, 14) * 1.2,
    vz: (hash2D(i, 15) - 0.5) * 1.1,
    life: hash2D(i, 16),
  }));
  root.add(splashInstanced);

  // Grave markers for Death System (fade out automatically after 26s)
  const MAX_GRAVES = 16;
  const graveMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7b828e, roughness: 0.86 }),
  );
  const graveBaseInst = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(0.56, 0.14, 0.72)),
    graveMat,
    MAX_GRAVES,
  );
  const graveStoneInst = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.56, 0.18)),
    graveMat,
    MAX_GRAVES,
  );
  graveBaseInst.frustumCulled = false;
  graveStoneInst.frustumCulled = false;
  graveBaseInst.count = 0;
  graveStoneInst.count = 0;
  root.add(graveBaseInst, graveStoneInst);
  const activeGraves: Array<{ x: number; y: number; z: number; age: number }> = [];

  // Live Terrain Rebuild & Summary State
  const walkableCells: WalkableCell[] = [];
  const grassCells: WalkableCell[] = [];
  const pondCells: WalkableCell[] = [];
  const flowerCells: WalkableCell[] = [];
  const foodCells: WalkableCell[] = [];
  const treeCells: WalkableCell[] = [];
  const stoneCells: WalkableCell[] = [];
  const shoreCells: WalkableCell[] = [];
  const plantableCells: WalkableCell[] = [];
  const shelters: ShelterSpot[] = [];
  let humanBuiltCount = 0;
  let houseCount = 0;
  let fenceCount = 0;
  let maxLandRadius = 11;
  let cachedSummary: TerrainSummary = {
    grassCount: 0,
    waterCount: 0,
    stoneCount: 0,
    torchCount: 0,
    floraBlockCount: 0,
    foodCount: 0,
    fireCount: 0,
    builtCount: 0,
    houseCount: 0,
    fenceCount: 0,
    landCount: 0,
    islandRadius: 11,
  };

  const isExposed = (b: BlockPlacement) => {
    const dirs = [
      [1, 0, 0], [-1, 0, 0],
      [0, 1, 0], [0, -1, 0],
      [0, 0, 1], [0, 0, -1],
    ];
    for (const [dx, dy, dz] of dirs) {
      if (!occupied.has(keyOf(b.x + dx, b.y + dy, b.z + dz))) {
        return true;
      }
    }
    return false;
  };

  const rebuildTerrainInstances = () => {
    const grouped = new Map<BlockKind, BlockPlacement[]>();
    (Object.keys(MAX_INSTANCES) as BlockKind[]).forEach((k) => grouped.set(k, []));

    let grassCount = 0;
    let stoneCount = 0;
    let floraBlockCount = 0;

    for (const b of occupied.values()) {
      if (b.kind === 'grass') grassCount++;
      if (b.kind === 'stone' || b.kind === 'stoneBrick') stoneCount++;
      if (b.kind === 'oakLeaves' || b.kind === 'cherryLeaves') floraBlockCount++;
      if (!isExposed(b)) continue;
      const list = grouped.get(b.kind)!;
      if (list.length < MAX_INSTANCES[b.kind]) {
        list.push(b);
      }
    }

    for (const [kind, list] of grouped.entries()) {
      const inst = instancedMeshes.get(kind)!;
      instanceLists.set(inst.uuid, list);
      inst.count = list.length;

      for (let idx = 0; idx < list.length; idx++) {
        const b = list[idx];
        dummy.position.set(b.x, b.y - 0.5, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);

        if (b.tint !== undefined) {
          colorTmp.setHex(b.tint);
        } else if (kind === 'grass' || kind === 'oakLeaves') {
          const shade = 0.94 + hash2D(b.x * 13, b.z * 17) * 0.12;
          colorTmp.setRGB(shade, shade, shade);
        } else {
          colorTmp.setHex(0xffffff);
        }
        inst.setColorAt(idx, colorTmp);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
    }

    // Update player-placed water tiles
    placedWaterBlocks.length = 0;
    let waterIdx = 0;
    for (const ck of placedWaterSet) {
      if (waterIdx >= 180) break;
      const [xs, zs] = ck.split(',');
      const x = Number(xs);
      const z = Number(zs);
      const y = topHeightMap.get(ck) ?? 1.6;
      dummy.position.set(x, y - 0.1, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      placedWaterInst.setMatrixAt(waterIdx, dummy.matrix);
      placedWaterBlocks.push({ x, y: Math.ceil(y), z, kind: 'sand' });
      waterIdx++;
    }
    placedWaterInst.count = waterIdx;
    placedWaterInst.instanceMatrix.needsUpdate = true;
    placedWaterInst.computeBoundingSphere();
    instanceLists.set(placedWaterInst.uuid, placedWaterBlocks);

    // Rebuild Walkable, Grass, Pond, Flower, Food, Stone, Shore & Plantable cells + Tufts
    walkableCells.length = 0;
    grassCells.length = 0;
    pondCells.length = 0;
    flowerCells.length = 0;
    foodCells.length = 0;
    stoneCells.length = 0;
    shoreCells.length = 0;
    plantableCells.length = 0;
    const tuftSpots: Array<{ x: number; y: number; z: number }> = [];
    const flowerSpots: Array<{ x: number; y: number; z: number; color: number }> = [];
    const foodSpots: Array<{ x: number; y: number; z: number; variant: number }> = [];

    let computedMaxR = 11;
    for (const ck of topHeightMap.keys()) {
      const [xs, zs] = ck.split(',');
      const r = Math.hypot(Number(xs), Number(zs));
      if (r > computedMaxR) computedMaxR = r;
    }
    maxLandRadius = Math.round(computedMaxR);

    for (let gx = -22; gx <= 22; gx++) {
      for (let gz = -22; gz <= 22; gz++) {
        const ck = getColumnKey(gx, gz);
        const y = topHeightMap.get(ck);
        const st = topKindMap.get(ck);
        if (y === undefined || st === undefined) continue;
        if (st === 'pond') {
          pondCells.push({ x: gx, z: gz, y: y + 0.12, surface: 'pond' });
          continue;
        }
        if (blockedCells.has(ck)) continue;
        if (y >= 1 && y <= 7) {
          const cell: WalkableCell = { x: gx, z: gz, y, surface: st };
          walkableCells.push(cell);
          if (st === 'stone' || y >= 4) {
            stoneCells.push(cell);
          }
          const isCoastEdge =
            topHeightMap.get(getColumnKey(gx + 1, gz)) === undefined ||
            topHeightMap.get(getColumnKey(gx - 1, gz)) === undefined ||
            topHeightMap.get(getColumnKey(gx, gz + 1)) === undefined ||
            topHeightMap.get(getColumnKey(gx, gz - 1)) === undefined;
          const rDist = Math.hypot(gx, gz);
          if (isCoastEdge || rDist >= computedMaxR - 2.4) {
            shoreCells.push(cell);
          }
          const pfFood = playerFoodMap.get(ck);
          if (!pfFood && !activeFires.has(ck) && (st === 'grass' || st === 'sand')) {
            plantableCells.push(cell);
          }
          if (pfFood && foodSpots.length < 120) {
            foodSpots.push({ x: pfFood.x, y, z: pfFood.z, variant: pfFood.variant });
            foodCells.push(cell);
          } else if (st === 'grass') {
            grassCells.push(cell);
            const r = hash2D(gx * 19.3, gz * 23.7);
            if (r > 0.78 && tuftSpots.length < 190) {
              tuftSpots.push({
                x: gx + (hash2D(gx + 1, gz) - 0.5) * 0.45,
                y,
                z: gz + (hash2D(gx, gz + 1) - 0.5) * 0.45,
              });
            } else if (r < 0.1 && flowerSpots.length < 320) {
              const palette = [0xffde3b, 0xff4c4c, 0xa8e6ff, 0xf89bd3];
              flowerSpots.push({
                x: gx + (hash2D(gx + 3, gz) - 0.5) * 0.35,
                y,
                z: gz + (hash2D(gx, gz + 7) - 0.5) * 0.35,
                color: palette[Math.floor(hash2D(gx * 7, gz * 3) * palette.length)],
              });
              flowerCells.push(cell);
            }
          }
          const pf = playerFlowerMap.get(ck);
          if (pf && !pfFood && flowerSpots.length < 345) {
            flowerSpots.push({ x: pf.x, y, z: pf.z, color: pf.color });
            flowerCells.push(cell);
          }
        }
      }
    }

    // Update food patches
    foodBaseInst.count = foodSpots.length;
    foodBerryInst.count = foodSpots.length * 2;
    foodSpots.forEach((fd, idx) => {
      dummy.position.set(fd.x, fd.y + 0.12, fd.z);
      dummy.rotation.set(0, (fd.variant % 4) * 0.4, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      foodBaseInst.setMatrixAt(idx, dummy.matrix);

      for (let b = 0; b < 2; b++) {
        dummy.position.set(
          fd.x + (b === 0 ? -0.14 : 0.15),
          fd.y + 0.28,
          fd.z + (b === 0 ? 0.1 : -0.12),
        );
        dummy.rotation.set(0, b * 0.8 + fd.variant, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        foodBerryInst.setMatrixAt(idx * 2 + b, dummy.matrix);
        colorTmp.setHex(
          b === 0
            ? fd.variant % 2 === 0
              ? 0xe83b3b
              : 0xff9f1c
            : 0x5bd446,
        );
        foodBerryInst.setColorAt(idx * 2 + b, colorTmp);
      }
    });
    foodBaseInst.instanceMatrix.needsUpdate = true;
    foodBerryInst.instanceMatrix.needsUpdate = true;
    if (foodBerryInst.instanceColor) foodBerryInst.instanceColor.needsUpdate = true;
    foodBaseInst.computeBoundingSphere();
    foodBerryInst.computeBoundingSphere();

    // Update tufts
    tuftsMesh.count = tuftSpots.length * 2;
    tuftSpots.forEach((t, idx) => {
      for (let j = 0; j < 2; j++) {
        dummy.position.set(t.x + (j === 0 ? -0.1 : 0.1), t.y + 0.18, t.z + (j === 0 ? 0.08 : -0.08));
        dummy.rotation.set(0, j * 0.7 + idx, 0);
        dummy.scale.set(1, 0.75 + (idx % 3) * 0.2, 1);
        dummy.updateMatrix();
        tuftsMesh.setMatrixAt(idx * 2 + j, dummy.matrix);
        colorTmp.setHex(idx % 2 === 0 ? 0x5cc941 : 0x4db334);
        tuftsMesh.setColorAt(idx * 2 + j, colorTmp);
      }
    });
    tuftsMesh.instanceMatrix.needsUpdate = true;
    if (tuftsMesh.instanceColor) tuftsMesh.instanceColor.needsUpdate = true;
    tuftsMesh.computeBoundingSphere();

    // Update flowers
    stemsInst.count = flowerSpots.length;
    flowerPetalsInst.count = flowerSpots.length;
    flowerSpots.forEach((f, idx) => {
      dummy.position.set(f.x, f.y + 0.14, f.z);
      dummy.rotation.set(0, idx * 0.5, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stemsInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(f.x, f.y + 0.3, f.z);
      dummy.updateMatrix();
      flowerPetalsInst.setMatrixAt(idx, dummy.matrix);
      colorTmp.setHex(f.color);
      flowerPetalsInst.setColorAt(idx, colorTmp);
    });
    stemsInst.instanceMatrix.needsUpdate = true;
    flowerPetalsInst.instanceMatrix.needsUpdate = true;
    if (flowerPetalsInst.instanceColor) flowerPetalsInst.instanceColor.needsUpdate = true;
    stemsInst.computeBoundingSphere();
    flowerPetalsInst.computeBoundingSphere();

    treeCells.length = 0;
    for (const tr of treeRegistry) {
      treeCells.push({ x: tr.x, z: tr.z, y: tr.baseY, surface: 'grass' });
    }

    cachedSummary = {
      grassCount,
      waterCount: 9 + placedWaterSet.size,
      stoneCount,
      torchCount: torchPositions.length,
      floraBlockCount: floraBlockCount + flowerSpots.length,
      foodCount: playerFoodMap.size,
      fireCount: activeFires.size,
      builtCount: humanBuiltCount,
      houseCount,
      fenceCount,
      landCount: topHeightMap.size,
      islandRadius: maxLandRadius,
    };
  };

  rebuildTerrainInstances();

  const lookupBlockFromHit = (
    object: THREE.Object3D,
    instanceId?: number,
  ): BlockPlacement | null => {
    if (instanceId === undefined) return null;
    const list = instanceLists.get(object.uuid);
    if (!list || instanceId < 0 || instanceId >= list.length) return null;
    return list[instanceId];
  };

  const upgradeInlandSandToGrass = () => {
    const toUpgrade: Array<[number, number]> = [];
    for (const [ck, kind] of topKindMap.entries()) {
      if (kind !== 'sand' || placedWaterSet.has(ck)) continue;
      const topY = topHeightMap.get(ck);
      if (topY !== 1) continue;
      const [xs, zs] = ck.split(',');
      const x = Number(xs);
      const z = Number(zs);
      const hasAllNeighbors =
        topHeightMap.has(getColumnKey(x + 1, z)) &&
        topHeightMap.has(getColumnKey(x - 1, z)) &&
        topHeightMap.has(getColumnKey(x, z + 1)) &&
        topHeightMap.has(getColumnKey(x, z - 1));
      if (hasAllNeighbors) {
        toUpgrade.push([x, z]);
      }
    }
    for (const [x, z] of toUpgrade) {
      const ck = getColumnKey(x, z);
      setBlock(x, 1, z, 'grass');
      topKindMap.set(ck, 'grass');
    }
  };

  const addLandColumn = (cx: number, cz: number): boolean => {
    if (Math.hypot(cx, cz) > MAX_ISLAND_RADIUS) return false;
    const ck = getColumnKey(cx, cz);
    if (topHeightMap.has(ck)) return false;
    setBlock(cx, -1, cz, 'stone');
    setBlock(cx, 0, cz, 'dirt');
    setBlock(cx, 1, cz, 'sand');
    topHeightMap.set(ck, 1);
    topKindMap.set(ck, 'sand');
    return true;
  };

  const expandAtWorldPoint = (
    gx: number,
    gz: number,
  ): { expanded: boolean; addedBlocks: number; x: number; y: number; z: number } => {
    const rx = Math.round(gx);
    const rz = Math.round(gz);
    if (Math.hypot(rx, rz) > MAX_ISLAND_RADIUS) {
      return { expanded: false, addedBlocks: 0, x: rx, y: 1, z: rz };
    }

    // Must touch or be within 4.5 blocks of existing island land
    let nearIsland = false;
    for (const ck of topHeightMap.keys()) {
      const [xs, zs] = ck.split(',');
      if (Math.hypot(Number(xs) - rx, Number(zs) - rz) <= 4.5) {
        nearIsland = true;
        break;
      }
    }
    if (!nearIsland) {
      return { expanded: false, addedBlocks: 0, x: rx, y: 1, z: rz };
    }

    let addedBlocks = 0;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (Math.abs(dx) + Math.abs(dz) > 2) continue;
        if (addLandColumn(rx + dx, rz + dz)) {
          addedBlocks++;
        }
      }
    }

    if (addedBlocks === 0) {
      return { expanded: false, addedBlocks: 0, x: rx, y: 1, z: rz };
    }

    upgradeInlandSandToGrass();
    rebuildTerrainInstances();
    return { expanded: true, addedBlocks, x: rx, y: 1, z: rz };
  };

  const expandIslandRing = (): {
    expanded: boolean;
    addedBlocks: number;
    newRadius: number;
  } => {
    const candidates: Array<[number, number]> = [];
    const seen = new Set<string>();

    for (const ck of topHeightMap.keys()) {
      const [xs, zs] = ck.split(',');
      const lx = Number(xs);
      const lz = Number(zs);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (dx === 0 && dz === 0) continue;
          const cx = lx + dx;
          const cz = lz + dz;
          const nck = getColumnKey(cx, cz);
          if (seen.has(nck) || topHeightMap.has(nck)) continue;
          if (Math.hypot(cx, cz) > MAX_ISLAND_RADIUS) continue;
          seen.add(nck);
          candidates.push([cx, cz]);
        }
      }
    }

    let addedBlocks = 0;
    for (const [cx, cz] of candidates) {
      if (addLandColumn(cx, cz)) {
        addedBlocks++;
      }
    }

    if (addedBlocks === 0) {
      return { expanded: false, addedBlocks: 0, newRadius: maxLandRadius };
    }

    upgradeInlandSandToGrass();
    rebuildTerrainInstances();
    return { expanded: true, addedBlocks, newRadius: maxLandRadius };
  };

  const applyToolAt = (
    gx: number,
    _gy: number,
    gz: number,
    tool: MapTool,
  ): ToolApplyResult => {
    if (tool === 'expand') {
      const res = expandAtWorldPoint(gx, gz);
      return {
        changed: res.expanded,
        x: res.x,
        y: res.y,
        z: res.z,
        particleColor: 0x4ade80,
      };
    }

    const ck = getColumnKey(gx, gz);
    const curTop = topHeightMap.get(ck);
    if (curTop === undefined || blockedCells.has(ck)) {
      return { changed: false, x: gx, y: _gy, z: gz, particleColor: 0xffffff };
    }

    const intTop = Math.round(curTop);

    if (tool === 'grass') {
      const curKind = topKindMap.get(ck);
      if (placedWaterSet.has(ck)) {
        placedWaterSet.delete(ck);
      }
      if (curKind !== 'grass') {
        setBlock(gx, intTop, gz, 'grass');
        topKindMap.set(ck, 'grass');
        topHeightMap.set(ck, intTop);
      } else if (intTop < 6) {
        setBlock(gx, intTop, gz, 'dirt');
        setBlock(gx, intTop + 1, gz, 'grass');
        topHeightMap.set(ck, intTop + 1);
        topKindMap.set(ck, 'grass');
      } else {
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0x55aa33 };
      }
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: topHeightMap.get(ck) ?? intTop,
        z: gz,
        particleColor: 0x63d445,
      };
    }

    if (tool === 'mine') {
      if (intTop <= 1) {
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0xaaaaaa };
      }
      const existing = occupied.get(keyOf(gx, intTop, gz));
      const minedKind = existing?.kind ?? 'stone';
      occupied.delete(keyOf(gx, intTop, gz));
      placedWaterSet.delete(ck);

      const newTop = intTop - 1;
      const below = occupied.get(keyOf(gx, newTop, gz));
      if (!below) {
        setBlock(gx, newTop, gz, 'stone');
      }
      const nextKind = occupied.get(keyOf(gx, newTop, gz))?.kind ?? 'stone';
      topHeightMap.set(ck, newTop);
      topKindMap.set(
        ck,
        nextKind === 'grass' ? 'grass' : nextKind === 'sand' ? 'sand' : 'stone',
      );
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: newTop,
        z: gz,
        particleColor: minedKind === 'grass' ? 0x9e6238 : 0x9aa1ac,
        minedKind,
      };
    }

    if (tool === 'stone') {
      if (intTop >= 8) {
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0x8b919b };
      }
      placedWaterSet.delete(ck);
      const nextY = intTop + 1;
      setBlock(gx, nextY, gz, 'stone');
      topHeightMap.set(ck, nextY);
      topKindMap.set(ck, 'stone');
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: nextY,
        z: gz,
        particleColor: 0x8b919b,
      };
    }

    if (tool === 'water') {
      const hadFire = activeFires.delete(ck);
      playerFoodMap.delete(ck);
      if (placedWaterSet.has(ck) || topKindMap.get(ck) === 'pond') {
        if (hadFire) {
          rebuildTerrainInstances();
          return { changed: true, x: gx, y: intTop + 0.4, z: gz, particleColor: 0x55ffff };
        }
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0x2ba4f5 };
      }
      setBlock(gx, intTop, gz, 'sand');
      placedWaterSet.add(ck);
      playerFlowerMap.delete(ck);
      topHeightMap.set(ck, intTop + 0.28);
      topKindMap.set(ck, 'pond');
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: intTop + 0.4,
        z: gz,
        particleColor: 0x55ffff,
      };
    }

    if (tool === 'sand') {
      activeFires.delete(ck);
      placedWaterSet.delete(ck);
      playerFlowerMap.delete(ck);
      playerFoodMap.delete(ck);
      setBlock(gx, intTop, gz, 'sand');
      topKindMap.set(ck, 'sand');
      topHeightMap.set(ck, intTop);
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: intTop,
        z: gz,
        particleColor: 0xead89b,
      };
    }

    if (tool === 'food') {
      if (topKindMap.get(ck) === 'pond' || blockedCells.has(ck)) {
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0xf59e0b };
      }
      activeFires.delete(ck);
      playerFlowerMap.delete(ck);
      playerFoodMap.set(ck, {
        x: gx,
        z: gz,
        variant: Math.floor(Math.random() * 6),
      });
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: intTop + 0.3,
        z: gz,
        particleColor: 0xf59e0b,
      };
    }

    if (tool === 'flower') {
      if (topKindMap.get(ck) === 'pond') {
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0xf89bd3 };
      }
      if (topKindMap.get(ck) !== 'grass') {
        setBlock(gx, intTop, gz, 'grass');
        topKindMap.set(ck, 'grass');
        topHeightMap.set(ck, intTop);
      }
      const palette = [0xffde3b, 0xff4c4c, 0x70e2ff, 0xf89bd3, 0xc792ea];
      const color = palette[Math.floor(Math.random() * palette.length)];
      playerFlowerMap.set(ck, {
        x: gx + (Math.random() - 0.5) * 0.25,
        z: gz + (Math.random() - 0.5) * 0.25,
        color,
      });
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: intTop + 0.35,
        z: gz,
        particleColor: color,
      };
    }

    if (tool === 'oak_tree' || tool === 'cherry_tree') {
      if (topKindMap.get(ck) === 'pond' || blockedCells.has(ck)) {
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0x55aa33 };
      }
      if (topKindMap.get(ck) !== 'grass') {
        setBlock(gx, intTop, gz, 'grass');
        topKindMap.set(ck, 'grass');
        topHeightMap.set(ck, intTop);
      }
      addTree(
        gx,
        gz,
        tool === 'cherry_tree' ? 'cherry' : 'oak',
        tool === 'cherry_tree' ? 4 : 3,
      );
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: intTop + 2.5,
        z: gz,
        particleColor: tool === 'cherry_tree' ? 0xf9add0 : 0x5bb842,
      };
    }

    if (tool === 'fire') {
      if (topKindMap.get(ck) === 'pond' || activeFires.has(ck)) {
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0xff6b1a };
      }
      playerFoodMap.delete(ck);
      activeFires.set(ck, { x: gx, y: intTop, z: gz, age: 0 });
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: intTop + 0.5,
        z: gz,
        particleColor: 0xff6b1a,
      };
    }

    if (tool === 'torch') {
      if (placedTorchSet.has(ck) || topKindMap.get(ck) === 'pond') {
        return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0xff9436 };
      }
      placedTorchSet.add(ck);
      const addRealLight = torchLights.length < 4;
      createTorch(
        root,
        gx,
        intTop,
        gz,
        addRealLight,
        1.0,
        new THREE.Vector3(gx, intTop + 0.6, gz),
      );
      rebuildTerrainInstances();
      return {
        changed: true,
        x: gx,
        y: intTop + 0.6,
        z: gz,
        particleColor: 0xffb347,
      };
    }

    return { changed: false, x: gx, y: intTop, z: gz, particleColor: 0xffffff };
  };

  const harvestTreeNear = (
    x: number,
    z: number,
  ): { chopped: boolean; x: number; y: number; z: number; color: number } => {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < treeRegistry.length; i++) {
      const tr = treeRegistry[i];
      const d = Math.hypot(tr.x - x, tr.z - z);
      if (d <= 2.4 && d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) {
      return { chopped: false, x, y: 2, z, color: 0x8b5a2b };
    }
    const tr = treeRegistry[bestIdx];
    treeRegistry.splice(bestIdx, 1);
    blockedCells.delete(getColumnKey(tr.x, tr.z));

    for (let y = tr.baseY + 1; y <= tr.baseY + tr.height; y++) {
      const b = occupied.get(keyOf(tr.x, y, tr.z));
      if (b?.kind === 'oakLog') occupied.delete(keyOf(tr.x, y, tr.z));
    }

    const crownBase = tr.baseY + tr.height - 1;
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const lx = tr.x + dx;
          const ly = crownBase + dy;
          const lz = tr.z + dz;
          const b = occupied.get(keyOf(lx, ly, lz));
          if (b && (b.kind === 'oakLeaves' || b.kind === 'cherryLeaves')) {
            const ownedByOtherTree = treeRegistry.some(
              (other) => Math.abs(other.x - lx) <= 2 && Math.abs(other.z - lz) <= 2,
            );
            if (!ownedByOtherTree) {
              occupied.delete(keyOf(lx, ly, lz));
            }
          }
        }
      }
    }

    rebuildTerrainInstances();
    return {
      chopped: true,
      x: tr.x,
      y: tr.baseY + 1.6,
      z: tr.z,
      color: tr.type === 'cherry' ? 0xf9add0 : 0x8b5a2b,
    };
  };

  // Pre-allocated shared geometries & materials for human-built Houses and Fences
  const housePlinthGeo = trackGeo(new THREE.BoxGeometry(1.9, 0.24, 1.9));
  const houseWallGeo = trackGeo(new THREE.BoxGeometry(1.68, 1.12, 1.68));
  const houseBeamGeo = trackGeo(new THREE.BoxGeometry(0.22, 1.2, 0.22));
  const houseDoorGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.86, 0.08));
  const houseWindowGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.36, 0.44));
  const houseRoofBaseGeo = trackGeo(new THREE.BoxGeometry(2.06, 0.22, 2.06));
  const houseRoofTopGeo = trackGeo(new THREE.BoxGeometry(1.42, 0.24, 1.42));
  const windowGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd17a,
      emissive: 0xff9f2e,
      emissiveIntensity: 1.35,
      roughness: 0.25,
    }),
  );
  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c3820, roughness: 0.86 }),
  );
  const oakPillarMat = (blockMats.oakLog as THREE.MeshStandardMaterial[])[0];

  const fencePostGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.86, 0.18));
  const fenceRailGeo = trackGeo(new THREE.BoxGeometry(1.56, 0.13, 0.1));
  const hayBaleGeo = trackGeo(new THREE.BoxGeometry(0.54, 0.4, 0.48));
  const hayMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd9a741, roughness: 0.9 }),
  );

  const gatherResourceNear = (
    x: number,
    z: number,
    resource: 'wood' | 'stone',
  ): { collected: boolean; amount: number; x: number; y: number; z: number; color: number } => {
    if (resource === 'wood') {
      let bestTree = treeRegistry[0];
      let bestDist = Infinity;
      for (const tr of treeRegistry) {
        const d = Math.hypot(tr.x - x, tr.z - z);
        if (d < bestDist) {
          bestDist = d;
          bestTree = tr;
        }
      }
      if (bestTree && bestDist <= 3.0) {
        return {
          collected: true,
          amount: 2,
          x: bestTree.x,
          y: bestTree.baseY + 1.3,
          z: bestTree.z,
          color: 0x9b6633,
        };
      }
      return { collected: false, amount: 0, x, y: 2, z, color: 0x9b6633 };
    }

    // Gather stone from nearby rocky ground / cliff
    let bestCell: WalkableCell | null = null;
    let bestDist = Infinity;
    const pool = stoneCells.length > 0 ? stoneCells : walkableCells;
    for (const c of pool) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestDist) {
        bestDist = d;
        bestCell = c;
      }
    }
    if (bestCell && bestDist <= 3.0) {
      return {
        collected: true,
        amount: 2,
        x: bestCell.x,
        y: bestCell.y + 0.5,
        z: bestCell.z,
        color: 0x9aa1ac,
      };
    }
    return { collected: false, amount: 0, x, y: 2, z, color: 0x9aa1ac };
  };

  const buildByHumanAt = (
    x: number,
    z: number,
    structureType: 'house' | 'fence',
  ): {
    built: boolean;
    kind: string;
    structureType: 'house' | 'fence';
    x: number;
    y: number;
    z: number;
    color: number;
  } => {
    if (shelters.length >= 16) {
      return {
        built: false,
        kind: 'limit',
        structureType,
        x,
        y: 2,
        z,
        color: 0xc29356,
      };
    }
    const candidates = walkableCells.filter((c) => {
      const d = Math.hypot(c.x - x, c.z - z);
      const ck = getColumnKey(c.x, c.z);
      const tooCloseToShelter = shelters.some(
        (sh) => Math.hypot(sh.x - c.x, sh.z - c.z) < 2.8,
      );
      const tooCloseToTree = treeRegistry.some(
        (tr) => Math.hypot(tr.x - c.x, tr.z - c.z) < 2.1,
      );
      const hRight = topHeightMap.get(getColumnKey(c.x + 1, c.z)) ?? c.y;
      const hLeft = topHeightMap.get(getColumnKey(c.x - 1, c.z)) ?? c.y;
      const flatEnough =
        Math.abs(hRight - c.y) <= 1 && Math.abs(hLeft - c.y) <= 1;
      return (
        d <= 2.9 &&
        flatEnough &&
        !blockedCells.has(ck) &&
        !activeFires.has(ck) &&
        !playerFoodMap.has(ck) &&
        !tooCloseToShelter &&
        !tooCloseToTree &&
        Math.hypot(c.x + 5, c.z + 5) > 3.5 &&
        Math.hypot(c.x - 5, c.z + 3) > 2.6 &&
        Math.abs(c.x - 2.5) + Math.abs(c.z - 9.5) > 2.4 &&
        Math.hypot(c.x, c.z) < Math.max(9.0, maxLandRadius - 1.5)
      );
    });
    if (candidates.length === 0) {
      return {
        built: false,
        kind: 'none',
        structureType,
        x,
        y: 2,
        z,
        color: 0xc29356,
      };
    }

    const spot = candidates[Math.floor(Math.random() * candidates.length)];
    const ck = getColumnKey(spot.x, spot.z);
    const baseY = Math.round(spot.y);
    const structureGroup = new THREE.Group();
    structureGroup.position.set(spot.x, baseY, spot.z);
    structureGroup.rotation.y = Math.atan2(-spot.x, -spot.z);

    if (structureType === 'house') {
      const plinthMesh = new THREE.Mesh(housePlinthGeo, brickMat);
      plinthMesh.position.y = 0.12;
      plinthMesh.castShadow = !isSoftwareGl;
      plinthMesh.receiveShadow = true;
      structureGroup.add(plinthMesh);

      const wallMesh = new THREE.Mesh(houseWallGeo, plankMat);
      wallMesh.position.y = 0.8;
      wallMesh.castShadow = !isSoftwareGl;
      wallMesh.receiveShadow = true;
      structureGroup.add(wallMesh);

      [
        [-0.78, -0.78],
        [0.78, -0.78],
        [-0.78, 0.78],
        [0.78, 0.78],
      ].forEach(([bx, bz]) => {
        const beam = new THREE.Mesh(houseBeamGeo, oakPillarMat);
        beam.position.set(bx, 0.82, bz);
        beam.castShadow = !isSoftwareGl;
        structureGroup.add(beam);
      });

      const houseDoor = new THREE.Mesh(houseDoorGeo, darkOakMat);
      houseDoor.position.set(0, 0.66, 0.84);
      structureGroup.add(houseDoor);

      [-0.84, 0.84].forEach((wx) => {
        const win = new THREE.Mesh(houseWindowGeo, windowGlowMat);
        win.position.set(wx, 0.86, 0);
        structureGroup.add(win);
      });

      const roofBase = new THREE.Mesh(houseRoofBaseGeo, roofMat);
      roofBase.position.y = 1.46;
      roofBase.castShadow = !isSoftwareGl;
      roofBase.receiveShadow = true;
      structureGroup.add(roofBase);

      const roofTop = new THREE.Mesh(houseRoofTopGeo, roofMat);
      roofTop.position.y = 1.68;
      roofTop.castShadow = !isSoftwareGl;
      structureGroup.add(roofTop);

      // Warm porch lantern
      createTorch(
        structureGroup,
        0.52,
        0.24,
        0.95,
        torchLights.length < 6,
        0.75,
        new THREE.Vector3(spot.x, baseY + 0.8, spot.z),
      );

      root.add(structureGroup);
      blockedCells.add(ck);
      playerFlowerMap.delete(ck);
      houseCount++;
      humanBuiltCount++;
      shelters.push({
        id: `shelter_${shelters.length + 1}`,
        kind: 'house',
        x: spot.x,
        y: baseY,
        z: spot.z,
        radius: 3.1,
        protection: 1.0,
      });
      rebuildTerrainInstances();
      return {
        built: true,
        kind: 'Pequena Casa',
        structureType: 'house',
        x: spot.x,
        y: baseY + 1.2,
        z: spot.z,
        color: 0xd9a741,
      };
    }

    // Wooden Fence Shelter / Corral
    [
      [-0.78, -0.78],
      [0.78, -0.78],
      [-0.78, 0.78],
      [0.78, 0.78],
    ].forEach(([px, pz]) => {
      const post = new THREE.Mesh(fencePostGeo, darkOakMat);
      post.position.set(px, 0.43, pz);
      post.castShadow = !isSoftwareGl;
      post.receiveShadow = true;
      structureGroup.add(post);
    });

    // Back rail & 2 side rails (front left open as entry)
    [0.28, 0.62].forEach((ry) => {
      const backRail = new THREE.Mesh(fenceRailGeo, plankMat);
      backRail.position.set(0, ry, -0.78);
      backRail.castShadow = !isSoftwareGl;
      structureGroup.add(backRail);

      [-0.78, 0.78].forEach((sx) => {
        const sideRail = new THREE.Mesh(fenceRailGeo, plankMat);
        sideRail.rotation.y = Math.PI / 2;
        sideRail.position.set(sx, ry, 0);
        sideRail.castShadow = !isSoftwareGl;
        structureGroup.add(sideRail);
      });
    });

    const hay = new THREE.Mesh(hayBaleGeo, hayMat);
    hay.position.set(-0.32, 0.2, -0.35);
    hay.castShadow = !isSoftwareGl;
    structureGroup.add(hay);

    createTorch(
      structureGroup,
      0.78,
      0.86,
      0.78,
      false,
      0.65,
      new THREE.Vector3(spot.x, baseY + 0.9, spot.z),
    );

    root.add(structureGroup);
    playerFlowerMap.delete(ck);
    fenceCount++;
    humanBuiltCount++;
    shelters.push({
      id: `shelter_${shelters.length + 1}`,
      kind: 'fence',
      x: spot.x,
      y: baseY,
      z: spot.z,
      radius: 2.6,
      protection: 0.6,
    });
    rebuildTerrainInstances();
    return {
      built: true,
      kind: 'Cerca de Abrigo',
      structureType: 'fence',
      x: spot.x,
      y: baseY + 0.7,
      z: spot.z,
      color: 0xc29356,
    };
  };

  const plantByHumanAt = (
    x: number,
    z: number,
  ): { planted: boolean; kind: string; x: number; y: number; z: number; color: number } => {
    const candidates = plantableCells.filter((c) => {
      const ck = getColumnKey(c.x, c.z);
      return (
        Math.hypot(c.x - x, c.z - z) <= 2.4 &&
        !blockedCells.has(ck) &&
        !activeFires.has(ck) &&
        !playerFoodMap.has(ck)
      );
    });
    if (candidates.length === 0) {
      return { planted: false, kind: 'none', x, y: 2, z, color: 0x55aa33 };
    }
    const spot = candidates[Math.floor(Math.random() * candidates.length)];
    const ck = getColumnKey(spot.x, spot.z);
    const baseY = Math.round(spot.y);
    const roll = Math.random();

    if (
      roll < 0.24 &&
      treeRegistry.length < 12 &&
      Math.hypot(spot.x + 5, spot.z + 5) > 3.6 &&
      !treeRegistry.some((t) => Math.hypot(t.x - spot.x, t.z - spot.z) < 2.6)
    ) {
      if (topKindMap.get(ck) !== 'grass') {
        setBlock(spot.x, baseY, spot.z, 'grass');
        topKindMap.set(ck, 'grass');
      }
      const treeType = Math.random() < 0.35 ? 'cherry' : 'oak';
      addTree(spot.x, spot.z, treeType, treeType === 'cherry' ? 4 : 3);
      rebuildTerrainInstances();
      return {
        planted: true,
        kind: treeType === 'cherry' ? 'Cerejeira' : 'Carvalho',
        x: spot.x,
        y: baseY + 2.2,
        z: spot.z,
        color: treeType === 'cherry' ? 0xf9add0 : 0x5bb842,
      };
    }

    if (roll < 0.68 && playerFoodMap.size < 45) {
      playerFlowerMap.delete(ck);
      playerFoodMap.set(ck, {
        x: spot.x,
        z: spot.z,
        variant: Math.floor(Math.random() * 6),
      });
      rebuildTerrainInstances();
      return {
        planted: true,
        kind: 'Plantação',
        x: spot.x,
        y: baseY + 0.4,
        z: spot.z,
        color: 0xf59e0b,
      };
    }

    if (topKindMap.get(ck) !== 'grass') {
      setBlock(spot.x, baseY, spot.z, 'grass');
      topKindMap.set(ck, 'grass');
    }
    const palette = [0xffde3b, 0xff4c4c, 0x70e2ff, 0xf89bd3, 0xc792ea];
    const color = palette[Math.floor(Math.random() * palette.length)];
    playerFlowerMap.set(ck, {
      x: spot.x + (Math.random() - 0.5) * 0.25,
      z: spot.z + (Math.random() - 0.5) * 0.25,
      color,
    });
    rebuildTerrainInstances();
    return {
      planted: true,
      kind: 'Flores',
      x: spot.x,
      y: baseY + 0.35,
      z: spot.z,
      color,
    };
  };

  const addGraveAt = (x: number, y: number, z: number) => {
    if (activeGraves.length >= MAX_GRAVES) {
      activeGraves.shift();
    }
    const surfaceY = Math.max(1, getSurfaceHeight(x, z));
    activeGraves.push({ x, y: Math.max(surfaceY, y * 0 + surfaceY), z, age: 0 });
  };

  const stepGraves = (dt: number) => {
    for (let i = activeGraves.length - 1; i >= 0; i--) {
      activeGraves[i].age += dt;
      if (activeGraves[i].age > 26) {
        activeGraves.splice(i, 1);
      }
    }
    graveBaseInst.count = activeGraves.length;
    graveStoneInst.count = activeGraves.length;
    for (let i = 0; i < activeGraves.length; i++) {
      const gr = activeGraves[i];
      const fadeScale = gr.age > 22 ? Math.max(0.05, (26 - gr.age) / 4) : 1;
      dummy.position.set(gr.x, gr.y + 0.07 * fadeScale, gr.z);
      dummy.rotation.set(0, (i * 0.7) % Math.PI, 0);
      dummy.scale.setScalar(fadeScale);
      dummy.updateMatrix();
      graveBaseInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(gr.x, gr.y + 0.34 * fadeScale, gr.z - 0.2 * fadeScale);
      dummy.updateMatrix();
      graveStoneInst.setMatrixAt(i, dummy.matrix);
    }
    graveBaseInst.instanceMatrix.needsUpdate = true;
    graveStoneInst.instanceMatrix.needsUpdate = true;
  };

  const igniteAt = (gx: number, gz: number): boolean => {
    const ck = getColumnKey(gx, gz);
    const curTop = topHeightMap.get(ck);
    if (curTop === undefined || topKindMap.get(ck) === 'pond' || activeFires.has(ck)) {
      return false;
    }
    activeFires.set(ck, { x: gx, y: Math.round(curTop), z: gz, age: 0 });
    rebuildTerrainInstances();
    return true;
  };

  const extinguishAllFires = (): number => {
    const count = activeFires.size;
    if (count === 0) return 0;
    activeFires.clear();
    rebuildTerrainInstances();
    return count;
  };

  const bloomIsland = (): number => {
    let added = 0;
    const palette = [0xffde3b, 0xff4c4c, 0x70e2ff, 0xf89bd3, 0xc792ea];
    for (let i = 0; i < grassCells.length && added < 18; i++) {
      const c = grassCells[Math.floor(Math.random() * grassCells.length)];
      const ck = getColumnKey(c.x, c.z);
      if (!playerFlowerMap.has(ck) && !activeFires.has(ck)) {
        playerFlowerMap.set(ck, {
          x: c.x + (Math.random() - 0.5) * 0.25,
          z: c.z + (Math.random() - 0.5) * 0.25,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
        added++;
      }
    }
    if (added > 0) rebuildTerrainInstances();
    return added;
  };

  const firePosPool = Array.from({ length: 80 }, () => new THREE.Vector3());

  const stepFires = (dt: number, elapsed: number, stormActive: boolean) => {
    firePositions.length = 0;
    if (activeFires.size === 0) {
      fireInst.count = 0;
      cachedSummary.fireCount = 0;
      return;
    }

    let changed = false;
    const toDelete: string[] = [];

    for (const [ck, f] of activeFires.entries()) {
      f.age += dt;
      if (stormActive && f.age > 2.2) {
        toDelete.push(ck);
        changed = true;
        continue;
      }
      // Scorch grass underneath after 7 seconds
      if (f.age > 7 && topKindMap.get(ck) === 'grass') {
        setBlock(f.x, f.y, f.z, 'dirt');
        topKindMap.set(ck, 'dirt' as SurfaceType);
        playerFlowerMap.delete(ck);
        changed = true;
      }
      // Auto-burnout after 16 seconds so island can recover
      if (f.age > 16) {
        toDelete.push(ck);
        changed = true;
      }
    }

    for (const ck of toDelete) activeFires.delete(ck);
    if (changed) rebuildTerrainInstances();

    let idx = 0;
    for (const f of activeFires.values()) {
      if (idx >= 80) break;
      firePosPool[idx].set(f.x, f.y + 0.5, f.z);
      firePositions.push(firePosPool[idx]);
      const flickerScale = 0.85 + Math.sin(elapsed * 18 + idx * 1.7) * 0.22;
      dummy.position.set(f.x, f.y + 0.44 * flickerScale, f.z);
      dummy.rotation.set(0, Math.sin(elapsed * 7 + idx) * 0.2, 0);
      dummy.scale.set(0.95, flickerScale, 0.95);
      dummy.updateMatrix();
      fireInst.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
    fireInst.count = idx;
    fireInst.instanceMatrix.needsUpdate = true;
    cachedSummary.fireCount = activeFires.size;
  };

  const getSurfaceHeight = (x: number, z: number): number => {
    const gx = Math.round(x);
    const gz = Math.round(z);
    const h = topHeightMap.get(getColumnKey(gx, gz));
    return h !== undefined ? h : 0.38;
  };

  const getSurfaceType = (x: number, z: number): SurfaceType | 'water' => {
    const gx = Math.round(x);
    const gz = Math.round(z);
    return topKindMap.get(getColumnKey(gx, gz)) ?? 'water';
  };

  const SEASON_PALETTES: Record<
    Season,
    {
      grassTop: THREE.Color;
      oakLeaves: THREE.Color;
      cherryLeaves: THREE.Color;
      tufts: THREE.Color;
      stems: THREE.Color;
      petals: THREE.Color;
      lily: THREE.Color;
    }
  > = {
    spring: {
      grassTop: new THREE.Color(0xffffff),
      oakLeaves: new THREE.Color(0xffffff),
      cherryLeaves: new THREE.Color(0xffffff),
      tufts: new THREE.Color(0x56c23b),
      stems: new THREE.Color(0x3b8c29),
      petals: new THREE.Color(0xffa6d0),
      lily: new THREE.Color(0x4ca832),
    },
    summer: {
      grassTop: new THREE.Color(0xecf7a8),
      oakLeaves: new THREE.Color(0xbce874),
      cherryLeaves: new THREE.Color(0xffdfea),
      tufts: new THREE.Color(0x6bd43b),
      stems: new THREE.Color(0x4ba127),
      petals: new THREE.Color(0xffe680),
      lily: new THREE.Color(0x5bbf38),
    },
    autumn: {
      grassTop: new THREE.Color(0xe5b85c),
      oakLeaves: new THREE.Color(0xf07f24),
      cherryLeaves: new THREE.Color(0xee6c4d),
      tufts: new THREE.Color(0xd99b38),
      stems: new THREE.Color(0x9c7228),
      petals: new THREE.Color(0xf07f24),
      lily: new THREE.Color(0x9a9c36),
    },
    winter: {
      grassTop: new THREE.Color(0xe3f2ff),
      oakLeaves: new THREE.Color(0xd2ebff),
      cherryLeaves: new THREE.Color(0xf0f6ff),
      tufts: new THREE.Color(0xc5dff2),
      stems: new THREE.Color(0x88a8bd),
      petals: new THREE.Color(0xf2f9ff),
      lily: new THREE.Color(0xa6cfd6),
    },
  };

  const grassTopMat = (blockMats.grass as THREE.MeshStandardMaterial[])[2];
  const oakLeavesMat = blockMats.oakLeaves as THREE.MeshStandardMaterial;
  const cherryLeavesMat = blockMats.cherryLeaves as THREE.MeshStandardMaterial;

  const stepSeasonFoliage = (dt: number, season: Season) => {
    const pal = SEASON_PALETTES[season];
    const alpha = 1 - Math.exp(-1.6 * dt);
    grassTopMat.color.lerp(pal.grassTop, alpha);
    oakLeavesMat.color.lerp(pal.oakLeaves, alpha);
    cherryLeavesMat.color.lerp(pal.cherryLeaves, alpha);
    grassBladeMat.color.lerp(pal.tufts, alpha);
    stemMat.color.lerp(pal.stems, alpha);
    petalBurstMat.color.lerp(pal.petals, alpha);
    lilyMat.color.lerp(pal.lily, alpha);
  };

  return {
    root,
    oceanMaterial,
    oceanUniforms,
    waterfallTexture: textures.waterfall,
    cloudsGroup,
    cloudMaterial: cloudMat,
    boatGroup,
    petalsInstanced,
    petalStates,
    splashInstanced,
    splashStates,
    torchLights,
    flameMeshes,
    torchPositions,
    firePositions,
    shelters,
    getSurfaceHeight,
    getSurfaceType,
    walkableCells,
    grassCells,
    pondCells,
    flowerCells,
    foodCells,
    treeCells,
    stoneCells,
    shoreCells,
    plantableCells,
    interactiveBlocks,
    lookupBlockFromHit,
    applyToolAt,
    harvestTreeNear,
    gatherResourceNear,
    buildByHumanAt,
    plantByHumanAt,
    addGraveAt,
    stepGraves,
    igniteAt,
    extinguishAllFires,
    bloomIsland,
    stepFires,
    stepSeasonFoliage,
    oceanMesh,
    get maxLandRadius() {
      return maxLandRadius;
    },
    expandAtWorldPoint,
    expandIslandRing,
    getTerrainSummary: () => cachedSummary,
    dispose: () => {
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
    },
  };
}
