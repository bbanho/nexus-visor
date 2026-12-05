import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Clock,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  Terminal,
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
  onSelectEntity: (entityId: string) => void;
  onNavigateTab: (
    tab: 'overview' | 'explore' | 'abstractions' | 'history' | 'insights' | 'prompt-studio',
  ) => void;
  onExecuteTool: (
    tool: McpToolDefinition,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; output: unknown; errorMessage?: string; latencyMs: number }>;
}

export function OverviewView({
  workspace,
  gatewayStatus,
  loading,
  pollingEnabled,
  onTogglePolling,
  onRefresh,
  onOpenConfig,
  onSelectEntity,
  onNavigateTab,
  onExecuteTool,
}: OverviewViewProps) {
  const [selectedToolName, setSelectedToolName] = useState<string>(
    workspace.tools[0]?.name || '',
  );
  const [toolArgs, setToolArgs] = useState<Record<string, unknown>>({});
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [runningTool, setRunningTool] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  const [toolResult, setToolResult] = useState<{
    ok: boolean;
    output: unknown;
    errorMessage?: string;
    latencyMs: number;
    toolName: string;
  } | null>(null);

  const selectedTool = useMemo(
    () =>
      workspace.tools.find((t) => t.name === selectedToolName) ||
      workspace.tools[0] ||
      null,
    [workspace.tools, selectedToolName],
  );

  const handleSelectTool = (name: string) => {
    setSelectedToolName(name);
    setToolArgs({});
    setValidationErrors([]);
    setPendingConfirmation(false);
  };

  const runNow = async (tool: McpToolDefinition) => {
    setRunningTool(true);
    setPendingConfirmation(false);
    try {
      const res = await onExecuteTool(tool, toolArgs);
      setToolResult({ ...res, toolName: tool.name });
    } finally {
      setRunningTool(false);
    }
  };

  const handleRunClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTool) return;
    const validation = validateToolArguments(selectedTool, toolArgs);
    if (!validation.valid) {
      setValidationErrors(validation.errors);
      return;
    }
    setValidationErrors([]);
    if (selectedTool.mutating) {
      setPendingConfirmation(true);
      return;
    }
    void runNow(selectedTool);
  };

  const activeOperation = workspace.events.find((e) => e.status === 'running') || workspace.events[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Visão geral do NEXUS
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Estado imediato da conexão com o gateway-MCP, atividade recente e catálogo de tools disponíveis.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePolling}
            aria-pressed={pollingEnabled}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              pollingEnabled
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {pollingEnabled
                ? `Polling ativo (${Math.round(gatewayStatus.pollingIntervalMs / 1000)}s)`
                : 'Atualização sob demanda'}
            </span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{loading ? 'Atualizando...' : 'Atualizar agora'}</span>
          </button>
        </div>
      </div>

      {workspace.lastError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-red-900">
                Gateway-MCP indisponível ou não configurado
              </h2>
              <p className="text-xs text-red-800 mt-0.5">{workspace.lastError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenConfig}
            className="rounded-lg bg-red-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
          >
            Configurar adaptador
          </button>
        </div>
      )}

      {/* Primary Status Strip (clean 1px borders, tabular numbers) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Conexão gateway-MCP</div>
          <div className="mt-2">
            <StatusIndicator
              mode={workspace.mode}
              connectionState={workspace.connectionState}
            />
          </div>
          <div className="mt-2 text-xs text-slate-500 truncate">
            {workspace.mode === 'demo'
              ? 'Fonte simulada local'
              : gatewayStatus.gatewayUrl || 'URL não definida'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Última atualização</div>
          <div className="mt-2 text-base font-semibold text-slate-900 font-mono tabular-nums">
            {formatDateTime(workspace.lastUpdatedAt)}
          </div>
          <div className="mt-2 text-xs text-slate-500 truncate">
            {workspace.mode === 'demo'
              ? 'Snapshot demonstrativo'
              : `Transporte: ${gatewayStatus.transport}`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Tools descobertas</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {workspace.tools.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {workspace.tools.length > 0
              ? 'Contratos prontos para inspeção'
              : 'Nenhuma tool descoberta'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Entidades e níveis</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {workspace.entities.length}{' '}
            <span className="text-sm font-normal text-slate-500">
              em {workspace.levels.length} níveis
            </span>
          </div>
          <div className="mt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('abstractions')}
              className="text-xs font-medium text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              Navegar abstrações →
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-column grid: Activity & Abstractions on left, Tool Discovery & Runner on right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Current activity / recent events */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Atividade atual e eventos recentes
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeOperation
                    ? `Último registro: ${activeOperation.title}`
                    : 'Sem operações recentes registradas'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('history')}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                Ver histórico completo
              </button>
            </div>

            {loading && workspace.events.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                Consultando estado do gateway-MCP...
              </div>
            ) : workspace.events.length === 0 ? (
              <div className="p-6 text-sm text-slate-600">
                Nenhum evento disponível no momento. Execute uma consulta ou tool para registrar atividade.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {workspace.events.slice(0, 6).map((evt) => (
                  <li key={evt.id} className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono tabular-nums text-slate-600">
                            {formatDateTime(evt.timestamp)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{eventTypeLabel(evt.type)}</span>
                          {evt.toolName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-slate-700">{evt.toolName}</span>
                            </>
                          )}
                          {typeof evt.durationMs === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{evt.durationMs} ms</span>
                            </>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-medium text-slate-900">
                          {evt.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">{evt.summary}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`text-xs font-medium ${
                            evt.status === 'error'
                              ? 'text-red-700'
                              : evt.status === 'warning'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {evt.status === 'error'
                            ? 'Falha'
                            : evt.status === 'warning'
                              ? 'Atenção'
                              : 'Concluído'}
                        </span>
                        {evt.entityId && (
                          <button
                            type="button"
                            onClick={() => onSelectEntity(evt.entityId!)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                          >
                            <span>Abrir</span>
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Levels Summary */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-900">
                  Resumo das abstrações disponíveis
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('abstractions')}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                Explorar níveis
              </button>
            </div>
            {workspace.levels.length === 0 ? (
              <div className="p-5 text-sm text-slate-600">
                Nenhum nível vertical descoberto ainda. Conecte um gateway-MCP ou mapeie a tool de abstrações.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {workspace.levels.map((level) => {
                  const count = workspace.entities.filter(
                    (e) => e.levelId === level.id,
                  ).length;
                  return (
                    <div
                      key={level.id}
                      className="px-5 py-3 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900">
                          {level.label}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {level.description}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-sm font-semibold text-slate-900 tabular-nums">
                          {count || level.entityCount}
                        </span>
                        <div className="text-xs text-slate-500">entidades</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Tool Discovery & Safe Executor */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Descobrir e executar tools MCP
              </h2>
            </div>
          </div>

          {workspace.tools.length === 0 ? (
            <div className="p-5 space-y-3">
              <p className="text-sm text-slate-600">
                Nenhuma tool disponível no momento. No modo Gateway Real, conecte um servidor MCP compatível para listar tools via <code className="font-mono text-xs">tools/list</code>.
              </p>
              <button
                type="button"
                onClick={onOpenConfig}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Abrir configuração do gateway
              </button>
            </div>
          ) : (
            <div className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="mcp-tool-select"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Tool selecionada ({workspace.tools.length} disponíveis)
                </label>
                <select
                  id="mcp-tool-select"
                  value={selectedTool?.name || ''}
                  onChange={(e) => handleSelectTool(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {workspace.tools.map((tool) => (
                    <option key={tool.name} value={tool.name}>
                      {tool.name}
                      {tool.mutating ? ' (requer confirmação)' : ''}
                    </option>
                  ))}
                </select>
                {selectedTool?.description && (
                  <p className="mt-1.5 text-xs text-slate-600">
                    {selectedTool.description}
                  </p>
                )}
              </div>

              {selectedTool && (
                <form onSubmit={handleRunClick} className="space-y-3">
                  {selectedTool.inputSchema?.properties &&
                  Object.keys(selectedTool.inputSchema.properties).length > 0 ? (
                    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                      {Object.entries(selectedTool.inputSchema.properties).map(
                        ([key, prop]) => {
                          const isRequired =
                            selectedTool.inputSchema?.required?.includes(key) ?? false;
                          const inputId = `tool-arg-${key}`;
                          return (
                            <div key={key}>
                              <label
                                htmlFor={inputId}
                                className="block text-xs font-medium text-slate-800 mb-1"
                              >
                                <span className="font-mono">{key}</span>
                                {isRequired && (
                                  <span className="text-red-700 ml-1">*</span>
                                )}
                                {prop.description && (
                                  <span className="font-normal text-slate-500 ml-1.5">
                                    — {prop.description}
                                  </span>
                                )}
                              </label>
                              {prop.enum ? (
                                <select
                                  id={inputId}
                                  value={String(toolArgs[key] ?? prop.default ?? '')}
                                  onChange={(e) =>
                                    setToolArgs((prev) => ({
                                      ...prev,
                                      [key]: e.target.value,
                                    }))
                                  }
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                                >
                                  <option value="">Selecione...</option>
                                  {prop.enum.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : prop.type === 'boolean' ? (
                                <label className="inline-flex items-center gap-2 text-xs text-slate-800">
                                  <input
                                    id={inputId}
                                    type="checkbox"
                                    checked={Boolean(toolArgs[key] ?? prop.default ?? false)}
                                    onChange={(e) =>
                                      setToolArgs((prev) => ({
                                        ...prev,
                                        [key]: e.target.checked,
                                      }))
                                    }
                                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                                  />
                                  <span>Ativado</span>
                                </label>
                              ) : prop.type === 'number' || prop.type === 'integer' ? (
                                <input
                                  id={inputId}
                                  type="number"
                                  value={
                                    toolArgs[key] !== undefined
                                      ? String(toolArgs[key])
                                      : ''
                                  }
                                  onChange={(e) =>
                                    setToolArgs((prev) => ({
                                      ...prev,
                                      [key]:
                                        e.target.value === ''
                                          ? undefined
                                          : Number(e.target.value),
                                    }))
                                  }
                                  placeholder={
                                    prop.default !== undefined
                                      ? String(prop.default)
                                      : '0'
                                  }
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                                />
                              ) : (
                                <input
                                  id={inputId}
                                  type="text"
                                  value={String(toolArgs[key] ?? '')}
                                  onChange={(e) =>
                                    setToolArgs((prev) => ({
                                      ...prev,
                                      [key]: e.target.value,
                                    }))
                                  }
                                  placeholder={`Valor para ${key}`}
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                                />
                              )}
                            </div>
                          );
                        },
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Esta tool não exige parâmetros de entrada.
                    </p>
                  )}

                  {validationErrors.length > 0 && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-1"
                    >
                      {validationErrors.map((err, idx) => (
                        <div key={idx}>{err}</div>
                      ))}
                    </div>
                  )}

                  {pendingConfirmation && (
                    <div
                      role="alertdialog"
                      aria-label="Confirmação de ação com efeito colateral"
                      className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start gap-2 text-xs text-amber-900">
                        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <p className="font-semibold">
                            Confirmar operação administrativa / mutação
                          </p>
                          <p className="mt-0.5">
                            A tool <code className="font-mono">{selectedTool.name}</code> pode alterar estado ou disparar reindexação. Deseja prosseguir?
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPendingConfirmation(false)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void runNow(selectedTool)}
                          className="rounded-md bg-amber-700 px-3 py-1 text-xs font-medium text-white hover:bg-amber-800"
                        >
                          Confirmar execução
                        </button>
                      </div>
                    </div>
                  )}

                  {!pendingConfirmation && (
                    <button
                      type="submit"
                      disabled={runningTool}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {runningTool ? 'Executando tool...' : `Executar ${selectedTool.name}`}
                      </span>
                    </button>
                  )}
                </form>
              )}

              {toolResult && (
                <div className="rounded-lg border border-slate-200 bg-slate-900 text-slate-100 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-300">
                      {toolResult.toolName}
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {toolResult.ok ? 'OK' : 'ERRO'} · {toolResult.latencyMs} ms
                    </span>
                  </div>
                  {toolResult.errorMessage ? (
                    <p className="text-xs text-red-300">{toolResult.errorMessage}</p>
                  ) : (
                    <pre className="text-xs font-mono overflow-x-auto max-h-56 text-slate-100">
                      {typeof toolResult.output === 'string'
                        ? toolResult.output
                        : JSON.stringify(toolResult.output, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
