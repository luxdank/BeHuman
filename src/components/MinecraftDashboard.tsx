import {
  Box,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { voxelAudio } from '../voxel/audio';
import { EcoMetrics, OreCounts } from '../voxel/ecoSimulation';
import { MinecraftBlockIcon } from './MinecraftBlockIcons';

export interface ResourceDatum {
  id: keyof OreCounts;
  name: string;
  value: number;
  color: string;
  visible: boolean;
}

const DEFAULT_ORES: OreCounts = {
  diamantes: 85,
  ouro: 65,
  ferro: 95,
  esmeraldas: 45,
  redstone: 75,
};

function buildResourceList(ores: OreCounts): ResourceDatum[] {
  return [
    { id: 'diamantes', name: 'Diamantes', value: ores.diamantes, color: '#55FFFF', visible: true },
    { id: 'ouro', name: 'Ouro', value: ores.ouro, color: '#FFD700', visible: true },
    { id: 'ferro', name: 'Ferro', value: ores.ferro, color: '#AAAAAA', visible: true },
    { id: 'esmeraldas', name: 'Esmeraldas', value: ores.esmeraldas, color: '#55FF55', visible: true },
    { id: 'redstone', name: 'Redstone', value: ores.redstone, color: '#FF3333', visible: true },
  ];
}

interface MinecraftDashboardProps {
  onSwitchToIsland: () => void;
  mobCount: number;
  ores: OreCounts;
  ecoMetrics: EcoMetrics;
  onSyncOres?: (next: OreCounts) => void;
}

export function MinecraftDashboard({
  onSwitchToIsland,
  mobCount,
  ores,
  ecoMetrics,
  onSyncOres,
}: MinecraftDashboardProps) {
  const [items, setItems] = useState<ResourceDatum[]>(() =>
    buildResourceList(ores),
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revealSeed, setRevealSeed] = useState(1);
  const [editorOpen, setEditorOpen] = useState(true);

  const visibleItems = useMemo(
    () => items.filter((item) => item.visible),
    [items],
  );

  const stats = useMemo(() => {
    if (visibleItems.length === 0) {
      return {
        total: 0,
        average: 0,
        topItem: null as ResourceDatum | null,
        maxScale: 100,
      };
    }
    const total = visibleItems.reduce((acc, item) => acc + item.value, 0);
    const average = total / visibleItems.length;
    const topItem = visibleItems.reduce((best, cur) =>
      cur.value > best.value ? cur : best,
    );
    const peak = Math.max(100, topItem.value);
    const maxScale = Math.ceil(peak / 10) * 10;
    return { total, average, topItem, maxScale };
  }, [visibleItems]);

  const hoveredItem = useMemo(
    () => visibleItems.find((i) => i.id === hoveredId) ?? null,
    [visibleItems, hoveredId],
  );

  const handleToggleVisible = (id: string) => {
    voxelAudio.playBlockTap();
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, visible: !item.visible } : item,
      ),
    );
  };

  const handleShowAll = () => {
    voxelAudio.playBlockTap();
    setItems((prev) => prev.map((item) => ({ ...item, visible: true })));
  };

  const handleValueChange = (id: keyof OreCounts, nextValue: number) => {
    const clamped = Math.max(0, Math.min(120, Math.round(nextValue)));
    setItems((prev) => {
      const updated = prev.map((item) =>
        item.id === id ? { ...item, value: clamped } : item,
      );
      if (onSyncOres) {
        const nextOres: OreCounts = { ...ores };
        updated.forEach((u) => {
          nextOres[u.id] = u.value;
        });
        onSyncOres(nextOres);
      }
      return updated;
    });
  };

  const handleReset = () => {
    voxelAudio.playBlockTap();
    setItems(buildResourceList(DEFAULT_ORES));
    onSyncOres?.(DEFAULT_ORES);
    setSelectedId(null);
    setRevealSeed((s) => s + 1);
  };

  const handleReplayAnimation = () => {
    voxelAudio.playBlockTap();
    setRevealSeed((s) => s + 1);
  };

  return (
    <div
      className="h-screen w-screen overflow-y-auto text-white"
      style={{ backgroundColor: '#202020' }}
    >
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-5 sm:px-6 sm:py-6">
        {/* 1. Minecraft-style Header */}
        <header className="mc-panel flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3.5">
            <div className="mc-well p-1.5">
              <MinecraftBlockIcon name="grass" color="#55AA33" size={32} />
            </div>
            <div>
              <h1 className="font-pixel text-lg font-bold tracking-wide text-white sm:text-xl">
                ESTATÍSTICAS DO MUNDO
              </h1>
              <p className="text-xs text-slate-300 sm:text-sm">
                Painel de desempenho Minecraft
                <span aria-hidden="true" className="mx-2 text-slate-500">
                  ·
                </span>
                <span className="font-mono-tabular text-[#55FFFF]">
                  {mobCount} mobs · Equilíbrio {Math.round(ecoMetrics.balance)}%
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleReplayAnimation}
              className="mc-button px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap"
              style={{ backgroundColor: '#4c4c4c' }}
            >
              Reproduzir Revelação
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="mc-button flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap"
              style={{ backgroundColor: '#8B5A2B' }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restaurar</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToIsland}
              className="mc-button flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white whitespace-nowrap"
              style={{ backgroundColor: '#55AA33' }}
            >
              <Box className="h-3.5 w-3.5" />
              <span>Explorar Ilha 3D</span>
            </button>
          </div>
        </header>

        {/* 2. Statistics Cards (Single-Elevation, Zero Nested Cards) */}
        <section
          aria-label="Resumo de métricas"
          className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        >
          <div className="mc-panel flex flex-col justify-between p-4">
            <span className="text-xs font-medium text-slate-300">
              Total de Recursos
            </span>
            <div className="font-pixel font-mono-tabular mt-2 text-2xl font-bold text-white">
              {stats.total}
            </div>
            <span className="mt-1 text-xs text-slate-400">
              Soma dos minérios ativos
            </span>
          </div>

          <div className="mc-panel flex flex-col justify-between p-4">
            <span className="text-xs font-medium text-slate-300">
              Maior Reserva
            </span>
            <div className="mt-2 flex items-center gap-2">
              {stats.topItem ? (
                <>
                  <MinecraftBlockIcon
                    name={stats.topItem.name}
                    color={stats.topItem.color}
                    size={22}
                  />
                  <span
                    className="font-pixel font-mono-tabular text-xl font-bold truncate"
                    style={{ color: stats.topItem.color }}
                  >
                    {stats.topItem.value}
                  </span>
                </>
              ) : (
                <span className="font-pixel text-xl text-slate-500">--</span>
              )}
            </div>
            <span className="mt-1 text-xs text-slate-400 truncate">
              {stats.topItem ? stats.topItem.name : 'Nenhum ativo'}
            </span>
          </div>

          <div className="mc-panel flex flex-col justify-between p-4">
            <span className="text-xs font-medium text-slate-300">
              Média por Bloco
            </span>
            <div className="font-pixel font-mono-tabular mt-2 text-2xl font-bold text-[#55FFFF]">
              {stats.average.toFixed(1)}
            </div>
            <span className="mt-1 text-xs text-slate-400">
              Unidades médias visíveis
            </span>
          </div>

          <div className="mc-panel flex flex-col justify-between p-4">
            <span className="text-xs font-medium text-slate-300">
              Minérios Visíveis
            </span>
            <div className="font-pixel font-mono-tabular mt-2 text-2xl font-bold text-[#55FF55]">
              {visibleItems.length}/{items.length}
            </div>
            <span className="mt-1 text-xs text-slate-400">
              Clique na legenda abaixo
            </span>
          </div>
        </section>

        {/* 3. Interactive Bar Chart + Block-Themed Legend */}
        <section
          aria-label="Gráfico de barras interativo"
          className="mc-panel flex flex-col gap-5 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-pixel text-sm font-bold tracking-wide text-white sm:text-base">
                COLETA DE MINÉRIOS
              </h2>
              <p className="text-xs text-slate-400">
                Passe o mouse ou clique em uma barra para inspecionar e ajustar
              </p>
            </div>

            <button
              type="button"
              onClick={() => setEditorOpen((prev) => !prev)}
              className="mc-button flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              style={{ backgroundColor: editorOpen ? '#55AA33' : '#4c4c4c' }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{editorOpen ? 'Ocultar Editor' : 'Editar Dados'}</span>
            </button>
          </div>

          {/* Chart Stage (grid: false, borderRadius: 0, block_reveal) */}
          <div className="mc-well relative px-4 pt-14 pb-4 sm:px-8">
            {visibleItems.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center gap-3 text-center">
                <p className="font-pixel text-sm text-slate-300">
                  Nenhum minério selecionado
                </p>
                <button
                  type="button"
                  onClick={handleShowAll}
                  className="mc-button px-4 py-2 text-xs font-bold text-white"
                  style={{ backgroundColor: '#55AA33' }}
                >
                  Mostrar Todos os Minérios
                </button>
              </div>
            ) : (
              <div className="relative">
                {/* Floating Minecraft Data Tooltip */}
                {hoveredItem && (
                  <div
                    role="status"
                    className="mc-tooltip pointer-events-none absolute -top-11 right-2 z-20 flex items-center gap-3 px-3.5 py-2 text-xs"
                  >
                    <MinecraftBlockIcon
                      name={hoveredItem.name}
                      color={hoveredItem.color}
                      size={20}
                    />
                    <div className="flex flex-col">
                      <span
                        className="font-pixel font-bold"
                        style={{ color: hoveredItem.color }}
                      >
                        {hoveredItem.name}
                      </span>
                      <span className="font-mono-tabular text-slate-200">
                        {hoveredItem.value} un. ·{' '}
                        {stats.total > 0
                          ? ((hoveredItem.value / stats.total) * 100).toFixed(1)
                          : '0.0'}
                        % do total ·{' '}
                        {hoveredItem.value >= stats.average
                          ? `+${(hoveredItem.value - stats.average).toFixed(1)} acima da média`
                          : `${(hoveredItem.value - stats.average).toFixed(1)} abaixo da média`}
                      </span>
                    </div>
                  </div>
                )}

                {/* Vertical Bars Container (No Grid Lines) */}
                <div className="flex h-64 items-end justify-around gap-3 border-b-4 border-[#5a5a5a] pb-0 sm:gap-6">
                  {visibleItems.map((item, idx) => {
                    const heightPct = Math.max(
                      4,
                      (item.value / stats.maxScale) * 100,
                    );
                    const isHovered = hoveredId === item.id;
                    const isSelected = selectedId === item.id;
                    const blockSegments = Math.max(
                      2,
                      Math.round((item.value / stats.maxScale) * 10),
                    );

                    return (
                      <div
                        key={`${item.id}-${revealSeed}`}
                        className="flex h-full flex-1 max-w-[112px] flex-col items-center justify-end"
                      >
                        {/* Value label above bar */}
                        <span
                          className="font-pixel font-mono-tabular mb-2 text-xs font-bold sm:text-sm"
                          style={{
                            color: isHovered || isSelected ? '#FFFFFF' : item.color,
                          }}
                        >
                          {item.value}
                        </span>

                        {/* Pixelated Vertical Bar */}
                        <button
                          type="button"
                          onMouseEnter={() => setHoveredId(item.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onFocus={() => setHoveredId(item.id)}
                          onBlur={() => setHoveredId(null)}
                          onClick={() => {
                            voxelAudio.playBlockTap();
                            setSelectedId((cur) =>
                              cur === item.id ? null : item.id,
                            );
                          }}
                          aria-label={`${item.name}: ${item.value} unidades`}
                          className="mc-bar-reveal relative w-full cursor-pointer transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-white"
                          style={{
                            height: `${heightPct}%`,
                            ['--reveal-duration' as string]: '1200ms',
                            animationDelay: `${idx * 70}ms`,
                            backgroundColor: item.color,
                            borderTop: '4px solid rgba(255,255,255,0.55)',
                            borderLeft: '4px solid rgba(255,255,255,0.35)',
                            borderRight: '4px solid rgba(0,0,0,0.38)',
                            borderBottom: '0px solid transparent',
                            boxShadow:
                              isHovered || isSelected
                                ? `0 0 0 2px #FFFFFF, 4px 0 0 #111111`
                                : '4px 0 0 #111111',
                            transform: isHovered ? 'translateY(-3px)' : undefined,
                          }}
                        >
                          {/* Stacked block texture seams inside each bar */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none flex h-full w-full flex-col justify-between overflow-hidden"
                          >
                            {Array.from({ length: blockSegments }).map((_, seg) => (
                              <div
                                key={seg}
                                className="w-full flex-1 border-b-2 border-black/18"
                                style={{
                                  backgroundImage:
                                    seg % 2 === 0
                                      ? 'linear-gradient(90deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.12) 25%, transparent 25%, transparent 75%, rgba(0,0,0,0.08) 75%)'
                                      : 'linear-gradient(90deg, transparent 0%, transparent 45%, rgba(255,255,255,0.14) 45%, rgba(255,255,255,0.14) 70%, transparent 70%)',
                                }}
                              />
                            ))}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* X-Axis Labels with Pixel Ore Icons */}
                <div className="mt-3 flex items-start justify-around gap-3 sm:gap-6">
                  {visibleItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-1 max-w-[112px] flex-col items-center gap-1.5 text-center"
                    >
                      <MinecraftBlockIcon
                        name={item.name}
                        color={item.color}
                        size={20}
                      />
                      <span className="font-pixel text-[11px] leading-tight text-slate-200 sm:text-xs">
                        {item.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 4. Block-Themed Interactive Legend */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleToggleVisible(item.id)}
                  aria-pressed={item.visible}
                  className={`mc-button flex items-center gap-2 px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    item.visible
                      ? 'text-white'
                      : 'text-slate-400 opacity-55'
                  }`}
                  style={{
                    backgroundColor: item.visible ? '#484848' : '#2a2a2a',
                  }}
                >
                  <MinecraftBlockIcon
                    name={item.name}
                    color={item.color}
                    size={16}
                  />
                  <span className={item.visible ? '' : 'line-through'}>
                    {item.name}
                  </span>
                  <span
                    className="font-mono-tabular font-bold"
                    style={{ color: item.visible ? item.color : '#888888' }}
                  >
                    {item.value}
                  </span>
                </button>
              ))}
            </div>

            {visibleItems.length < items.length && (
              <button
                type="button"
                onClick={handleShowAll}
                className="text-xs font-medium text-[#55FFFF] underline-offset-4 hover:underline"
              >
                Exibir todos ({items.length})
              </button>
            )}
          </div>
        </section>

        {/* 5. Editable Data Controls (Clean Tabular Rows) */}
        {editorOpen && (
          <section
            aria-label="Editor de dados do gráfico"
            className="mc-panel flex flex-col gap-3 p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-pixel text-sm font-bold text-white">
                EDITAR VALORES DE COLETA
              </h2>
              <span className="text-xs text-slate-400">
                Ajuste de 0 a 120 unidades em tempo real
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {items.map((item) => {
                const isSelected = selectedId === item.id;
                return (
                  <div
                    key={item.id}
                    className="mc-well flex items-center justify-between gap-3 px-3.5 py-2.5"
                    style={{
                      outline: isSelected ? `2px solid ${item.color}` : undefined,
                    }}
                  >
                    <div className="flex min-w-[120px] items-center gap-2.5">
                      <MinecraftBlockIcon
                        name={item.name}
                        color={item.color}
                        size={20}
                      />
                      <span className="text-sm font-medium text-white">
                        {item.name}
                      </span>
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={120}
                      value={item.value}
                      aria-label={`Valor de ${item.name}`}
                      onChange={(e) =>
                        handleValueChange(item.id, Number(e.target.value))
                      }
                      className="h-2 flex-1 cursor-pointer accent-[#55AA33]"
                    />

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Diminuir ${item.name}`}
                        onClick={() => handleValueChange(item.id, item.value - 5)}
                        className="mc-button flex h-7 w-7 items-center justify-center bg-[#4c4c4c] text-white"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        value={item.value}
                        aria-label={`Número de ${item.name}`}
                        onChange={(e) =>
                          handleValueChange(item.id, Number(e.target.value))
                        }
                        className="font-mono-tabular w-12 border-2 border-[#181818] bg-[#2a2a2a] py-1 text-center text-xs font-bold text-white focus:border-[#55FFFF] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`Aumentar ${item.name}`}
                        onClick={() => handleValueChange(item.id, item.value + 5)}
                        className="mc-button flex h-7 w-7 items-center justify-center bg-[#4c4c4c] text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
