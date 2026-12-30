import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Compass,
  Crosshair,
  GitCompare,
  Layers,
  Network,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { composeEngineContext, fetchEngineTrace } from '../services/nexusClient';
import type {
  ContextBlockItem,
  ContextCompositionRun,
  EngineTraceData,
  WorkspaceSnapshot,
} from '../types/nexus';
import {
  buildContextBlocksFromCompose,
  compareContextCompositions,
} from '../utils/visorTransforms';

interface ContextComposerViewProps {
  workspace: WorkspaceSnapshot;
  onOpenPathInExplore: (fsPath: string) => void;
  onOpenPathInHistory: (fsPath: string) => void;
}

type HydratedLayer = 'L0' | 'L1' | 'L2' | 'L3';
const LAYER_ORDER: HydratedLayer[] = ['L0', 'L1', 'L2', 'L3'];

function originBadgeClass(origin: ContextBlockItem['origin']): string {
  switch (origin) {
    case 't3_direct':
      return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-[#60A5FA] dark:border-blue-900/60';
    case 't4_hop_1':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60';
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60';
  }
}

export function ContextComposerView({
  workspace,
  onOpenPathInExplore,
  onOpenPathInHistory,
}: ContextComposerViewProps) {
  const [queryInput, setQueryInput] = useState('');
  const [topK, setTopK] = useState(8);
  const [subgraphDepth, setSubgraphDepth] = useState(2);
  const [extFilter, setExtFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [runs, setRuns] = useState<ContextCompositionRun[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [originFilter, setOriginFilter] = useState<'all' | 't3' | 't4'>('all');

  // Side-by-side comparison state
  const [compareMode, setCompareMode] = useState(false);
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');

  // Per-block lazy layer hydration (L0 <-> L1 <-> L2 <-> L3)
  const [blockLayers, setBlockLayers] = useState<Record<string, HydratedLayer>>({});
  const [traceCache, setTraceCache] = useState<Record<string, EngineTraceData>>({});
  const [traceLoadingPaths, setTraceLoadingPaths] = useState<Record<string, boolean>>({});
  const [traceErrors, setTraceErrors] = useState<Record<string, string>>({});
  const runSeqRef = useRef(0);

  const activeRun = useMemo(
    () => runs.find((r) => r.id === activeRunId) || runs[0] || null,
    [runs, activeRunId],
  );

  const runCompose = async (opts?: { query?: string; exactNode?: string }) => {
    const q = (opts?.query ?? queryInput).trim();
    if (!q || workspace.mode !== 'live') return;
    setBusy(true);
    setError(null);
    try {
      const extList = extFilter
        .split(',')
        .map((s) => s.trim().replace(/^\./, ''))
        .filter(Boolean);
      const req = {
        query: q,
        top_k: topK,
        subgraph_depth: subgraphDepth,
        ...(extList.length > 0 ? { ext: extList } : {}),
        ...(opts?.exactNode ? { exact_node: opts.exactNode } : {}),
      };
      const response = await composeEngineContext(req);
      const blocks = buildContextBlocksFromCompose(response);
      runSeqRef.current += 1;
      const nextNum = runSeqRef.current;
      const run: ContextCompositionRun = {
        id: `comp-${Date.now()}-${nextNum}`,
        label: opts?.exactNode ? `C${nextNum} · ${opts.exactNode.split('/').pop()}` : `C${nextNum}`,
        createdAt: new Date().toISOString(),
        request: req,
        response,
        blocks,
      };
      const prevLatest = runs[0];
      setRuns((prev) => [run, ...prev].slice(0, 12));
      if (prevLatest && !compareAId) {
        setCompareAId(prevLatest.id);
        setCompareBId(run.id);
      }
      setActiveRunId(run.id);
      if (opts?.query) setQueryInput(opts.query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao executar composição de contexto.');
    } finally {
      setBusy(false);
    }
  };

  const ensureTraceLoaded = async (fsPath: string) => {
    if (traceCache[fsPath] || traceLoadingPaths[fsPath]) return;
    setTraceLoadingPaths((prev) => ({ ...prev, [fsPath]: true }));
    setTraceErrors((prev) => {
      if (!prev[fsPath]) return prev;
      const next = { ...prev };
      delete next[fsPath];
      return next;
    });
    try {
      const tr = await fetchEngineTrace({ path: fsPath, depth: 'topology' });
      if (tr.ok) {
        setTraceCache((prev) => ({ ...prev, [fsPath]: tr }));
      } else {
        setTraceErrors((prev) => ({
          ...prev,
          [fsPath]: tr.error || 'Traço não encontrado para este bloco.',
        }));
      }
    } catch (err) {
      setTraceErrors((prev) => ({
        ...prev,
        [fsPath]: err instanceof Error ? err.message : 'Falha ao hidratar camada.',
      }));
    } finally {
      setTraceLoadingPaths((prev) => {
        const next = { ...prev };
        delete next[fsPath];
        return next;
      });
    }
  };

  const handleStepLayer = async (block: ContextBlockItem, delta: 1 | -1) => {
    const current = blockLayers[block.id] || 'L0';
    const idx = LAYER_ORDER.indexOf(current);
    const nextIdx = Math.min(Math.max(idx + delta, 0), LAYER_ORDER.length - 1);
    const nextLayer = LAYER_ORDER[nextIdx];
    setBlockLayers((prev) => ({ ...prev, [block.id]: nextLayer }));
    if (nextLayer !== 'L0' || !block.l0Excerpt) {
      await ensureTraceLoaded(block.fsPath);
    }
  };

  const handleSelectLayer = async (block: ContextBlockItem, layer: HydratedLayer) => {
    setBlockLayers((prev) => ({ ...prev, [block.id]: layer }));
    if (layer !== 'L0' || !block.l0Excerpt) {
      await ensureTraceLoaded(block.fsPath);
    }
  };

  const visibleBlocks = useMemo(() => {
    if (!activeRun) return [];
    if (originFilter === 't3') return activeRun.blocks.filter((b) => b.origin === 't3_direct');
    if (originFilter === 't4') return activeRun.blocks.filter((b) => b.origin !== 't3_direct');
    return activeRun.blocks;
  }, [activeRun, originFilter]);

  const t3Count = useMemo(
    () => (activeRun ? activeRun.blocks.filter((b) => b.origin === 't3_direct').length : 0),
    [activeRun],
  );
  const t4Count = useMemo(
    () => (activeRun ? activeRun.blocks.filter((b) => b.origin !== 't3_direct').length : 0),
    [activeRun],
  );

  const runA = runs.find((r) => r.id === compareAId) || runs[1] || null;
  const runB = runs.find((r) => r.id === compareBId) || runs[0] || null;
  const comparison = useMemo(() => {
    if (!compareMode || !runA || !runB) return null;
    return compareContextCompositions(runA, runB);
  }, [compareMode, runA, runB]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
            Compositor de Contexto
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
            Visualize a composição proposicional <code>Query → Sementes T3 → Expansão T4 (opcional) → Hidratação L0–L3</code>, alterne camadas e compare execuções.
          </p>
        </div>

        {runs.length >= 2 && (
          <button
            type="button"
            onClick={() => setCompareMode((v) => !v)}
            aria-pressed={compareMode}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shrink-0 ${
              compareMode
                ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-[#172236] dark:text-[#60A5FA]'
                : 'border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] text-slate-700 dark:text-[#DCE4F0]'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Comparar composições</span>
          </button>
        )}
      </div>

      {/* Query Form */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runCompose();
          }}
          className="space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Descreva o conceito, sintoma ou contrato técnico (ex: embedding cache fallback ou ingest queue guardrails)..."
                aria-label="Consulta para compor contexto"
                className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] pl-9 pr-3 py-2 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
              />
            </div>
            <button
              type="submit"
              disabled={workspace.mode !== 'live' || busy || !queryInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busy ? 'Compondo...' : 'Compor contexto'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5">
              <span className="font-mono text-[11px] text-slate-500">top_k</span>
              <select
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-1 font-mono text-xs"
              >
                {[4, 8, 12, 16].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5">
              <span className="font-mono text-[11px] text-slate-500">Expansão T4</span>
              <select
                value={subgraphDepth}
                onChange={(e) => setSubgraphDepth(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-1 font-mono text-xs"
              >
                <option value={0}>0 · Só T3 direto (edge-optional)</option>
                <option value={1}>1 · T3 + T4 hop 1</option>
                <option value={2}>2 · T3 + T4 hop 1–2</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5">
              <span className="font-mono text-[11px] text-slate-500">Extensões</span>
              <input
                type="text"
                value={extFilter}
                onChange={(e) => setExtFilter(e.target.value)}
                placeholder="rs, ts, md"
                className="w-28 rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-1 font-mono text-xs"
              />
            </label>

            <div className="flex flex-wrap items-center gap-1.5 ml-auto text-[11px]">
              <span className="text-slate-500 dark:text-[#93A4BE]">Sugestões:</span>
              {['embedding cache', 'ingest queue', 'agent_links graph walk'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={workspace.mode !== 'live' || busy}
                  onClick={() => void runCompose({ query: preset })}
                  className="rounded border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-0.5 font-mono text-slate-700 dark:text-[#DCE4F0] hover:border-blue-400 disabled:opacity-40"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </form>

        {workspace.mode !== 'live' && (
          <div role="status" className="text-xs text-amber-700 dark:text-amber-300">
            Ative o <strong>Modo Real</strong> para compor contexto diretamente do <code>nexus-engine</code> (<code>POST /query</code>).
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs font-mono text-rose-800 dark:text-rose-300">
            {error}
          </div>
        )}
      </section>

      {/* Continuous Navigation Trail across Compositions */}
      {runs.length > 0 && (
        <nav aria-label="Trilha de composições" className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">Trilha:</span>
          {runs.map((r) => {
            const isCurrent = activeRun?.id === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setActiveRunId(r.id)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono transition-colors ${
                  isCurrent
                    ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-[#172236] dark:text-[#60A5FA]'
                    : 'border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] text-slate-700 dark:text-[#93A4BE] hover:border-blue-400'
                }`}
                title={r.request.query}
              >
                <span className="font-semibold">{r.label}</span>
                <span className="truncate max-w-[10rem] opacity-80">“{r.request.query}”</span>
                <span className="rounded bg-slate-200/70 dark:bg-[#0B111E] px-1 text-[10px]">
                  {r.blocks.length}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Side-by-Side Comparison Drawer */}
      {compareMode && runs.length >= 2 && comparison && runA && runB && (
        <section className="rounded-xl border border-blue-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
              <GitCompare className="w-4 h-4 text-blue-500" aria-hidden="true" />
              <span>Comparação lado a lado</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <select
                aria-label="Composição A"
                value={runA.id}
                onChange={(e) => setCompareAId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-1"
              >
                {runs.map((r) => (
                  <option key={`ca-${r.id}`} value={r.id}>
                    {r.label}: {r.request.query.slice(0, 32)}
                  </option>
                ))}
              </select>
              <span className="text-slate-500">vs</span>
              <select
                aria-label="Composição B"
                value={runB.id}
                onChange={(e) => setCompareBId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2 py-1"
              >
                {runs.map((r) => (
                  <option key={`cb-${r.id}`} value={r.id}>
                    {r.label}: {r.request.query.slice(0, 32)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] p-3 space-y-1.5">
              <div className="font-mono font-semibold text-slate-700 dark:text-[#DCE4F0]">
                Em comum ({comparison.shared.length})
              </div>
              {comparison.shared.length === 0 ? (
                <div className="text-slate-500">Nenhum bloco em comum.</div>
              ) : (
                comparison.shared.map((item) => (
                  <div key={item.fsPath} className="font-mono text-[11px] py-1 border-b border-slate-200/60 dark:border-[#26334D]/60 last:border-0">
                    <div className="truncate font-semibold">{item.fsPath}</div>
                    <div className={item.originChanged ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500'}>
                      {item.originA} → {item.originB} · {item.scoreA.toFixed(2)} → {item.scoreB.toFixed(2)}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] p-3 space-y-1.5">
              <div className="font-mono font-semibold text-slate-700 dark:text-[#DCE4F0]">
                Exclusivos de {runA.label} ({comparison.onlyInA.length})
              </div>
              {comparison.onlyInA.length === 0 ? (
                <div className="text-slate-500">Nenhum exclusivo.</div>
              ) : (
                comparison.onlyInA.map((b) => (
                  <div key={b.id} className="font-mono text-[11px] truncate text-rose-700 dark:text-rose-300">
                    - {b.fsPath} ({b.originLabel})
                  </div>
                ))
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] p-3 space-y-1.5">
              <div className="font-mono font-semibold text-slate-700 dark:text-[#DCE4F0]">
                Exclusivos de {runB.label} ({comparison.onlyInB.length})
              </div>
              {comparison.onlyInB.length === 0 ? (
                <div className="text-slate-500">Nenhum exclusivo.</div>
              ) : (
                comparison.onlyInB.map((b) => (
                  <div key={b.id} className="font-mono text-[11px] truncate text-emerald-700 dark:text-emerald-300">
                    + {b.fsPath} ({b.originLabel})
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4-Stage Propositional Pipeline */}
      {activeRun && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-3.5 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#93A4BE]">
                <span>1. Query (Entrada)</span>
                <Search className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              </div>
              <div className="text-xs font-mono text-slate-900 dark:text-[#DCE4F0] truncate" title={activeRun.request.query}>
                “{activeRun.request.query}”
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                {activeRun.response.duration_ms ?? '—'} ms · top_k={activeRun.request.top_k}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOriginFilter(originFilter === 't3' ? 'all' : 't3')}
              aria-pressed={originFilter === 't3'}
              className={`text-left rounded-xl border p-3.5 space-y-1 transition-colors ${
                originFilter === 't3'
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-[#172236]'
                  : 'border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] hover:border-blue-400/70'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#93A4BE]">
                <span>2. Sementes T3 (pgvector)</span>
                <Zap className="w-3.5 h-3.5 text-blue-500" aria-hidden="true" />
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-[#DCE4F0]">
                {t3Count} bloco(s)
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                endereçamento vetorial direto
              </div>
            </button>

            <button
              type="button"
              onClick={() => setOriginFilter(originFilter === 't4' ? 'all' : 't4')}
              aria-pressed={originFilter === 't4'}
              className={`text-left rounded-xl border p-3.5 space-y-1 transition-colors ${
                originFilter === 't4'
                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-[#172236]'
                  : 'border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] hover:border-emerald-400/70'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#93A4BE]">
                <span>3. Expansão T4 (opcional)</span>
                <Network className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-[#DCE4F0]">
                +{t4Count} vizinho(s)
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                {activeRun.response.subgraph
                  ? `${activeRun.response.subgraph.edge_count} aresta(s) · depth=${activeRun.response.subgraph.depth}`
                  : 'edge-optional (desligada)'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setOriginFilter('all')}
              aria-pressed={originFilter === 'all'}
              className={`text-left rounded-xl border p-3.5 space-y-1 transition-colors ${
                originFilter === 'all'
                  ? 'border-slate-400 dark:border-[#60A5FA]/50 bg-slate-50 dark:bg-[#172236]'
                  : 'border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#93A4BE]">
                <span>4. Hidratação L0–L3</span>
                <Layers className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-[#DCE4F0]">
                {activeRun.blocks.length} total
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                {activeRun.response.metrics
                  ? `drift ${activeRun.response.metrics.query_drift.toFixed(2)} · dens ${activeRun.response.metrics.region_density.toFixed(2)}`
                  : 'subir/descer camada por bloco'}
              </div>
            </button>
          </div>

          {/* Context Blocks List */}
          <section aria-label="Blocos de contexto hidratados" className="space-y-3">
            {visibleBlocks.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-6 text-center text-xs text-slate-500">
                Nenhum bloco corresponde ao filtro atual ({originFilter}).
              </div>
            ) : (
              visibleBlocks.map((block) => {
                const activeLayer = blockLayers[block.id] || 'L0';
                const cachedTrace = traceCache[block.fsPath];
                const isHydrating = Boolean(traceLoadingPaths[block.fsPath]);
                const traceErr = traceErrors[block.fsPath];
                const layerIdx = LAYER_ORDER.indexOf(activeLayer);

                let bodyText = block.l0Excerpt;
                if (activeLayer === 'L0' && !bodyText) {
                  bodyText =
                    cachedTrace?.layers?.l0?.map((c) => c.preview).join('\n---\n') ||
                    (isHydrating
                      ? 'Hidratando L0 Raw...'
                      : traceErr
                        ? `Erro ao hidratar: ${traceErr}`
                        : '');
                } else if (activeLayer === 'L1') {
                  bodyText =
                    cachedTrace?.layers?.l1?.map((x) => x.content).join('\n\n') ||
                    (isHydrating
                      ? 'Hidratando L1 AST...'
                      : traceErr
                        ? `Erro ao hidratar L1: ${traceErr}`
                        : 'Sem síntese L1 AST disponível para este bloco.');
                } else if (activeLayer === 'L2') {
                  bodyText =
                    cachedTrace?.layers?.l2?.map((x) => x.content).join('\n\n') ||
                    (isHydrating
                      ? 'Hidratando L2 Semântico...'
                      : traceErr
                        ? `Erro ao hidratar L2: ${traceErr}`
                        : 'Sem síntese L2 Semântica disponível para este bloco.');
                } else if (activeLayer === 'L3') {
                  bodyText =
                    cachedTrace?.topology?.reflections
                      ?.map((r) => `[${r.insight_type || 'reflection'}] ${r.insight}`)
                      .join('\n\n') ||
                    (isHydrating
                      ? 'Hidratando L3 Reflections...'
                      : traceErr
                        ? `Erro ao hidratar L3: ${traceErr}`
                        : 'Nenhuma reflection L3 registrada para este bloco.');
                }

                return (
                  <article
                    key={block.id}
                    className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-mono font-semibold ${originBadgeClass(block.origin)}`}>
                            {block.originLabel}
                          </span>
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-[#DCE4F0] break-all">
                            {block.fsPath}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                          <span>score {block.score.toFixed(3)}</span>
                          {block.chunkRange && <span>· chunks {block.chunkRange}</span>}
                          {block.version != null && <span>· v{block.version}</span>}
                          {block.edgeCriteria && block.edgeCriteria.length > 0 && (
                            <span className="text-emerald-700 dark:text-emerald-300">
                              · via {block.edgeCriteria.join(', ')}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Inline Layer Stepper & Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-0.5">
                          <button
                            type="button"
                            disabled={layerIdx === 0}
                            onClick={() => void handleStepLayer(block, -1)}
                            aria-label="Descer camada de abstração"
                            title="Descer camada (mais concreto)"
                            className="p-1 text-slate-600 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          {LAYER_ORDER.map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => void handleSelectLayer(block, lvl)}
                              aria-pressed={activeLayer === lvl}
                              className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold ${
                                activeLayer === lvl
                                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                                  : 'text-slate-600 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              {lvl}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={layerIdx === LAYER_ORDER.length - 1}
                            onClick={() => void handleStepLayer(block, 1)}
                            aria-label="Subir camada de abstração"
                            title="Subir camada (mais abstrato)"
                            className="p-1 text-slate-600 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runCompose({
                              query: `${block.fsPath.split('/').pop()} ${activeRun.request.query}`,
                              exactNode: block.fsPath,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#26334D] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#172236] disabled:opacity-40"
                          title="Executar nova composição ancorada neste bloco"
                        >
                          <Crosshair className="w-3 h-3" aria-hidden="true" />
                          <span>Re-centralizar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenPathInHistory(block.fsPath)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#26334D] px-2 py-1 text-[11px] font-mono text-slate-600 dark:text-[#93A4BE] hover:text-blue-700 dark:hover:text-[#60A5FA]"
                        >
                          <span>T6</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenPathInExplore(block.fsPath)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#26334D] px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-[#60A5FA] hover:underline"
                        >
                          <Compass className="w-3 h-3" aria-hidden="true" />
                          <span>Explorar</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 text-[11px] font-mono whitespace-pre-wrap break-words text-slate-800 dark:text-[#DCE4F0]">
                      {bodyText ||
                        'Bloco alcançado via expansão T4. Clique em L0, L1, L2 ou L3 acima para hidratar sob demanda.'}
                    </pre>
                  </article>
                );
              })
            )}
          </section>
        </>
      )}
    </div>
  );
}
