import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Filter,
  GitCompare,
  Layers,
  RefreshCw,
  Search,
} from 'lucide-react';
import { fetchEngineBoard } from '../services/nexusClient';
import type { EngineBoardCard, EngineBoardColumn, EngineBoardData, WorkspaceSnapshot } from '../types/nexus';
import { formatDateTime } from '../utils/formatters';
import { filterAndConsolidateBoardEvents } from '../utils/visorTransforms';

interface PipelineBoardViewProps {
  workspace: WorkspaceSnapshot;
  onOpenPathInExplore: (fsPath: string) => void;
  onOpenPathInHistory: (fsPath: string) => void;
}

const STAGE_STYLE: Record<
  EngineBoardColumn['id'],
  { badge: string; border: string; labelShort: string }
> = {
  queued: {
    badge: 'bg-slate-100 text-slate-700 dark:bg-[#172236] dark:text-[#93A4BE]',
    border: 'border-slate-200 dark:border-[#26334D]',
    labelShort: 'T1 Fila',
  },
  l0_raw: {
    badge: 'bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
    border: 'border-sky-200/80 dark:border-sky-900/60',
    labelShort: 'L0 Raw',
  },
  l1_ast: {
    badge: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300',
    border: 'border-indigo-200/80 dark:border-indigo-900/60',
    labelShort: 'L1 AST',
  },
  l2_semantic: {
    badge: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    border: 'border-amber-200/80 dark:border-amber-900/60',
    labelShort: 'L2 Sem',
  },
  complete: {
    badge: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    border: 'border-emerald-200/80 dark:border-emerald-900/60',
    labelShort: 'T4+L3',
  },
  failed: {
    badge: 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
    border: 'border-rose-200/80 dark:border-rose-900/60',
    labelShort: 'Falha',
  },
};

function shortPath(fsPath: string): { file: string; dir: string } {
  const parts = fsPath.split('/');
  const file = parts.pop() || fsPath;
  const dir = parts.join('/');
  return { file, dir };
}

function KanbanCard({
  card,
  onExplore,
  onTimeline,
}: {
  card: EngineBoardCard;
  onExplore: (p: string) => void;
  onTimeline: (p: string) => void;
}) {
  const { file, dir } = shortPath(card.fs_path);
  return (
    <article className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] p-2.5 space-y-2 hover:border-blue-400/70 dark:hover:border-[#60A5FA]/60 transition-colors">
      <div className="min-w-0">
        <div
          className="text-xs font-mono font-semibold text-slate-900 dark:text-[#DCE4F0] truncate"
          title={card.fs_path}
        >
          {file}
        </div>
        {dir && (
          <div className="text-[10px] font-mono text-slate-500 dark:text-[#93A4BE] truncate" title={dir}>
            {dir}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
        {card.version != null && (
          <span className="rounded bg-slate-200/80 dark:bg-[#172236] px-1.5 py-0.5 text-slate-700 dark:text-[#DCE4F0]">
            v{card.version}
          </span>
        )}
        {card.stage !== 'failed' && card.stage !== 'queued' ? (
          <>
            <span className="rounded bg-white dark:bg-[#121A2B] border border-slate-200 dark:border-[#26334D] px-1.5 py-0.5 text-slate-600 dark:text-[#93A4BE]">
              L0:{card.l0_count}
            </span>
            <span className="rounded bg-white dark:bg-[#121A2B] border border-slate-200 dark:border-[#26334D] px-1.5 py-0.5 text-slate-600 dark:text-[#93A4BE]">
              L1:{card.l1_count}
            </span>
            <span className="rounded bg-white dark:bg-[#121A2B] border border-slate-200 dark:border-[#26334D] px-1.5 py-0.5 text-slate-600 dark:text-[#93A4BE]">
              L2:{card.l2_count}
            </span>
            <span className="rounded bg-white dark:bg-[#121A2B] border border-slate-200 dark:border-[#26334D] px-1.5 py-0.5 text-slate-600 dark:text-[#93A4BE]">
              T4:{card.l4_count}
            </span>
            {card.reflections_count > 0 && (
              <span className="rounded bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                L3:{card.reflections_count}
              </span>
            )}
          </>
        ) : (
          <span className="rounded bg-slate-200/70 dark:bg-[#172236] px-1.5 py-0.5 text-slate-700 dark:text-[#93A4BE]">
            tentativas: {card.attempts}
          </span>
        )}
      </div>

      {card.last_error && (
        <div
          className="rounded border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-2 py-1 text-[10px] font-mono text-rose-800 dark:text-rose-300 line-clamp-2"
          title={card.last_error}
        >
          {card.last_error}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-[#26334D]/70 text-[10px]">
        <span className="font-mono text-slate-500 dark:text-[#93A4BE] truncate">
          {card.updated_at ? formatDateTime(card.updated_at) : '—'}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onTimeline(card.fs_path)}
            className="inline-flex items-center gap-0.5 font-medium text-slate-600 dark:text-[#93A4BE] hover:text-blue-700 dark:hover:text-[#60A5FA]"
            title="Abrir na Matriz 2D T6"
          >
            <GitCompare className="w-3 h-3" aria-hidden="true" />
            <span>T6</span>
          </button>
          <button
            type="button"
            onClick={() => onExplore(card.fs_path)}
            className="inline-flex items-center gap-0.5 font-medium text-blue-700 dark:text-[#60A5FA] hover:underline"
            title="Inspecionar no Explorador"
          >
            <span>Traço</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}

export function PipelineBoardView({
  workspace,
  onOpenPathInExplore,
  onOpenPathInHistory,
}: PipelineBoardViewProps) {
  const [board, setBoard] = useState<EngineBoardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState('all');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [consolidateByPath, setConsolidateByPath] = useState(false);
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);

  const loadBoard = useCallback(
    async (signal?: AbortSignal) => {
      if (workspace.mode !== 'live') return;
      setLoading(true);
      setError(null);
      try {
        const data = await fetchEngineBoard({ limit: 15, project }, signal);
        setBoard(data);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Falha ao carregar o Kanban do pipeline.');
      } finally {
        setLoading(false);
      }
    },
    [workspace.mode, project],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadBoard(controller.signal);
    return () => controller.abort();
  }, [loadBoard]);

  useEffect(() => {
    if (!autoRefresh || workspace.mode !== 'live') return;
    const id = window.setInterval(() => {
      void loadBoard();
    }, 8000);
    return () => window.clearInterval(id);
  }, [autoRefresh, workspace.mode, loadBoard]);

  const filteredEvents = useMemo(
    () =>
      filterAndConsolidateBoardEvents(board, {
        stageFilter,
        pathSearch: searchTerm,
        consolidateByPath,
      }),
    [board, stageFilter, searchTerm, consolidateByPath],
  );

  const visibleColumns = useMemo(() => {
    const cols = board?.columns || [];
    if (stageFilter === 'all') return cols;
    return cols.filter((c) => c.id === stageFilter);
  }, [board, stageFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
            Pipeline (Kanban) & Feed Anti-Flood
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
            Fluxo proposicional da célula: <code>Fila T1 → L0 Raw → L1 AST → L2 Semântico → Completo T4+L3</code>, com falhas agrupadas por assinatura.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Filtrar projeto"
            value={project}
            onChange={(e) => setProject(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-[#DCE4F0]"
          >
            <option value="all">Todos os projetos</option>
            {(board?.projects || []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadBoard()}
            disabled={loading || workspace.mode !== 'live'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#172236] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            aria-pressed={autoRefresh}
            disabled={workspace.mode !== 'live'}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
              autoRefresh
                ? 'border-emerald-500/60 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] text-slate-700 dark:text-[#93A4BE]'
            }`}
          >
            Tempo real 8s: {autoRefresh ? 'on' : 'off'}
          </button>
        </div>
      </div>

      {workspace.mode !== 'live' && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 dark:border-[#26334D] bg-amber-50 dark:bg-[#172236] p-4 text-xs text-amber-900 dark:text-[#DCE4F0]"
        >
          O quadro Kanban consulta <code>GET /v1/trace/board</code> diretamente do <code>nexus-engine</code>. Ative o <strong>Modo Real</strong> para observar a fila e os blobs ao vivo.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs font-mono text-rose-800 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Stage funnel summary strip */}
      {board && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {board.columns.map((col) => {
            const active = stageFilter === col.id;
            const style = STAGE_STYLE[col.id];
            const completeTotal = board.columns.find((c) => c.id === 'complete')?.total ?? 0;
            const showPromotedHint =
              col.id === 'l2_semantic' && col.total === 0 && completeTotal > 0;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => setStageFilter(active ? 'all' : col.id)}
                aria-pressed={active}
                className={`text-left rounded-xl border p-3 transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-[#172236] dark:border-[#60A5FA]'
                    : `${style.border} bg-white dark:bg-[#121A2B] hover:bg-slate-50 dark:hover:bg-[#172236]/60`
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-600 dark:text-[#93A4BE]">
                  <span className="truncate">{col.label}</span>
                  {col.id === 'complete' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                  ) : col.id === 'failed' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-hidden="true" />
                  ) : (
                    <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-[#DCE4F0]">
                  {col.total.toLocaleString('pt-BR')}
                </div>
                <div className="text-[10px] font-mono text-slate-500 dark:text-[#93A4BE]">
                  {showPromotedHint
                    ? `0 aguardando L3 · ${completeTotal.toLocaleString('pt-BR')} em Completo (L2+L3)`
                    : `${col.cards.length} cartão(ões) visível(is)`}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Kanban Columns */}
      {loading && !board ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3" role="status" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 rounded-xl bg-slate-200/70 dark:bg-[#172236] animate-pulse" />
          ))}
        </div>
      ) : board ? (
        <section aria-label="Quadro Kanban do Pipeline" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleColumns.map((col) => {
            const style = STAGE_STYLE[col.id];
            const completeTotal = board.columns.find((c) => c.id === 'complete')?.total ?? 0;
            return (
              <div
                key={col.id}
                className={`rounded-xl border ${style.border} bg-white dark:bg-[#121A2B] flex flex-col max-h-[30rem]`}
              >
                <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-[#26334D] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-semibold ${style.badge}`}>
                      {style.labelShort}
                    </span>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0] truncate">
                      {col.label}
                    </h2>
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-[#DCE4F0]">
                    {col.total}
                  </span>
                </div>

                <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                  {col.cards.length === 0 ? (
                    <div className="py-8 px-3 text-center text-xs text-slate-500 dark:text-[#93A4BE]">
                      {col.id === 'l2_semantic' && completeTotal > 0
                        ? `Nenhum item aguardando L3 — ${completeTotal.toLocaleString('pt-BR')} blobs com L2 já foram promovidos para Completo (L2+L3).`
                        : 'Nenhum item recente nesta coluna.'}
                    </div>
                  ) : (
                    col.cards.map((card) => (
                      <KanbanCard
                        key={`${col.id}:${card.blob_id || card.fs_path}`}
                        card={card}
                        onExplore={onOpenPathInExplore}
                        onTimeline={onOpenPathInHistory}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ) : null}

      {/* Bottom Split: Grouped Failure Signatures + Anti-Flood Feed */}
      {board && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Grouped Failures */}
          <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                <AlertTriangle className="w-4 h-4 text-rose-500" aria-hidden="true" />
                <span>Falhas agrupadas por assinatura ({board.failure_groups.length})</span>
              </h2>
              <span className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                anti-flood
              </span>
            </div>

            {board.failure_groups.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-[#93A4BE] py-4">
                Nenhuma falha registrada na fila T1.
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {board.failure_groups.map((grp) => (
                  <div
                    key={grp.signature}
                    className="rounded-lg border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <code className="text-[11px] text-rose-900 dark:text-rose-200 break-words">
                        {grp.signature}
                      </code>
                      <span className="shrink-0 rounded-full bg-rose-600 text-white px-2 py-0.5 text-[10px] font-mono font-bold tabular-nums">
                        ×{grp.count}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-600 dark:text-[#93A4BE]">
                      <span>max tentativas: {grp.max_attempts}</span>
                      {grp.latest_at && <span>· último: {formatDateTime(grp.latest_at)}</span>}
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {grp.sample_paths.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => onOpenPathInExplore(p)}
                          className="rounded border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-1.5 py-0.5 text-[10px] font-mono text-blue-700 dark:text-[#60A5FA] hover:underline truncate max-w-full"
                          title={p}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Anti-Flood Real-Time Grouped Feed */}
          <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                <Clock className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span>Feed agrupado ({filteredEvents.length})</span>
              </h2>

              <button
                type="button"
                onClick={() => setConsolidateByPath((v) => !v)}
                aria-pressed={consolidateByPath}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                  consolidateByPath
                    ? 'border-blue-500/60 bg-blue-50 text-blue-800 dark:bg-[#172236] dark:text-[#60A5FA]'
                    : 'border-slate-300 dark:border-[#26334D] text-slate-600 dark:text-[#93A4BE]'
                }`}
              >
                <Filter className="w-3 h-3" aria-hidden="true" />
                <span>{consolidateByPath ? 'Por fs_path (1/arquivo)' : 'Por assinatura (anti-flood)'}</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filtrar feed por assinatura, projeto ou fs_path..."
                aria-label="Filtrar feed do pipeline"
                className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] pl-8 pr-3 py-1.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
              />
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {filteredEvents.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-[#93A4BE] py-4">
                  Nenhum evento corresponde aos filtros atuais.
                </div>
              ) : (
                filteredEvents.map((ev) => {
                  const isOpen = expandedGroupKey === ev.key;
                  const stageMeta =
                    STAGE_STYLE[ev.stage as EngineBoardColumn['id']] || STAGE_STYLE.queued;
                  return (
                    <div
                      key={ev.key}
                      className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] p-2.5 space-y-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedGroupKey(isOpen ? null : ev.key)}
                        aria-expanded={isOpen}
                        className="w-full text-left flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-semibold shrink-0 ${stageMeta.badge}`}>
                            {stageMeta.labelShort}
                          </span>
                          <span className="text-xs text-slate-800 dark:text-[#DCE4F0] truncate">
                            {ev.signature}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                          <span className="rounded-full bg-slate-200 dark:bg-[#172236] px-2 py-0.5 font-bold text-slate-800 dark:text-[#DCE4F0] tabular-nums">
                            ×{ev.count}
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-[#93A4BE]">
                        <span>{ev.project}</span>
                        <span>{ev.latest_at ? formatDateTime(ev.latest_at) : '—'}</span>
                      </div>

                      {isOpen && ev.sample_paths.length > 0 && (
                        <div className="pt-1.5 border-t border-slate-200 dark:border-[#26334D] flex flex-wrap gap-1.5">
                          {ev.sample_paths.map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => onOpenPathInExplore(p)}
                              className="rounded border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-1.5 py-0.5 text-[10px] font-mono text-blue-700 dark:text-[#60A5FA] hover:underline truncate max-w-full"
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
