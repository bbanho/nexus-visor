import {
  DEMO_ENTITIES,
  DEMO_EVENTS,
  DEMO_INSIGHTS,
  DEMO_LEVELS,
  DEMO_SNAPSHOTS,
  DEMO_TOOLS,
} from '../data/demoNexusData';
import type {
  ContextComposeRequest,
  ContextComposeResponse,
  DataSourceMode,
  EngineBoardData,
  EngineOverviewData,
  EngineTimelineData,
  EngineTraceData,
  GatewayStatusInfo,
  McpToolDefinition,
  NexusAbstractionLevel,
  NexusEntity,
  NexusEvent,
  NexusInsight,
  NexusVersionSnapshot,
  PersistedNvisorState,
  PromptPipelineStep,
  PromptSourceRef,
  PromptStudioRecord,
  PromptStudioRequest,
  SavedAnalyticalDoc,
  ToolBindings,
  WorkspaceSnapshot,
} from '../types/nexus';
import { filterEntities, rankEntitiesByRelevance } from '../utils/nexusFilter';

export interface McpRpcResult {
  ok: boolean;
  latencyMs?: number;
  errorCode?: string;
  message?: string;
  rpcResponse?: {
    jsonrpc?: string;
    id?: string | number;
    result?: unknown;
    error?: { code?: number; message?: string; data?: unknown };
  };
}

export async function fetchNvisorState(
  signal?: AbortSignal,
): Promise<PersistedNvisorState> {
  const response = await fetch('/api/nvisor/state', { signal });
  if (!response.ok) {
    throw new Error(`Falha ao carregar progresso salvo (${response.status}).`);
  }
  return response.json();
}

export async function saveNvisorState(
  patch: Partial<PersistedNvisorState>,
  signal?: AbortSignal,
): Promise<PersistedNvisorState> {
  const response = await fetch('/api/nvisor/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
    signal,
  });
  if (!response.ok) {
    throw new Error(`Falha ao salvar progresso do nvisor (${response.status}).`);
  }
  return response.json();
}

export async function fetchNvisorSnapshots(
  signal?: AbortSignal,
): Promise<{ docs: SavedAnalyticalDoc[]; updatedAt: string }> {
  const response = await fetch('/api/nvisor/snapshots', { signal });
  if (!response.ok) {
    throw new Error(`Falha ao carregar snapshots analíticos (${response.status}).`);
  }
  return response.json();
}

export async function saveAnalyticalDocSnapshot(
  doc: SavedAnalyticalDoc,
  signal?: AbortSignal,
): Promise<{ ok: boolean; docs: SavedAnalyticalDoc[]; updatedAt: string }> {
  const response = await fetch('/api/nvisor/snapshots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(doc),
    signal,
  });
  if (!response.ok) {
    throw new Error(`Falha ao salvar documento analítico (${response.status}).`);
  }
  return response.json();
}

export async function requestGeminiMncRefinement(params: {
  traceTitle: string;
  symptom: string;
  culpritChunkId: string;
  patchBefore: string;
  baseProposal: string;
}): Promise<{
  ok: boolean;
  model?: string;
  summary?: string;
  patchAfter?: string;
  rationale?: string;
  errorCode?: string;
  message?: string;
}> {
  const response = await fetch('/api/nexus/suggest-intervention', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await response.json();
  if (!response.ok || !data.ok) {
    return {
      ok: false,
      errorCode: data.errorCode || `HTTP_${response.status}`,
      message: data.message || 'Não foi possível refinar via Gemini no servidor.',
    };
  }
  return data;
}

export async function fetchGatewayStatus(
  signal?: AbortSignal,
  probe = false,
): Promise<GatewayStatusInfo> {
  const url = probe ? '/api/mcp/status?probe=1' : '/api/mcp/status';
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Falha ao consultar status do gateway (${response.status}).`);
  }
  return response.json();
}

export async function updateGatewayConfig(
  config: Partial<{
    gatewayUrl: string;
    transport: GatewayStatusInfo['transport'];
    timeoutMs: number;
    pollingIntervalMs: number;
    toolBindings: ToolBindings;
  }>,
  signal?: AbortSignal,
): Promise<GatewayStatusInfo> {
  const response = await fetch('/api/mcp/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
    signal,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Não foi possível salvar a configuração do gateway.');
  }
  return data;
}

export async function callMcpRpc(
  method: string,
  params?: unknown,
  signal?: AbortSignal,
): Promise<McpRpcResult> {
  const response = await fetch('/api/mcp/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      ...(params !== undefined ? { params } : {}),
    }),
    signal,
  });

  const data = (await response.json()) as McpRpcResult;
  if (!response.ok || !data.ok) {
    return {
      ok: false,
      latencyMs: data.latencyMs,
      errorCode: data.errorCode || `HTTP_${response.status}`,
      message:
        data.message ||
        `Erro ao executar "${method}" no gateway-MCP (HTTP ${response.status}).`,
    };
  }

  if (data.rpcResponse?.error) {
    return {
      ok: false,
      latencyMs: data.latencyMs,
      errorCode: `RPC_${data.rpcResponse.error.code ?? 'ERROR'}`,
      message:
        data.rpcResponse.error.message ||
        'O servidor MCP retornou um erro JSON-RPC.',
      rpcResponse: data.rpcResponse,
    };
  }

  return data;
}

export function getDemoWorkspaceSnapshot(): WorkspaceSnapshot {
  return {
    mode: 'demo',
    connectionState: 'connected',
    lastUpdatedAt: new Date().toISOString(),
    lastError: null,
    transportNotice:
      'Modo Demonstração ativo: os dados abaixo são simulados para exploração da interface e não refletem um gateway-MCP real.',
    tools: DEMO_TOOLS,
    entities: DEMO_ENTITIES,
    levels: DEMO_LEVELS,
    events: DEMO_EVENTS,
    snapshots: DEMO_SNAPSHOTS,
    insights: DEMO_INSIGHTS,
  };
}

function extractMcpTools(rpcResult: unknown): McpToolDefinition[] {
  if (!rpcResult || typeof rpcResult !== 'object') return [];
  const rawTools = (rpcResult as { tools?: unknown }).tools;
  if (!Array.isArray(rawTools)) return [];

  return rawTools
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const name = typeof item.name === 'string' ? item.name : 'unnamed_tool';
      const annotations = item.annotations as { destructiveHint?: boolean; readOnlyHint?: boolean } | undefined;
      const mutating = Boolean(
        annotations?.destructiveHint ||
          (annotations && annotations.readOnlyHint === false) ||
          /delete|drop|rebuild|write|update|mutate|reset/i.test(name),
      );
      return {
        name,
        description: typeof item.description === 'string' ? item.description : undefined,
        inputSchema:
          item.inputSchema && typeof item.inputSchema === 'object'
            ? (item.inputSchema as McpToolDefinition['inputSchema'])
            : undefined,
        mutating,
      };
    });
}

function parseToolPayload(rpcResult: unknown): unknown {
  if (!rpcResult || typeof rpcResult !== 'object') return null;
  const typed = rpcResult as {
    structuredContent?: unknown;
    content?: { type?: string; text?: string }[];
  };
  if (typed.structuredContent !== undefined) return typed.structuredContent;
  if (Array.isArray(typed.content)) {
    const textPart = typed.content.find((part) => part.type === 'text' && typeof part.text === 'string');
    if (textPart?.text) {
      try {
        return JSON.parse(textPart.text);
      } catch {
        return textPart.text;
      }
    }
  }
  return rpcResult;
}

export async function fetchEngineWorkspace(
  signal?: AbortSignal,
): Promise<{
  ok: boolean;
  levels: NexusAbstractionLevel[];
  entities: NexusEntity[];
  events: NexusEvent[];
  insights: NexusInsight[];
  snapshots: NexusVersionSnapshot[];
  engineOverview?: EngineOverviewData;
  error?: string;
}> {
  const response = await fetch('/api/engine/workspace', { signal });
  const data = await response.json();
  if (!response.ok || !data.ok) {
    throw new Error(data.error || `Falha ao consultar /api/engine/workspace (${response.status}).`);
  }
  return data;
}

export async function fetchEngineTrace(
  params: { path?: string; blobId?: string; depth?: 'simple' | 'layers' | 'topology' },
  signal?: AbortSignal,
): Promise<EngineTraceData> {
  const qs = new URLSearchParams();
  if (params.path) qs.set('path', params.path);
  if (params.blobId) qs.set('blob_id', params.blobId);
  qs.set('depth', params.depth || 'topology');
  const response = await fetch(`/api/engine/trace?${qs.toString()}`, { signal });
  const data = (await response.json()) as EngineTraceData;
  if (!response.ok && response.status !== 404) {
    throw new Error(data.error || `Falha ao consultar /api/engine/trace (${response.status}).`);
  }
  return data;
}

export async function fetchEngineBoard(
  params?: { limit?: number; project?: string },
  signal?: AbortSignal,
): Promise<EngineBoardData> {
  const qs = new URLSearchParams();
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.project && params.project !== 'all') qs.set('project', params.project);
  const queryStr = qs.toString();
  const response = await fetch(`/api/engine/board${queryStr ? `?${queryStr}` : ''}`, { signal });
  const data = (await response.json()) as EngineBoardData;
  if (!response.ok || !data.ok) {
    throw new Error(data.error || `Falha ao consultar /api/engine/board (${response.status}).`);
  }
  return data;
}

export async function fetchEngineTimeline(
  fsPath: string,
  signal?: AbortSignal,
): Promise<EngineTimelineData> {
  const response = await fetch(
    `/api/engine/timeline?path=${encodeURIComponent(fsPath)}`,
    { signal },
  );
  const data = (await response.json()) as EngineTimelineData;
  if (!response.ok && response.status !== 404) {
    throw new Error(data.error || `Falha ao consultar /api/engine/timeline (${response.status}).`);
  }
  return data;
}

export async function composeEngineContext(
  request: ContextComposeRequest,
  signal?: AbortSignal,
): Promise<ContextComposeResponse> {
  const response = await fetch('/api/engine/context-compose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  const data = (await response.json()) as ContextComposeResponse;
  if (!response.ok || !data.ok) {
    throw new Error(
      data.error || `Falha ao compor contexto em /api/engine/context-compose (${response.status}).`,
    );
  }
  return data;
}

export async function loadLiveWorkspaceSnapshot(
  status: GatewayStatusInfo,
  signal?: AbortSignal,
): Promise<WorkspaceSnapshot> {
  const now = new Date().toISOString();
  if (!status.configured) {
    return {
      mode: 'live',
      connectionState: 'unconfigured',
      lastUpdatedAt: now,
      lastError:
        'Nenhum endpoint real de gateway-MCP ou nexus-engine configurado. Informe a URL no painel de adaptação ou defina MCP_GATEWAY_URL / NEXUS_ENGINE_URL no servidor.',
      transportNotice:
        'Modo Gateway Real selecionado, porém sem URL configurada. Nenhum dado mock foi injetado.',
      tools: [],
      entities: [],
      levels: [],
      events: [],
      snapshots: [],
      insights: [],
    };
  }

  const mcpTask = (async (): Promise<{
    ok: boolean;
    error: string | null;
    tools: McpToolDefinition[];
    latencyMs?: number;
  }> => {
    if (!status.gatewayUrl) {
      return { ok: false, error: null, tools: [] };
    }
    const initRes = await callMcpRpc(
      'initialize',
      {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'nexus-explorer-web', version: '1.0.0' },
      },
      signal,
    );
    if (!initRes.ok) {
      return {
        ok: false,
        error: initRes.message || 'Falha ao inicializar sessão com o gateway-MCP.',
        tools: [],
        latencyMs: initRes.latencyMs,
      };
    }
    const toolsRes = await callMcpRpc('tools/list', {}, signal);
    return {
      ok: true,
      error: null,
      tools: toolsRes.ok ? extractMcpTools(toolsRes.rpcResponse?.result) : [],
      latencyMs: toolsRes.latencyMs ?? initRes.latencyMs,
    };
  })();

  const engineTask = (async (): Promise<{
    ok: boolean;
    error: string | null;
    data: Awaited<ReturnType<typeof fetchEngineWorkspace>> | null;
  }> => {
    if (!status.engineUrl && status.engineReachable === false) {
      return { ok: false, error: null, data: null };
    }
    try {
      const data = await fetchEngineWorkspace(signal);
      return { ok: true, error: null, data };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao consultar nexus-engine.',
        data: null,
      };
    }
  })();

  const [mcpOutcome, engineOutcome] = await Promise.all([mcpTask, engineTask]);
  const mcpOk = mcpOutcome.ok;
  const mcpError = mcpOutcome.error;
  const discoveredTools = mcpOutcome.tools;
  const mcpLatencyMs = mcpOutcome.latencyMs;
  const engineOk = engineOutcome.ok;
  const engineError = engineOutcome.error;
  const engineData = engineOutcome.data;

  if (!mcpOk && !engineOk) {
    const combinedError = [mcpError, engineError].filter(Boolean).join(' | ') ||
      'Célula real inacessível.';
    return {
      mode: 'live',
      connectionState: 'error',
      lastUpdatedAt: now,
      lastError: combinedError,
      transportNotice: `Falha na conexão real (${status.transport}). Nenhum dado simulado foi exibido no lugar.`,
      tools: [],
      entities: [],
      levels: [],
      events: [
        {
          id: `evt-err-${Date.now()}`,
          timestamp: now,
          type: 'connection',
          title: 'Falha ao conectar à célula real',
          status: 'error',
          summary: combinedError,
          durationMs: mcpLatencyMs,
        },
      ],
      snapshots: [],
      insights: [],
    };
  }

  const liveEvents: NexusEvent[] = engineData?.events ? [...engineData.events] : [];
  if (mcpOk) {
    liveEvents.unshift({
      id: `evt-init-${Date.now()}`,
      timestamp: now,
      type: 'connection',
      title: 'Handshake MCP concluído',
      status: 'success',
      summary: `${discoveredTools.length} tool(s) descoberta(s) via tools/list.`,
      durationMs: mcpLatencyMs,
    });
  } else if (status.gatewayUrl && mcpError) {
    liveEvents.unshift({
      id: `evt-mcp-warn-${Date.now()}`,
      timestamp: now,
      type: 'connection',
      title: 'MCP indisponível (seguindo com nexus-engine)',
      status: 'warning',
      summary: mcpError,
    });
  }

  let entities: NexusEntity[] = engineData?.entities ? [...engineData.entities] : [];
  let levels: NexusAbstractionLevel[] = engineData?.levels ? [...engineData.levels] : [];
  let insights: NexusInsight[] = engineData?.insights ? [...engineData.insights] : [];
  let snapshots: NexusVersionSnapshot[] = engineData?.snapshots ? [...engineData.snapshots] : [];

  if (status.toolBindings.search) {
    const searchRes = await callMcpRpc(
      'tools/call',
      { name: status.toolBindings.search, arguments: { query: '*' } },
      signal,
    );
    if (searchRes.ok) {
      const payload = parseToolPayload(searchRes.rpcResponse?.result);
      if (payload && typeof payload === 'object' && Array.isArray((payload as { entities?: unknown }).entities)) {
        entities = ((payload as { entities: NexusEntity[] }).entities).map((item) => ({
          ...item,
          sourceOrigin: 'live',
        }));
      }
      liveEvents.unshift({
        id: `evt-search-${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: 'query',
        title: `Execução de ${status.toolBindings.search}`,
        status: 'success',
        summary: `${entities.length} registro(s) mapeado(s).`,
        toolName: status.toolBindings.search,
        durationMs: searchRes.latencyMs,
      });
    } else {
      liveEvents.unshift({
        id: `evt-search-err-${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: 'query',
        title: `Erro em ${status.toolBindings.search}`,
        status: 'error',
        summary: searchRes.message || 'Falha ao consultar tool mapeada.',
        toolName: status.toolBindings.search,
      });
    }
  }

  if (status.toolBindings.abstractions) {
    const absRes = await callMcpRpc(
      'tools/call',
      { name: status.toolBindings.abstractions, arguments: {} },
      signal,
    );
    if (absRes.ok) {
      const payload = parseToolPayload(absRes.rpcResponse?.result);
      if (payload && typeof payload === 'object' && Array.isArray((payload as { levels?: unknown }).levels)) {
        levels = (payload as { levels: NexusAbstractionLevel[] }).levels;
      }
    }
  }

  if (status.toolBindings.insights) {
    const insRes = await callMcpRpc(
      'tools/call',
      { name: status.toolBindings.insights, arguments: {} },
      signal,
    );
    if (insRes.ok) {
      const payload = parseToolPayload(insRes.rpcResponse?.result);
      if (payload && typeof payload === 'object' && Array.isArray((payload as { insights?: unknown }).insights)) {
        insights = (payload as { insights: NexusInsight[] }).insights;
      }
    }
  }

  if (status.toolBindings.history) {
    const histRes = await callMcpRpc(
      'tools/call',
      { name: status.toolBindings.history, arguments: {} },
      signal,
    );
    if (histRes.ok) {
      const payload = parseToolPayload(histRes.rpcResponse?.result);
      if (payload && typeof payload === 'object' && Array.isArray((payload as { snapshots?: unknown }).snapshots)) {
        snapshots = (payload as { snapshots: NexusVersionSnapshot[] }).snapshots;
      }
    }
  }

  const pollingSec = Math.round(status.pollingIntervalMs / 1000);
  const activeSources = [
    engineOk ? `nexus-engine (${status.engineUrl || 'http://127.0.0.1:8000'})` : null,
    mcpOk ? `nexus-mcp (${status.gatewayUrl || status.transport})` : null,
  ].filter(Boolean);
  return {
    mode: 'live',
    connectionState: 'connected',
    lastUpdatedAt: new Date().toISOString(),
    lastError: null,
    transportNotice:
      activeSources.length > 0
        ? `Conectado à célula real: ${activeSources.join(' + ')}. Atualização sob demanda ou polling moderado (${pollingSec}s).`
        : `Conectado via ${status.transport}. Atualização sob demanda ou polling moderado (${pollingSec}s).`,
    tools: discoveredTools,
    entities,
    levels,
    events: liveEvents,
    snapshots,
    insights,
    engineOverview: engineData?.engineOverview,
  };
}

export async function executeMcpToolCall(
  mode: DataSourceMode,
  tool: McpToolDefinition,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{
  ok: boolean;
  output: unknown;
  errorMessage?: string;
  latencyMs: number;
}> {
  if (mode === 'demo') {
    if (signal?.aborted) {
      return { ok: false, output: null, errorMessage: 'Operação cancelada.', latencyMs: 0 };
    }
    if (tool.name === 'nexus.search') {
      const query = String(args.query || '');
      const project = typeof args.project === 'string' ? args.project : 'all';
      const matches = filterEntities(DEMO_ENTITIES, {
        query,
        project,
        type: 'all',
        levelId: 'all',
      });
      return {
        ok: true,
        latencyMs: 38,
        output: {
          mode: 'demo',
          count: matches.length,
          entities: matches.map((m) => ({
            id: m.id,
            name: m.name,
            path: m.path,
            levelLabel: m.levelLabel,
          })),
        },
      };
    }

    if (tool.name === 'nexus.abstractions.traverse') {
      const entity = DEMO_ENTITIES.find((e) => e.id === String(args.entityId));
      if (!entity) {
        return {
          ok: false,
          latencyMs: 14,
          output: null,
          errorMessage: `Entidade "${String(args.entityId)}" não encontrada no catálogo demo.`,
        };
      }
      return {
        ok: true,
        latencyMs: 44,
        output: {
          mode: 'demo',
          anchor: entity.name,
          relations: entity.relations,
        },
      };
    }

    if (tool.name === 'nexus.history.compare') {
      const list = DEMO_SNAPSHOTS.filter((s) => s.entityId === String(args.entityId));
      return {
        ok: true,
        latencyMs: 26,
        output: { mode: 'demo', entityId: args.entityId, snapshots: list },
      };
    }

    if (tool.name === 'nexus.index.rebuild') {
      return {
        ok: true,
        latencyMs: 120,
        output: {
          mode: 'demo',
          status: 'simulated_rebuild_complete',
          project: args.project,
          forceFullScan: Boolean(args.forceFullScan),
          note: 'Execução simulada em modo demonstração; nenhum índice real foi alterado.',
        },
      };
    }

    return {
      ok: true,
      latencyMs: 30,
      output: {
        mode: 'demo',
        tool: tool.name,
        receivedArgs: args,
      },
    };
  }

  const rpc = await callMcpRpc(
    'tools/call',
    { name: tool.name, arguments: args },
    signal,
  );

  if (!rpc.ok) {
    return {
      ok: false,
      output: null,
      errorMessage: rpc.message || 'Falha ao executar tool MCP.',
      latencyMs: rpc.latencyMs ?? 0,
    };
  }

  return {
    ok: true,
    output: parseToolPayload(rpc.rpcResponse?.result),
    latencyMs: rpc.latencyMs ?? 0,
  };
}

function formatLabelForPromptFormat(format: PromptStudioRequest['format']): string {
  switch (format) {
    case 'structured_instruction':
      return 'Instrução estruturada';
    case 'technical_plan':
      return 'Plano técnico verificável';
    case 'critical_analysis':
      return 'Análise crítica e riscos';
    case 'system_prompt':
      return 'Prompt de sistema';
  }
}

function formatLabelForDetail(level: PromptStudioRequest['detailLevel']): string {
  switch (level) {
    case 'concise':
      return 'Conciso';
    case 'balanced':
      return 'Balanceado';
    case 'exhaustive':
      return 'Exaustivo';
  }
}

export async function runPromptStudioThroughGateway(params: {
  mode: DataSourceMode;
  request: PromptStudioRequest;
  availableEntities: NexusEntity[];
  toolBindings: ToolBindings;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; record?: PromptStudioRecord; errorMessage?: string }> {
  const { mode, request, availableEntities, toolBindings, signal } = params;
  const now = new Date().toISOString();

  if (!request.objective.trim()) {
    return {
      ok: false,
      errorMessage: 'Descreva o objetivo do prompt antes de enviar ao gateway-MCP.',
    };
  }

  if (mode === 'live') {
    const targetTool = toolBindings.promptStudio;
    if (!targetTool) {
      return {
        ok: false,
        errorMessage:
          'Nenhuma tool MCP foi mapeada para o Prompt Studio. Abra "Configurar Gateway" e vincule uma tool real descoberta via tools/list.',
      };
    }

    const rpc = await callMcpRpc(
      'tools/call',
      {
        name: targetTool,
        arguments: {
          objective: request.objective,
          context: request.context,
          scope: request.scope,
          format: request.format,
          detailLevel: request.detailLevel,
          constraints: request.constraints,
        },
      },
      signal,
    );

    if (!rpc.ok) {
      return {
        ok: false,
        errorMessage:
          rpc.message ||
          'O gateway-MCP não respondeu. O NEXUS não foi consultado e nenhum prompt foi simulado.',
      };
    }

    const parsed = parseToolPayload(rpc.rpcResponse?.result);
    let generatedPrompt = '';
    let sources: PromptSourceRef[] = [];
    let warnings: string[] = [];

    if (typeof parsed === 'string') {
      generatedPrompt = parsed;
      warnings.push(
        'A tool MCP retornou texto simples sem metadados estruturados de fontes.',
      );
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as {
        prompt?: string;
        refinedPrompt?: string;
        sources?: PromptSourceRef[];
        warnings?: string[];
      };
      generatedPrompt = obj.refinedPrompt || obj.prompt || JSON.stringify(parsed, null, 2);
      sources = Array.isArray(obj.sources) ? obj.sources : [];
      warnings = Array.isArray(obj.warnings) ? obj.warnings : [];
      if (sources.length === 0) {
        warnings.push('Nenhuma fonte explícita foi retornada pelo NEXUS para este prompt.');
      }
    }

    return {
      ok: true,
      record: {
        id: `prompt-${Date.now()}`,
        createdAt: now,
        mode: 'live',
        request,
        generatedPrompt,
        editedPrompt: generatedPrompt,
        origin: 'nexus_model',
        sources,
        warnings,
        gatewayToolUsed: targetTool,
        pipelineSteps: [
          {
            step: 'gateway-MCP',
            status: 'completed',
            detail: `Chamada JSON-RPC "tools/call" enviada para ${targetTool}.`,
          },
          {
            step: 'NEXUS (contexto e síntese)',
            status: warnings.length > 0 ? 'warning' : 'completed',
            detail:
              sources.length > 0
                ? `${sources.length} fonte(s) recuperada(s) pelo NEXUS.`
                : 'Resposta recebida sem lista explícita de fontes.',
          },
        ],
      },
    };
  }

  // Demo mode deterministic pipeline (clearly tagged as demonstration)
  const scopedEntities = availableEntities.filter((ent) => {
    if (!request.scope || request.scope === 'all') return true;
    return ent.project === request.scope || ent.levelId === request.scope;
  });

  const matched = rankEntitiesByRelevance(
    scopedEntities,
    `${request.objective} ${request.context}`.trim(),
  );

  const selectedSources = (matched.length > 0 ? matched : scopedEntities).slice(0, 4);
  const sources: PromptSourceRef[] = selectedSources.map((ent) => ({
    id: ent.id,
    label: ent.name,
    path: ent.path,
    levelLabel: ent.levelLabel,
  }));

  const warnings: string[] = [
    'Prompt gerado em Modo Demonstração: contexto recuperado do grafo simulado, não de um servidor NEXUS ativo.',
  ];
  if (matched.length === 0) {
    warnings.push(
      'Contexto incompleto: os termos informados não coincidiram diretamente com entidades específicas; foram usadas referências gerais do escopo.',
    );
  }
  if (!request.constraints.trim()) {
    warnings.push(
      'Nenhuma restrição explícita foi informada; considere adicionar limites de escopo ou critérios de validação.',
    );
  }

  const contextSection = sources
    .map((s) => `- ${s.label} (${s.path} · ${s.levelLabel})`)
    .join('\n');

  const detailDirective =
    request.detailLevel === 'concise'
      ? 'Mantenha a resposta direta em tópicos objetivos sem explicações extensas.'
      : request.detailLevel === 'exhaustive'
        ? 'Detalhe cada etapa com casos de borda, contratos, pré-condições e plano de verificação.'
        : 'Equilibre clareza executiva com especificações técnicas acionáveis.';

  const generatedPrompt = [
    `# Objetivo (${formatLabelForPromptFormat(request.format)})`,
    request.objective.trim(),
    '',
    '## Contexto Recuperado via NEXUS (Demo)',
    request.context.trim()
      ? `Contexto do usuário: ${request.context.trim()}`
      : 'Contexto adicional não informado pelo usuário.',
    '',
    'Fontes estruturais vinculadas:',
    contextSection || '- Nenhuma fonte encontrada no escopo selecionado.',
    '',
    '## Diretrizes de Execução',
    `- Escopo: ${request.scope === 'all' ? 'Todos os projetos indexados' : request.scope}`,
    `- Nível de detalhe (${formatLabelForDetail(request.detailLevel)}): ${detailDirective}`,
    request.constraints.trim()
      ? `- Restrições obrigatórias: ${request.constraints.trim()}`
      : '- Restrições: Preserve contratos existentes e registre hipóteses não verificadas.',
  ].join('\n');

  return {
    ok: true,
    record: {
      id: `prompt-${Date.now()}`,
      createdAt: now,
      mode: 'demo',
      request,
      generatedPrompt,
      editedPrompt: generatedPrompt,
      origin: 'nexus_model',
      sources,
      warnings,
      gatewayToolUsed: 'nexus.prompt.refine (demo)',
      pipelineSteps: [
        {
          step: 'gateway-MCP (simulado)',
          status: 'completed',
          detail: 'Solicitação roteada para a tool demonstrativa nexus.prompt.refine.',
        },
        {
          step: 'NEXUS · Recuperação de contexto',
          status: matched.length > 0 ? 'completed' : 'warning',
          detail: `${sources.length} referência(s) vinculada(s) no grafo de abstrações.`,
        },
        {
          step: 'NEXUS · Prompt refinado',
          status: 'completed',
          detail: 'Prompt estruturado pronto para revisão ou edição humana.',
        },
      ],
    },
  };
}
