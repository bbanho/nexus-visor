import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  GitCompare,
  Layers,
  Search,
  Sparkles,
} from 'lucide-react';
import { fetchEngineTrace } from '../services/nexusClient';
import type {
  EngineTraceChunkL0,
  EngineTraceData,
  NexusEntity,
  WorkspaceSnapshot,
} from '../types/nexus';

interface ExploreViewProps {
  workspace: WorkspaceSnapshot;
  targetPath: string;
  onTargetPathChange: (fsPath: string) => void;
  selectedEntityId: string | null;
  onSelectEntity: (entityId: string) => void;
  onOpenInHistory: (fsPath: string) => void;
  onOpenInPromptStudio: (entity: NexusEntity) => void;
  onOpenGatewayConfig: () => void;
  loading: boolean;
}

type LayerTab = 'l0' | 'l1' | 'l2' | 'l3' | 't4file';

interface NavBreadcrumb {
  kind: 'blob' | 'chunk';
  fsPath: string;
  chunkIndex?: number | null;
  chunkId?: string;
}

function baseName(fsPath: string): string {
  const parts = fsPath.split('/').filter(Boolean);
  return parts[parts.length - 1] || fsPath;
}

export function ExploreView({
  workspace,
  targetPath,
  onTargetPathChange,
  onSelectEntity,
  onOpenInHistory,
  onOpenInPromptStudio,
  onOpenGatewayConfig,
  loading: workspaceLoading,
}: ExploreViewProps) {
  const [searchInput, setSearchInput] = useState(targetPath || '');
  const [listFilter, setListFilter] = useState('');
  const [trace, setTrace] = useState<EngineTraceData | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [layerTab, setLayerTab] = useState<LayerTab>('l0');
  const [selectedChunk, setSelectedChunk] = useState<EngineTraceChunkL0 | null>(null);
  const [trail, setTrail] = useState<NavBreadcrumb[]>([]);

  const loadTrace = useCallback(
    async (pathOrId: string, opts?: { pushTrail?: boolean; resetChunk?: boolean }) => {
      const q = pathOrId.trim();
      if (!q) return;
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
      setTraceLoading(true);
      setTraceError(null);
      if (opts?.resetChunk !== false) setSelectedChunk(null);
      setSearchInput(q);
      try {
        const data = await fetchEngineTrace(
          isUuid ? { blobId: q, depth: 'topology' } : { path: q, depth: 'topology' },
        );
        if (!data.ok) {
          setTrace(null);
          setTraceError(`Não encontrado no Postgres: "${q}"`);
          return;
        }
        setTrace(data);
        const resolvedPath = data.summary?.fs_path || data.blob?.fs_path || q;
        onTargetPathChange(resolvedPath);
        setSearchInput(resolvedPath);
        if (data.blob?.id) onSelectEntity(data.blob.id);
        if (opts?.pushTrail !== false) {
          setTrail((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.kind === 'blob' && last.fsPath === resolvedPath) return prev;
            return [...prev.slice(-11), { kind: 'blob', fsPath: resolvedPath }];
          });
        }
      } catch (err) {
        setTrace(null);
        setTraceError(err instanceof Error ? err.message : 'Falha ao consultar /api/engine/trace.');
      } finally {
        setTraceLoading(false);
      }
    },
    [onTargetPathChange, onSelectEntity],
  );

  useEffect(() => {
    if (workspace.mode !== 'live') return;
    if (targetPath && trace?.summary?.fs_path !== targetPath) {
      void loadTrace(targetPath, { pushTrail: true, resetChunk: true });
    } else if (!targetPath && !trace && workspace.engineOverview?.recent_blobs?.[0]?.fs_path) {
      void loadTrace(workspace.engineOverview.recent_blobs[0].fs_path, {
        pushTrail: true,
        resetChunk: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.mode, targetPath]);

  const openChunk = (chunk: EngineTraceChunkL0) => {
    const fsPath = trace?.summary?.fs_path || trace?.blob?.fs_path || '';
    setSelectedChunk(chunk);
    if (fsPath) {
      setTrail((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.kind === 'chunk' && last.chunkId === chunk.id) return prev;
        return [
          ...prev.slice(-11),
          { kind: 'chunk', fsPath, chunkIndex: chunk.chunk_index, chunkId: chunk.id },
        ];
      });
    }
  };

  const handleBackToParentBlob = () => {
    setSelectedChunk(null);
    const fsPath = trace?.summary?.fs_path || trace?.blob?.fs_path || '';
    if (fsPath) {
      setTrail((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.kind === 'blob' && last.fsPath === fsPath) return prev;
        return [...prev.slice(-11), { kind: 'blob', fsPath }];
      });
    }
  };

  const handleGoBack = () => {
    if (trail.length < 2) return;
    const nextTrail = trail.slice(0, -1);
    const prevItem = nextTrail[nextTrail.length - 1];
    setTrail(nextTrail);
    if (prevItem.kind === 'chunk' && trace?.summary?.fs_path === prevItem.fsPath) {
      const found = (trace.layers?.l0 || []).find((c) => c.id === prevItem.chunkId) || null;
      setSelectedChunk(found);
      return;
    }
    void loadTrace(prevItem.fsPath, { pushTrail: false, resetChunk: true });
  };

  const sidebarItems = useMemo(() => {
    const items: Array<{ path: string; badge: string; failed?: boolean }> = [];
    const seen = new Set<string>();
    for (const b of workspace.engineOverview?.recent_blobs || []) {
      if (!b.fs_path || seen.has(b.fs_path)) continue;
      seen.add(b.fs_path);
      items.push({ path: b.fs_path, badge: `v${b.version ?? 1}` });
    }
    for (const f of workspace.engineOverview?.queue?.failed || []) {
      if (!f.fs_path || seen.has(f.fs_path)) continue;
      seen.add(f.fs_path);
      items.push({ path: f.fs_path, badge: 'failed', failed: true });
    }
    const q = listFilter.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => it.path.toLowerCase().includes(q));
  }, [workspace.engineOverview, listFilter]);

  const l0Chunks = trace?.layers?.l0 || [];
  const l1Items = trace?.layers?.l1 || [];
  const l2Items = trace?.layers?.l2 || [];
  const l4Items = trace?.layers?.l4 || [];
  const outgoing = trace?.topology?.outgoing || [];
  const incoming = trace?.topology?.incoming || [];
  const reflections = trace?.topology?.reflections || [];

  const selectedChunkPos = selectedChunk
    ? l0Chunks.findIndex((c) => c.id === selectedChunk.id)
    : -1;

  const syntheticPromptEntity: NexusEntity | null = trace?.summary
    ? {
        id: trace.blob?.id || trace.summary.fs_path,
        name: baseName(trace.summary.fs_path),
        path: trace.summary.fs_path,
        project: trace.blob?.project || 'nexus-platform',
        type: 'arquivo',
        levelId: trace.summary.l4_count > 0 ? 'T4-FILE' : trace.summary.l2_count > 0 ? 'L2' : trace.summary.l1_count > 0 ? 'L1' : 'L0',
        levelLabel: trace.summary.l4_count > 0 ? 'T4 · File Node' : 'L0–L2',
        levelOrder: trace.summary.l4_count > 0 ? 4 : 0,
        updatedAt: trace.blob?.last_ingested_at || new Date().toISOString(),
        summary: `stage=${trace.summary.stage} · L0:${trace.summary.l0_count} L1:${trace.summary.l1_count} L2:${trace.summary.l2_count} T4-FILE:${trace.summary.l4_count}`,
        attributes: {},
        relations: [],
        sourceOrigin: 'live',
      }
    : null;

  if (workspace.mode === 'demo') {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-[#DCE4F0]">
          Explorador de Linhagem (Chunk ↔ Blob ↔ Vizinho)
        </h1>
        <div className="rounded-xl border border-amber-200 dark:border-[#26334D] bg-amber-50 dark:bg-[#121A2B] p-6 text-sm text-amber-950 dark:text-[#DCE4F0] space-y-3">
          <p>
            O Explorador opera diretamente sobre os dados reais do Postgres (`GET /api/engine/trace`).
          </p>
          <button
            type="button"
            onClick={onOpenGatewayConfig}
            className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-2 text-xs font-medium text-white"
          >
            Conectar ao modo Live
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & real search */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
            Explorador de Linhagem e Vizinhança
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
            Navegue de <strong>L0 Chunk → Blob (T2/T4-FILE) → Vizinho T4 (Blob) → L0 Chunk</strong> com camadas reais.
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadTrace(searchInput, { pushTrail: true, resetChunk: true });
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="fs_path, trecho de caminho ou blob_id (UUID)"
            className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] pl-9 pr-3 py-2 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
          />
        </div>
        <button
          type="submit"
          disabled={traceLoading}
          className="rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
        >
          {traceLoading ? 'Buscando...' : 'Rastrear'}
        </button>
      </form>

      {/* Navigation Breadcrumb */}
      {trail.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-3 py-2 text-[11px] font-mono">
          <button
            type="button"
            onClick={handleGoBack}
            disabled={trail.length < 2}
            className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-[#26334D] px-2 py-0.5 text-slate-700 dark:text-[#DCE4F0] disabled:opacity-40 mr-1"
          >
            <ArrowLeft className="w-3 h-3" aria-hidden="true" />
            <span>Voltar</span>
          </button>
          {trail.map((item, idx) => (
            <span key={`${item.kind}-${item.fsPath}-${item.chunkId ?? idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && <span className="text-slate-400">→</span>}
              <button
                type="button"
                onClick={() => {
                  if (item.kind === 'chunk' && trace?.summary?.fs_path === item.fsPath) {
                    const found = l0Chunks.find((c) => c.id === item.chunkId) || null;
                    setSelectedChunk(found);
                  } else {
                    void loadTrace(item.fsPath, { pushTrail: false, resetChunk: true });
                  }
                }}
                className={`rounded px-1.5 py-0.5 ${
                  idx === trail.length - 1
                    ? 'bg-blue-50 dark:bg-[#172236] text-blue-700 dark:text-[#60A5FA] font-semibold'
                    : 'text-slate-600 dark:text-[#93A4BE] hover:underline'
                }`}
              >
                {item.kind === 'chunk'
                  ? `Chunk #${item.chunkIndex ?? '?'}`
                  : baseName(item.fsPath)}
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Sidebar: recent blobs & failures */}
        <aside className="lg:col-span-4 xl:col-span-3 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-3 space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-[#DCE4F0]">
            Amostra da célula ({sidebarItems.length})
          </div>
          <input
            type="text"
            value={listFilter}
            onChange={(e) => setListFilter(e.target.value)}
            placeholder="Filtrar lista..."
            className="w-full rounded border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-1 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
          />
          <div className="space-y-1 max-h-[62vh] overflow-y-auto">
            {sidebarItems.map((it) => {
              const active = trace?.summary?.fs_path === it.path;
              return (
                <button
                  key={it.path}
                  type="button"
                  onClick={() => void loadTrace(it.path, { pushTrail: true, resetChunk: true })}
                  className={`w-full text-left rounded-lg border px-2.5 py-2 text-[11px] font-mono break-all transition-colors ${
                    active
                      ? 'border-blue-500 bg-blue-50 dark:bg-[#172236] text-blue-900 dark:text-[#DCE4F0]'
                      : 'border-slate-200 dark:border-[#26334D] bg-slate-50/50 dark:bg-[#0B111E] text-slate-700 dark:text-[#93A4BE] hover:border-blue-400'
                  }`}
                >
                  <div className={it.failed ? 'text-rose-700 dark:text-rose-300' : ''}>
                    {baseName(it.path)}
                  </div>
                  <div className="text-[10px] opacity-75 truncate">{it.path}</div>
                  <span
                    className={`inline-block mt-0.5 text-[10px] ${
                      it.failed ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'
                    }`}
                  >
                    {it.badge}
                  </span>
                </button>
              );
            })}
            {!workspaceLoading && sidebarItems.length === 0 && (
              <div className="text-xs text-slate-500 p-2">Nenhum item na lista.</div>
            )}
          </div>
        </aside>

        {/* Inspector: Blob mode OR Chunk mode */}
        <section className="lg:col-span-8 xl:col-span-9 space-y-4">
          {traceError && (
            <div className="rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs font-mono text-rose-800 dark:text-rose-300">
              {traceError}
            </div>
          )}

          {!trace && !traceError && (
            <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-8 text-sm text-slate-500 dark:text-[#93A4BE]">
              {traceLoading
                ? 'Carregando trace do Postgres...'
                : 'Selecione um blob/falha na lista ao lado ou pesquise um fs_path acima.'}
            </div>
          )}

          {trace && trace.summary && selectedChunk && (
            /* CHUNK VIEW */
            <div className="rounded-xl border border-blue-300 dark:border-[#60A5FA]/50 bg-white dark:bg-[#121A2B] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleBackToParentBlob}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                >
                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Voltar ao Blob pai ({baseName(trace.summary.fs_path)})</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={selectedChunkPos <= 0}
                    onClick={() => openChunk(l0Chunks[selectedChunkPos - 1])}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-[#26334D] px-2.5 py-1 text-xs disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Chunk anterior</span>
                  </button>
                  <button
                    type="button"
                    disabled={selectedChunkPos < 0 || selectedChunkPos >= l0Chunks.length - 1}
                    onClick={() => openChunk(l0Chunks[selectedChunkPos + 1])}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-[#26334D] px-2.5 py-1 text-xs disabled:opacity-40"
                  >
                    <span>Próximo chunk</span>
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-mono text-blue-700 dark:text-[#60A5FA]">
                  L0 · Chunk #{selectedChunk.chunk_index ?? '?'} ({selectedChunkPos + 1}/{l0Chunks.length})
                </div>
                <h2 className="text-base font-bold font-mono text-slate-900 dark:text-[#DCE4F0] break-all">
                  {trace.summary.fs_path}
                </h2>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="rounded-full border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-0.5">
                  T2 id: {selectedChunk.id}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 ${
                    selectedChunk.has_embedding
                      ? 'border-emerald-400/50 text-emerald-700 dark:text-emerald-300'
                      : 'border-amber-400/50 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  T3: {selectedChunk.has_embedding ? 'embedded' : 'sem embedding'}
                </span>
                <span className="rounded-full border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-0.5">
                  {selectedChunk.content_bytes} bytes
                </span>
              </div>

              <pre className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 text-xs font-mono text-slate-900 dark:text-[#DCE4F0] whitespace-pre-wrap break-words">
                {selectedChunk.preview}
              </pre>

              {/* Quick jump to parent blob neighbors */}
              {(outgoing.length > 0 || incoming.length > 0) && (
                <div className="border-t border-slate-200 dark:border-[#26334D] pt-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-[#DCE4F0]">
                    Vizinhos T4 do Blob pai (saltar para outro Blob)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {outgoing.slice(0, 6).map((e, i) =>
                      e.target_fs_path ? (
                        <button
                          key={`co-${i}`}
                          type="button"
                          onClick={() =>
                            void loadTrace(e.target_fs_path!, { pushTrail: true, resetChunk: true })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1 text-[11px] font-mono hover:border-blue-400"
                        >
                          <ArrowRight className="w-3 h-3 text-blue-500" aria-hidden="true" />
                          <span>{baseName(e.target_fs_path)}</span>
                          <span className="opacity-60">({e.criteria})</span>
                        </button>
                      ) : null,
                    )}
                    {incoming.slice(0, 6).map((e, i) =>
                      e.source_fs_path ? (
                        <button
                          key={`ci-${i}`}
                          type="button"
                          onClick={() =>
                            void loadTrace(e.source_fs_path!, { pushTrail: true, resetChunk: true })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1 text-[11px] font-mono hover:border-blue-400"
                        >
                          <ArrowLeft className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                          <span>{baseName(e.source_fs_path)}</span>
                          <span className="opacity-60">({e.criteria})</span>
                        </button>
                      ) : null,
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {trace && trace.summary && !selectedChunk && (
            /* BLOB VIEW */
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span className="rounded border border-blue-400/50 bg-blue-50 dark:bg-[#172236] px-2 py-0.5 text-blue-700 dark:text-[#60A5FA]">
                        stage: {trace.summary.stage}
                      </span>
                      <span className="rounded border border-slate-200 dark:border-[#26334D] px-2 py-0.5 text-slate-600 dark:text-[#93A4BE]">
                        T6 v{trace.blob?.version ?? trace.summary.blob_version ?? '—'}
                      </span>
                      <span className="rounded border border-slate-200 dark:border-[#26334D] px-2 py-0.5 text-slate-600 dark:text-[#93A4BE]">
                        {trace.blob?.project || 'nexus-platform'}
                      </span>
                      {trace.queue && (
                        <span
                          className={`rounded border px-2 py-0.5 ${
                            trace.queue.status === 'failed'
                              ? 'border-rose-400/60 text-rose-700 dark:text-rose-300'
                              : 'border-emerald-400/50 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          T1 queue: {trace.queue.status} ({trace.queue.attempts})
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 text-base font-bold font-mono text-slate-900 dark:text-[#DCE4F0] break-all">
                      {trace.summary.fs_path}
                    </h2>
                    {trace.blob && (
                      <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-[#93A4BE] break-all">
                        T2 blob_id: {trace.blob.id}
                        {trace.blob.source_hash ? ` · hash: ${trace.blob.source_hash.slice(0, 12)}` : ''}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenInHistory(trace.summary!.fs_path)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-[#172236]"
                    >
                      <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Versões (T6)</span>
                    </button>
                    {syntheticPromptEntity && (
                      <button
                        type="button"
                        onClick={() => onOpenInPromptStudio(syntheticPromptEntity)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-[#172236]"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Prompt Studio</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Multiple fuzzy match pills */}
                {trace.matches && trace.matches.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                    <span className="text-slate-500">Correspondências:</span>
                    {trace.matches.slice(0, 8).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => void loadTrace(m, { pushTrail: true, resetChunk: true })}
                        className="rounded border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-0.5 hover:border-blue-400"
                      >
                        {m.split('/').slice(-2).join('/')}
                      </button>
                    ))}
                  </div>
                )}

                {trace.summary.last_error && (
                  <div className="rounded-lg border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs font-mono text-rose-800 dark:text-rose-300 whitespace-pre-wrap break-words">
                    last_error: {trace.summary.last_error}
                  </div>
                )}

                {/* Layer Tabs */}
                <div className="flex flex-wrap gap-1.5 border-t border-slate-200 dark:border-[#26334D] pt-3">
                  {(
                    [
                      ['l0', `L0 · Chunks (${trace.summary.l0_count})`],
                      ['l1', `L1 · AST (${trace.summary.l1_count})`],
                      ['l2', `L2 · Semântico (${trace.summary.l2_count})`],
                      ['l3', `L3 · Reflections (${reflections.length})`],
                      ['t4file', `T4 · File Node (${trace.summary.l4_count})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLayerTab(key)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-mono ${
                        layerTab === key
                          ? 'border-blue-500 bg-blue-50 dark:bg-[#172236] text-blue-800 dark:text-[#DCE4F0] font-semibold'
                          : 'border-slate-200 dark:border-[#26334D] text-slate-600 dark:text-[#93A4BE] hover:border-blue-400'
                      }`}
                    >
                      <Layers className="w-3 h-3" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {/* Active Layer Content */}
                <div className="space-y-2">
                  {layerTab === 'l0' &&
                    (l0Chunks.length === 0 ? (
                      <div className="text-xs text-slate-500">Sem chunks L0 para este blob.</div>
                    ) : (
                      <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                        {l0Chunks.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => openChunk(c)}
                            className="w-full text-left rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 hover:border-blue-500 transition-colors"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-[#93A4BE] mb-1">
                              <span>
                                L0 · Chunk #{c.chunk_index ?? '?'} · {c.content_bytes} B ·{' '}
                                {c.has_embedding ? 'T3 embedded' : 'sem embedding'}
                              </span>
                              <span className="text-blue-700 dark:text-[#60A5FA]">
                                Abrir chunk →
                              </span>
                            </div>
                            <pre className="text-[11px] font-mono text-slate-800 dark:text-[#DCE4F0] whitespace-pre-wrap break-words max-h-24 overflow-hidden">
                              {c.preview}
                            </pre>
                          </button>
                        ))}
                      </div>
                    ))}

                  {layerTab === 'l1' &&
                    (l1Items.length === 0 ? (
                      <div className="text-xs text-slate-500">Sem extração L1 (AST).</div>
                    ) : (
                      l1Items.map((it) => (
                        <div
                          key={it.id}
                          className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 space-y-1"
                        >
                          <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                            model={it.model_used || 'ast-grep'} ·{' '}
                            {it.has_embedding ? 'T3 embedded' : 'sem embedding'}
                          </div>
                          <pre className="max-h-96 overflow-auto text-[11px] font-mono whitespace-pre-wrap break-words">
                            {it.content}
                          </pre>
                        </div>
                      ))
                    ))}

                  {layerTab === 'l2' &&
                    (l2Items.length === 0 ? (
                      <div className="text-xs text-slate-500">Sem síntese semântica L2.</div>
                    ) : (
                      l2Items.map((it) => (
                        <div
                          key={it.id}
                          className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 space-y-1"
                        >
                          <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                            model={it.model_used || '—'} ·{' '}
                            {it.has_embedding ? 'T3 embedded' : 'sem embedding'}
                          </div>
                          <pre className="max-h-96 overflow-auto text-[11px] font-mono whitespace-pre-wrap break-words">
                            {it.content}
                          </pre>
                        </div>
                      ))
                    ))}

                  {layerTab === 'l3' &&
                    (reflections.length === 0 ? (
                      <div className="text-xs text-slate-500">Sem reflections L3 associadas.</div>
                    ) : (
                      reflections.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 space-y-1"
                        >
                          <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                            {r.insight_type || 'reflection'} · model={r.model_used || '—'}
                          </div>
                          <div className="text-xs text-slate-800 dark:text-[#DCE4F0] whitespace-pre-wrap">
                            {r.insight}
                          </div>
                        </div>
                      ))
                    ))}

                  {layerTab === 't4file' && (
                    <div className="space-y-2">
                      <p className="text-[11px] text-slate-500 dark:text-[#93A4BE]">
                        Posição <code>level=4</code> no grafo <strong>T4</strong> representa o nó de arquivo físico (File Node), distinto de abstração cognitiva L4.
                      </p>
                      <pre className="max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 text-[11px] font-mono whitespace-pre-wrap break-words">
                        {JSON.stringify(
                          { blob: trace.blob, queue: trace.queue, t4_file_nodes: l4Items },
                          null,
                          2,
                        )}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              {/* T4 1-hop Neighborhood */}
              <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  Vizinhança T4 (agent_links · 1-hop)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-mono text-slate-500 dark:text-[#93A4BE]">
                      Saída / Outgoing ({outgoing.length})
                    </div>
                    {outgoing.length === 0 ? (
                      <div className="text-xs text-slate-400">Nenhuma aresta de saída.</div>
                    ) : (
                      <div className="space-y-1.5 max-h-72 overflow-y-auto">
                        {outgoing.map((edge, idx) => (
                          <button
                            key={`out-${idx}`}
                            type="button"
                            disabled={!edge.target_fs_path}
                            onClick={() =>
                              edge.target_fs_path &&
                              void loadTrace(edge.target_fs_path, {
                                pushTrail: true,
                                resetChunk: true,
                              })
                            }
                            className="w-full text-left rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-2 hover:border-blue-400 disabled:opacity-50"
                          >
                            <div className="font-mono text-[11px] text-slate-900 dark:text-[#DCE4F0] break-all">
                              → {edge.target_fs_path || '(nó sem fs_path)'}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 dark:text-[#93A4BE]">
                              {edge.criteria} · w={edge.base_weight ?? '—'}
                              {edge.ast_validated ? ' · ast_ok' : ''}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-mono text-slate-500 dark:text-[#93A4BE]">
                      Entrada / Incoming ({incoming.length})
                    </div>
                    {incoming.length === 0 ? (
                      <div className="text-xs text-slate-400">Nenhuma aresta de entrada.</div>
                    ) : (
                      <div className="space-y-1.5 max-h-72 overflow-y-auto">
                        {incoming.map((edge, idx) => (
                          <button
                            key={`in-${idx}`}
                            type="button"
                            disabled={!edge.source_fs_path}
                            onClick={() =>
                              edge.source_fs_path &&
                              void loadTrace(edge.source_fs_path, {
                                pushTrail: true,
                                resetChunk: true,
                              })
                            }
                            className="w-full text-left rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-2 hover:border-blue-400 disabled:opacity-50"
                          >
                            <div className="font-mono text-[11px] text-slate-900 dark:text-[#DCE4F0] break-all">
                              ← {edge.source_fs_path || '(nó sem fs_path)'}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 dark:text-[#93A4BE]">
                              {edge.criteria} · w={edge.base_weight ?? '—'}
                            </div>
                          </button>
                        ))}
                      </div>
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
