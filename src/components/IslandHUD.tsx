import {
  AlertTriangle,
  Apple,
  Award,
  Axe,
  BarChart3,
  Camera,
  ChevronDown,
  ChevronUp,
  CloudLightning,
  CloudRain,
  Compass,
  Crosshair,
  Crown,
  Droplets,
  Eye,
  Fish,
  Flame,
  Flower2,
  Hammer,
  Heart,
  Home,
  Layers,
  Leaf,
  Maximize2,
  Moon,
  MousePointer,
  Pickaxe,
  Plus,
  RotateCcw,
  RotateCw,
  Shield,
  Snowflake,
  Sparkles,
  Sprout,
  Sun,
  Sunset,
  Swords,
  Trees,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import {
  EcoMetrics,
  HUMAN_PERSONALITY_LABELS,
  HumanGender,
  HumanPersonality,
  MapTool,
  MobRoutine,
  ROUTINE_LABELS,
  Season,
  SEASON_LABELS,
  SOCIAL_ROLE_LABELS,
} from '../voxel/ecoSimulation';
import {
  CameraPreset,
  SelectedMobInfo,
  TimePreset,
} from '../voxel/MinecraftIslandEngine';
import { MOB_LABELS, MobType } from '../voxel/mobs';

interface IslandHUDProps {
  mobCount: number;
  ecoMetrics: EcoMetrics;
  selectedMob: SelectedMobInfo | null;
  activeTool: MapTool;
  activeCamera: CameraPreset;
  activeTime: TimePreset;
  activeSeason: Season;
  autoCycle: boolean;
  autoSeason: boolean;
  autoRotate: boolean;
  soundEnabled: boolean;
  stormActive: boolean;
  onSelectTool: (tool: MapTool) => void;
  onSelectCamera: (preset: CameraPreset) => void;
  onSelectTime: (preset: TimePreset) => void;
  onSelectSeason: (season: Season) => void;
  onToggleAutoCycle: () => void;
  onToggleAutoSeason: () => void;
  onSpawnMob: (
    type: MobType,
    personality?: HumanPersonality,
    gender?: HumanGender,
  ) => void;
  onSetMobRoutine: (routine: MobRoutine, applyToSpecies: boolean) => void;
  onSetHumanPersonality: (
    personality: HumanPersonality,
    applyToAll: boolean,
  ) => void;
  onSetGlobalRoutine: (
    mode: 'all_graze' | 'all_rest' | 'all_roam' | 'safe_mode',
  ) => void;
  onToggleAutoRotate: () => void;
  onToggleSound: () => void;
  onToggleFollowMob: () => void;
  onDeselectMob: () => void;
  onJumpMob: () => void;
  onFeedSelectedMob: () => void;
  onEncourageBreeding: () => void;
  onEvolveSelectedMob: () => void;
  onEvolveAllMobs: () => void;
  onPromoteLeader: () => void;
  onGatherFamilies: () => void;
  onToggleStorm: () => void;
  onTriggerLightning: () => void;
  onExtinguishFires: () => void;
  onTriggerBloom: () => void;
  onExpandIsland: () => void;
  onResetWorld: () => void;
  onSwitchToDashboard: () => void;
  dockCollapsed: boolean;
  onToggleDock: () => void;
}

type DockTab = 'build' | 'events' | 'mobs' | 'camera';

interface ToolOption {
  id: MapTool;
  label: string;
  hint: string;
  Icon: typeof MousePointer;
}

const TOOL_GROUPS: Array<{ title: string; items: ToolOption[] }> = [
  {
    title: 'Seleção & Escavação',
    items: [
      {
        id: 'inspect',
        label: 'Inspecionar',
        hint: 'Clique em mobs, humanos ou peixes para acompanhar',
        Icon: MousePointer,
      },
      {
        id: 'mine',
        label: 'Escavar',
        hint: 'Clique no terreno para minerar blocos e gerar recursos',
        Icon: Pickaxe,
      },
    ],
  },
  {
    title: 'Natureza & Vida',
    items: [
      {
        id: 'grass',
        label: 'Grama',
        hint: 'Adiciona blocos de grama verdejante',
        Icon: Sprout,
      },
      {
        id: 'oak_tree',
        label: 'Carvalho',
        hint: 'Planta um carvalho para madeira e sombra',
        Icon: Trees,
      },
      {
        id: 'cherry_tree',
        label: 'Cerejeira',
        hint: 'Planta uma cerejeira florida',
        Icon: Sparkles,
      },
      {
        id: 'flower',
        label: 'Flores',
        hint: 'Planta flores que alimentam abelhas e animais',
        Icon: Flower2,
      },
      {
        id: 'food',
        label: 'Alimento',
        hint: 'Cria plantações de frutas e grãos',
        Icon: Apple,
      },
    ],
  },
  {
    title: 'Terreno & Luz',
    items: [
      {
        id: 'expand',
        label: 'Expandir Terra',
        hint: 'Clique na costa ou no mar próximo para criar mais terra',
        Icon: Maximize2,
      },
      {
        id: 'water',
        label: 'Água',
        hint: 'Cria fontes de água e apaga fogo próximo',
        Icon: Droplets,
      },
      {
        id: 'stone',
        label: 'Pedra',
        hint: 'Eleva terreno rochoso para construção',
        Icon: Layers,
      },
      {
        id: 'sand',
        label: 'Areia',
        hint: 'Coloca blocos de areia na costa ou solo',
        Icon: Sun,
      },
      {
        id: 'torch',
        label: 'Tocha',
        hint: 'Ilumina a noite e aquece habitantes no inverno',
        Icon: Flame,
      },
    ],
  },
];

const EXTRA_TOOL_HINTS: Partial<Record<MapTool, { label: string; hint: string }>> = {
  fire: {
    label: 'Pincel de Fogo',
    hint: 'Clique no terreno para iniciar foco de incêndio',
  },
  lightning: {
    label: 'Lançar Raio',
    hint: 'Clique em qualquer ponto da ilha para atingir com raio',
  },
};

const ROUTINE_OPTIONS: MobRoutine[] = ['graze', 'roam', 'rest', 'guard'];

const CAMERA_OPTIONS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'overview', label: 'Ilha' },
  { id: 'tower', label: 'Torre' },
  { id: 'waterfall', label: 'Cachoeira' },
  { id: 'pond', label: 'Lagoa' },
  { id: 'dock', label: 'Doca' },
];

const TIME_OPTIONS: Array<{
  id: TimePreset;
  label: string;
  Icon: typeof Sun;
}> = [
  { id: 'day', label: 'Dia', Icon: Sun },
  { id: 'sunset', label: 'Pôr do Sol', Icon: Sunset },
  { id: 'night', label: 'Noite', Icon: Moon },
];

const SEASON_OPTIONS: Array<{
  id: Season;
  label: string;
  Icon: typeof Sun;
  accentClass: string;
}> = [
  { id: 'spring', label: 'Primavera', Icon: Flower2, accentClass: 'text-pink-300' },
  { id: 'summer', label: 'Verão', Icon: Sun, accentClass: 'text-amber-300' },
  { id: 'autumn', label: 'Outono', Icon: Leaf, accentClass: 'text-orange-300' },
  { id: 'winter', label: 'Inverno', Icon: Snowflake, accentClass: 'text-sky-300' },
];

const MOB_SPAWN_OPTIONS: MobType[] = [
  'sheep',
  'pig',
  'cow',
  'chicken',
  'bee',
  'frog',
];

const PERSONALITY_META: Record<
  HumanPersonality,
  { Icon: typeof Compass; activeClass: string; idleClass: string }
> = {
  build: {
    Icon: Hammer,
    activeClass: 'bg-blue-400 text-slate-950',
    idleClass: 'bg-slate-900 text-blue-300 hover:bg-slate-800',
  },
  plant: {
    Icon: Sprout,
    activeClass: 'bg-lime-400 text-slate-950',
    idleClass: 'bg-slate-900 text-lime-300 hover:bg-slate-800',
  },
  fish: {
    Icon: Fish,
    activeClass: 'bg-sky-400 text-slate-950',
    idleClass: 'bg-slate-900 text-sky-300 hover:bg-slate-800',
  },
  discover: {
    Icon: Compass,
    activeClass: 'bg-cyan-400 text-slate-950',
    idleClass: 'bg-slate-900 text-cyan-300 hover:bg-slate-800',
  },
  deforest: {
    Icon: Axe,
    activeClass: 'bg-amber-500 text-slate-950',
    idleClass: 'bg-slate-900 text-amber-300 hover:bg-slate-800',
  },
  hunt: {
    Icon: Crosshair,
    activeClass: 'bg-emerald-400 text-slate-950',
    idleClass: 'bg-slate-900 text-emerald-300 hover:bg-slate-800',
  },
  conflict: {
    Icon: Swords,
    activeClass: 'bg-rose-500 text-white',
    idleClass: 'bg-slate-900 text-rose-300 hover:bg-slate-800',
  },
};

const PERSONALITY_MENU_ORDER: HumanPersonality[] = [
  'build',
  'plant',
  'fish',
  'discover',
  'deforest',
  'hunt',
  'conflict',
];

export function IslandHUD({
  mobCount,
  ecoMetrics,
  selectedMob,
  activeTool,
  activeCamera,
  activeTime,
  activeSeason,
  autoCycle,
  autoSeason,
  autoRotate,
  soundEnabled,
  stormActive,
  onSelectTool,
  onSelectCamera,
  onSelectTime,
  onSelectSeason,
  onToggleAutoCycle,
  onToggleAutoSeason,
  onSpawnMob,
  onSetMobRoutine,
  onSetHumanPersonality,
  onSetGlobalRoutine,
  onToggleAutoRotate,
  onToggleSound,
  onToggleFollowMob,
  onDeselectMob,
  onJumpMob,
  onFeedSelectedMob,
  onEncourageBreeding,
  onEvolveSelectedMob,
  onEvolveAllMobs,
  onPromoteLeader,
  onGatherFamilies,
  onToggleStorm,
  onTriggerLightning,
  onExtinguishFires,
  onTriggerBloom,
  onExpandIsland,
  onResetWorld,
  onSwitchToDashboard,
  dockCollapsed,
  onToggleDock,
}: IslandHUDProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('build');
  const [applyToSpecies, setApplyToSpecies] = useState(false);
  const [spawnPersonality, setSpawnPersonality] =
    useState<HumanPersonality>('build');

  const balancePct = Math.round(ecoMetrics.balance);
  const floraPct = Math.round(ecoMetrics.flora);
  const waterPct = Math.round(ecoMetrics.water);
  const faunaPct = Math.round(ecoMetrics.fauna);
  const tensionPct = Math.round(ecoMetrics.tension);
  const dayNum = Math.max(1, Math.floor(ecoMetrics.cycleDay));

  const balanceColor =
    ecoMetrics.statusTone === 'good'
      ? 'text-emerald-400'
      : ecoMetrics.statusTone === 'warn'
        ? 'text-amber-400'
        : 'text-rose-400';

  const balanceBarColor =
    ecoMetrics.statusTone === 'good'
      ? 'bg-emerald-500'
      : ecoMetrics.statusTone === 'warn'
        ? 'bg-amber-400'
        : 'bg-rose-500';

  const selectedXpPct = selectedMob
    ? selectedMob.level >= 3
      ? 100
      : Math.min(100, Math.round((selectedMob.xp / selectedMob.maxXp) * 100))
    : 0;

  const activeSeasonMeta =
    SEASON_OPTIONS.find((s) => s.id === activeSeason) ?? SEASON_OPTIONS[0];
  const SeasonIcon = activeSeasonMeta.Icon;

  const activeToolInfo = (() => {
    for (const grp of TOOL_GROUPS) {
      const found = grp.items.find((it) => it.id === activeTool);
      if (found) return { label: found.label, hint: found.hint };
    }
    return (
      EXTRA_TOOL_HINTS[activeTool] ?? {
        label: 'Inspecionar',
        hint: 'Clique em mobs, humanos ou peixes para acompanhar',
      }
    );
  })();

  const totalShelters = ecoMetrics.houseCount + ecoMetrics.fenceCount;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3.5 sm:p-5">
      {/* Top Bar: Eco Balance Overview (Left) + Navigation Actions (Right) */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <header className="pointer-events-auto flex max-w-xl flex-col gap-2 rounded-xl border border-white/12 bg-slate-950/90 px-4 py-3 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <div className="flex items-baseline gap-2.5">
              <h1 className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap sm:text-lg">
                Equilíbrio do Mundo
              </h1>
              <span className={`font-mono-tabular text-sm font-bold ${balanceColor}`}>
                {balancePct}%
              </span>
            </div>
            <div className="font-mono-tabular flex flex-wrap items-center text-xs text-slate-300 whitespace-nowrap">
              <span className={`flex items-center gap-1 font-semibold ${activeSeasonMeta.accentClass}`}>
                <SeasonIcon className="h-3.5 w-3.5 shrink-0" />
                {SEASON_LABELS[activeSeason]}
              </span>
              <span aria-hidden="true" className="mx-1.5 text-slate-600">
                ·
              </span>
              <span>Dia {dayNum}</span>
              <span aria-hidden="true" className="mx-1.5 text-slate-600">
                ·
              </span>
              <span>
                {mobCount} mobs
                {ecoMetrics.humanCount > 0 ? ` (${ecoMetrics.humanCount} hum.)` : ''}
              </span>
              <span aria-hidden="true" className="mx-1.5 text-slate-600">
                ·
              </span>
              <span className="text-sky-300">{ecoMetrics.fishCount} peixes</span>
              <span aria-hidden="true" className="mx-1.5 text-slate-600">
                ·
              </span>
              <span className="text-amber-300">
                {ecoMetrics.familyCount} famílias · {ecoMetrics.leaderCount} líderes · Coesão{' '}
                {Math.round(ecoMetrics.societyCohesion)}%
              </span>
              {totalShelters > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-slate-600">
                    ·
                  </span>
                  <span className="text-amber-200">
                    {ecoMetrics.houseCount} casa{ecoMetrics.houseCount !== 1 ? 's' : ''} /{' '}
                    {ecoMetrics.fenceCount} cerca{ecoMetrics.fenceCount !== 1 ? 's' : ''}
                  </span>
                </>
              )}
              {ecoMetrics.deathCount > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-slate-600">
                    ·
                  </span>
                  <span className="text-rose-300">
                    {ecoMetrics.deathCount} óbito{ecoMetrics.deathCount > 1 ? 's' : ''}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Main Equilibrium Meter */}
          <div className="h-1.5 w-full overflow-hidden bg-slate-800">
            <div
              className={`h-full transition-all duration-300 ${balanceBarColor}`}
              style={{ width: `${balancePct}%` }}
            />
          </div>

          {/* 4 Pillar Readouts */}
          <div className="font-mono-tabular grid grid-cols-4 gap-2 text-[11px] text-slate-300">
            <div className="flex items-center gap-1 whitespace-nowrap">
              <Sprout className="h-3 w-3 shrink-0 text-emerald-400" />
              <span>Flora {floraPct}%</span>
            </div>
            <div className="flex items-center gap-1 whitespace-nowrap">
              <Droplets className="h-3 w-3 shrink-0 text-sky-400" />
              <span>Água {waterPct}%</span>
            </div>
            <div className="flex items-center gap-1 whitespace-nowrap">
              <Heart className="h-3 w-3 shrink-0 text-amber-300" />
              <span>Fauna {faunaPct}%</span>
            </div>
            <div className="flex items-center gap-1 whitespace-nowrap">
              <AlertTriangle
                className={`h-3 w-3 shrink-0 ${
                  tensionPct > 60 ? 'text-rose-400' : 'text-slate-400'
                }`}
              />
              <span>Tensão {tensionPct}%</span>
            </div>
          </div>

          {/* Live Eco Guidance + Active Event */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs leading-snug text-slate-300">
            <span>{ecoMetrics.statusHint}</span>
            <span className="font-mono-tabular font-semibold text-amber-300 whitespace-nowrap">
              {ecoMetrics.lastEvent
                ? ecoMetrics.lastEvent
                : stormActive
                  ? activeSeason === 'winter'
                    ? 'Nevasca'
                    : 'Tempestade'
                  : ecoMetrics.fireCount > 0
                    ? `${ecoMetrics.fireCount} fogo(s)`
                    : ecoMetrics.hungryOrThirstyCount > 0
                      ? `${ecoMetrics.hungryOrThirstyCount} alerta(s)`
                      : `Bem-estar ${Math.round(ecoMetrics.avgHappiness)}%`}
            </span>
          </div>
        </header>

        {/* Top-Right Compact Action Buttons */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onResetWorld}
            title="Reiniciar ilha e ecossistema"
            className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-slate-950/90 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-900 hover:text-white whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reiniciar</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToDashboard}
            className="mc-button flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-white whitespace-nowrap"
            style={{ backgroundColor: '#55AA33' }}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Estatísticas</span>
          </button>
        </div>
      </div>

      {/* Collapsed Ecosystem Game-Over Modal */}
      {ecoMetrics.collapsed && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-4">
          <div className="mc-panel flex max-w-md flex-col items-center gap-4 p-6 text-center">
            <AlertTriangle className="h-9 w-9 text-rose-400" />
            <h2 className="font-pixel text-lg font-bold text-white">
              ECOSSISTEMA COLAPSADO
            </h2>
            <p className="text-sm text-slate-300">
              A ilha perdeu seu equilíbrio natural. Reconstrua o terreno,
              apague incêndios e evolua os mobs para manter a vida em harmonia.
            </p>
            <button
              type="button"
              onClick={onResetWorld}
              className="mc-button px-5 py-2.5 text-xs font-bold text-white"
              style={{ backgroundColor: '#55AA33' }}
            >
              Reconstruir Ilha
            </button>
          </div>
        </div>
      )}

      {/* Bottom Collapsible Unified Action Menu */}
      <div className="pointer-events-none flex flex-col items-center">
        <div
          className="pointer-events-auto flex w-full max-w-[min(1080px,96vw)] flex-col items-center transition-transform duration-300 ease-out"
          style={{
            transform: dockCollapsed
              ? 'translateY(calc(100% - 34px))'
              : 'translateY(0)',
          }}
        >
          {/* Collapse / Expand Handle */}
          <button
            type="button"
            onClick={onToggleDock}
            aria-expanded={!dockCollapsed}
            className="flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/12 bg-slate-950/92 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-900 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400 whitespace-nowrap"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Mostrar Menu de Ações (H)</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Ocultar Menu (H)</span>
              </>
            )}
          </button>

          {/* Main Dock Container (No backdrop-filter over WebGL) */}
          <div className="w-full rounded-2xl border border-white/12 bg-slate-950/94 p-3 shadow-2xl">
            {/* Contextual Selected Mob Inspector Strip */}
            {selectedMob && (
              <div className="mb-2.5 flex flex-col gap-2 border-b border-white/10 pb-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-emerald-400">
                      {selectedMob.label}
                    </span>
                    <span
                      className={`font-mono-tabular font-bold ${
                        selectedMob.level === 3
                          ? 'text-amber-300'
                          : selectedMob.level === 2
                            ? 'text-emerald-300'
                            : 'text-slate-300'
                      }`}
                    >
                      Nv. {selectedMob.level}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <div className="h-1.5 w-14 overflow-hidden bg-slate-800">
                        <div
                          className={`h-full transition-all duration-200 ${
                            selectedMob.level === 3
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                          }`}
                          style={{ width: `${selectedXpPct}%` }}
                        />
                      </div>
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        {selectedMob.level >= 3
                          ? 'MAX'
                          : `${selectedMob.xp}/${selectedMob.maxXp}`}
                      </span>
                    </div>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span
                      className={
                        selectedMob.socialRole === 'leader'
                          ? 'font-semibold text-amber-300'
                          : 'font-medium text-sky-200'
                      }
                    >
                      {SOCIAL_ROLE_LABELS[selectedMob.socialRole]} · {selectedMob.familyName} (
                      {selectedMob.familySize})
                    </span>
                    {selectedMob.partnerLabel && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-pink-200">
                          Par: {selectedMob.partnerLabel}
                        </span>
                      </>
                    )}
                    {selectedMob.childrenCount > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-emerald-200">
                          {selectedMob.childrenCount} filho
                          {selectedMob.childrenCount > 1 ? 's' : ''}
                        </span>
                      </>
                    )}
                    {selectedMob.parentLabels.length > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-300">
                          Pais: {selectedMob.parentLabels.join(' & ')}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-slate-200">{selectedMob.mood}</span>
                    {selectedMob.isSheltered && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="flex items-center gap-1 font-medium text-amber-300">
                          <Home className="h-3 w-3" />
                          {selectedMob.shelterKind === 'house'
                            ? 'Abrigado na Casa'
                            : 'Protegido na Cerca'}
                        </span>
                      </>
                    )}
                    {selectedMob.isBaby && (
                      <span className="font-semibold text-pink-300">
                        · {selectedMob.type === 'human' ? 'Criança' : 'Filhote'}
                      </span>
                    )}
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <div className="font-mono-tabular flex flex-wrap items-center gap-2.5 text-[11px]">
                      <span
                        className={
                          selectedMob.hp < 40
                            ? 'font-semibold text-rose-400'
                            : 'text-rose-300'
                        }
                      >
                        Vida {selectedMob.hp}%
                      </span>
                      <span
                        className={
                          selectedMob.energy < 35
                            ? 'font-semibold text-amber-400'
                            : 'text-amber-300'
                        }
                      >
                        Energia {selectedMob.energy}%
                      </span>
                      <span
                        className={
                          selectedMob.hydration < 35
                            ? 'font-semibold text-sky-400'
                            : 'text-sky-300'
                        }
                      >
                        Água {selectedMob.hydration}%
                      </span>
                      <span
                        className={
                          selectedMob.happiness < 45
                            ? 'font-semibold text-rose-400'
                            : 'text-emerald-300'
                        }
                      >
                        Feliz {selectedMob.happiness}%
                      </span>
                      {selectedMob.type === 'human' && (
                        <span className="text-amber-200">
                          Mad. {selectedMob.wood} · Ped. {selectedMob.stone}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onDeselectMob}
                    aria-label="Fechar painel do mob"
                    className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Routine & Direct Actions Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ROUTINE_OPTIONS.map((rt) => (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => onSetMobRoutine(rt, applyToSpecies)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          selectedMob.routine === rt
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-900 text-slate-200 hover:bg-slate-800'
                        }`}
                      >
                        {ROUTINE_LABELS[rt]}
                      </button>
                    ))}
                    <label className="ml-1 flex cursor-pointer items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={applyToSpecies}
                        onChange={(e) => setApplyToSpecies(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Aplicar à espécie</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onFeedSelectedMob}
                      className="flex items-center gap-1 rounded-lg bg-orange-400 px-2.5 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-orange-300 whitespace-nowrap"
                    >
                      <Apple className="h-3 w-3" />
                      <span>Alimentar</span>
                    </button>
                    <button
                      type="button"
                      onClick={onEncourageBreeding}
                      disabled={selectedMob.isBaby}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        selectedMob.isBaby
                          ? 'bg-pink-500/20 text-pink-300 opacity-65'
                          : 'bg-pink-400 text-slate-950 hover:bg-pink-300'
                      }`}
                    >
                      <Heart className="h-3 w-3" />
                      <span>Reproduzir</span>
                    </button>
                    <button
                      type="button"
                      onClick={onEvolveSelectedMob}
                      disabled={selectedMob.level >= 3}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        selectedMob.level >= 3
                          ? 'bg-amber-500/20 text-amber-300 opacity-75'
                          : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                      }`}
                    >
                      <Crown className="h-3 w-3" />
                      <span>
                        {selectedMob.level >= 3 ? 'Nível Máx.' : 'Evoluir'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onPromoteLeader}
                      disabled={selectedMob.isBaby || selectedMob.socialRole === 'leader'}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        selectedMob.socialRole === 'leader'
                          ? 'bg-yellow-500/20 text-yellow-200 opacity-85'
                          : selectedMob.isBaby
                            ? 'bg-slate-800 text-slate-500 opacity-65'
                            : 'bg-yellow-400 text-slate-950 hover:bg-yellow-300'
                      }`}
                    >
                      <Award className="h-3 w-3" />
                      <span>
                        {selectedMob.socialRole === 'leader'
                          ? 'Líder Atual'
                          : 'Promover a Líder'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onJumpMob}
                      className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Sparkles className="h-3 w-3 text-amber-400" />
                      <span>Pular</span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleFollowMob}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        selectedMob.following
                          ? 'bg-sky-400 text-slate-950'
                          : 'border border-white/10 bg-slate-900 text-slate-100 hover:bg-slate-800'
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      <span>{selectedMob.following ? 'Seguindo' : 'Seguir'}</span>
                    </button>
                  </div>
                </div>

                {/* Human Personality Assignment */}
                {selectedMob.type === 'human' && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
                    <span className="mr-1 text-[11px] font-medium text-slate-400">
                      Função do humano:
                    </span>
                    {PERSONALITY_MENU_ORDER.map((pers) => {
                      const meta = PERSONALITY_META[pers];
                      const PIcon = meta.Icon;
                      const active = selectedMob.personality === pers;
                      return (
                        <button
                          key={pers}
                          type="button"
                          onClick={() =>
                            onSetHumanPersonality(pers, applyToSpecies)
                          }
                          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            active ? meta.activeClass : meta.idleClass
                          }`}
                        >
                          <PIcon className="h-3 w-3" />
                          <span>{HUMAN_PERSONALITY_LABELS[pers]}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Active Mode Guidance + Island Resource Telemetry */}
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-1 pb-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <span className="font-semibold text-white">
                  {activeToolInfo.label}:
                </span>
                <span className="text-slate-400">{activeToolInfo.hint}</span>
                {activeTool !== 'inspect' && (
                  <button
                    type="button"
                    onClick={() => onSelectTool('inspect')}
                    className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-emerald-300 transition-colors hover:bg-slate-700 hover:text-white whitespace-nowrap"
                  >
                    Voltar a Inspecionar (Esc)
                  </button>
                )}
              </div>

              <div className="font-mono-tabular flex items-center gap-2 text-[11px] text-slate-300 whitespace-nowrap">
                <span className="text-emerald-300" title="Área total da ilha">
                  Área {ecoMetrics.landCount} bl.
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span title="Madeira coletada pelos humanos">
                  Madeira {ecoMetrics.woodCount}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span title="Pedra coletada pelos humanos">
                  Pedra {ecoMetrics.stoneCount}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-amber-200" title="Estruturas que abrigam contra chuva e nevasca">
                  Abrigos {totalShelters} ({ecoMetrics.shelteredCount} protegido{ecoMetrics.shelteredCount !== 1 ? 's' : ''})
                </span>
              </div>
            </div>

            {/* Dock Category Tabs & Utility Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-900 p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('build')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'build'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Hammer className="h-3.5 w-3.5" />
                  <span>Terreno & Natureza</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('events')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'events'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Clima & Eventos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('mobs')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'mobs'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Habitantes</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('camera')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'camera'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Câmera & Tempo</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleAutoRotate}
                  aria-pressed={autoRotate}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    autoRotate
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Girar</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-pressed={soundEnabled}
                  aria-label={soundEnabled ? 'Desativar som' : 'Ativar som'}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    soundEnabled
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span>Som</span>
                </button>
              </div>
            </div>

            {/* Organized Grouped Action Area */}
            <div className="mt-2.5 pt-1">
              {activeTab === 'build' && (
                <div className="flex flex-wrap items-end gap-x-5 gap-y-2.5">
                  {TOOL_GROUPS.map((group) => (
                    <div
                      key={group.title}
                      className="flex flex-col gap-1.5 border-white/10 pr-4 sm:border-r"
                    >
                      <span className="text-[11px] font-medium text-slate-400">
                        {group.title}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {group.items.map(({ id, label, hint, Icon }) => (
                          <button
                            key={id}
                            type="button"
                            title={hint}
                            onClick={() => onSelectTool(id)}
                            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              activeTool === id
                                ? 'bg-slate-100 text-slate-950'
                                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400">
                      Expansão da Ilha
                    </span>
                    <button
                      type="button"
                      onClick={onExpandIsland}
                      disabled={ecoMetrics.islandRadius >= 21}
                      title="Expande todo o contorno da ilha em um anel de terra"
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        ecoMetrics.islandRadius >= 21
                          ? 'border-white/10 bg-slate-900/60 text-slate-500'
                          : 'border-emerald-400/35 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500 hover:text-slate-950'
                      }`}
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>
                        {ecoMetrics.islandRadius >= 21
                          ? 'Ilha no Máx.'
                          : 'Expandir Ilha (+Anel)'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'events' && (
                <div className="flex flex-wrap items-end gap-x-5 gap-y-2.5">
                  <div className="flex flex-col gap-1.5 border-white/10 pr-4 sm:border-r">
                    <span className="text-[11px] font-medium text-slate-400">
                      Intervenções no Mapa
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectTool(activeTool === 'fire' ? 'inspect' : 'fire')
                        }
                        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          activeTool === 'fire'
                            ? 'bg-orange-500 text-slate-950'
                            : 'bg-slate-900 text-orange-300 hover:bg-slate-800'
                        }`}
                      >
                        <Flame className="h-3.5 w-3.5" />
                        <span>Pincel de Fogo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSelectTool(
                            activeTool === 'lightning' ? 'inspect' : 'lightning',
                          )
                        }
                        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          activeTool === 'lightning'
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-slate-900 text-cyan-300 hover:bg-slate-800'
                        }`}
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>Lançar Raio</span>
                      </button>
                      <button
                        type="button"
                        onClick={onTriggerLightning}
                        className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-slate-800 whitespace-nowrap"
                      >
                        <CloudLightning className="h-3.5 w-3.5" />
                        <span>Raio Aleatório</span>
                      </button>
                      <button
                        type="button"
                        onClick={onTriggerBloom}
                        className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-pink-300 hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Flower2 className="h-3.5 w-3.5" />
                        <span>Florada Geral</span>
                      </button>
                      {ecoMetrics.fireCount > 0 && (
                        <button
                          type="button"
                          onClick={onExtinguishFires}
                          className="flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/30 whitespace-nowrap"
                        >
                          <Droplets className="h-3.5 w-3.5" />
                          <span>Apagar Fogos ({ecoMetrics.fireCount})</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 border-white/10 pr-4 sm:border-r">
                    <span className="text-[11px] font-medium text-slate-400">
                      Clima
                    </span>
                    <button
                      type="button"
                      onClick={onToggleStorm}
                      aria-pressed={stormActive}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        stormActive
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-slate-900 text-sky-200 hover:bg-slate-800'
                      }`}
                    >
                      {activeSeason === 'winter' ? (
                        <Snowflake className="h-3.5 w-3.5" />
                      ) : (
                        <CloudRain className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {stormActive
                          ? activeSeason === 'winter'
                            ? 'Parar Nevasca'
                            : 'Parar Tempestade'
                          : activeSeason === 'winter'
                            ? 'Nevasca'
                            : 'Tempestade'}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400">
                      Estação do Ano
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onToggleAutoSeason}
                        aria-pressed={autoSeason}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          autoSeason
                            ? 'bg-emerald-500/25 text-emerald-300'
                            : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Estação Auto
                      </button>
                      {SEASON_OPTIONS.map(({ id, label, Icon, accentClass }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSelectSeason(id)}
                          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            activeSeason === id
                              ? 'bg-slate-100 text-slate-950'
                              : `bg-slate-900 ${accentClass} hover:bg-slate-800`
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'mobs' && (
                <div className="flex flex-col gap-2.5">
                  {/* Row 1: Humans + Initial Role */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-medium text-slate-400 whitespace-nowrap">
                        Criar Pessoas:
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onSpawnMob('human', spawnPersonality, 'male')
                        }
                        className="flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-400 hover:text-slate-950 whitespace-nowrap"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Humano</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSpawnMob('human', spawnPersonality, 'female')
                        }
                        className="flex items-center gap-1 rounded-lg border border-pink-400/35 bg-pink-500/15 px-2.5 py-1.5 text-xs font-medium text-pink-200 transition-colors hover:bg-pink-400 hover:text-slate-950 whitespace-nowrap"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Humana</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="mr-1 text-[11px] font-medium text-slate-400 whitespace-nowrap">
                        Papel inicial:
                      </span>
                      {PERSONALITY_MENU_ORDER.map((pers) => {
                        const meta = PERSONALITY_META[pers];
                        const PIcon = meta.Icon;
                        const active = spawnPersonality === pers;
                        return (
                          <button
                            key={pers}
                            type="button"
                            onClick={() => setSpawnPersonality(pers)}
                            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              active ? meta.activeClass : meta.idleClass
                            }`}
                          >
                            <PIcon className="h-3 w-3" />
                            <span>{HUMAN_PERSONALITY_LABELS[pers]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 2: Animals + Global Commands */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-medium text-slate-400 whitespace-nowrap">
                        Fauna:
                      </span>
                      {MOB_SPAWN_OPTIONS.map((mobType) => (
                        <button
                          key={mobType}
                          type="button"
                          onClick={() => onSpawnMob(mobType)}
                          className="flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-emerald-500 hover:text-slate-950 whitespace-nowrap"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{MOB_LABELS[mobType]}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onGatherFamilies}
                        className="flex items-center gap-1.5 rounded-lg border border-yellow-400/35 bg-yellow-500/15 px-2.5 py-1.5 text-xs font-semibold text-yellow-200 hover:bg-yellow-500/25 whitespace-nowrap"
                      >
                        <Users className="h-3.5 w-3.5" />
                        <span>Reunir Famílias</span>
                      </button>
                      <button
                        type="button"
                        onClick={onEvolveAllMobs}
                        className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 whitespace-nowrap"
                      >
                        <Crown className="h-3.5 w-3.5" />
                        <span>Evoluir Todos</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetGlobalRoutine('safe_mode')}
                        className="flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        <span>Modo Pacífico</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetGlobalRoutine('all_rest')}
                        className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                      >
                        Todos Descansar
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetGlobalRoutine('all_graze')}
                        className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                      >
                        Todos Pastar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'camera' && (
                <div className="flex flex-wrap items-end gap-x-5 gap-y-2.5">
                  <div className="flex flex-col gap-1.5 border-white/10 pr-4 sm:border-r">
                    <span className="text-[11px] font-medium text-slate-400">
                      Pontos de Vista
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CAMERA_OPTIONS.map((cam) => (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => onSelectCamera(cam.id)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            activeCamera === cam.id
                              ? 'bg-slate-100 text-slate-950'
                              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          {cam.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400">
                      Ciclo Solar
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onToggleAutoCycle}
                        aria-pressed={autoCycle}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          autoCycle
                            ? 'bg-emerald-500/25 text-emerald-300'
                            : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Ciclo Auto
                      </button>
                      {TIME_OPTIONS.map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSelectTime(id)}
                          className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            activeTime === id
                              ? 'bg-slate-100 text-slate-950'
                              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
