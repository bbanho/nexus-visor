import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Database,
  HardDrive,
  Network,
  Play,
  RefreshCw,
  Terminal,
  Zap,
} from 'lucide-react';
import type {
  GatewayStatusInfo,
  McpToolDefinition,
  WorkspaceSnapshot,
} from '../types/nexus';
import { eventTypeLabel, formatDateTime } from '../utils/formatters';
import { validateToolArguments } from '../utils/nexusFilter';
import { StatusIndicator } from './StatusIndicator';

interface OverviewViewProps {
  workspace: WorkspaceSnapshot;
  gatewayStatus: GatewayStatusInfo;
  loading: boolean;
  pollingEnabled: boolean;
  onTogglePolling: () => void;
  onRefresh: () => void;
  onOpenConfig: () => void;
  onOpenPathInExplore: (fsPath: string) => void;
  onNavigateTab: (
    tab:
      | 'overview'
      | 'pipeline'
      | 'context'
      | 'explore'
      | 'abstractions'
      | 'history'
      | 'insights'
      | 'prompt-studio',
  ) => void;
  onExecuteTool: (
    tool: McpToolDefinition,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; output: unknown; errorMessage?: string; latencyMs: number }>;
}

function statusDotClass(state?: string) {
  if (state === 'green') return 'bg-emerald-500';
  if (state === 'yellow') return 'bg-amber-500';
  if (state === 'red') return 'bg-rose-500';
  return 'bg-slate-400';
}

export function OverviewView({
  workspace,
  gatewayStatus,
  loading,
  pollingEnabled,
  onTogglePolling,
  onRefresh,
  onOpenConfig,
  onOpenPathInExplore,
  onNavigateTab,
  onExecuteTool,
}: OverviewViewProps) {
  const ov = workspace.engineOverview;
  const levelMap = useMemo(() => {
    const map = new Map<number, { total: number; embedded: number }>();
    for (const row of ov?.levels || []) {
      map.set(row.level, { total: row.total, embedded: row.embedded });
    }
    return map;
  }, [ov?.levels]);

  const totalEmbedded = useMemo(
    () => (ov?.levels || []).reduce((acc, r) => acc + r.embedded, 0),
    [ov?.levels],
  );

  const queueCounts = ov?.queue?.counts || {};
  const recentBlobs = ov?.recent_blobs || [];
  const failedItems = ov?.queue?.failed || [];

  const [selectedToolName, setSelectedToolName] = useState<string>('');
  const [toolArgs, setToolArgs] = useState<Record<string, unknown>>({});
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [runningTool, setRunningTool] = useState(false);
  const [toolResult, setToolResult] = useState<{
    ok: boolean;
    output: unknown;
    errorMessage?: string;
    latencyMs: number;
  } | null>(null);

  const activeTool =
    workspace.tools.find((t) => t.name === selectedToolName) || workspace.tools[0] || null;

  const handleRunTool = async () => {
    if (!activeTool) return;
    const validation = validateToolArguments(activeTool, toolArgs);
    setValidationErrors(validation.errors);
    if (!validation.valid) return;
    setRunningTool(true);
    try {
      const res = await onExecuteTool(activeTool, toolArgs);
      setToolResult(res);
    } finally {
      setRunningTool(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
            Estado da Célula NEXUS
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
            Observação direta de T1 (fila/arquivos), T2 (Postgres/camadas), T3 (vetores/VRAM) e T4 (grafo/MCP).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <StatusIndicator mode={workspace.mode} connectionState={workspace.connectionState} />
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#172236] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={onTogglePolling}
            aria-pressed={pollingEnabled}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
              pollingEnabled
                ? 'border-emerald-500/50 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] text-slate-700 dark:text-[#93A4BE]'
            }`}
          >
            Auto 15s: {pollingEnabled ? 'on' : 'off'}
          </button>
        </div>
      </div>

      {/* Health strip */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-4 py-3 text-xs font-mono">
        {(['engine', 'postgres', 'ollama'] as const).map((svc) => {
          const val = ov?.health?.[svc];
          return (
            <span
              key={svc}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1 text-slate-700 dark:text-[#DCE4F0]"
            >
              <span className={`w-2 h-2 rounded-full ${statusDotClass(val)}`} aria-hidden="true" />
              {svc}: {val ?? (workspace.mode === 'demo' ? 'demo' : '—')}
            </span>
          );
        })}
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1 text-slate-700 dark:text-[#DCE4F0]">
          VRAM fixo: {ov?.flags?.keep_models_resident ? 'on' : 'off'}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1 text-slate-700 dark:text-[#DCE4F0]">
          cache T3: {ov?.flags?.embedding_cache_enabled ? 'on' : 'off'}
        </span>
        <span className="text-slate-500 dark:text-[#93A4BE] ml-auto">
          {workspace.lastUpdatedAt ? formatDateTime(workspace.lastUpdatedAt) : '—'}
        </span>
      </div>

      {/* 4 Canonical Tiers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#93A4BE]">
            <span>T1 · Filesystem & Fila</span>
            <HardDrive className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-xs">
            <div>
              <div className="text-slate-500 dark:text-[#93A4BE]">ok</div>
              <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                {queueCounts.completed ?? 0}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-[#93A4BE]">pend</div>
              <div className="text-base font-bold text-slate-900 dark:text-[#DCE4F0]">
                {queueCounts.pending ?? 0}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-[#93A4BE]">falhas</div>
              <div
                className={`text-base font-bold ${
                  (queueCounts.failed ?? 0) > 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-900 dark:text-[#DCE4F0]'
                }`}
              >
                {queueCounts.failed ?? 0}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#93A4BE]">
            <span>T2 · Postgres (Totais)</span>
            <Database className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 font-mono text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-[#93A4BE]">L0 Raw</span>
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                {levelMap.get(0)?.total ?? 0}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-[#93A4BE]">L1 AST</span>
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                {levelMap.get(1)?.total ?? 0}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-[#93A4BE]">L2 Sem</span>
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                {levelMap.get(2)?.total ?? 0}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-[#93A4BE]">T4 File</span>
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                {levelMap.get(4)?.total ?? 0}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#93A4BE]">
            <span>T3 · Vetorial & VRAM</span>
            <Zap className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="space-y-1 pt-1 font-mono text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-[#93A4BE]">embeddings</span>
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">{totalEmbedded}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-[#93A4BE]">embedding_cache</span>
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                {ov?.embedding_cache?.total ?? 0}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#93A4BE] truncate">
              {(ov?.vram_models || []).length > 0
                ? ov!.vram_models!
                    .map((m) => `${m.name} (${Math.round((m.size_vram || 0) / 1048576)} MiB)`)
                    .join(', ')
                : 'VRAM: nenhum modelo'}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#93A4BE]">
            <span>T4 · Grafo & MCP</span>
            <Network className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="space-y-1 pt-1 font-mono text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-[#93A4BE]">tools MCP</span>
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                {workspace.tools.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-[#93A4BE]">transporte</span>
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                {gatewayStatus.transport}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenConfig}
              className="text-[11px] text-blue-700 dark:text-[#60A5FA] hover:underline"
            >
              Configurar gateway →
            </button>
          </div>
        </div>
      </div>

      {/* Recent Blobs & Real Queue Failures */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
              Blobs recentes (T2)
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('explore')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-[#60A5FA] hover:underline"
            >
              <span>Abrir Explorador</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {recentBlobs.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-[#93A4BE]">
              {workspace.mode === 'demo'
                ? 'Conecte ao modo Live para listar blobs recentes reais.'
                : 'Nenhum blob recente retornado.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#26334D] max-h-80 overflow-y-auto">
              {recentBlobs.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onOpenPathInExplore(b.fs_path)}
                  className="w-full text-left py-2 px-2 hover:bg-slate-50 dark:hover:bg-[#172236] rounded transition-colors"
                >
                  <div className="font-mono text-xs text-slate-900 dark:text-[#DCE4F0] break-all">
                    {b.fs_path}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-slate-500 dark:text-[#93A4BE] font-mono">
                    <span>v{b.version ?? 1}</span>
                    <span>{b.project || 'nexus-platform'}</span>
                    <span>{b.ast_parsed ? 'L1 AST ok' : 'sem AST'}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
              <AlertCircle className="w-4 h-4 text-rose-500" aria-hidden="true" />
              <span>Falhas na fila ingest_queue (T1/T2)</span>
            </h2>
            <span className="font-mono text-xs text-rose-700 dark:text-rose-400">
              {queueCounts.failed ?? 0} total
            </span>
          </div>
          {failedItems.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-[#93A4BE]">
              Nenhuma falha listada.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#26334D] max-h-80 overflow-y-auto">
              {failedItems.map((item) => (
                <button
                  key={item.fs_path}
                  type="button"
                  onClick={() => onOpenPathInExplore(item.fs_path)}
                  className="w-full text-left py-2 px-2 hover:bg-rose-50/60 dark:hover:bg-rose-950/20 rounded transition-colors"
                >
                  <div className="font-mono text-xs text-rose-800 dark:text-rose-300 break-all">
                    {item.fs_path}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-[#93A4BE] break-words">
                    attempts={item.attempts} · {item.last_error || '(sem last_error gravado)'}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Preserved functional MCP tool executor */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
            <Terminal className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <span>Executor rápido de tools MCP ({workspace.tools.length})</span>
          </h2>
          {activeTool && (
            <select
              aria-label="Selecionar tool MCP"
              value={activeTool.name}
              onChange={(e) => {
                setSelectedToolName(e.target.value);
                setToolArgs({});
                setValidationErrors([]);
                setToolResult(null);
              }}
              className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
            >
              {workspace.tools.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {!activeTool ? (
          <div className="text-xs text-slate-500 dark:text-[#93A4BE]">
            Nenhuma tool MCP descoberta.
          </div>
        ) : (
          <div className="space-y-3">
            {activeTool.description && (
              <p className="text-xs text-slate-600 dark:text-[#93A4BE]">{activeTool.description}</p>
            )}
            {activeTool.inputSchema?.properties && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {Object.entries(activeTool.inputSchema.properties).map(([key, prop]) => {
                  const required = activeTool.inputSchema?.required?.includes(key);
                  return (
                    <label key={key} className="block space-y-1">
                      <span className="text-[11px] font-mono text-slate-600 dark:text-[#93A4BE]">
                        {key}
                        {required ? ' *' : ''}
                      </span>
                      <input
                        type="text"
                        placeholder={prop.description || prop.type || ''}
                        value={String(toolArgs[key] ?? '')}
                        onChange={(e) =>
                          setToolArgs((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
                      />
                    </label>
                  );
                })}
              </div>
            )}
            {validationErrors.length > 0 && (
              <div className="rounded-lg border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-2 text-xs text-rose-800 dark:text-rose-300">
                {validationErrors.join(' · ')}
              </div>
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleRunTool()}
                disabled={runningTool}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{runningTool ? 'Executando...' : `Executar ${activeTool.name}`}</span>
              </button>
              {toolResult && (
                <span className="text-xs font-mono text-slate-500 dark:text-[#93A4BE]">
                  {toolResult.ok ? 'ok' : 'erro'} · {toolResult.latencyMs} ms
                </span>
              )}
            </div>
            {toolResult && (
              <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 text-[11px] font-mono text-slate-800 dark:text-[#DCE4F0] whitespace-pre-wrap break-words">
                {toolResult.ok
                  ? JSON.stringify(toolResult.output, null, 2)
                  : toolResult.errorMessage || 'Erro desconhecido'}
              </pre>
            )}
          </div>
        )}
      </section>

      {/* Activity Feed */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
          Eventos recentes
        </h2>
        <div className="divide-y divide-slate-100 dark:divide-[#26334D] max-h-64 overflow-y-auto">
          {workspace.events.slice(0, 12).map((ev) => (
            <div key={ev.id} className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">{ev.title}</span>
                <span className="ml-2 text-slate-500 dark:text-[#93A4BE]">{eventTypeLabel(ev.type)}</span>
                <div className="text-[11px] font-mono text-slate-600 dark:text-[#93A4BE] break-words">
                  {ev.summary}
                </div>
              </div>
              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                {formatDateTime(ev.timestamp)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
