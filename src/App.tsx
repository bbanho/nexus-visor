import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Compass,
  Eye,
  GitCompare,
  Layers,
  Lightbulb,
  Menu,
  Moon,
  Server,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { AbstractionsView } from './components/AbstractionsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { GatewayConfigModal } from './components/GatewayConfigModal';
import { HistoryView } from './components/HistoryView';
import { InsightsView } from './components/InsightsView';
import { OverviewView } from './components/OverviewView';
import { PromptStudioView } from './components/PromptStudioView';
import { StatusIndicator } from './components/StatusIndicator';
import {
  DEFAULT_DSL_CONFIG,
  DEMO_CHUNKS,
  DEMO_GIT_COMMITS,
  DEMO_TEMPORAL_TRACES,
} from './data/nvisorDomainData';
import {
  createCapturedError,
  installGlobalErrorCapture,
} from './services/errorCapture';
import { generateWithGeminiPriority } from './services/geminiWebClient';
import {
  initGoogleAuth,
  signInWithGoogleWeb,
  signOutGoogleWeb,
} from './services/googleAuthClient';
import {
  executeMcpToolCall,
  fetchGatewayStatus,
  fetchNvisorSnapshots,
  fetchNvisorState,
  getDemoWorkspaceSnapshot,
  loadLiveWorkspaceSnapshot,
  runPromptStudioThroughGateway,
  saveAnalyticalDocSnapshot,
  saveNvisorState,
  updateGatewayConfig,
} from './services/nexusClient';
import type {
  AxisFilterState,
  CapturedErrorEvent,
  ChunkStatus,
  DataSourceMode,
  DslConfigState,
  ErrorCaptureSource,
  GatewayStatusInfo,
  IntermediateCommitProposal,
  McpToolDefinition,
  McpTransport,
  NexusEntity,
  NvisorDepthMode,
  NvisorThemeMode,
  OAuthUserProfile,
  PersistedNvisorState,
  PromptStudioRecord,
  PromptStudioRequest,
  SavedAnalyticalDoc,
  ToolBindings,
  WorkspaceSnapshot,
} from './types/nexus';
import { mergePersistedNvisorState } from './utils/causalEngine';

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

const DEPTH_OPTIONS: { id: NvisorDepthMode; label: string; shortLabel: string }[] = [
  { id: 'simple', label: 'Simples', shortLabel: 'Simples' },
  { id: 'layers', label: 'Camadas (T1–T4)', shortLabel: 'Camadas' },
  { id: 'topology', label: 'Rigor Topológico', shortLabel: 'Topológico' },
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

  // nvisor progressive depth, ergonomics, and chunk persistence
  const [depth, setDepth] = useState<NvisorDepthMode>('simple');
  const [theme, setTheme] = useState<NvisorThemeMode>('dark');
  const [readingRelief, setReadingRelief] = useState<boolean>(false);
  const [chunkStatuses, setChunkStatuses] = useState<Record<string, ChunkStatus>>(
    () => mergePersistedNvisorState(DEMO_CHUNKS, null).chunkStatuses,
  );
  const [appliedProposals, setAppliedProposals] = useState<
    Record<string, IntermediateCommitProposal>
  >({});
  const [selectedTraceId, setSelectedTraceId] = useState<string>(
    DEMO_TEMPORAL_TRACES[0]?.id || '',
  );
  const [savingState, setSavingState] = useState(false);

  // Round 2: Central multi-axis filter, DSL config, auto-captured errors, DuckDB docs, and OAuth Web
  const [axisFilter, setAxisFilter] = useState<AxisFilterState>({
    entityType: 'all',
    abstractionLevel: 'all',
    tier: 'ALL',
    compositionKind: 'all',
  });
  const [dslConfig, setDslConfig] = useState<DslConfigState>(DEFAULT_DSL_CONFIG);
  const [capturedErrors, setCapturedErrors] = useState<CapturedErrorEvent[]>([]);
  const [savedDocs, setSavedDocs] = useState<SavedAnalyticalDoc[]>([]);
  const [oauthProfile, setOauthProfile] = useState<OAuthUserProfile | null>(null);
  const [oauthHasToken, setOauthHasToken] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(
    () => workspace.entities[0]?.id || null,
  );
  const [promptSeedEntity, setPromptSeedEntity] = useState<NexusEntity | null>(null);
  const [promptHistory, setPromptHistory] = useState<PromptStudioRecord[]>([]);

  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [saveConfigError, setSaveConfigError] = useState<string | null>(null);
  const [gatewayProbeNotice, setGatewayProbeNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const hasUserMutatedStateRef = useRef(false);

  // Reset scroll when switching primary views so top panels (e.g. Temporal Timeline) are visible immediately
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  // Sync dark mode and keratoconus 45-degree reading relief on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('reading-relief', readingRelief);
  }, [theme, readingRelief]);

  // Initialize browser Google OAuth session state (token strictly in RAM)
  useEffect(() => {
    return initGoogleAuth(
      (profile, hasToken) => {
        setOauthProfile(profile);
        setOauthHasToken(hasToken);
      },
      () => {
        setOauthProfile(null);
        setOauthHasToken(false);
      },
    );
  }, []);

  // Hydrate persisted nvisor preferences, chunk markings, DSL rules, errors, and DuckDB analytical docs
  useEffect(() => {
    const controller = new AbortController();
    fetchNvisorState(controller.signal)
      .then((persisted) => {
        if (controller.signal.aborted || hasUserMutatedStateRef.current) return;
        setDepth(persisted.depth);
        setTheme(persisted.theme);
        setReadingRelief(Boolean(persisted.readingRelief));
        const merged = mergePersistedNvisorState(DEMO_CHUNKS, persisted);
        setChunkStatuses(merged.chunkStatuses);
        setAppliedProposals(merged.appliedProposals);
        if (persisted.dslConfig) {
          setDslConfig(persisted.dslConfig);
        }
        if (Array.isArray(persisted.capturedErrors)) {
          setCapturedErrors(persisted.capturedErrors);
        }
      })
      .catch(() => {
        // Keep safe local defaults if state endpoint is transiently unreachable
      });

    fetchNvisorSnapshots(controller.signal)
      .then((snap) => {
        if (!controller.signal.aborted && Array.isArray(snap.docs)) {
          setSavedDocs(snap.docs);
        }
      })
      .catch(() => {
        // Non-blocking snapshot fetch
      });

    return () => controller.abort();
  }, []);

  const persistStatePatch = useCallback(
    async (patch: Partial<PersistedNvisorState>) => {
      hasUserMutatedStateRef.current = true;
      setSavingState(true);
      try {
        await saveNvisorState(patch);
      } catch {
        // Non-blocking persistence error: optimistic UI remains intact
      } finally {
        setSavingState(false);
      }
    },
    [],
  );

  const recordCapturedError = useCallback(
    (source: ErrorCaptureSource, message: string, stack?: string, endpoint?: string) => {
      const captured = createCapturedError({
        source,
        message,
        stack,
        endpoint,
        chunks: DEMO_CHUNKS,
        commits: DEMO_GIT_COMMITS,
      });
      setCapturedErrors((prev) => {
        const next = [captured, ...prev].slice(0, 40);
        void persistStatePatch({ capturedErrors: next });
        return next;
      });
      return captured;
    },
    [persistStatePatch],
  );

  // Install global error / unhandled rejection capture sentinel
  useEffect(() => {
    return installGlobalErrorCapture({
      chunks: DEMO_CHUNKS,
      commits: DEMO_GIT_COMMITS,
      onCapture: (captured) => {
        setCapturedErrors((prev) => {
          const next = [captured, ...prev].slice(0, 40);
          void persistStatePatch({ capturedErrors: next });
          return next;
        });
      },
    });
  }, [persistStatePatch]);

  const handleDepthChange = (nextDepth: NvisorDepthMode) => {
    setDepth(nextDepth);
    void persistStatePatch({ depth: nextDepth });
  };

  const handleToggleTheme = () => {
    const nextTheme: NvisorThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    void persistStatePatch({ theme: nextTheme });
  };

  const handleToggleReadingRelief = () => {
    const nextRelief = !readingRelief;
    setReadingRelief(nextRelief);
    void persistStatePatch({ readingRelief: nextRelief });
  };

  const handleChangeChunkStatus = (chunkId: string, nextStatus: ChunkStatus) => {
    setChunkStatuses((prev) => {
      const updated = { ...prev, [chunkId]: nextStatus };
      void persistStatePatch({ chunkStatuses: updated });
      return updated;
    });
  };

  const handleApplyProposal = (
    traceId: string,
    proposal: IntermediateCommitProposal,
  ) => {
    const stamped: IntermediateCommitProposal = {
      ...proposal,
      appliedAt: new Date().toISOString(),
    };
    setAppliedProposals((prev) => {
      const nextApplied = { ...prev, [traceId]: stamped };
      void persistStatePatch({ appliedProposals: nextApplied });
      return nextApplied;
    });
    setWorkspace((prev) => ({
      ...prev,
      events: [
        {
          id: `evt-mnc-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: 'insight',
          title: `Commit MNC aplicado: ${stamped.id}`,
          status: 'success',
          summary: `${stamped.preservedChunkCount} chunk(s) preservados; ${stamped.contaminatedAvoidedCount} retrabalho(s) evitados.`,
        },
        ...prev.events,
      ],
    }));
  };

  const handleMitigateChunk = (chunkId: string) => {
    handleChangeChunkStatus(chunkId, 'mitigated');
  };

  const handleInspectCulpritInTimeline = (chunkId: string) => {
    const matchingTrace = DEMO_TEMPORAL_TRACES.find(
      (t) => t.culpritChunkId === chunkId || t.affectedChunkIds.includes(chunkId),
    );
    if (matchingTrace) {
      setSelectedTraceId(matchingTrace.id);
    }
    setActiveTab('history');
  };

  const handleTraceCapturedErrorInHistory = (errorEvent: CapturedErrorEvent) => {
    setCapturedErrors((prev) => {
      const next = prev.map((e) =>
        e.id === errorEvent.id && e.status === 'open'
          ? { ...e, status: 'traced' as const }
          : e,
      );
      void persistStatePatch({ capturedErrors: next });
      return next;
    });
    setSelectedTraceId(`trace-err-${errorEvent.id}`);
    setActiveTab('history');
  };

  const handleSimulateCapture = () => {
    recordCapturedError(
      'runtime',
      'TypeError: hide_thoughts undefined no canal QuantaMiddleware (simulação controlada)',
      'at thought_transform (quanta_middleware.ts:44) -> chk-03-adr033',
      '/api/mcp/rpc',
    );
  };

  const handleClearCapturedErrors = () => {
    setCapturedErrors([]);
    void persistStatePatch({ capturedErrors: [] });
  };

  const handleSaveDslConfig = (nextDsl: DslConfigState) => {
    setDslConfig(nextDsl);
    void persistStatePatch({ dslConfig: nextDsl });
  };

  const handleSaveAnalyticalDoc = async (doc: SavedAnalyticalDoc) => {
    setSavedDocs((prev) => [doc, ...prev].slice(0, 25));
    try {
      const saved = await saveAnalyticalDocSnapshot(doc);
      if (Array.isArray(saved.docs)) {
        setSavedDocs(saved.docs);
      }
    } catch {
      // Optimistic doc remains visible in session
    }
  };

  const handleOAuthSignIn = async () => {
    setOauthBusy(true);
    setOauthError(null);
    try {
      const res = await signInWithGoogleWeb();
      setOauthProfile(res.profile);
      setOauthHasToken(Boolean(res.accessToken));
    } catch (err) {
      setOauthError(
        err instanceof Error ? err.message : 'Falha na autenticação Google OAuth.',
      );
    } finally {
      setOauthBusy(false);
    }
  };

  const handleOAuthSignOut = async () => {
    setOauthBusy(true);
    try {
      await signOutGoogleWeb();
      setOauthProfile(null);
      setOauthHasToken(false);
    } finally {
      setOauthBusy(false);
    }
  };

  const refreshWorkspace = useCallback(
    async (targetMode: DataSourceMode, statusOverride?: GatewayStatusInfo) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (targetMode === 'demo') {
        setWorkspace((prev) => {
          const base = getDemoWorkspaceSnapshot();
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

  // Initial server gateway probe (read-only, never emits 502 on startup if local gateway is offline)
  useEffect(() => {
    const controller = new AbortController();
    fetchGatewayStatus(controller.signal, true)
      .then((status) => {
        if (controller.signal.aborted) return;
        setGatewayStatus(status);
        if (status.configured && status.reachable !== false) {
          setGatewayProbeNotice(null);
          setMode('live');
          void refreshWorkspace('live', status);
        } else if (status.configured && status.reachable === false) {
          setGatewayProbeNotice(
            `Gateway configurado (${status.gatewayUrl}) indisponível neste ambiente (${status.probeError || 'offline'}). Exibindo Modo Demonstração.`,
          );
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
    const useGeminiPriority =
      oauthHasToken ||
      (request.groundingMode && request.groundingMode !== 'none') ||
      mode === 'demo';

    let result: { ok: boolean; record?: PromptStudioRecord; errorMessage?: string };

    if (useGeminiPriority) {
      const scopedEntities = workspace.entities.slice(0, 4);
      const groundingPrompt = [
        `Objetivo (${request.format}, nível ${request.detailLevel}): ${request.objective}`,
        request.context ? `Contexto estrutural: ${request.context}` : '',
        request.constraints ? `Restrições: ${request.constraints}` : '',
        `Entidades NEXUS no escopo (${request.scope}): ${scopedEntities.map((e) => `${e.name} [${e.path}]`).join('; ')}`,
        'Gere um prompt estruturado, verificável e em Português.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const geminiRes = await generateWithGeminiPriority({
        prompt: groundingPrompt,
        groundingMode: request.groundingMode || 'none',
        preferOAuth: true,
      });

      if (geminiRes.ok) {
        const nowIso = new Date().toISOString();
        result = {
          ok: true,
          record: {
            id: `prompt-${Date.now()}`,
            createdAt: nowIso,
            mode,
            request,
            generatedPrompt: geminiRes.text,
            editedPrompt: geminiRes.text,
            origin: 'nexus_model',
            sources: scopedEntities.map((e) => ({
              id: e.id,
              label: e.name,
              path: e.path,
              levelLabel: e.levelLabel,
            })),
            warnings: geminiRes.warnings,
            authMode: geminiRes.authMode,
            groundingMode: geminiRes.groundingMode,
            citations: geminiRes.citations,
            gatewayToolUsed:
              geminiRes.authMode === 'oauth_web'
                ? 'gemini-oauth-web'
                : 'gemini-server-proxy',
            pipelineSteps: [
              {
                step:
                  geminiRes.authMode === 'oauth_web'
                    ? 'Google OAuth Web (RAM)'
                    : 'Proxy Gemini (Servidor)',
                status: 'completed',
                detail:
                  geminiRes.authMode === 'oauth_web'
                    ? 'Inferência direta no navegador com token em memória.'
                    : 'Inferência protegida via servidor sem expor chaves.',
              },
              {
                step: `Grounding (${geminiRes.groundingMode})`,
                status: 'completed',
                detail: `${geminiRes.citations.length} citação(ões) vinculada(s).`,
              },
              {
                step: 'Prompt Refinado',
                status: 'completed',
                detail: 'Pronto para edição e auditoria humana.',
              },
            ],
          },
        };
      } else {
        result = await runPromptStudioThroughGateway({
          mode,
          request,
          availableEntities: workspace.entities,
          toolBindings: gatewayStatus.toolBindings,
        });
      }
    } else {
      result = await runPromptStudioThroughGateway({
        mode,
        request,
        availableEntities: workspace.entities,
        toolBindings: gatewayStatus.toolBindings,
      });
    }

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
      recordCapturedError(
        'mcp',
        result.errorMessage || 'Falha no Prompt Studio via gateway-MCP',
        undefined,
        '/api/mcp/rpc',
      );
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
    <ErrorBoundary
      onCaptureError={(msg, stack) => {
        recordCapturedError('react', msg, stack);
      }}
    >
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B111E] text-slate-900 dark:text-[#DCE4F0] flex flex-col transition-colors">
        {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
        <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-4 lg:px-6 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label={mobileNavOpen ? 'Fechar menu' : 'Abrir menu de navegação'}
              aria-expanded={mobileNavOpen}
              className="lg:hidden rounded-lg p-1.5 text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-100 dark:hover:bg-[#172236] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('overview');
              }}
              aria-label="nvisor — nexus-visor"
              className="inline-flex items-baseline gap-2 font-display text-xl font-bold tracking-wide text-slate-900 dark:text-[#DCE4F0] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              <span>nvisor</span>
              <span className="hidden sm:inline text-xs font-mono font-normal text-slate-500 dark:text-[#93A4BE]">
                nexus-visor
              </span>
            </a>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 dark:text-[#93A4BE] whitespace-nowrap shrink-0">
            <span>Workspace</span>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-slate-900 dark:text-[#DCE4F0]">
              {currentNavItem.shortTitle}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setConfigModalOpen(true)}
              aria-label="Configurar Gateway"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-[#172236] dark:border dark:border-[#26334D] px-3 sm:px-3.5 py-2 text-xs font-medium text-white dark:text-[#DCE4F0] hover:bg-slate-800 dark:hover:bg-[#1E2C47] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Server className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Configurar Gateway</span>
              <span className="sm:hidden">Gateway</span>
            </button>
          </div>
        </header>

        {/* Workspace Control Strip: Progressive Depth + Ergonomics (45° Keratoconus & Dark Mode) */}
        <div className="border-b border-slate-200 dark:border-[#26334D] bg-slate-100/80 dark:bg-[#121A2B]/90 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700 dark:text-[#93A4BE] mr-1">
              Profundidade:
            </span>
            <div
              role="group"
              aria-label="Profundidade de visualização"
              className="inline-flex rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] p-0.5"
            >
              {DEPTH_OPTIONS.map((opt) => {
                const active = depth === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleDepthChange(opt.id)}
                    aria-pressed={active}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-[#60A5FA]/20 dark:text-[#DCE4F0] dark:border dark:border-[#60A5FA]/50'
                        : 'text-slate-600 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-[#DCE4F0]'
                    }`}
                  >
                    <span className="hidden sm:inline">{opt.label}</span>
                    <span className="sm:hidden">{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleReadingRelief}
              aria-pressed={readingRelief}
              title="Amplia espaçamento de caracteres e entrelinhas para conforto visual (ceratocone 45°)"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                readingRelief
                  ? 'border-emerald-500/60 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-[#6EE7B7]'
                  : 'border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] text-slate-700 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-[#DCE4F0]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Alívio 45°</span>
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-pressed={theme === 'dark'}
              aria-label={theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#172236] whitespace-nowrap"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                  <span>Claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-700" aria-hidden="true" />
                  <span>Escuro</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Explicit Mode / Honesty Banner */}
        {mode === 'demo' ? (
          <div
            role="status"
            className="border-b border-amber-200 dark:border-[#26334D] bg-amber-50 dark:bg-[#172236]/80 px-4 lg:px-6 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-950 dark:text-[#DCE4F0]"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-[#FBBF24] shrink-0" aria-hidden="true" />
              <span>
                <strong>Modo Demonstração ativo:</strong>{' '}
                {gatewayProbeNotice ||
                  'exibindo catálogo e chunks do NEXUS. Nenhum gateway-MCP real está conectado.'}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {gatewayStatus.configured && (
                <button
                  type="button"
                  onClick={() => handleModeChange('live')}
                  className="font-semibold text-amber-900 dark:text-[#34D399] underline hover:text-amber-950 dark:hover:text-[#DCE4F0] whitespace-nowrap"
                >
                  Tentar modo real
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfigModalOpen(true)}
                className="font-semibold text-amber-900 dark:text-[#60A5FA] underline hover:text-amber-950 dark:hover:text-[#DCE4F0] text-left sm:text-right whitespace-nowrap"
              >
                Conectar gateway real →
              </button>
            </div>
          </div>
        ) : (
          <div
            role="status"
            className="border-b border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-[#DCE4F0]"
          >
            <div className="flex items-center gap-3">
              <StatusIndicator
                mode={workspace.mode}
                connectionState={workspace.connectionState}
              />
              <span aria-hidden="true" className="text-slate-300 dark:text-[#26334D]">·</span>
              <span>{workspace.transportNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => handleModeChange('demo')}
              className="font-medium text-slate-700 dark:text-[#60A5FA] underline hover:text-slate-900 dark:hover:text-[#DCE4F0] whitespace-nowrap shrink-0"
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
            } lg:static lg:block lg:w-60 shrink-0 border-r border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B]`}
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
                        ? 'bg-blue-50 text-blue-800 dark:bg-[#172236] dark:text-[#DCE4F0] dark:border dark:border-[#60A5FA]/40'
                        : 'text-slate-700 dark:text-[#93A4BE] hover:bg-slate-100 dark:hover:bg-[#172236]/70 hover:text-slate-900 dark:hover:text-[#DCE4F0]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-blue-700 dark:text-[#60A5FA]' : 'text-slate-500 dark:text-[#93A4BE]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mx-3 mt-4 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F0]">
                Estado do adaptador
              </div>
              <StatusIndicator
                mode={workspace.mode}
                connectionState={workspace.connectionState}
              />
              <div className="text-xs text-slate-600 dark:text-[#93A4BE]">
                {mode === 'demo'
                  ? 'Dados estruturais + chunks salvos localmente.'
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
                  depth={depth}
                  chunks={DEMO_CHUNKS}
                  chunkStatuses={chunkStatuses}
                  savingState={savingState}
                  axisFilter={axisFilter}
                  onChangeAxisFilter={setAxisFilter}
                  capturedErrors={capturedErrors}
                  onTraceErrorInHistory={handleTraceCapturedErrorInHistory}
                  onSimulateCapture={handleSimulateCapture}
                  onClearCapturedErrors={handleClearCapturedErrors}
                  onChangeChunkStatus={handleChangeChunkStatus}
                  onInspectCulpritInTimeline={handleInspectCulpritInTimeline}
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
                  onOpenGatewayConfig={() => setConfigModalOpen(true)}
                  axisFilter={axisFilter}
                  onChangeAxisFilter={setAxisFilter}
                  dslConfig={dslConfig}
                  loading={loading}
                />
              )}

              {activeTab === 'abstractions' && (
                <AbstractionsView
                  workspace={workspace}
                  depth={depth}
                  selectedEntityId={selectedEntityId}
                  onSelectEntity={setSelectedEntityId}
                  onOpenInExplore={openEntityInExplore}
                  axisFilter={axisFilter}
                  onChangeAxisFilter={setAxisFilter}
                />
              )}

              {activeTab === 'history' && (
                <HistoryView
                  workspace={workspace}
                  selectedEntityId={selectedEntityId}
                  onSelectEntity={setSelectedEntityId}
                  traces={DEMO_TEMPORAL_TRACES}
                  selectedTraceId={selectedTraceId}
                  onSelectTraceId={setSelectedTraceId}
                  chunkStatuses={chunkStatuses}
                  appliedProposals={appliedProposals}
                  onApplyProposal={handleApplyProposal}
                  onMitigateChunk={handleMitigateChunk}
                  gitCommits={DEMO_GIT_COMMITS}
                  capturedErrors={capturedErrors}
                />
              )}

              {activeTab === 'insights' && (
                <InsightsView
                  workspace={workspace}
                  depth={depth}
                  chunks={DEMO_CHUNKS}
                  chunkStatuses={chunkStatuses}
                  commits={DEMO_GIT_COMMITS}
                  capturedErrors={capturedErrors}
                  savedDocs={savedDocs}
                  oauthAuthenticated={oauthHasToken}
                  onSaveAnalyticalDoc={handleSaveAnalyticalDoc}
                  onOpenEntity={openEntityInExplore}
                />
              )}

              {activeTab === 'prompt-studio' && (
                <PromptStudioView
                  workspace={workspace}
                  gatewayStatus={gatewayStatus}
                  seedEntity={promptSeedEntity}
                  history={promptHistory}
                  oauthProfile={oauthProfile}
                  oauthHasToken={oauthHasToken}
                  oauthBusy={oauthBusy}
                  oauthError={oauthError}
                  onOAuthSignIn={() => void handleOAuthSignIn()}
                  onOAuthSignOut={() => void handleOAuthSignOut()}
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
          dslConfig={dslConfig}
          onSaveDslConfig={handleSaveDslConfig}
          oauthProfile={oauthProfile}
          oauthHasToken={oauthHasToken}
          oauthBusy={oauthBusy}
          oauthError={oauthError}
          onOAuthSignIn={() => void handleOAuthSignIn()}
          onOAuthSignOut={() => void handleOAuthSignOut()}
          onSaveConfig={handleSaveGatewayConfig}
          saving={savingConfig}
          saveError={saveConfigError}
        />
      </div>
    </ErrorBoundary>
  );
}
