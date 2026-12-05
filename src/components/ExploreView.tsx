import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  Code2,
  GitFork,
  History,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AstTreeNodeSummary,
  AxisFilterState,
  DslConfigState,
  NexusEntity,
  QueryModalitiesState,
  VectorMetricMode,
  WorkspaceSnapshot,
} from '../types/nexus';
import { formatShortDate } from '../utils/formatters';
import { executeCombinedQuery, getEntityAddress } from '../utils/hybridQueryEngine';
import {
  getAvailableFilters,
  getHorizontalNeighbors,
  getVerticalNeighbors,
} from '../utils/nexusFilter';
import { CentralAxisBar } from './visuals/CentralAxisBar';

interface ExploreViewProps {
  workspace: WorkspaceSnapshot;
  selectedEntityId: string | null;
  onSelectEntity: (entityId: string) => void;
  onOpenInAbstractions: (entityId: string) => void;
  onOpenInHistory: (entityId: string) => void;
  onOpenInPromptStudio: (entity: NexusEntity) => void;
  onOpenGatewayConfig: () => void;
  axisFilter: AxisFilterState;
  onChangeAxisFilter: (next: AxisFilterState) => void;
  dslConfig: DslConfigState;
  loading: boolean;
}

const HYBRID_PRESETS = [
  {
    id: 'retry-ast',
    label: 'AST Retry + Backoff',
    queryText: 'backoff exponencial jitter 4xx',
    codeOrAstInput:
      'export function nextBackoff(attempt, status) { if (status >= 400 && status < 500) return null; return 400 * (2 ** attempt); }',
    metaSqlInput: 'TABLE code_artifacts(sql_uuid UUID PK, max_tentativas INT, jitter BOOL)',
  },
  {
    id: 'quanta-sql',
    label: 'Quanta JSONB + SQL',
    queryText: 'idempotencia bloqueio distribuido ttl',
    codeOrAstInput: 'async function acquireGuard(key, ttl) { return store.setNxPx(key, ttl); }',
    metaSqlInput: 'TABLE quanta(k TEXT PK, v JSONB NOT NULL, ttl_horas INT)',
  },
  {
    id: 'hmac-webhook',
    label: 'Webhook HMAC + Replay',
    queryText: 'assinatura webhook replay',
    codeOrAstInput:
      'function verifySignature(rawBody, sig, ts) { return timingSafeEqual(hmac(rawBody, ts), sig); }',
    metaSqlInput: 'TABLE webhook_flows(sql_uuid UUID PK, janela_replay_seg INT)',
  },
];

function AstMiniTree({ node, depth = 0 }: { node: AstTreeNodeSummary; depth?: number }) {
  return (
    <div style={{ paddingLeft: `${depth * 12}px` }} className="text-[11px] font-mono leading-relaxed">
      <span className="text-blue-700 dark:text-[#60A5FA]">{node.kind}</span>{' '}
      <span className="text-slate-700 dark:text-[#DCE4F0]">{node.label}</span>
      {node.children.slice(0, 4).map((child) => (
        <AstMiniTree key={child.id} node={child} depth={depth + 1} />
      ))}
    </div>
  );
}

export function ExploreView({
  workspace,
  selectedEntityId,
  onSelectEntity,
  onOpenInAbstractions,
  onOpenInHistory,
  onOpenInPromptStudio,
  onOpenGatewayConfig,
  axisFilter,
  onChangeAxisFilter,
  dslConfig,
  loading,
}: ExploreViewProps) {
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [hybridExpanded, setHybridExpanded] = useState(true);
  const [codeOrAstInput, setCodeOrAstInput] = useState(HYBRID_PRESETS[0].codeOrAstInput);
  const [metaSqlInput, setMetaSqlInput] = useState(HYBRID_PRESETS[0].metaSqlInput);
  const [vectorMetric, setVectorMetric] = useState<VectorMetricMode>('cosine');
  const [modalities, setModalities] = useState<QueryModalitiesState>({
    naturalLanguage: true,
    staticAst: true,
    approxAst: true,
    vectorSimilarity: true,
    metaSql: true,
  });
  const [trail, setTrail] = useState<string[]>([]);

  const filters = useMemo(
    () => getAvailableFilters(workspace.entities),
    [workspace.entities],
  );

  const projectScopedEntities = useMemo(() => {
    if (projectFilter === 'all') return workspace.entities;
    return workspace.entities.filter((e) => e.project === projectFilter);
  }, [workspace.entities, projectFilter]);

  const hybridExecution = useMemo(
    () =>
      executeCombinedQuery(
        projectScopedEntities,
        {
          queryText: query,
          codeOrAstInput,
          metaSqlInput,
          modalities,
          vectorMetric,
          axisFilter,
        },
        dslConfig,
      ),
    [
      projectScopedEntities,
      query,
      codeOrAstInput,
      metaSqlInput,
      modalities,
      vectorMetric,
      axisFilter,
      dslConfig,
    ],
  );

  const filtered = useMemo(
    () => hybridExecution.results.map((r) => r.entity),
    [hybridExecution.results],
  );

  const resultMap = useMemo(
    () => new Map(hybridExecution.results.map((r) => [r.entity.id, r])),
    [hybridExecution.results],
  );

  const selectedEntity = useMemo(() => {
    if (selectedEntityId) {
      return workspace.entities.find((e) => e.id === selectedEntityId) || null;
    }
    return filtered[0] || null;
  }, [workspace.entities, selectedEntityId, filtered]);

  const selectedAddress = useMemo(
    () => (selectedEntity ? getEntityAddress(selectedEntity) : null),
    [selectedEntity],
  );

  const verticalNeighbors = useMemo(() => {
    if (!selectedEntity) return { parents: [], children: [] };
    return getVerticalNeighbors(selectedEntity, workspace.entities);
  }, [selectedEntity, workspace.entities]);

  const horizontalNeighbors = useMemo(() => {
    if (!selectedEntity) return [];
    return getHorizontalNeighbors(selectedEntity, workspace.entities);
  }, [selectedEntity, workspace.entities]);

  const handleJumpToNeighbor = (targetId: string) => {
    if (selectedEntity && selectedEntity.id !== targetId) {
      setTrail((prev) => [...prev.slice(-6), selectedEntity.id]);
    }
    onSelectEntity(targetId);
  };

  const handleBack = () => {
    if (trail.length === 0) return;
    const prevId = trail[trail.length - 1];
    setTrail((prev) => prev.slice(0, -1));
    onSelectEntity(prevId);
  };

  const toggleModality = (key: keyof QueryModalitiesState) => {
    setModalities((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const hasActiveFilters = query.trim() !== '' || projectFilter !== 'all';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
          Explorar grafo &amp; queries combinadas (LN · AST · Vetor · SQL)
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
          Combine linguagem natural, AST estático/aproximado, busca vetorial e SQL meta-representativo com tráfego endereçado entre bancos.
        </p>
      </div>

      {/* Multi-axis Central Lens */}
      <CentralAxisBar
        axisFilter={axisFilter}
        onChangeAxisFilter={onChangeAxisFilter}
        availableTypes={filters.types}
        matchedEntityCount={filtered.length}
        totalEntityCount={workspace.entities.length}
        compact
      />

      {/* Combined Query Workbench */}
      <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="explore-search-input" className="sr-only">
              Busca em linguagem natural
            </label>
            <Search
              className="w-4 h-4 text-slate-400 dark:text-[#93A4BE] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="explore-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Consulta LN (ex: idempotência, retry, webhook, quanta)..."
              className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-[#DCE4F0] placeholder:text-slate-400 dark:placeholder:text-[#93A4BE]/70"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="filter-project" className="sr-only">
              Projeto
            </label>
            <select
              id="filter-project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-2 text-xs text-slate-900 dark:text-[#DCE4F0]"
            >
              <option value="all">Todos os projetos</option>
              {filters.projects.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setHybridExpanded((v) => !v)}
              aria-expanded={hybridExpanded}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#172236] px-3 py-2 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
              <span>{hybridExpanded ? 'Recolher bancada AST/SQL' : 'Abrir bancada AST/SQL'}</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setProjectFilter('all');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-[#DCE4F0] underline"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Limpar</span>
              </button>
            )}
          </div>
        </div>

        {/* Modality Toggle Strip + Metric Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-[#26334D] pt-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                ['naturalLanguage', 'LN'],
                ['staticAst', 'AST Estático'],
                ['approxAst', 'AST Aproximado'],
                ['vectorSimilarity', 'Vetorial'],
                ['metaSql', 'SQL Meta-Rep'],
              ] as const
            ).map(([key, label]) => {
              const active = modalities[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleModality(key)}
                  aria-pressed={active}
                  className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 dark:bg-[#172236] text-blue-900 dark:text-[#60A5FA]'
                      : 'border-slate-300 dark:border-[#26334D] text-slate-500 dark:text-[#93A4BE]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="explore-vector-metric" className="text-slate-600 dark:text-[#93A4BE]">
              Métrica vetorial:
            </label>
            <select
              id="explore-vector-metric"
              value={vectorMetric}
              onChange={(e) => setVectorMetric(e.target.value as VectorMetricMode)}
              className="rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2 py-1 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
            >
              <option value="cosine">Cosine (R^n)</option>
              <option value="hamiltonian">Estresse H_ust</option>
              <option value="poincare">Raio Poincaré B^k</option>
            </select>
          </div>
        </div>

        {hybridExpanded && (
          <div className="space-y-4 border-t border-slate-100 dark:border-[#26334D] pt-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-[#93A4BE]">Exemplos combinados:</span>
              {HYBRID_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setQuery(p.queryText);
                    setCodeOrAstInput(p.codeOrAstInput);
                    setMetaSqlInput(p.metaSqlInput);
                  }}
                  className="rounded border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-1 font-mono text-[11px] text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-100 dark:hover:bg-[#172236]"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="explore-ast-input"
                  className="block text-xs font-medium text-slate-700 dark:text-[#DCE4F0] mb-1"
                >
                  AST Estático (JS/TS via Acorn ou SQL/Quanta) &amp; AST Aproximado
                </label>
                <textarea
                  id="explore-ast-input"
                  rows={3}
                  value={codeOrAstInput}
                  onChange={(e) => setCodeOrAstInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-2.5 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
                />
              </div>

              <div>
                <label
                  htmlFor="explore-metasql-input"
                  className="block text-xs font-medium text-slate-700 dark:text-[#DCE4F0] mb-1"
                >
                  SQL Meta-Representativo (estrutura relacional + corpo)
                </label>
                <textarea
                  id="explore-metasql-input"
                  rows={3}
                  value={metaSqlInput}
                  onChange={(e) => setMetaSqlInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-2.5 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
                />
              </div>
            </div>

            {/* Extracted AST + Addressed Routing + DSL Suggestion */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                    AST extraído ({hybridExecution.extractedAst?.language || 'vazio'})
                  </span>
                  {hybridExecution.extractedAst && (
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-[#34D399]">
                      depth={hybridExecution.extractedAst.treeDepth} · {hybridExecution.approxAstPattern}
                    </span>
                  )}
                </div>
                {hybridExecution.extractedAst ? (
                  <div className="max-h-32 overflow-y-auto">
                    <AstMiniTree node={hybridExecution.extractedAst.astTree} />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-[#93A4BE]">
                    Informe um trecho JS/TS ou SQL para visualizar a árvore sintática.
                  </p>
                )}
              </div>

              <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  <GitFork className="w-3.5 h-3.5 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
                  <span>Tráfego endereçado (Vetorial ↔ Bijeção ADR-027 ↔ SQL ↔ AST)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {hybridExecution.addressedHops.map((hop) => (
                    <div
                      key={hop.stage}
                      className="rounded border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-2.5 py-2 text-[11px]"
                    >
                      <div className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                        {hop.stage}
                      </div>
                      <div className="font-mono text-blue-700 dark:text-[#60A5FA] truncate mt-0.5">
                        {hop.addressedIds.join(', ') || '—'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {hybridExecution.suggestedDsl && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-50/60 dark:bg-[#172236] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-emerald-800 dark:text-[#34D399]">
                    Meta-linguagem DSL sugerida ({dslConfig.dialect})
                  </div>
                  <code className="block font-mono text-xs text-slate-900 dark:text-[#DCE4F0] break-all mt-0.5">
                    {hybridExecution.suggestedDsl}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={onOpenGatewayConfig}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] whitespace-nowrap shrink-0"
                >
                  <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Configurar DSL</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Results & Detail Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Resultados da busca"
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] overflow-hidden"
        >
          <div className="border-b border-slate-200 dark:border-[#26334D] px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-[#DCE4F0]">
            <span>Entidades ranqueadas</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-[#93A4BE]">
              {filtered.length} resultado{filtered.length === 1 ? '' : 's'}
            </span>
          </div>
          {loading && workspace.entities.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-[#93A4BE]">
              Carregando entidades...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 space-y-2 text-sm text-slate-600 dark:text-[#93A4BE]">
              <p className="font-medium text-slate-900 dark:text-[#DCE4F0]">
                Nenhuma entidade encontrada
              </p>
              <p className="text-xs">
                Ajuste a lente multi-eixo ou os termos de consulta combinada.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#26334D] max-h-[620px] overflow-y-auto">
              {filtered.map((entity) => {
                const isSelected = selectedEntity?.id === entity.id;
                const scoreItem = resultMap.get(entity.id);
                return (
                  <li key={entity.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setTrail([]);
                        onSelectEntity(entity.id);
                      }}
                      aria-current={isSelected ? 'true' : undefined}
                      className={`w-full text-left px-4 py-3.5 transition-colors ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-[#172236]'
                          : 'hover:bg-slate-50 dark:hover:bg-[#172236]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                          {entity.name}
                        </span>
                        <span className="text-xs font-mono text-blue-700 dark:text-[#60A5FA] tabular-nums shrink-0">
                          {scoreItem ? `${(scoreItem.totalScore * 100).toFixed(0)}%` : `${entity.relations.length} rel.`}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs font-mono text-slate-600 dark:text-[#93A4BE] truncate">
                        {entity.path}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#93A4BE]">
                        <span>{scoreItem?.address.tier}</span>
                        <span aria-hidden="true">·</span>
                        <span>{entity.levelId}</span>
                        <span aria-hidden="true">·</span>
                        <span>{entity.project}</span>
                        {scoreItem && scoreItem.matchedSignals.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-emerald-700 dark:text-[#34D399]">
                              {scoreItem.matchedSignals.slice(0, 2).join(', ')}
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Detail Inspector */}
        <section
          aria-label="Detalhe da entidade selecionada"
          className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B]"
        >
          {!selectedEntity ? (
            <div className="p-8 text-center text-sm text-slate-600 dark:text-[#93A4BE]">
              Selecione uma entidade na lista ao lado para inspecionar atributos, bijeção SQL↔Vetorial e vizinhos.
            </div>
          ) : (
            <div className="p-6 space-y-6">
              {trail.length > 0 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-[#60A5FA] hover:underline rounded"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Voltar na trilha ({trail.length})</span>
                </button>
              )}

              <div className="space-y-4 border-b border-slate-200 dark:border-[#26334D] pb-5">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500 dark:text-[#93A4BE] flex flex-wrap items-center gap-1.5">
                    <span>{selectedEntity.levelLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedEntity.project}</span>
                    {selectedAddress && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{selectedAddress.tier}</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-1.5 text-xl font-bold text-slate-900 dark:text-[#DCE4F0]">
                    {selectedEntity.name}
                  </h2>
                  <div className="mt-1 text-xs font-mono text-slate-600 dark:text-[#93A4BE] break-all">
                    {selectedEntity.path}
                  </div>
                </div>

                {selectedAddress && (
                  <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 space-y-1 text-xs font-mono">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-[#DCE4F0]">
                      <span>SQL UUID: {selectedAddress.sqlUuid}</span>
                      <span>PointID: {selectedAddress.vectorPointId}</span>
                    </div>
                    <div className="text-slate-600 dark:text-[#93A4BE] break-all">
                      Meta-SQL: {selectedAddress.metaSqlSchema}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenInAbstractions(selectedEntity.id)}
                    className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#1E2C47] whitespace-nowrap"
                  >
                    Ver em Abstrações
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInHistory(selectedEntity.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#1E2C47] whitespace-nowrap"
                  >
                    <History className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Histórico</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInPromptStudio(selectedEntity)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Usar no Prompt Studio</span>
                  </button>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#93A4BE] mb-1.5">
                  Resumo estrutural
                </h3>
                <p className="text-sm text-slate-800 dark:text-[#DCE4F0] leading-relaxed">
                  {selectedEntity.summary}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#93A4BE] mb-2">
                  Atributos observados
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#26334D]">
                  <table className="w-full text-left text-xs">
                    <tbody className="divide-y divide-slate-100 dark:divide-[#26334D]">
                      {Object.entries(selectedEntity.attributes).map(([key, val]) => (
                        <tr key={key}>
                          <th
                            scope="row"
                            className="bg-slate-50 dark:bg-[#0B111E] px-3.5 py-2 font-mono font-medium text-slate-700 dark:text-[#93A4BE] w-44"
                          >
                            {key}
                          </th>
                          <td className="px-3.5 py-2 font-mono text-slate-900 dark:text-[#DCE4F0] tabular-nums">
                            {String(val)}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <th
                          scope="row"
                          className="bg-slate-50 dark:bg-[#0B111E] px-3.5 py-2 font-mono font-medium text-slate-700 dark:text-[#93A4BE] w-44"
                        >
                          atualizado_em
                        </th>
                        <td className="px-3.5 py-2 font-mono text-slate-900 dark:text-[#DCE4F0] tabular-nums">
                          {formatShortDate(selectedEntity.updatedAt)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#93A4BE]">
                  Vizinhos e relacionamentos navegáveis
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-slate-200 dark:border-[#26334D] p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F0] flex items-center gap-1.5">
                      <ArrowUp className="w-3.5 h-3.5 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
                      <span>Eixo vertical (níveis acima / abaixo)</span>
                    </div>
                    {verticalNeighbors.parents.length === 0 &&
                    verticalNeighbors.children.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-[#93A4BE]">
                        Nenhuma relação vertical direta registrada.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {verticalNeighbors.parents.map((parent) => (
                          <li key={parent.id}>
                            <button
                              type="button"
                              onClick={() => handleJumpToNeighbor(parent.id)}
                              className="w-full text-left rounded-md border border-slate-200 dark:border-[#26334D] px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-[#172236] transition-colors"
                            >
                              <div className="flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-[#60A5FA]">
                                <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span className="truncate">{parent.name}</span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-[#93A4BE] mt-0.5 truncate">
                                Subir para {parent.levelId} · {parent.path}
                              </div>
                            </button>
                          </li>
                        ))}
                        {verticalNeighbors.children.map((child) => (
                          <li key={child.id}>
                            <button
                              type="button"
                              onClick={() => handleJumpToNeighbor(child.id)}
                              className="w-full text-left rounded-md border border-slate-200 dark:border-[#26334D] px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-[#172236] transition-colors"
                            >
                              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-[#DCE4F0]">
                                <ArrowDown className="w-3 h-3 text-slate-600 dark:text-[#93A4BE] shrink-0" aria-hidden="true" />
                                <span className="truncate">{child.name}</span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-[#93A4BE] mt-0.5 truncate">
                                Descer para {child.levelId} · {child.path}
                              </div>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-[#26334D] p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F0] flex items-center gap-1.5">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-700 dark:text-[#34D399]" aria-hidden="true" />
                      <span>Eixo horizontal (relacionados laterais)</span>
                    </div>
                    {horizontalNeighbors.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-[#93A4BE]">
                        Nenhuma relação lateral direta registrada.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {horizontalNeighbors.map(({ entity: relEnt, relationType }) => (
                          <li key={`${relEnt.id}-${relationType}`}>
                            <button
                              type="button"
                              onClick={() => handleJumpToNeighbor(relEnt.id)}
                              className="w-full text-left rounded-md border border-slate-200 dark:border-[#26334D] px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-[#172236] transition-colors"
                            >
                              <div className="text-xs font-medium text-slate-900 dark:text-[#DCE4F0] truncate">
                                {relEnt.name}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-[#93A4BE] mt-0.5 truncate">
                                <span className="font-mono">{relationType}</span> · {relEnt.levelId}
                              </div>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
