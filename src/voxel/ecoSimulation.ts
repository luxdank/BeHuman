import { MobActor, MobType } from './mobs';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const SEASON_ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];

export const SEASON_LABELS: Record<Season, string> = {
  spring: 'Primavera',
  summer: 'Verão',
  autumn: 'Outono',
  winter: 'Inverno',
};

export type MapTool =
  | 'inspect'
  | 'expand'
  | 'grass'
  | 'oak_tree'
  | 'cherry_tree'
  | 'flower'
  | 'food'
  | 'water'
  | 'stone'
  | 'sand'
  | 'torch'
  | 'mine'
  | 'fire'
  | 'lightning';

export type MobRoutine = 'graze' | 'roam' | 'rest' | 'guard';

export const ROUTINE_LABELS: Record<MobRoutine, string> = {
  graze: 'Pastar',
  roam: 'Explorar',
  rest: 'Descansar',
  guard: 'Vigiar',
};

export const ROUTINE_DESCRIPTIONS: Record<MobRoutine, string> = {
  graze: 'Busca grama, flores e árvores para polinizar e nutrir o solo.',
  roam: 'Explora toda a ilha em ritmo acelerado e descobre recursos.',
  rest: 'Fica perto de árvores e tochas, reduzindo o estresse do mundo.',
  guard: 'Patrulha bordas ou áreas iluminadas afastando ameaças.',
};

export type HumanGender = 'male' | 'female';

export type HumanPersonality =
  | 'discover'
  | 'build'
  | 'plant'
  | 'fish'
  | 'deforest'
  | 'hunt'
  | 'conflict';

export const HUMAN_PERSONALITY_ORDER: HumanPersonality[] = [
  'discover',
  'build',
  'plant',
  'fish',
  'deforest',
  'hunt',
  'conflict',
];

export const HUMAN_PERSONALITY_LABELS: Record<HumanPersonality, string> = {
  discover: 'Descoberta',
  build: 'Construir',
  plant: 'Plantar',
  fish: 'Pescar',
  deforest: 'Desmatar',
  hunt: 'Caça',
  conflict: 'Conflitos',
};

export type SocialRole = 'leader' | 'parent' | 'child' | 'member';

export const SOCIAL_ROLE_LABELS: Record<SocialRole, string> = {
  leader: 'Líder',
  parent: 'Família',
  child: 'Filho(a)',
  member: 'Membro',
};

export interface OreCounts {
  diamantes: number;
  ouro: number;
  ferro: number;
  esmeraldas: number;
  redstone: number;
}

export interface EcoMetrics {
  flora: number; // 0..100
  water: number; // 0..100
  fauna: number; // 0..100
  tension: number; // 0..100
  balance: number; // 0..100
  cycleDay: number;
  season: Season;
  fireCount: number;
  stormActive: boolean;
  evolvedCount: number;
  humanCount: number;
  femaleHumanCount: number;
  deathCount: number;
  fishCount: number;
  avgEnergy: number; // 0..100
  avgHydration: number; // 0..100
  avgHappiness: number; // 0..100
  hungryOrThirstyCount: number;
  woodCount: number;
  stoneCount: number;
  houseCount: number;
  fenceCount: number;
  shelteredCount: number;
  leaderCount: number;
  familyCount: number;
  societyCohesion: number; // 0..100
  landCount: number;
  islandRadius: number;
  lastEvent?: string;
  statusHint: string;
  statusTone: 'good' | 'warn' | 'danger';
  collapsed: boolean;
}

export interface TerrainSummary {
  grassCount: number;
  waterCount: number;
  stoneCount: number;
  torchCount: number;
  floraBlockCount: number;
  foodCount: number;
  fireCount: number;
  builtCount: number;
  houseCount: number;
  fenceCount: number;
  landCount: number;
  islandRadius: number;
}

export function createInitialEcoState(): {
  metrics: EcoMetrics;
  ores: OreCounts;
} {
  return {
    metrics: {
      flora: 72,
      water: 68,
      fauna: 74,
      tension: 16,
      balance: 80,
      cycleDay: 1,
      season: 'spring',
      fireCount: 0,
      stormActive: false,
      evolvedCount: 0,
      humanCount: 2,
      femaleHumanCount: 1,
      deathCount: 0,
      fishCount: 16,
      avgEnergy: 84,
      avgHydration: 84,
      avgHappiness: 86,
      hungryOrThirstyCount: 0,
      woodCount: 4,
      stoneCount: 2,
      houseCount: 0,
      fenceCount: 0,
      shelteredCount: 0,
      leaderCount: 4,
      familyCount: 5,
      societyCohesion: 82,
      landCount: 380,
      islandRadius: 11,
      statusHint: 'Primavera: famílias e lideranças organizam abrigos, plantações e proteção na ilha.',
      statusTone: 'good',
      collapsed: false,
    },
    ores: {
      diamantes: 85,
      ouro: 65,
      ferro: 95,
      esmeraldas: 45,
      redstone: 75,
    },
  };
}

function clamp100(v: number): number {
  return Math.max(0, Math.min(100, v));
}

export function stepEcosystem(
  prev: EcoMetrics,
  dt: number,
  terrain: TerrainSummary,
  mobs: MobActor[],
  isNight: boolean,
  stormActive: boolean,
  season: Season,
  dayProgressDelta: number,
  fishCount = prev.fishCount,
  woodCount = prev.woodCount,
  stoneCount = prev.stoneCount,
): EcoMetrics {
  if (prev.collapsed) return prev;

  let herbivores = 0;
  let bees = 0;
  let frogs = 0;
  let humanCount = 0;
  let femaleHumanCount = 0;
  let deforestHumans = 0;
  let conflictHumans = 0;
  let huntHumans = 0;
  let discoverHumans = 0;
  let buildHumans = 0;
  let plantHumans = 0;
  let fishHumans = 0;
  let grazingCount = 0;
  let restingCount = 0;
  let guardingCount = 0;
  let evolvedCount = 0;
  let evolutionHarmonyBonus = 0;
  let sumEnergy = 0;
  let sumHydration = 0;
  let sumHappiness = 0;
  let hungryCount = 0;
  let thirstyCount = 0;
  let shelteredCount = 0;
  let leaderCount = 0;
  let familyBoundCount = 0;
  const familyGroups = new Set<string>();

  for (let i = 0; i < mobs.length; i++) {
    const m = mobs[i];
    if (m.level >= 2) evolvedCount++;
    if (m.isSheltered) shelteredCount++;
    if (m.socialRole === 'leader') leaderCount++;
    if (m.familyId) {
      familyGroups.add(m.familyId);
      if (m.partnerId || m.parentIds.length > 0 || m.childrenIds.length > 0) {
        familyBoundCount++;
      }
    }
    sumEnergy += m.energy;
    sumHydration += m.hydration;
    sumHappiness += m.happiness;
    if (m.energy < 35) hungryCount++;
    if (m.hydration < 35) thirstyCount++;

    const levelWeight = m.level === 3 ? 1.8 : m.level === 2 ? 1.35 : 1.0;

    if (m.type === 'sheep' || m.type === 'cow' || m.type === 'pig' || m.type === 'chicken') {
      herbivores++;
      if (m.level >= 2) evolutionHarmonyBonus += 2.5 * levelWeight;
    } else if (m.type === 'bee') {
      bees += levelWeight;
    } else if (m.type === 'frog') {
      frogs += levelWeight;
    } else if (m.type === 'human') {
      humanCount++;
      if (m.gender === 'female') femaleHumanCount++;
      if (m.personality === 'deforest') deforestHumans++;
      else if (m.personality === 'conflict') conflictHumans++;
      else if (m.personality === 'hunt') huntHumans++;
      else if (m.personality === 'build') buildHumans++;
      else if (m.personality === 'plant') plantHumans++;
      else if (m.personality === 'fish') fishHumans++;
      else discoverHumans++;
      if (m.level >= 2) evolutionHarmonyBonus += 2.0 * levelWeight;
    }

    if (m.routine === 'graze') grazingCount++;
    else if (m.routine === 'rest') restingCount++;
    else if (m.routine === 'guard') guardingCount++;
  }

  const familyCount = familyGroups.size;
  const mobTotal = Math.max(1, mobs.length);
  const familyBondRatio = mobs.length > 0 ? familyBoundCount / mobTotal : 0;
  const societyCohesionTarget = clamp100(
    (mobs.length > 0 ? 38 : 0) +
      Math.min(28, leaderCount * 6.5) +
      familyBondRatio * 34 +
      terrain.houseCount * 3 -
      conflictHumans * 11,
  );
  const societyCohesion = clamp100(
    prev.societyCohesion +
      (societyCohesionTarget - prev.societyCohesion) * (1 - Math.exp(-0.4 * dt)),
  );
  const avgEnergy = mobs.length > 0 ? sumEnergy / mobTotal : 0;
  const avgHydration = mobs.length > 0 ? sumHydration / mobTotal : 0;
  const avgHappiness = mobs.length > 0 ? sumHappiness / mobTotal : 0;
  const hungryOrThirstyCount = hungryCount + thirstyCount;

  const firePenalty = terrain.fireCount * 7.5;
  const stormWaterBoost = stormActive ? (season === 'winter' ? 14 : 26) : 0;
  const stormTension = stormActive ? 10 : 0;

  // Seasonal modifiers
  const seasonFloraMod =
    season === 'spring'
      ? 10
      : season === 'summer'
        ? 4
        : season === 'autumn'
          ? -4
          : -14;
  const seasonWaterMod =
    season === 'spring'
      ? 6
      : season === 'summer'
        ? -12
        : season === 'autumn'
          ? 2
          : -4;
  const seasonTensionMod =
    season === 'spring'
      ? -4
      : season === 'summer'
        ? 4
        : season === 'autumn'
          ? 2
          : 10;

  const floraTarget = clamp100(
    terrain.grassCount * 0.22 +
      terrain.floraBlockCount * 0.65 +
      terrain.foodCount * 2.5 +
      plantHumans * 5.5 +
      bees * (season === 'spring' ? 11 : 9) -
      Math.max(0, herbivores - 5) * 4.5 -
      deforestHumans * 6.5 -
      grazingCount * 1.1 +
      terrain.waterCount * 0.9 -
      firePenalty * 0.9 +
      (stormActive && season !== 'winter' ? 6 : 0) +
      seasonFloraMod,
  );

  const waterTarget = clamp100(
    28 +
      terrain.waterCount * 2.5 +
      frogs * 7.5 +
      fishCount * 0.45 +
      stormWaterBoost +
      seasonWaterMod -
      terrain.fireCount * 3.5 -
      Math.max(0, terrain.stoneCount - 140) * 0.14,
  );

  const peacefulHumans = discoverHumans + buildHumans + plantHumans + fishHumans;
  const peacefulTotal = herbivores + bees + frogs + peacefulHumans * 0.72 + fishCount * 0.18;
  const faunaEnvironmentSupport = (prev.flora * 0.5 + prev.water * 0.5) / 100;
  const survivalHealthFactor = clamp100(avgHappiness * 0.6 + avgEnergy * 0.2 + avgHydration * 0.2) / 100;
  const shelterSafety =
    terrain.houseCount * 4.5 +
    terrain.fenceCount * 2.0 +
    shelteredCount * 1.4;
  const faunaTarget = clamp100(
    peacefulTotal * 8.4 * faunaEnvironmentSupport * (0.65 + 0.35 * survivalHealthFactor) +
      restingCount * 2.2 +
      peacefulHumans * 2.8 +
      terrain.foodCount * (season === 'winter' ? 4.0 : 2.2) +
      terrain.builtCount * 1.1 +
      shelterSafety +
      evolutionHarmonyBonus -
      huntHumans * 6.5 -
      conflictHumans * 7.0 -
      terrain.fireCount * 4.5,
  );

  const torchSafety =
    terrain.torchCount * (season === 'winter' ? 10.5 : 8.0) +
    guardingCount * 4.2 +
    restingCount * 1.8 +
    buildHumans * 2.2 +
    terrain.houseCount * 5.0 +
    terrain.fenceCount * 2.5 +
    societyCohesion * 0.14;
  const nightPressure = isNight ? 20 : 4;
  const tensionTarget = clamp100(
    nightPressure +
      stormTension +
      seasonTensionMod +
      conflictHumans * 16 +
      huntHumans * 6 +
      deforestHumans * 5 +
      hungryOrThirstyCount * 4.5 +
      firePenalty -
      torchSafety,
  );

  const rate = 1 - Math.exp(-0.32 * dt);
  const flora = clamp100(prev.flora + (floraTarget - prev.flora) * rate);
  const water = clamp100(prev.water + (waterTarget - prev.water) * rate);
  const fauna = clamp100(prev.fauna + (faunaTarget - prev.fauna) * rate);
  const tension = clamp100(prev.tension + (tensionTarget - prev.tension) * rate);

  const floraScore = flora < 30 ? flora * 1.8 : 100 - Math.max(0, flora - 94) * 1.4;
  const waterScore = water < 30 ? water * 1.8 : 100 - Math.max(0, water - 95) * 1.1;
  const faunaScore = fauna < 25 ? fauna * 2.0 : Math.min(100, fauna * 1.05);
  const calmScore = 100 - tension;

  const rawBalance =
    floraScore * 0.25 +
    waterScore * 0.21 +
    faunaScore * 0.25 +
    calmScore * 0.15 +
    avgHappiness * 0.08 +
    societyCohesion * 0.06;

  const balance = clamp100(
    prev.balance + (rawBalance - prev.balance) * (1 - Math.exp(-0.48 * dt)),
  );

  let statusHint = 'Equilíbrio saudável — a ilha prospera em harmonia.';
  let statusTone: 'good' | 'warn' | 'danger' = 'good';

  if (mobs.length === 0) {
    statusHint = 'Todos os mobs morreram! Invoque novos animais e humanos para repovoar a ilha.';
    statusTone = 'danger';
  } else if (terrain.fireCount > 0) {
    statusHint = `${terrain.fireCount} foco(s) de incêndio! Ative uma Tempestade ou use Água para apagar.`;
    statusTone = 'danger';
  } else if (tension > 65) {
    statusHint =
      conflictHumans > 0
        ? 'Conflitos humanos elevaram a tensão! Mude personalidades ou ative Modo Pacífico.'
        : 'Tensão alta! Coloque tochas e reduza conflitos ou caça na ilha.';
    statusTone = 'danger';
  } else if (thirstyCount > 0 && avgHydration < 55) {
    statusHint =
      season === 'summer'
        ? `Calor de verão: ${thirstyCount} mob(s) buscando água! Adicione fontes.`
        : `${thirstyCount} mob(s) com sede! Adicione fontes de Água ou chame chuva.`;
    statusTone = 'warn';
  } else if (hungryCount > 0 && avgEnergy < 55) {
    statusHint =
      season === 'winter'
        ? `Frio de inverno: ${hungryCount} mob(s) precisam de Alimento e tochas!`
        : `${hungryCount} mob(s) com fome! Plante Alimento, Flores ou peça humanos para Plantar/Pescar.`;
    statusTone = 'warn';
  } else if (flora < 35) {
    statusHint = 'Vegetação baixa! Plante árvores, flores ou atribua Plantar aos humanos.';
    statusTone = 'danger';
  } else if (water < 35) {
    statusHint = 'Solo seco! Adicione blocos de água ou chame uma tempestade.';
    statusTone = 'warn';
  } else if (fauna < 35) {
    statusHint = 'Fauna reduzida! Invoque novos mobs ou incentive a reprodução.';
    statusTone = 'warn';
  } else if (stormActive) {
    statusHint =
      terrain.houseCount === 0 && terrain.fenceCount === 0
        ? season === 'winter'
          ? 'Nevasca! Atribua "Construir" aos humanos para erguer casas e cercas de abrigo.'
          : 'Tempestade! Humanos construtores podem erguer casas e cercas para abrigar a ilha.'
        : season === 'winter'
          ? `Nevasca ativa! ${shelteredCount} habitante(s) abrigado(s) nas estruturas.`
          : `Tempestade ativa! ${shelteredCount} habitante(s) protegido(s) nos abrigos.`;
    statusTone = 'warn';
  } else if (balance >= 78) {
    statusHint =
      season === 'spring'
        ? 'Primavera florida — construções, plantações, pescaria e fauna em harmonia!'
        : season === 'summer'
          ? 'Verão vibrante — peixes saltam no mar e humanos pescam na costa.'
          : season === 'autumn'
            ? 'Outono dourado — humanos plantam e mobs estocam alimento para o frio.'
            : 'Inverno sereno — abrigos, tochas e alimento protegem os habitantes.';
    statusTone = 'good';
  } else {
    statusHint = 'Equilibre alimento, água, construções e personalidades na ilha.';
    statusTone = 'warn';
  }

  return {
    flora,
    water,
    fauna,
    tension,
    balance,
    cycleDay: prev.cycleDay + dayProgressDelta,
    season,
    fireCount: terrain.fireCount,
    stormActive,
    evolvedCount,
    humanCount,
    femaleHumanCount,
    deathCount: prev.deathCount,
    fishCount,
    avgEnergy,
    avgHydration,
    avgHappiness,
    hungryOrThirstyCount,
    woodCount,
    stoneCount,
    houseCount: terrain.houseCount,
    fenceCount: terrain.fenceCount,
    shelteredCount,
    leaderCount,
    familyCount,
    societyCohesion,
    landCount: terrain.landCount,
    islandRadius: terrain.islandRadius,
    lastEvent: prev.lastEvent,
    statusHint,
    statusTone,
    collapsed: balance <= 3,
  };
}

export function getOreRewardForBlock(kind: string): keyof OreCounts | null {
  if (kind === 'diamondOre') return 'diamantes';
  if (kind === 'coalOre') return 'ferro';
  if (kind === 'stone' || kind === 'stoneBrick') return Math.random() < 0.3 ? 'ferro' : null;
  if (kind === 'grass') return Math.random() < 0.2 ? 'esmeraldas' : null;
  if (kind === 'dirt') return Math.random() < 0.22 ? 'redstone' : null;
  if (kind === 'sand') return Math.random() < 0.25 ? 'ouro' : null;
  return null;
}

export const ORE_DISPLAY_NAMES: Record<keyof OreCounts, string> = {
  diamantes: 'Diamantes',
  ouro: 'Ouro',
  ferro: 'Ferro',
  esmeraldas: 'Esmeraldas',
  redstone: 'Redstone',
};

export function getRandomMobTypeForCycle(): MobType {
  const pool: MobType[] = ['sheep', 'pig', 'cow', 'chicken', 'bee', 'frog', 'human'];
  return pool[Math.floor(Math.random() * pool.length)];
}
