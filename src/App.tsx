import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Compass,
  GitCompare,
  Layers,
  Lightbulb,
  Menu,
  Server,
  Sparkles,
  X,
} from 'lucide-react';
import { AbstractionsView } from './components/AbstractionsView';
import { ExploreView } from './components/ExploreView';
import { GatewayConfigModal } from './components/GatewayConfigModal';
import { HistoryView } from './components/HistoryView';
import { InsightsView } from './components/InsightsView';
import { OverviewView } from './components/OverviewView';
import { PromptStudioView } from './components/PromptStudioView';
import { StatusIndicator } from './components/StatusIndicator';
import {
  executeMcpToolCall,
  fetchGatewayStatus,
  getDemoWorkspaceSnapshot,
  loadLiveWorkspaceSnapshot,
  runPromptStudioThroughGateway,
  updateGatewayConfig,
} from './services/nexusClient';
import type {
  DataSourceMode,
  GatewayStatusInfo,
  McpToolDefinition,
  McpTransport,
  NexusEntity,
  PromptStudioRecord,
  PromptStudioRequest,
  ToolBindings,
  WorkspaceSnapshot,
} from './types/nexus';

type NavTab =
  | 'overview'
  | 'explore'
  | 'abstractions'
  | 'history'
  | 'insights'
  | 'prompt-studio';

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  shortTitle: string;
  icon: typeof Activity;
}[] = [
  { id: 'overview', label: 'Visão geral', shortTitle: 'Visão geral', icon: Activity },
  { id: 'explore', label: 'Explorar', shortTitle: 'Explorar', icon: Compass },
  { id: 'abstractions', label: 'Abstrações', shortTitle: 'Abstrações', icon: Layers },
  { id: 'history', label: 'Histórico', shortTitle: 'Histórico e evolução', icon: GitCompare },
  { id: 'insights', label: 'Insights', shortTitle: 'Insights', icon: Lightbulb },
  { id: 'prompt-studio', label: 'Prompt Studio', shortTitle: 'Prompt Studio', icon: Sparkles },
];

const INITIAL_GATEWAY_STATUS: GatewayStatusInfo = {
  configured: false,
  gatewayUrl: '',
  transport: 'streamable-http',
  hasServerSecret: false,
  authHeaderName: 'Authorization',
  timeoutMs: 12000,
  pollingIntervalMs: 15000,
  toolBindings: {},
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [mode, setMode] = useState<DataSourceMode>('demo');
  const [gatewayStatus, setGatewayStatus] =
    useState<GatewayStatusInfo>(INITIAL_GATEWAY_STATUS);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(() =>
    getDemoWorkspaceSnapshot(),
  );
  const [loading, setLoading] = useState(false);
  const [pollingEnabled, setPollingEnabled] = useState(false);

  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(
    () => workspace.entities[0]?.id || null,
  );
  const [promptSeedEntity, setPromptSeedEntity] = useState<NexusEntity | null>(null);
  const [promptHistory, setPromptHistory] = useState<PromptStudioRecord[]>([]);

  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [saveConfigError, setSaveConfigError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const refreshWorkspace = useCallback(
    async (targetMode: DataSourceMode, statusOverride?: GatewayStatusInfo) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (targetMode === 'demo') {
        setWorkspace((prev) => {
          const base = getDemoWorkspaceSnapshot();
          // Preserve user-triggered session events in demo mode if any
          const sessionEvents = prev.mode === 'demo' ? prev.events : [];
          const mergedMap = new Map(base.events.map((e) => [e.id, e]));
          for (const ev of sessionEvents) {
            if (!mergedMap.has(ev.id)) mergedMap.set(ev.id, ev);
          }
          const events = Array.from(mergedMap.values()).sort(
            (a, b) =>
              new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
          );
          return { ...base, events };
        });
        return;
      }

      setLoading(true);
      setWorkspace((prev) => ({
        ...prev,
        mode: 'live',
        connectionState: 'connecting',
      }));
      try {
        const activeStatus =
          statusOverride || (await fetchGatewayStatus(controller.signal));
        setGatewayStatus(activeStatus);
        const liveSnapshot = await loadLiveWorkspaceSnapshot(
          activeStatus,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setWorkspace(liveSnapshot);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : 'Erro ao consultar gateway-MCP.';
        setWorkspace((prev) => ({
          ...prev,
          mode: 'live',
          connectionState: 'error',
          lastUpdatedAt: new Date().toISOString(),
          lastError: message,
        }));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [],
  );

  // Initial server gateway check (read-only, never injects secrets)
  useEffect(() => {
    const controller = new AbortController();
    fetchGatewayStatus(controller.signal)
      .then((status) => {
        if (controller.signal.aborted) return;
        setGatewayStatus(status);
        if (status.configured) {
          setMode('live');
          void refreshWorkspace('live', status);
        }
      })
      .catch(() => {
        // Keep demo mode if backend status check fails transiently
      });
    return () => controller.abort();
  }, [refreshWorkspace]);

  // Moderate polling or SSE in live mode when explicitly enabled
  useEffect(() => {
    if (mode !== 'live' || !gatewayStatus.configured) return;

    if (gatewayStatus.transport === 'sse') {
      const eventSource = new EventSource('/api/mcp/events');
      eventSource.onmessage = () => {
        void refreshWorkspace('live');
      };
      eventSource.onerror = () => {
        setWorkspace((prev) => ({
          ...prev,
          connectionState: 'disconnected',
          lastError:
            'Stream SSE interrompido pelo gateway-MCP. Use "Atualizar agora" ou altere o transporte.',
        }));
        eventSource.close();
      };
      return () => eventSource.close();
    }

    if (!pollingEnabled) return;
    const interval = setInterval(() => {
      void refreshWorkspace('live');
    }, gatewayStatus.pollingIntervalMs);
    return () => clearInterval(interval);
  }, [
    mode,
    pollingEnabled,
    gatewayStatus.configured,
    gatewayStatus.transport,
    gatewayStatus.pollingIntervalMs,
    refreshWorkspace,
  ]);

  const handleModeChange = (nextMode: DataSourceMode) => {
    setMode(nextMode);
    if (nextMode === 'demo') {
      setPollingEnabled(false);
      const demo = getDemoWorkspaceSnapshot();
      setWorkspace(demo);
      setSelectedEntityId(demo.entities[0]?.id || null);
    } else {
      void refreshWorkspace('live');
    }
  };

  const handleSaveGatewayConfig = async (config: {
    gatewayUrl: string;
    transport: McpTransport;
    pollingIntervalMs: number;
    toolBindings: ToolBindings;
  }) => {
    setSavingConfig(true);
    setSaveConfigError(null);
    try {
      const updated = await updateGatewayConfig(config);
      setGatewayStatus(updated);
      setConfigModalOpen(false);
      if (mode === 'live' || updated.configured) {
        setMode('live');
        await refreshWorkspace('live', updated);
      }
    } catch (err) {
      setSaveConfigError(
        err instanceof Error ? err.message : 'Erro ao salvar configuração.',
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleExecuteTool = async (
    tool: McpToolDefinition,
    args: Record<string, unknown>,
  ) => {
    const res = await executeMcpToolCall(mode, tool, args);
    const now = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      lastUpdatedAt: now,
      events: [
        {
          id: `evt-tool-${Date.now()}`,
          timestamp: now,
          type: 'tool_call',
          title: `Tool executada: ${tool.name}`,
          status: res.ok ? 'success' : 'error',
          summary: res.ok
            ? `Resposta recebida em ${res.latencyMs} ms.`
            : res.errorMessage || 'Erro na execução da tool.',
          toolName: tool.name,
          durationMs: res.latencyMs,
        },
        ...prev.events,
      ],
    }));
    return res;
  };

  const handleGeneratePrompt = async (request: PromptStudioRequest) => {
    const result = await runPromptStudioThroughGateway({
      mode,
      request,
      availableEntities: workspace.entities,
      toolBindings: gatewayStatus.toolBindings,
    });

    const now = new Date().toISOString();
    if (result.ok && result.record) {
      setPromptHistory((prev) => [result.record!, ...prev]);
      setWorkspace((prev) => ({
        ...prev,
        events: [
          {
            id: `evt-ps-${Date.now()}`,
            timestamp: now,
            type: 'prompt_studio',
            title: `Prompt Studio: ${request.objective.slice(0, 48)}`,
            status: 'success',
            summary: `${result.record!.sources.length} fonte(s) vinculada(s) via ${result.record!.gatewayToolUsed || 'gateway-MCP'}.`,
            toolName: result.record!.gatewayToolUsed,
          },
          ...prev.events,
        ],
      }));
    } else {
      setWorkspace((prev) => ({
        ...prev,
        events: [
          {
            id: `evt-ps-err-${Date.now()}`,
            timestamp: now,
            type: 'prompt_studio',
            title: 'Falha no Prompt Studio via gateway-MCP',
            status: 'error',
            summary: result.errorMessage || 'Erro ao consultar NEXUS.',
          },
          ...prev.events,
        ],
      }));
    }

    return result;
  };

  const handleUpdateEditedPrompt = (recordId: string, editedText: string) => {
    setPromptHistory((prev) =>
      prev.map((item) => {
        if (item.id !== recordId) return item;
        const isModified = editedText !== item.generatedPrompt;
        return {
          ...item,
          editedPrompt: editedText,
          origin: isModified ? 'user_edited' : 'nexus_model',
        };
      }),
    );
  };

  const handleRestoreOriginalPrompt = (recordId: string) => {
    setPromptHistory((prev) =>
      prev.map((item) =>
        item.id === recordId
          ? {
              ...item,
              editedPrompt: item.generatedPrompt,
              origin: 'nexus_model',
            }
          : item,
      ),
    );
  };

  const openEntityInExplore = (entityId: string) => {
    setSelectedEntityId(entityId);
    setActiveTab('explore');
  };

  const currentNavItem = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white px-4 lg:px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label={mobileNavOpen ? 'Fechar menu' : 'Abrir menu de navegação'}
            aria-expanded={mobileNavOpen}
            className="lg:hidden rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('overview');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            NEXUS Explorer
          </a>
        </div>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap shrink-0">
          <span>Workspace</span>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-slate-900">
            {currentNavItem.shortTitle}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setConfigModalOpen(true)}
            aria-label="Configurar Gateway"
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 sm:px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Server className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Configurar Gateway</span>
            <span className="sm:hidden">Gateway</span>
          </button>
        </div>
      </header>

      {/* Explicit Mode / Honesty Banner */}
      {mode === 'demo' ? (
        <div
          role="status"
          className="border-b border-amber-200 bg-amber-50 px-4 lg:px-6 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-950"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              <strong>Modo Demonstração ativo:</strong> exibindo catálogo simulado do NEXUS. Nenhum gateway-MCP real está conectado.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setConfigModalOpen(true)}
            className="font-semibold text-amber-900 underline hover:text-amber-950 text-left sm:text-right whitespace-nowrap shrink-0"
          >
            Conectar gateway real →
          </button>
        </div>
      ) : (
        <div
          role="status"
          className="border-b border-slate-200 bg-white px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700"
        >
          <div className="flex items-center gap-3">
            <StatusIndicator
              mode={workspace.mode}
              connectionState={workspace.connectionState}
            />
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>{workspace.transportNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => handleModeChange('demo')}
            className="font-medium text-slate-700 underline hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            Voltar para Modo Demonstração
          </button>
        </div>
      )}

      <div className="flex-1 flex relative">
        {/* Sidebar Navigation (Desktop fixed width + Mobile slide-over) */}
        <aside
          aria-label="Navegação principal"
          className={`${
            mobileNavOpen ? 'fixed inset-y-14 left-0 z-40 block w-64 shadow-xl' : 'hidden'
          } lg:static lg:block lg:w-60 shrink-0 border-r border-slate-200 bg-white`}
        >
          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-blue-700' : 'text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mx-3 mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-800">
              Estado do adaptador
            </div>
            <StatusIndicator
              mode={workspace.mode}
              connectionState={workspace.connectionState}
            />
            <div className="text-xs text-slate-600">
              {mode === 'demo'
                ? 'Dados fictícios para validação de fluxo.'
                : gatewayStatus.configured
                  ? `Endpoint: ${gatewayStatus.gatewayUrl}`
                  : 'Configure o endpoint para operar em tempo real.'}
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
          <div className="max-w-6xl mx-auto">
            {activeTab === 'overview' && (
              <OverviewView
                workspace={workspace}
                gatewayStatus={gatewayStatus}
                loading={loading}
                pollingEnabled={pollingEnabled}
                onTogglePolling={() => setPollingEnabled((v) => !v)}
                onRefresh={() => void refreshWorkspace(mode)}
                onOpenConfig={() => setConfigModalOpen(true)}
                onSelectEntity={openEntityInExplore}
                onNavigateTab={setActiveTab}
                onExecuteTool={handleExecuteTool}
              />
            )}

            {activeTab === 'explore' && (
              <ExploreView
                workspace={workspace}
                selectedEntityId={selectedEntityId}
                onSelectEntity={setSelectedEntityId}
                onOpenInAbstractions={(id) => {
                  setSelectedEntityId(id);
                  setActiveTab('abstractions');
                }}
                onOpenInHistory={(id) => {
                  setSelectedEntityId(id);
                  setActiveTab('history');
                }}
                onOpenInPromptStudio={(entity) => {
                  setPromptSeedEntity(entity);
                  setActiveTab('prompt-studio');
                }}
                loading={loading}
              />
            )}

            {activeTab === 'abstractions' && (
              <AbstractionsView
                workspace={workspace}
                selectedEntityId={selectedEntityId}
                onSelectEntity={setSelectedEntityId}
                onOpenInExplore={openEntityInExplore}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                workspace={workspace}
                selectedEntityId={selectedEntityId}
                onSelectEntity={setSelectedEntityId}
              />
            )}

            {activeTab === 'insights' && (
              <InsightsView
                workspace={workspace}
                onOpenEntity={openEntityInExplore}
              />
            )}

            {activeTab === 'prompt-studio' && (
              <PromptStudioView
                workspace={workspace}
                gatewayStatus={gatewayStatus}
                seedEntity={promptSeedEntity}
                history={promptHistory}
                onGeneratePrompt={handleGeneratePrompt}
                onUpdateEditedPrompt={handleUpdateEditedPrompt}
                onRestoreOriginalPrompt={handleRestoreOriginalPrompt}
                onOpenEntity={openEntityInExplore}
              />
            )}
          </div>
        </main>
      </div>

      <GatewayConfigModal
        isOpen={configModalOpen}
        onClose={() => setConfigModalOpen(false)}
        mode={mode}
        onModeChange={handleModeChange}
        gatewayStatus={gatewayStatus}
        discoveredTools={workspace.tools}
        onSaveConfig={handleSaveGatewayConfig}
        saving={savingConfig}
        saveError={saveConfigError}
      />
    </div>
  );
}
