import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  History,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { NexusEntity, WorkspaceSnapshot } from '../types/nexus';
import { formatShortDate } from '../utils/formatters';
import {
  filterEntities,
  getAvailableFilters,
  getHorizontalNeighbors,
  getVerticalNeighbors,
} from '../utils/nexusFilter';

interface ExploreViewProps {
  workspace: WorkspaceSnapshot;
  selectedEntityId: string | null;
  onSelectEntity: (entityId: string) => void;
  onOpenInAbstractions: (entityId: string) => void;
  onOpenInHistory: (entityId: string) => void;
  onOpenInPromptStudio: (entity: NexusEntity) => void;
  loading: boolean;
}

export function ExploreView({
  workspace,
  selectedEntityId,
  onSelectEntity,
  onOpenInAbstractions,
  onOpenInHistory,
  onOpenInPromptStudio,
  loading,
}: ExploreViewProps) {
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [trail, setTrail] = useState<string[]>([]);

  const filters = useMemo(
    () => getAvailableFilters(workspace.entities),
    [workspace.entities],
  );

  const filtered = useMemo(
    () =>
      filterEntities(workspace.entities, {
        query,
        project: projectFilter,
        type: typeFilter,
        levelId: levelFilter,
      }),
    [workspace.entities, query, projectFilter, typeFilter, levelFilter],
  );

  const selectedEntity = useMemo(() => {
    if (selectedEntityId) {
      return workspace.entities.find((e) => e.id === selectedEntityId) || null;
    }
    return filtered[0] || null;
  }, [workspace.entities, selectedEntityId, filtered]);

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

  const hasActiveFilters =
    query.trim() !== '' ||
    projectFilter !== 'all' ||
    typeFilter !== 'all' ||
    levelFilter !== 'all';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Explorar grafo de conhecimento
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Busque em linguagem natural, aplique filtros estruturais e navegue entre vizinhos e relações.
        </p>
      </div>

      {/* Search & Filters Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="relative">
          <label htmlFor="explore-search-input" className="sr-only">
            Busca em linguagem natural
          </label>
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="explore-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por conceito, arquivo, caminho ou relação (ex: idempotência, retry, webhook)..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label
              htmlFor="filter-project"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Projeto
            </label>
            <select
              id="filter-project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="all">Todos os projetos</option>
              {filters.projects.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-type"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Tipo
            </label>
            <select
              id="filter-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="all">Todos os tipos</option>
              {filters.types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-level"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nível de abstração
            </label>
            <select
              id="filter-level"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="all">Todos os níveis</option>
              {filters.levels.map((lvl) => (
                <option key={lvl.id} value={lvl.id}>
                  {lvl.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <span className="text-xs text-slate-500 tabular-nums">
              {filtered.length} resultado{filtered.length === 1 ? '' : 's'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setProjectFilter('all');
                  setTypeFilter('all');
                  setLevelFilter('all');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 underline"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Limpar filtros</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results & Detail Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Resultados da busca"
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden"
        >
          <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700">
            Entidades correspondentes
          </div>
          {loading && workspace.entities.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              Carregando entidades...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 space-y-2 text-sm text-slate-600">
              <p className="font-medium text-slate-900">
                Nenhuma entidade encontrada
              </p>
              <p className="text-xs">
                {workspace.entities.length === 0
                  ? 'Nenhuma entidade disponível no modo atual. Verifique a conexão ou o mapeamento de tools no adaptador.'
                  : 'Ajuste os termos de busca ou limpe os filtros aplicados.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
              {filtered.map((entity) => {
                const isSelected = selectedEntity?.id === entity.id;
                return (
                  <li key={entity.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setTrail([]);
                        onSelectEntity(entity.id);
                      }}
                      aria-current={isSelected ? 'true' : undefined}
                      className={`w-full text-left px-4 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                        isSelected
                          ? 'bg-blue-50/80'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {entity.name}
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums shrink-0">
                          {entity.relations.length} rel.
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs font-mono text-slate-600 truncate">
                        {entity.path}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span>{entity.levelId}</span>
                        <span aria-hidden="true">·</span>
                        <span>{entity.project}</span>
                        <span aria-hidden="true">·</span>
                        <span>{entity.type}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatShortDate(entity.updatedAt)}
                        </span>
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
          className="lg:col-span-7 rounded-xl border border-slate-200 bg-white"
        >
          {!selectedEntity ? (
            <div className="p-8 text-center text-sm text-slate-600">
              Selecione uma entidade na lista ao lado para inspecionar atributos e navegar pelas relações.
            </div>
          ) : (
            <div className="p-6 space-y-6">
              {trail.length > 0 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Voltar na trilha ({trail.length})</span>
                </button>
              )}

              <div className="space-y-4 border-b border-slate-200 pb-5">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                    <span>{selectedEntity.levelLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedEntity.project}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {selectedEntity.sourceOrigin === 'demo' ? 'Dado demo' : 'Dado real'}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-bold text-slate-900">
                    {selectedEntity.name}
                  </h2>
                  <div className="mt-1 text-xs font-mono text-slate-600 break-all">
                    {selectedEntity.path}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenInAbstractions(selectedEntity.id)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    Ver em Abstrações
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInHistory(selectedEntity.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <History className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Histórico</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInPromptStudio(selectedEntity)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Usar no Prompt Studio</span>
                  </button>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-1.5">
                  Resumo estrutural
                </h3>
                <p className="text-sm text-slate-800 leading-relaxed">
                  {selectedEntity.summary}
                </p>
              </div>

              {/* Attributes */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-2">
                  Atributos observados
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <tbody className="divide-y divide-slate-100">
                      {Object.entries(selectedEntity.attributes).map(([key, val]) => (
                        <tr key={key}>
                          <th
                            scope="row"
                            className="bg-slate-50 px-3.5 py-2 font-mono font-medium text-slate-700 w-44"
                          >
                            {key}
                          </th>
                          <td className="px-3.5 py-2 font-mono text-slate-900 tabular-nums">
                            {String(val)}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <th
                          scope="row"
                          className="bg-slate-50 px-3.5 py-2 font-mono font-medium text-slate-700 w-44"
                        >
                          atualizado_em
                        </th>
                        <td className="px-3.5 py-2 font-mono text-slate-900 tabular-nums">
                          {formatShortDate(selectedEntity.updatedAt)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Navigable Neighbors separated by Vertical & Horizontal */}
              <div className="space-y-4">
                <h3 className="text-xs font-semibold text-slate-500">
                  Vizinhos e relacionamentos navegáveis
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-slate-200 p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <ArrowUp className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                      <span>Eixo vertical (níveis acima / abaixo)</span>
                    </div>
                    {verticalNeighbors.parents.length === 0 &&
                    verticalNeighbors.children.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Nenhuma relação vertical direta registrada.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {verticalNeighbors.parents.map((parent) => (
                          <li key={parent.id}>
                            <button
                              type="button"
                              onClick={() => handleJumpToNeighbor(parent.id)}
                              className="w-full text-left rounded-md border border-slate-200 px-2.5 py-2 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              <div className="flex items-center gap-1.5 text-xs font-medium text-blue-700">
                                <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span className="truncate">{parent.name}</span>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 truncate">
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
                              className="w-full text-left rounded-md border border-slate-200 px-2.5 py-2 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900">
                                <ArrowDown className="w-3 h-3 text-slate-600 shrink-0" aria-hidden="true" />
                                <span className="truncate">{child.name}</span>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 truncate">
                                Descer para {child.levelId} · {child.path}
                              </div>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span>Eixo horizontal (relacionados laterais)</span>
                    </div>
                    {horizontalNeighbors.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Nenhuma relação lateral direta registrada.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {horizontalNeighbors.map(({ entity: relEnt, relationType }) => (
                          <li key={`${relEnt.id}-${relationType}`}>
                            <button
                              type="button"
                              onClick={() => handleJumpToNeighbor(relEnt.id)}
                              className="w-full text-left rounded-md border border-slate-200 px-2.5 py-2 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              <div className="text-xs font-medium text-slate-900 truncate">
                                {relEnt.name}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 truncate">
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
