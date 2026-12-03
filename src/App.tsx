import { useCallback, useEffect, useRef, useState } from 'react';
import { IslandHUD } from './components/IslandHUD';
import { MinecraftDashboard } from './components/MinecraftDashboard';
import { voxelAudio } from './voxel/audio';
import {
  createInitialEcoState,
  EcoMetrics,
  HumanGender,
  HumanPersonality,
  MapTool,
  MobRoutine,
  OreCounts,
  Season,
} from './voxel/ecoSimulation';
import {
  CameraPreset,
  MinecraftIslandEngine,
  SelectedMobInfo,
  TimePreset,
} from './voxel/MinecraftIslandEngine';
import { MobType } from './voxel/mobs';

type AppView = 'island' | 'dashboard';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MinecraftIslandEngine | null>(null);

  const [activeView, setActiveView] = useState<AppView>('island');
  const [worldKey, setWorldKey] = useState(0);
  const [mobCount, setMobCount] = useState(12);
  const [ecoMetrics, setEcoMetrics] = useState<EcoMetrics>(
    () => createInitialEcoState().metrics,
  );
  const [ores, setOres] = useState<OreCounts>(
    () => createInitialEcoState().ores,
  );
  const [selectedMob, setSelectedMob] = useState<SelectedMobInfo | null>(null);
  const [activeTool, setActiveTool] = useState<MapTool>('inspect');
  const [activeCamera, setActiveCamera] = useState<CameraPreset>('overview');
  const [activeTime, setActiveTime] = useState<TimePreset>('day');
  const [activeSeason, setActiveSeason] = useState<Season>('spring');
  const [autoCycle, setAutoCycle] = useState(true);
  const [autoSeason, setAutoSeason] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [stormActive, setStormActive] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    if (activeView !== 'island') return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new MinecraftIslandEngine(mount, {
      onSelectMob: (info) => setSelectedMob(info),
      onMobCountChange: (count) => setMobCount(count),
      onEcoUpdate: (metrics) => setEcoMetrics(metrics),
      onOreEarned: (ore, amount) =>
        setOres((prev) => ({
          ...prev,
          [ore]: Math.min(120, prev[ore] + amount),
        })),
      onTimePresetAutoChange: (preset) => setActiveTime(preset),
      onSeasonAutoChange: (season) => setActiveSeason(season),
      onStormAutoChange: (active) => setStormActive(active),
      onContextLost: (lost) => setContextLost(lost),
    });
    engine.setTimePreset(activeTime);
    engine.setAutoCycle(autoCycle);
    engine.setSeason(activeSeason, false);
    engine.setAutoSeason(autoSeason);
    engine.setAutoRotate(autoRotate);
    engine.setActiveTool(activeTool);
    engine.setStormActive(stormActive);
    engineRef.current = engine;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        setActiveTool((prevTool) => {
          if (prevTool !== 'inspect') {
            engineRef.current?.setActiveTool('inspect');
            return 'inspect';
          }
          engineRef.current?.deselectMob();
          return prevTool;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      engine.dispose();
      engineRef.current = null;
      setSelectedMob(null);
    };
    // Intentionally remount WebGL engine only on view switch or full world reset
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView, worldKey]);

  useEffect(() => {
    return () => {
      voxelAudio.dispose();
    };
  }, []);

  const handleSelectTool = useCallback((tool: MapTool) => {
    setActiveTool(tool);
    engineRef.current?.setActiveTool(tool);
  }, []);

  const handleDeselectMob = useCallback(() => {
    engineRef.current?.deselectMob();
  }, []);

  const handleSelectCamera = useCallback((preset: CameraPreset) => {
    setActiveCamera(preset);
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleSelectTime = useCallback((preset: TimePreset) => {
    setAutoCycle(false);
    setActiveTime(preset);
    engineRef.current?.setAutoCycle(false);
    engineRef.current?.setTimePreset(preset);
  }, []);

  const handleToggleAutoCycle = useCallback(() => {
    setAutoCycle((prev) => {
      const next = !prev;
      engineRef.current?.setAutoCycle(next);
      return next;
    });
  }, []);

  const handleSelectSeason = useCallback((season: Season) => {
    setAutoSeason(false);
    setActiveSeason(season);
    engineRef.current?.setAutoSeason(false);
    engineRef.current?.setSeason(season, true);
  }, []);

  const handleToggleAutoSeason = useCallback(() => {
    setAutoSeason((prev) => {
      const next = !prev;
      engineRef.current?.setAutoSeason(next);
      return next;
    });
  }, []);

  const handleSpawnMob = useCallback(
    (type: MobType, personality?: HumanPersonality, gender?: HumanGender) => {
      engineRef.current?.spawnMob(type, personality, gender);
    },
    [],
  );

  const handleSetMobRoutine = useCallback(
    (routine: MobRoutine, applyToSpecies: boolean) => {
      engineRef.current?.setSelectedMobRoutine(routine, applyToSpecies);
    },
    [],
  );

  const handleSetHumanPersonality = useCallback(
    (personality: HumanPersonality, applyToAll: boolean) => {
      engineRef.current?.setSelectedMobPersonality(personality, applyToAll);
    },
    [],
  );

  const handleSetGlobalRoutine = useCallback(
    (mode: 'all_graze' | 'all_rest' | 'all_roam' | 'safe_mode') => {
      engineRef.current?.setGlobalRoutinePreset(mode);
    },
    [],
  );

  const handleToggleAutoRotate = useCallback(() => {
    setAutoRotate((prev) => {
      const next = !prev;
      engineRef.current?.setAutoRotate(next);
      return next;
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    const next = voxelAudio.toggle();
    setSoundEnabled(next);
  }, []);

  const handleToggleFollowMob = useCallback(() => {
    engineRef.current?.toggleFollowSelectedMob();
  }, []);

  const handleJumpMob = useCallback(() => {
    engineRef.current?.jumpSelectedMob();
  }, []);

  const handleFeedSelectedMob = useCallback(() => {
    engineRef.current?.feedSelectedMob();
  }, []);

  const handleEncourageBreeding = useCallback(() => {
    engineRef.current?.encourageSelectedMobBreeding();
  }, []);

  const handleEvolveSelectedMob = useCallback(() => {
    engineRef.current?.evolveSelectedMob();
  }, []);

  const handleEvolveAllMobs = useCallback(() => {
    engineRef.current?.evolveAllMobs();
  }, []);

  const handlePromoteLeader = useCallback(() => {
    engineRef.current?.promoteSelectedMobToLeader();
  }, []);

  const handleGatherFamilies = useCallback(() => {
    engineRef.current?.gatherFamilies();
  }, []);

  const handleToggleStorm = useCallback(() => {
    setStormActive((prev) => {
      const next = !prev;
      engineRef.current?.setStormActive(next);
      return next;
    });
  }, []);

  const handleTriggerLightning = useCallback(() => {
    engineRef.current?.triggerLightningStorm();
  }, []);

  const handleExtinguishFires = useCallback(() => {
    engineRef.current?.extinguishAllFires();
  }, []);

  const handleTriggerBloom = useCallback(() => {
    engineRef.current?.triggerBloom();
  }, []);

  const handleExpandIsland = useCallback(() => {
    engineRef.current?.expandIslandRing();
  }, []);

  const handleResetWorld = useCallback(() => {
    const fresh = createInitialEcoState();
    setEcoMetrics(fresh.metrics);
    setOres(fresh.ores);
    setActiveTool('inspect');
    setActiveTime('day');
    setActiveSeason('spring');
    setAutoCycle(true);
    setAutoSeason(true);
    setStormActive(false);
    setSelectedMob(null);
    setWorldKey((k) => k + 1);
  }, []);

  if (activeView === 'dashboard') {
    return (
      <MinecraftDashboard
        mobCount={mobCount}
        ores={ores}
        ecoMetrics={ecoMetrics}
        onSyncOres={setOres}
        onSwitchToIsland={() => setActiveView('island')}
      />
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {/* Dedicated stable WebGL mount container outside React HUD re-renders */}
      <div
        ref={canvasMountRef}
        className={`fixed inset-0 h-full w-full ${
          activeTool === 'inspect'
            ? 'cursor-grab active:cursor-grabbing'
            : 'cursor-crosshair'
        }`}
        aria-label="Jogo de Equilíbrio na Ilha Minecraft 3D"
      />

      {contextLost && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/90 p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-white/15 bg-slate-900 p-6">
            <h2 className="font-display text-lg font-bold text-white">
              Contexto 3D pausado
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              O navegador suspendeu temporariamente a renderização WebGL.
              Aguarde a restauração ou recarregue a página.
            </p>
          </div>
        </div>
      )}

      <IslandHUD
        mobCount={mobCount}
        ecoMetrics={ecoMetrics}
        selectedMob={selectedMob}
        activeTool={activeTool}
        activeCamera={activeCamera}
        activeTime={activeTime}
        activeSeason={activeSeason}
        autoCycle={autoCycle}
        autoSeason={autoSeason}
        autoRotate={autoRotate}
        soundEnabled={soundEnabled}
        stormActive={stormActive}
        onSelectTool={handleSelectTool}
        onSelectCamera={handleSelectCamera}
        onSelectTime={handleSelectTime}
        onSelectSeason={handleSelectSeason}
        onToggleAutoCycle={handleToggleAutoCycle}
        onToggleAutoSeason={handleToggleAutoSeason}
        onSpawnMob={handleSpawnMob}
        onSetMobRoutine={handleSetMobRoutine}
        onSetHumanPersonality={handleSetHumanPersonality}
        onSetGlobalRoutine={handleSetGlobalRoutine}
        onToggleAutoRotate={handleToggleAutoRotate}
        onToggleSound={handleToggleSound}
        onToggleFollowMob={handleToggleFollowMob}
        onDeselectMob={handleDeselectMob}
        onJumpMob={handleJumpMob}
        onFeedSelectedMob={handleFeedSelectedMob}
        onEncourageBreeding={handleEncourageBreeding}
        onEvolveSelectedMob={handleEvolveSelectedMob}
        onEvolveAllMobs={handleEvolveAllMobs}
        onPromoteLeader={handlePromoteLeader}
        onGatherFamilies={handleGatherFamilies}
        onToggleStorm={handleToggleStorm}
        onTriggerLightning={handleTriggerLightning}
        onExtinguishFires={handleExtinguishFires}
        onTriggerBloom={handleTriggerBloom}
        onExpandIsland={handleExpandIsland}
        onResetWorld={handleResetWorld}
        onSwitchToDashboard={() => setActiveView('dashboard')}
        dockCollapsed={dockCollapsed}
        onToggleDock={() => setDockCollapsed((prev) => !prev)}
      />
    </main>
  );
}
