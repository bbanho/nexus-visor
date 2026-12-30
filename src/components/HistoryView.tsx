import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  GitCompare,
  History,
  Layers,
  Search,
} from 'lucide-react';
import { fetchEngineTimeline } from '../services/nexusClient';
import type {
  EngineTimelineData,
  EngineTimelineVersion,
  McpToolDefinition,
  TimelineLayerKey,
  WorkspaceSnapshot,
} from '../types/nexus';
import { formatDateTime } from '../utils/formatters';
import { compareEntityVersions } from '../utils/nexusDiff';
import { computeLayerDiff } from '../utils/visorTransforms';

interface HistoryViewProps {
  workspace: WorkspaceSnapshot;
  targetPath: string;
  onTargetPathChange: (fsPath: string) => void;
  onOpenPathInExplore: (fsPath: string) => void;
  onExecuteTool: (
    tool: McpToolDefinition,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; output: unknown; errorMessage?: string; latencyMs: number }>;
}

const LAYER_ROWS: Array<{ key: TimelineLayerKey; label: string; hint: string }> = [
  { key: 'l0', label: 'L0 Raw', hint: 'Chunks & embeddings' },
  { key: 'l1', label: 'L1 AST', hint: 'Estrutura sintática' },
  { key: 'l2', label: 'L2 Semântico', hint: 'Síntese semântica' },
  { key: 'l3', label: 'L3 Reflections', hint: 'Insights arquiteturais' },
  { key: 't4_file', label: 'T4-FILE', hint: 'Arestas agent_links' },
];

function renderUnifiedDiff(raw: string) {
  return raw.split('\n').map((line, i) => {
    let cls = 'text-slate-700 dark:text-[#DCE4F0]';
    if (line.startsWith('+') && !line.startsWith('+++')) {
      cls = 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300';
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      cls = 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300';
    } else if (line.startsWith('@@')) {
      cls = 'text-blue-700 dark:text-[#60A5FA] font-semibold';
    }
    return (
      <div key={i} className={`px-2 ${cls}`}>
        {line || ' '}
      </div>
    );
  });
}

function cellSummary(v: EngineTimelineVersion, layer: TimelineLayerKey): {
  present: boolean;
  primary: string;
  secondary: string;
} {
  if (layer === 'l0') {
    const { count, embedded, total_bytes } = v.layers.l0;
    return {
      present: count > 0,
      primary: count > 0 ? `${count} chunk(s)` : '—',
      secondary: count > 0 ? `emb:${embedded} · ${Math.round(total_bytes / 1024 * 10) / 10}KB` : 'vazio',
    };
  }
  if (layer === 'l1') {
    const { count, embedded } = v.layers.l1;
    return {
      present: count > 0,
      primary: count > 0 ? 'AST ✓' : '—',
      secondary: count > 0 ? `emb:${embedded}` : 'sem L1',
    };
  }
  if (layer === 'l2') {
    const { count, model_used } = v.layers.l2;
    return {
      present: count > 0,
      primary: count > 0 ? 'L2 ✓' : '—',
      secondary: count > 0 ? model_used || 'semântico' : 'sem L2',
    };
  }
  if (layer === 'l3') {
    const { count } = v.layers.l3;
    return {
      present: count > 0,
      primary: count > 0 ? `${count} refl.` : '—',
      secondary: count > 0 ? 'L3 síntese' : 'sem L3',
    };
  }
  const { count, edges_out, edges_in } = v.layers.t4_file;
  const present = count > 0 || edges_out.length > 0 || edges_in.length > 0;
  return {
    present,
    primary: present ? `${edges_out.length}↗ / ${edges_in.length}↙` : '—',
    secondary: count > 0 ? 'T4-FILE ✓' : 'sem T4',
  };
}

export function HistoryView({
  workspace,
  targetPath,
  onTargetPathChange,
  onOpenPathInExplore,
  onExecuteTool,
}: HistoryViewProps) {
  const [pathInput, setPathInput] = useState(
    targetPath || workspace.entities[0]?.path || '',
  );
  const [timeline, setTimeline] = useState<EngineTimelineData | null>(null);
  const [timelineBusy, setTimelineBusy] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);

  const [selectedCell, setSelectedCell] = useState<{
    blobId: string;
    layer: TimelineLayerKey;
  } | null>(null);

  const [diffLayer, setDiffLayer] = useState<TimelineLayerKey>('l2');
  const [v1BlobId, setV1BlobId] = useState('');
  const [v2BlobId, setV2BlobId] = useState('');

  const [mcpDiffBusy, setMcpDiffBusy] = useState(false);
  const [mcpDiffText, setMcpDiffText] = useState<string | null>(null);
  const [mcpDiffError, setMcpDiffError] = useState<string | null>(null);

  // Side-by-side snapshot/attribute comparator (works across any two loaded blobs)
  const [snapAId, setSnapAId] = useState('');
  const [snapBId, setSnapBId] = useState('');

  const lastLoadedPathRef = useRef<string>('');
  const diffTool = workspace.tools.find((t) => t.name === 'nexus_diff') || null;

  useEffect(() => {
    if (targetPath && targetPath !== pathInput) {
      setPathInput(targetPath);
    }
  }, [targetPath]);

  const loadTimeline = useCallback(
    async (fsPath: string, signal?: AbortSignal) => {
      const trimmed = fsPath.trim();
      if (!trimmed || workspace.mode !== 'live') return;
      lastLoadedPathRef.current = trimmed;
      setTimelineBusy(true);
      setTimelineError(null);
      setMcpDiffText(null);
      setMcpDiffError(null);
      if (trimmed !== targetPath) {
        onTargetPathChange(trimmed);
      }
      try {
        const data = await fetchEngineTimeline(trimmed, signal);
        if (!data.ok || !data.versions || data.versions.length === 0) {
          setTimeline(null);
          setTimelineError(data.error || `Nenhuma versão encontrada para "${trimmed}".`);
          return;
        }
        setTimeline(data);
        const latest = data.versions[data.versions.length - 1];
        setSelectedCell({ blobId: latest.blob_id, layer: 'l2' });
        if (data.versions.length >= 2) {
          setV1BlobId(data.versions[data.versions.length - 2].blob_id);
          setV2BlobId(latest.blob_id);
        } else {
          setV1BlobId(latest.blob_id);
          setV2BlobId(latest.blob_id);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setTimelineError(err instanceof Error ? err.message : 'Erro ao consultar /api/engine/timeline.');
        setTimeline(null);
      } finally {
        setTimelineBusy(false);
      }
    },
    [workspace.mode, targetPath, onTargetPathChange],
  );

  useEffect(() => {
    const candidate = (targetPath || pathInput || workspace.entities[0]?.path || '').trim();
    if (workspace.mode !== 'live' || !candidate) return;
    if (lastLoadedPathRef.current === candidate) return;
    if (!pathInput.trim()) {
      setPathInput(candidate);
    }
    const controller = new AbortController();
    void loadTimeline(candidate, controller.signal);
    return () => controller.abort();
  }, [workspace.mode, targetPath, workspace.entities, loadTimeline]);

  const inspectedVersion = useMemo(() => {
    if (!timeline || !selectedCell) return null;
    return timeline.versions.find((v) => v.blob_id === selectedCell.blobId) || null;
  }, [timeline, selectedCell]);

  const diffVersionA = useMemo(
    () => timeline?.versions.find((v) => v.blob_id === v1BlobId) || null,
    [timeline, v1BlobId],
  );
  const diffVersionB = useMemo(
    () => timeline?.versions.find((v) => v.blob_id === v2BlobId) || null,
    [timeline, v2BlobId],
  );

  const layerDiff = useMemo(() => {
    if (!diffVersionA || !diffVersionB) return null;
    return computeLayerDiff(diffLayer, diffVersionA, diffVersionB);
  }, [diffLayer, diffVersionA, diffVersionB]);

  const handleRunMcpDiff = async () => {
    const activePath = timeline?.fs_path || pathInput.trim();
    if (!diffTool || !activePath || !diffVersionA || !diffVersionB) return;
    setMcpDiffBusy(true);
    setMcpDiffError(null);
    try {
      const res = await onExecuteTool(diffTool, {
        path: activePath,
        v1: diffVersionA.version,
        v2: diffVersionB.version,
      });
      if (!res.ok) {
        setMcpDiffError(res.errorMessage || 'Erro ao chamar nexus_diff.');
        setMcpDiffText(null);
        return;
      }
      const raw =
        typeof res.output === 'string'
          ? res.output
          : (res.output as { diff?: string })?.diff || JSON.stringify(res.output, null, 2);
      setMcpDiffText(raw);
    } finally {
      setMcpDiffBusy(false);
    }
  };

  const snapA =
    workspace.snapshots.find((s) => `${s.entityId}:${s.versionId}` === snapAId) ||
    workspace.snapshots[0] ||
    null;
  const snapB =
    workspace.snapshots.find((s) => `${s.entityId}:${s.versionId}` === snapBId) ||
    workspace.snapshots[Math.min(1, Math.max(0, workspace.snapshots.length - 1))] ||
    null;

  const attrDiff = useMemo(() => {
    if (!snapA || !snapB) return null;
    return compareEntityVersions(snapA, snapB);
  }, [snapA, snapB]);

  const entityById = useMemo(
    () => new Map(workspace.entities.map((e) => [e.id, e])),
    [workspace.entities],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
          Histórico 2D — T6 Tempo × Camadas (L0–L3 + T4-FILE)
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
          Inspecione cada versão de um arquivo no eixo X contra todas as camadas de abstração no eixo Y e compare mudanças por camada.
        </p>
      </div>

      {/* Path Lookup */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
            <History className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <span>Selecionar entidade (fs_path)</span>
          </h2>
          {(timeline?.fs_path || pathInput.trim()) && (
            <button
              type="button"
              onClick={() => onOpenPathInExplore(timeline?.fs_path || pathInput.trim())}
              className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-[#60A5FA] hover:underline"
            >
              <span>Abrir no Explorador</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadTimeline(pathInput);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              placeholder="fs_path completo ou trecho (ex: trace.rs, AGENTS.md)"
              aria-label="Caminho fs_path para linha do tempo 2D"
              className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] pl-9 pr-3 py-2 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
            />
          </div>
          <button
            type="submit"
            disabled={workspace.mode !== 'live' || timelineBusy || !pathInput.trim()}
            className="rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            {timelineBusy ? 'Carregando matriz...' : 'Carregar matriz 2D'}
          </button>
        </form>

        {workspace.entities.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 dark:text-[#93A4BE] mr-1">Recentes:</span>
            {workspace.entities.slice(0, 6).map((ent) => (
              <button
                key={ent.id}
                type="button"
                onClick={() => {
                  setPathInput(ent.path);
                  void loadTimeline(ent.path);
                }}
                className="rounded-md border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-0.5 font-mono text-slate-700 dark:text-[#DCE4F0] hover:border-blue-400 truncate max-w-[16rem]"
                title={ent.path}
              >
                {ent.name}
              </button>
            ))}
          </div>
        )}

        {workspace.mode !== 'live' && (
          <div role="status" className="text-xs text-amber-700 dark:text-amber-300">
            Ative o <strong>Modo Real</strong> para carregar a matriz 2D via <code>GET /v1/trace/timeline</code>.
          </div>
        )}

        {timelineError && (
          <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs font-mono text-rose-800 dark:text-rose-300">
            {timelineError}
          </div>
        )}

        {timeline?.matches && timeline.matches.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 dark:text-[#93A4BE]">Outras correspondências:</span>
            {timeline.matches.slice(0, 6).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setPathInput(m);
                  void loadTimeline(m);
                }}
                className="rounded border border-slate-200 dark:border-[#26334D] px-2 py-0.5 font-mono text-blue-700 dark:text-[#60A5FA] hover:underline"
              >
                {m}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 2D Matrix: T6 Versions (X) × Abstraction Layers (Y) */}
      {timeline && timeline.versions.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                <Layers className="w-4 h-4 text-blue-500" aria-hidden="true" />
                <span>Matriz 2D: {timeline.fs_path}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#93A4BE]">
                {timeline.versions.length} versão(ões) em T6 · clique em qualquer célula para inspecionar o conteúdo daquela camada naquela versão.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-20 bg-white dark:bg-[#121A2B] text-left p-2.5 border-b border-r border-slate-200 dark:border-[#26334D] font-mono text-[11px] text-slate-500 dark:text-[#93A4BE] min-w-[10rem]"
                  >
                    Camada \ Versão (T6)
                  </th>
                  {timeline.versions.map((ver) => (
                    <th
                      key={ver.blob_id}
                      scope="col"
                      className="text-left p-2.5 border-b border-slate-200 dark:border-[#26334D] min-w-[9.5rem]"
                    >
                      <div className="flex items-center gap-1.5 font-mono">
                        <span className="font-bold text-slate-900 dark:text-[#DCE4F0]">v{ver.version}</span>
                        {ver.is_current && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />
                            atual
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono font-normal text-slate-500 dark:text-[#93A4BE] mt-0.5">
                        {ver.last_ingested_at ? formatDateTime(ver.last_ingested_at) : ver.blob_id.slice(0, 8)}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {LAYER_ROWS.map((row, rowIdx) => {
                  const rowBorderClass =
                    rowIdx < LAYER_ROWS.length - 1
                      ? 'border-b border-b-slate-100 dark:border-b-[#26334D]/70'
                      : '';
                  return (
                    <tr key={row.key}>
                      <th
                        scope="row"
                        className={`sticky left-0 z-10 bg-white dark:bg-[#121A2B] border-r border-r-slate-200 dark:border-r-[#26334D] ${rowBorderClass} p-2.5 align-middle text-left font-normal`}
                      >
                        <div className="font-mono font-semibold text-slate-800 dark:text-[#DCE4F0]">
                          {row.label}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-[#93A4BE]">
                          {row.hint}
                        </div>
                      </th>
                      {timeline.versions.map((ver) => {
                        const info = cellSummary(ver, row.key);
                        const isSelected =
                          selectedCell?.blobId === ver.blob_id && selectedCell?.layer === row.key;
                        return (
                          <td
                            key={`${row.key}:${ver.blob_id}`}
                            className={`p-1.5 ${rowBorderClass}`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCell({ blobId: ver.blob_id, layer: row.key });
                                setDiffLayer(row.key);
                              }}
                              aria-pressed={isSelected}
                              className={`w-full text-left rounded-lg border px-2.5 py-2 transition-colors ${
                                isSelected
                                  ? 'border-blue-500 bg-blue-50 dark:bg-[#172236] dark:border-[#60A5FA]'
                                  : info.present
                                    ? 'border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] hover:border-blue-400/70'
                                    : 'border-dashed border-slate-200 dark:border-[#26334D]/60 bg-transparent opacity-60 hover:opacity-100'
                              }`}
                            >
                              <div className="font-mono text-[11px] font-semibold text-slate-900 dark:text-[#DCE4F0]">
                                {info.primary}
                              </div>
                              <div className="font-mono text-[10px] text-slate-500 dark:text-[#93A4BE] truncate">
                                {info.secondary}
                              </div>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Cell Inspector */}
          {inspectedVersion && selectedCell && (
            <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  Inspetor: v{inspectedVersion.version} · {LAYER_ROWS.find((r) => r.key === selectedCell.layer)?.label}
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-[#93A4BE]">
                  blob {inspectedVersion.blob_id.slice(0, 8)} · hash {inspectedVersion.content_hash?.slice(0, 10) || '—'}
                </span>
              </div>

              {selectedCell.layer === 'l0' && (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {inspectedVersion.layers.l0.chunks.length === 0 ? (
                    <div className="text-xs text-slate-500">Sem chunks L0 nesta versão.</div>
                  ) : (
                    inspectedVersion.layers.l0.chunks.map((c, idx) => (
                      <div key={c.id || idx} className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-2.5 text-xs">
                        <div className="flex items-center justify-between font-mono text-[10px] text-slate-500 mb-1">
                          <span>chunk #{c.chunk_index ?? idx} · {c.content_bytes} B</span>
                          <span>embedding: {c.has_embedding ? 'sim' : 'não'}</span>
                        </div>
                        <pre className="font-mono text-[11px] whitespace-pre-wrap break-words text-slate-800 dark:text-[#DCE4F0]">
                          {c.preview}
                        </pre>
                      </div>
                    ))
                  )}
                </div>
              )}

              {selectedCell.layer === 'l1' && (
                <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-3 text-[11px] font-mono whitespace-pre-wrap break-words text-slate-800 dark:text-[#DCE4F0]">
                  {inspectedVersion.layers.l1.content || 'Sem síntese L1 AST nesta versão.'}
                </pre>
              )}

              {selectedCell.layer === 'l2' && (
                <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-3 text-[11px] font-mono whitespace-pre-wrap break-words text-slate-800 dark:text-[#DCE4F0]">
                  {inspectedVersion.layers.l2.content || 'Sem síntese L2 Semântica nesta versão.'}
                </pre>
              )}

              {selectedCell.layer === 'l3' && (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {inspectedVersion.layers.l3.items.length === 0 ? (
                    <div className="text-xs text-slate-500">Nenhuma reflection L3 vinculada a esta versão.</div>
                  ) : (
                    inspectedVersion.layers.l3.items.map((item) => (
                      <div key={item.id} className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between font-mono text-[10px] text-slate-500">
                          <span>{item.insight_type || 'reflection'} · {item.model_used || 'L3'}</span>
                          <span>{item.created_at ? formatDateTime(item.created_at) : ''}</span>
                        </div>
                        <p className="text-slate-800 dark:text-[#DCE4F0] whitespace-pre-wrap">{item.insight}</p>
                      </div>
                    ))
                  )}
                </div>
              )}

              {selectedCell.layer === 't4_file' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-[#DCE4F0]">
                      Arestas de saída ({inspectedVersion.layers.t4_file.edges_out.length})
                    </div>
                    {inspectedVersion.layers.t4_file.edges_out.length === 0 ? (
                      <div className="text-slate-500">Nenhuma aresta de saída.</div>
                    ) : (
                      inspectedVersion.layers.t4_file.edges_out.map((e, i) => (
                        <div key={i} className="rounded border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-2.5 py-1.5 font-mono text-[11px]">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold">{e.criteria}</span>
                            <span className="text-slate-500">
                              {e.ast_validated === true ? 'AST✓' : e.ast_validated === false ? 'AST✗' : ''}
                            </span>
                          </div>
                          {e.target_fs_path ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPathInput(e.target_fs_path!);
                                void loadTimeline(e.target_fs_path!);
                              }}
                              className="text-left text-blue-700 dark:text-[#60A5FA] hover:underline truncate max-w-full block"
                              title={`Abrir matriz 2D de ${e.target_fs_path}`}
                            >
                              → {e.target_fs_path}
                            </button>
                          ) : (
                            <div className="text-slate-500 truncate">→ —</div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-[#DCE4F0]">
                      Arestas de entrada ({inspectedVersion.layers.t4_file.edges_in.length})
                    </div>
                    {inspectedVersion.layers.t4_file.edges_in.length === 0 ? (
                      <div className="text-slate-500">Nenhuma aresta de entrada.</div>
                    ) : (
                      inspectedVersion.layers.t4_file.edges_in.map((e, i) => (
                        <div key={i} className="rounded border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-2.5 py-1.5 font-mono text-[11px]">
                          <div className="font-semibold">{e.criteria}</div>
                          {e.source_fs_path ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPathInput(e.source_fs_path!);
                                void loadTimeline(e.source_fs_path!);
                              }}
                              className="text-left text-blue-700 dark:text-[#60A5FA] hover:underline truncate max-w-full block"
                              title={`Abrir matriz 2D de ${e.source_fs_path}`}
                            >
                              ← {e.source_fs_path}
                            </button>
                          ) : (
                            <div className="text-slate-500 truncate">← —</div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Per-Layer Diff between vA and vB */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#26334D] space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs space-y-1">
                <span className="block font-mono text-[11px] text-slate-500">Versão A</span>
                <select
                  value={v1BlobId}
                  onChange={(e) => setV1BlobId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono"
                >
                  {timeline.versions.map((ver) => (
                    <option key={`va-${ver.blob_id}`} value={ver.blob_id}>
                      v{ver.version} · {ver.blob_id.slice(0, 6)} {ver.is_current ? '(atual)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs space-y-1">
                <span className="block font-mono text-[11px] text-slate-500">Versão B</span>
                <select
                  value={v2BlobId}
                  onChange={(e) => setV2BlobId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono"
                >
                  {timeline.versions.map((ver) => (
                    <option key={`vb-${ver.blob_id}`} value={ver.blob_id}>
                      v{ver.version} · {ver.blob_id.slice(0, 6)} {ver.is_current ? '(atual)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs space-y-1">
                <span className="block font-mono text-[11px] text-slate-500">Camada do diff</span>
                <select
                  value={diffLayer}
                  onChange={(e) => setDiffLayer(e.target.value as TimelineLayerKey)}
                  className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono"
                >
                  {LAYER_ROWS.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>

              {diffLayer === 'l0' && diffTool && (
                <button
                  type="button"
                  disabled={mcpDiffBusy || !diffVersionA || !diffVersionB}
                  onClick={() => void handleRunMcpDiff()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-[#172236] disabled:opacity-40"
                >
                  <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{mcpDiffBusy ? 'Comparando...' : 'Diff L0 completo (nexus_diff)'}</span>
                </button>
              )}
            </div>

            {layerDiff && (
              <div className="space-y-2">
                <div className="text-xs font-mono text-slate-600 dark:text-[#93A4BE]">
                  {layerDiff.summary}
                </div>
                <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] py-2 font-mono text-[11px]">
                  {layerDiff.lines.length === 0 ? (
                    <div className="px-3 py-2 text-slate-500">Sem conteúdo nesta camada para as versões selecionadas.</div>
                  ) : (
                    layerDiff.lines.map((line, i) => (
                      <div
                        key={i}
                        className={`px-2.5 py-0.5 whitespace-pre-wrap break-words ${
                          line.kind === 'added'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                            : line.kind === 'removed'
                              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
                              : 'text-slate-700 dark:text-[#DCE4F0]'
                        }`}
                      >
                        <span className="select-none mr-2 opacity-60">
                          {line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '}
                        </span>
                        {line.text || ' '}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {mcpDiffError && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs font-mono text-rose-800 dark:text-rose-300">
                {mcpDiffError}
              </div>
            )}
            {mcpDiffText !== null && (
              <div className="space-y-1">
                <div className="text-[11px] font-mono text-slate-500">Saída completa de nexus_diff (L0):</div>
                <div className="max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] py-2 font-mono text-[11px] whitespace-pre">
                  {renderUnifiedDiff(mcpDiffText)}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Side-by-side Attribute & T4 Relation Comparator across any 2 loaded blobs */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
          Comparador de atributos e vizinhança T4 (entre quaisquer 2 blobs carregados)
        </h2>
        {workspace.snapshots.length < 2 ? (
          <div className="text-xs text-slate-500">
            Carregue pelo menos 2 snapshots no modo Live para comparar lado a lado.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs">
                <span className="font-mono text-slate-500">Snapshot A</span>
                <select
                  value={`${snapA?.entityId}:${snapA?.versionId}`}
                  onChange={(e) => setSnapAId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono"
                >
                  {workspace.snapshots.map((s) => {
                    const ent = entityById.get(s.entityId);
                    return (
                      <option key={`a-${s.entityId}:${s.versionId}`} value={`${s.entityId}:${s.versionId}`}>
                        {ent?.path || s.entityId} ({s.versionId})
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-mono text-slate-500">Snapshot B</span>
                <select
                  value={`${snapB?.entityId}:${snapB?.versionId}`}
                  onChange={(e) => setSnapBId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono"
                >
                  {workspace.snapshots.map((s) => {
                    const ent = entityById.get(s.entityId);
                    return (
                      <option key={`b-${s.entityId}:${s.versionId}`} value={`${s.entityId}:${s.versionId}`}>
                        {ent?.path || s.entityId} ({s.versionId})
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>

            {attrDiff && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-[#DCE4F0]">
                    Atributos ({attrDiff.attributeDiffs.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-[#26334D] rounded-lg border border-slate-200 dark:border-[#26334D]">
                    {attrDiff.attributeDiffs.map((ch) => (
                      <div key={ch.key} className="px-2.5 py-1.5 font-mono text-[11px] flex flex-wrap justify-between gap-2">
                        <span className="font-semibold">{ch.key}</span>
                        <span
                          className={
                            ch.status === 'changed'
                              ? 'text-amber-700 dark:text-amber-300'
                              : ch.status === 'added'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : ch.status === 'removed'
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : 'text-slate-500'
                          }
                        >
                          {ch.status === 'changed'
                            ? `${String(ch.before)} → ${String(ch.after)}`
                            : ch.status === 'added'
                              ? `+ ${String(ch.after)}`
                              : ch.status === 'removed'
                                ? `- ${String(ch.before)}`
                                : String(ch.after)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-[#DCE4F0]">
                    Arestas T4 (+{attrDiff.relationsAdded.length} / -{attrDiff.relationsRemoved.length} / ={attrDiff.relationsPreserved.length})
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-[#26334D] rounded-lg border border-slate-200 dark:border-[#26334D]">
                    {attrDiff.relationsAdded.length === 0 &&
                    attrDiff.relationsRemoved.length === 0 &&
                    attrDiff.relationsPreserved.length === 0 ? (
                      <div className="p-2.5 text-slate-500">Sem arestas nos snapshots selecionados.</div>
                    ) : (
                      [
                        ...attrDiff.relationsAdded.map((rel) => ({ rel, status: 'added' as const })),
                        ...attrDiff.relationsRemoved.map((rel) => ({ rel, status: 'removed' as const })),
                        ...attrDiff.relationsPreserved.slice(0, 15).map((rel) => ({ rel, status: 'preserved' as const })),
                      ].map(({ rel, status }, i) => (
                        <div key={i} className="px-2.5 py-1.5 font-mono text-[11px] flex justify-between gap-2">
                          <span className="truncate">
                            {rel.relationType} → {rel.targetName}
                          </span>
                          <span
                            className={
                              status === 'added'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : status === 'removed'
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : 'text-slate-500'
                            }
                          >
                            {status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
