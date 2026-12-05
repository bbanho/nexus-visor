import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ExternalLink,
  Layers,
} from 'lucide-react';
import type {
  AxisFilterState,
  NexusEntity,
  NvisorDepthMode,
  WorkspaceSnapshot,
} from '../types/nexus';
import { getEntityAddress, passesAxisFilter } from '../utils/hybridQueryEngine';
import {
  getAvailableFilters,
  getHorizontalNeighbors,
  getVerticalNeighbors,
} from '../utils/nexusFilter';
import { ArchitectureDiagrams } from './visuals/ArchitectureDiagrams';
import { CentralAxisBar } from './visuals/CentralAxisBar';
import { TopologyInstruments } from './visuals/TopologyInstruments';

interface AbstractionsViewProps {
  workspace: WorkspaceSnapshot;
  depth: NvisorDepthMode;
  selectedEntityId: string | null;
  onSelectEntity: (entityId: string) => void;
  onOpenInExplore: (entityId: string) => void;
  axisFilter: AxisFilterState;
  onChangeAxisFilter: (next: AxisFilterState) => void;
}

export function AbstractionsView({
  workspace,
  depth,
  selectedEntityId,
  onSelectEntity,
  onOpenInExplore,
  axisFilter,
  onChangeAxisFilter,
}: AbstractionsViewProps) {
  const availableFilters = useMemo(
    () => getAvailableFilters(workspace.entities),
    [workspace.entities],
  );

  const visibleEntities = useMemo(
    () =>
      workspace.entities.filter((ent) =>
        passesAxisFilter(ent, getEntityAddress(ent), axisFilter),
      ),
    [workspace.entities, axisFilter],
  );

  const sortedLevels = useMemo(
    () => [...workspace.levels].sort((a, b) => b.order - a.order),
    [workspace.levels],
  );

  const [focusedLevelId, setFocusedLevelId] = useState<string | null>(null);

  const activeEntity: NexusEntity | null = useMemo(() => {
    if (selectedEntityId) {
      const found = visibleEntities.find((e) => e.id === selectedEntityId);
      if (found) return found;
    }
    if (focusedLevelId) {
      const inLevel = visibleEntities.find((e) => e.levelId === focusedLevelId);
      if (inLevel) return inLevel;
    }
    return visibleEntities[0] || workspace.entities[0] || null;
  }, [visibleEntities, workspace.entities, selectedEntityId, focusedLevelId]);

  const activeAddress = useMemo(
    () => (activeEntity ? getEntityAddress(activeEntity) : null),
    [activeEntity],
  );

  const effectiveLevelId =
    activeEntity?.levelId || focusedLevelId || sortedLevels[0]?.id || '';

  const vertical = useMemo(() => {
    if (!activeEntity) return { parents: [], children: [] };
    return getVerticalNeighbors(activeEntity, workspace.entities);
  }, [activeEntity, workspace.entities]);

  const horizontal = useMemo(() => {
    if (!activeEntity) return [];
    return getHorizontalNeighbors(activeEntity, workspace.entities);
  }, [activeEntity, workspace.entities]);

  const entitiesInLevel = useMemo(
    () => visibleEntities.filter((e) => e.levelId === effectiveLevelId),
    [visibleEntities, effectiveLevelId],
  );

  const handleStepVertical = (direction: 'up' | 'down') => {
    if (!activeEntity) return;
    const candidates = direction === 'up' ? vertical.parents : vertical.children;
    if (candidates.length > 0) {
      onSelectEntity(candidates[0].id);
      setFocusedLevelId(candidates[0].levelId);
      return;
    }
    const currentIndex = sortedLevels.findIndex((l) => l.id === effectiveLevelId);
    const nextIdx = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (nextIdx >= 0 && nextIdx < sortedLevels.length) {
      const nextLevel = sortedLevels[nextIdx];
      setFocusedLevelId(nextLevel.id);
      const firstInLevel = workspace.entities.find((e) => e.levelId === nextLevel.id);
      if (firstInLevel) onSelectEntity(firstInLevel.id);
    }
  };

  if (workspace.levels.length === 0 && workspace.entities.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
          Abstrações verticais, horizontais e diagramas arquiteturais
        </h1>
        <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-8 text-sm text-slate-600 dark:text-[#93A4BE]">
          Nenhum nível de abstração ou entidade disponível no modo atual. Conecte um gateway-MCP e mapeie a tool de abstrações para visualizar a hierarquia real.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-[#DCE4F0]">
            Abstrações verticais, horizontais e topologia
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
            Navegue pelos eixos L0–L3, pelo Hub M+N, pelo schema quanta(k,v) e pelos instrumentos formais.
          </p>
        </div>

        {activeEntity && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleStepVertical('up')}
              disabled={
                vertical.parents.length === 0 &&
                sortedLevels.findIndex((l) => l.id === effectiveLevelId) <= 0
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-3 py-2 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#172236] disabled:opacity-40 whitespace-nowrap"
            >
              <ArrowUp className="w-3.5 h-3.5 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
              <span>Subir nível</span>
            </button>
            <button
              type="button"
              onClick={() => handleStepVertical('down')}
              disabled={
                vertical.children.length === 0 &&
                sortedLevels.findIndex((l) => l.id === effectiveLevelId) >=
                  sortedLevels.length - 1
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-3 py-2 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#172236] disabled:opacity-40 whitespace-nowrap"
            >
              <ArrowDown className="w-3.5 h-3.5 text-slate-700 dark:text-[#93A4BE]" aria-hidden="true" />
              <span>Descer nível</span>
            </button>
          </div>
        )}
      </div>

      {/* Shared Multi-Axis Architectural Filter */}
      <CentralAxisBar
        axisFilter={axisFilter}
        onChangeAxisFilter={onChangeAxisFilter}
        availableTypes={availableFilters.types}
        matchedEntityCount={visibleEntities.length}
        totalEntityCount={workspace.entities.length}
        compact
      />

      {/* Interactive Vertical & Horizontal Explorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Progressão vertical de níveis"
          className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] overflow-hidden"
        >
          <div className="border-b border-slate-200 dark:border-[#26334D] px-4 py-3 flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
              Eixo vertical · Níveis
            </h2>
          </div>
          <ol className="divide-y divide-slate-100 dark:divide-[#26334D]">
            {sortedLevels.map((level) => {
              const isCurrent = level.id === effectiveLevelId;
              const items = visibleEntities.filter((e) => e.levelId === level.id);
              return (
                <li key={level.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedLevelId(level.id);
                      if (items.length > 0) onSelectEntity(items[0].id);
                    }}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      isCurrent
                        ? 'bg-blue-50/80 dark:bg-[#172236]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#172236]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-semibold ${
                          isCurrent
                            ? 'text-blue-900 dark:text-[#60A5FA]'
                            : 'text-slate-900 dark:text-[#DCE4F0]'
                        }`}
                      >
                        {level.label}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-[#93A4BE] tabular-nums shrink-0">
                        {items.length}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-[#93A4BE]">
                      {level.description}
                    </p>
                  </button>

                  {isCurrent && items.length > 0 && (
                    <div className="bg-slate-50/70 dark:bg-[#0B111E] border-t border-slate-100 dark:border-[#26334D] px-4 py-2 space-y-1">
                      <div className="text-xs font-medium text-slate-500 dark:text-[#93A4BE]">
                        Entidades neste nível:
                      </div>
                      <ul className="space-y-1">
                        {items.map((ent) => (
                          <li key={ent.id}>
                            <button
                              type="button"
                              onClick={() => onSelectEntity(ent.id)}
                              className={`w-full text-left rounded px-2 py-1 text-xs transition-colors ${
                                activeEntity?.id === ent.id
                                  ? 'bg-blue-700 text-white font-medium'
                                  : 'text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-200/70 dark:hover:bg-[#172236]'
                              }`}
                            >
                              {ent.name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <section className="lg:col-span-8 space-y-5">
          {!activeEntity ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-8 text-sm text-slate-600 dark:text-[#93A4BE]">
              Selecione um nível ou entidade para navegar pelas relações verticais e horizontais.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 dark:text-[#93A4BE]">
                      Entidade em foco · {activeEntity.levelLabel}
                      {activeAddress ? ` · ${activeAddress.tier}` : ''}
                    </div>
                    <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-[#DCE4F0]">
                      {activeEntity.name}
                    </h2>
                    <p className="mt-0.5 text-xs font-mono text-slate-600 dark:text-[#93A4BE]">
                      {activeEntity.path}
                    </p>
                    <p className="mt-2 text-sm text-slate-700 dark:text-[#DCE4F0]">
                      {activeEntity.summary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInExplore(activeEntity.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#1E2C47] whitespace-nowrap shrink-0"
                  >
                    <span>Abrir em Explorar</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {activeAddress && (
                  <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-3 py-2 text-xs font-mono flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-[#93A4BE]">
                    <span>
                      SQL: <strong className="text-slate-900 dark:text-[#DCE4F0]">{activeAddress.sqlUuid.slice(0, 13)}</strong>
                    </span>
                    <span>
                      Vetor: <strong className="text-blue-700 dark:text-[#60A5FA]">{activeAddress.vectorPointId}</strong>
                    </span>
                    <span>
                      Composição: <strong className="text-emerald-700 dark:text-[#34D399]">{activeAddress.compositionKinds.join(' + ')}</strong>
                    </span>
                  </div>
                )}
              </div>

              {(vertical.parents.length > 0 ||
                vertical.children.length > 0 ||
                horizontal.length > 0) && (
                <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                      Mapa estrutural imediato
                    </h3>
                    <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-[#93A4BE]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-blue-600 inline-block" aria-hidden="true" />
                        <span>Vertical (nível)</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-emerald-500 inline-block" aria-hidden="true" />
                        <span>Horizontal (lateral)</span>
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <svg
                      viewBox="0 0 760 264"
                      className="w-full min-w-[560px] h-64 rounded-lg border border-slate-100 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]"
                      role="img"
                      aria-label={`Diagrama de relações verticais e horizontais ao redor de ${activeEntity.name}`}
                    >
                      {vertical.parents.map((p, idx) => {
                        const x = 380 + (idx - (vertical.parents.length - 1) / 2) * 220;
                        return (
                          <g key={`p-${p.id}`}>
                            <line x1={x} y1={48} x2={380} y2={132} stroke="#60A5FA" strokeWidth="1.5" />
                            <g onClick={() => onSelectEntity(p.id)} className="cursor-pointer">
                              <rect
                                x={x - 102}
                                y={14}
                                width="204"
                                height="38"
                                rx="6"
                                className="fill-white dark:fill-[#172236]"
                                stroke="#60A5FA"
                              />
                              <text
                                x={x}
                                y={37}
                                textAnchor="middle"
                                className="fill-slate-900 dark:fill-[#DCE4F0] text-[11px] font-medium"
                              >
                                {p.name.length > 29 ? `${p.name.slice(0, 27)}…` : p.name}
                              </text>
                            </g>
                          </g>
                        );
                      })}

                      {horizontal.slice(0, 2).map((item, idx) => {
                        const x = idx === 0 ? 116 : 644;
                        return (
                          <g key={`h-${item.entity.id}`}>
                            <line
                              x1={x}
                              y1={132}
                              x2={380}
                              y2={132}
                              stroke="#34D399"
                              strokeWidth="1.5"
                              strokeDasharray="4 3"
                            />
                            <g onClick={() => onSelectEntity(item.entity.id)} className="cursor-pointer">
                              <rect
                                x={x - 102}
                                y={112}
                                width="204"
                                height="40"
                                rx="6"
                                className="fill-white dark:fill-[#172236]"
                                stroke="#34D399"
                              />
                              <text
                                x={x}
                                y={136}
                                textAnchor="middle"
                                className="fill-slate-900 dark:fill-[#DCE4F0] text-[11px] font-medium"
                              >
                                {item.entity.name.length > 29
                                  ? `${item.entity.name.slice(0, 27)}…`
                                  : item.entity.name}
                              </text>
                            </g>
                          </g>
                        );
                      })}

                      {vertical.children.map((c, idx) => {
                        const x = 380 + (idx - (vertical.children.length - 1) / 2) * 220;
                        return (
                          <g key={`c-${c.id}`}>
                            <line x1={380} y1={132} x2={x} y2={212} stroke="#60A5FA" strokeWidth="1.5" />
                            <g onClick={() => onSelectEntity(c.id)} className="cursor-pointer">
                              <rect
                                x={x - 102}
                                y={208}
                                width="204"
                                height="38"
                                rx="6"
                                className="fill-white dark:fill-[#172236]"
                                stroke="#475569"
                              />
                              <text
                                x={x}
                                y={231}
                                textAnchor="middle"
                                className="fill-slate-900 dark:fill-[#DCE4F0] text-[11px] font-medium"
                              >
                                {c.name.length > 29 ? `${c.name.slice(0, 27)}…` : c.name}
                              </text>
                            </g>
                          </g>
                        );
                      })}

                      <rect x={268} y={110} width="224" height="44" rx="8" fill="#1d4ed8" />
                      <text
                        x={380}
                        y={136}
                        textAnchor="middle"
                        className="fill-white text-[12px] font-semibold"
                      >
                        {activeEntity.name.length > 31
                          ? `${activeEntity.name.slice(0, 29)}…`
                          : activeEntity.name}
                      </text>
                    </svg>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0] flex items-center gap-1.5">
                    <ArrowUp className="w-4 h-4 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
                    <span>Relações verticais (subir / descer)</span>
                  </h3>
                  {vertical.parents.length === 0 && vertical.children.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-[#93A4BE]">
                      Sem vínculos verticais diretos nesta entidade.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {vertical.parents.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            onClick={() => onSelectEntity(p.id)}
                            className="w-full text-left rounded-lg border border-slate-200 dark:border-[#26334D] p-2.5 hover:bg-slate-50 dark:hover:bg-[#172236]"
                          >
                            <div className="text-xs font-semibold text-blue-800 dark:text-[#60A5FA]">
                              ↑ Subir para {p.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#93A4BE] mt-0.5">
                              {p.levelLabel} · {p.path}
                            </div>
                          </button>
                        </li>
                      ))}
                      {vertical.children.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => onSelectEntity(c.id)}
                            className="w-full text-left rounded-lg border border-slate-200 dark:border-[#26334D] p-2.5 hover:bg-slate-50 dark:hover:bg-[#172236]"
                          >
                            <div className="text-xs font-semibold text-slate-900 dark:text-[#DCE4F0]">
                              ↓ Descer para {c.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#93A4BE] mt-0.5">
                              {c.levelLabel} · {c.path}
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0] flex items-center gap-1.5">
                    <ArrowLeftRight className="w-4 h-4 text-emerald-700 dark:text-[#34D399]" aria-hidden="true" />
                    <span>Relações horizontais (navegar lateralmente)</span>
                  </h3>
                  {horizontal.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-[#93A4BE]">
                      Sem relações laterais registradas para esta entidade. Outras entidades do mesmo nível ({entitiesInLevel.length - 1}) estão no painel esquerdo.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {horizontal.map(({ entity: lat, relationType }) => (
                        <li key={`${lat.id}-${relationType}`}>
                          <button
                            type="button"
                            onClick={() => onSelectEntity(lat.id)}
                            className="w-full text-left rounded-lg border border-slate-200 dark:border-[#26334D] p-2.5 hover:bg-slate-50 dark:hover:bg-[#172236]"
                          >
                            <div className="text-xs font-semibold text-slate-900 dark:text-[#DCE4F0]">
                              ↔ {lat.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#93A4BE] mt-0.5">
                              Relação: <span className="font-mono">{relationType}</span> · {lat.project}
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Direct Visual Architecture Diagrams (Hub M+N, Quanta + walk.rs, ADR-027 Square) */}
      <ArchitectureDiagrams showFormalBijection={depth !== 'simple'} />

      {/* Full Topological Instruments when Topology Depth is Selected */}
      {depth === 'topology' && <TopologyInstruments />}
    </div>
  );
}
