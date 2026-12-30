import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type McpTransport = 'streamable-http' | 'http-jsonrpc' | 'sse';

export interface ToolBindings {
  search?: string;
  entityDetail?: string;
  abstractions?: string;
  history?: string;
  insights?: string;
  promptStudio?: string;
}

interface RuntimeGatewayConfig {
  gatewayUrl: string;
  engineUrl: string;
  transport: McpTransport;
  timeoutMs: number;
  pollingIntervalMs: number;
  toolBindings: ToolBindings;
}

interface PersistedNvisorState {
  depth: 'simple' | 'layers' | 'topology';
  theme: 'dark' | 'light';
  readingRelief: boolean;
  chunkStatuses: Record<string, 'pending' | 'processing' | 'processed' | 'culprit' | 'mitigated'>;
  appliedProposals: Record<string, unknown>;
  dslConfig?: Record<string, unknown>;
  capturedErrors?: unknown[];
  updatedAt: string;
}

const VALID_TRANSPORTS: McpTransport[] = ['streamable-http', 'http-jsonrpc', 'sse'];
const VALID_DEPTHS = new Set(['simple', 'layers', 'topology']);
const VALID_THEMES = new Set(['dark', 'light']);
const VALID_CHUNK_STATUSES = new Set([
  'pending',
  'processing',
  'processed',
  'culprit',
  'mitigated',
]);

const NVISOR_STATE_DIR = path.resolve(__dirname, '.data');
const NVISOR_STATE_FILE = path.join(NVISOR_STATE_DIR, 'nvisor-state.json');
const NVISOR_SNAPSHOTS_FILE = path.join(NVISOR_STATE_DIR, 'nvisor-snapshots.json');

function defaultNvisorState(): PersistedNvisorState {
  return {
    depth: 'simple',
    theme: 'dark',
    readingRelief: false,
    chunkStatuses: {},
    appliedProposals: {},
    capturedErrors: [],
    updatedAt: new Date().toISOString(),
  };
}

function readPersistedNvisorState(): PersistedNvisorState {
  try {
    if (!fs.existsSync(NVISOR_STATE_FILE)) {
      return defaultNvisorState();
    }
    const raw = fs.readFileSync(NVISOR_STATE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedNvisorState>;
    return {
      depth: VALID_DEPTHS.has(String(parsed.depth))
        ? (parsed.depth as PersistedNvisorState['depth'])
        : 'simple',
      theme: VALID_THEMES.has(String(parsed.theme))
        ? (parsed.theme as PersistedNvisorState['theme'])
        : 'dark',
      readingRelief: Boolean(parsed.readingRelief),
      chunkStatuses:
        parsed.chunkStatuses && typeof parsed.chunkStatuses === 'object'
          ? parsed.chunkStatuses
          : {},
      appliedProposals:
        parsed.appliedProposals && typeof parsed.appliedProposals === 'object'
          ? parsed.appliedProposals
          : {},
      dslConfig:
        parsed.dslConfig && typeof parsed.dslConfig === 'object'
          ? parsed.dslConfig
          : undefined,
      capturedErrors: Array.isArray(parsed.capturedErrors)
        ? parsed.capturedErrors.slice(0, 40)
        : [],
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return defaultNvisorState();
  }
}

function writePersistedNvisorState(next: PersistedNvisorState): PersistedNvisorState {
  fs.mkdirSync(NVISOR_STATE_DIR, { recursive: true });
  const stamped: PersistedNvisorState = {
    ...next,
    capturedErrors: Array.isArray(next.capturedErrors) ? next.capturedErrors.slice(0, 40) : [],
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(NVISOR_STATE_FILE, JSON.stringify(stamped, null, 2), 'utf-8');
  return stamped;
}

function readSavedDocs(): unknown[] {
  try {
    if (!fs.existsSync(NVISOR_SNAPSHOTS_FILE)) return [];
    const raw = fs.readFileSync(NVISOR_SNAPSHOTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSavedDoc(doc: unknown): unknown[] {
  fs.mkdirSync(NVISOR_STATE_DIR, { recursive: true });
  const current = readSavedDocs();
  const next = [doc, ...current].slice(0, 25);
  fs.writeFileSync(NVISOR_SNAPSHOTS_FILE, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

function sanitizeGatewayUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Somente URLs HTTP ou HTTPS são permitidas para o gateway-MCP.');
  }
  return parsed.toString();
}

function getInitialTransport(): McpTransport {
  const envTransport = (process.env.MCP_GATEWAY_TRANSPORT || 'streamable-http').trim() as McpTransport;
  return VALID_TRANSPORTS.includes(envTransport) ? envTransport : 'streamable-http';
}

const runtimeConfig: RuntimeGatewayConfig = {
  gatewayUrl: (() => {
    try {
      return sanitizeGatewayUrl(process.env.MCP_GATEWAY_URL || '');
    } catch {
      return '';
    }
  })(),
  engineUrl: (() => {
    try {
      return sanitizeGatewayUrl(process.env.NEXUS_ENGINE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
    } catch {
      return '';
    }
  })(),
  transport: getInitialTransport(),
  timeoutMs: 12000,
  pollingIntervalMs: 15000,
  toolBindings: {},
};

function isSseTransport(transport: McpTransport, _url: string): boolean {
  return transport === 'sse';
}

interface SseJsonRpcEvent {
  event: string;
  data: string;
}

async function callMcpSseJsonRpc(params: {
  sseUrl: string;
  method: string;
  rpcParams?: unknown;
  id?: string | number;
  timeoutMs: number;
  authHeaders: Record<string, string>;
}): Promise<{ latencyMs: number; rpcResponse: unknown }> {
  const { sseUrl, method, rpcParams, timeoutMs, authHeaders } = params;
  const targetId = params.id ?? Date.now();
  const startedAt = Date.now();
  const abortController = new AbortController();
  const timer = setTimeout(() => abortController.abort(), timeoutMs);

  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  try {
    const sseResp = await fetch(sseUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        ...authHeaders,
      },
      signal: abortController.signal,
    });

    if (!sseResp.ok || !sseResp.body) {
      throw new Error(`SSE indisponível em ${sseUrl} (HTTP ${sseResp.status}).`);
    }

    reader = sseResp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const queue: SseJsonRpcEvent[] = [];
    let currentEvent = 'message';
    let currentData: string[] = [];

    const flushBlock = () => {
      if (currentData.length > 0) {
        queue.push({ event: currentEvent || 'message', data: currentData.join('\n') });
      }
      currentEvent = 'message';
      currentData = [];
    };

    const readNextEvent = async (): Promise<SseJsonRpcEvent> => {
      while (queue.length === 0) {
        const { done, value } = await reader!.read();
        if (done) {
          flushBlock();
          if (queue.length > 0) break;
          throw new Error('Stream SSE encerrado pelo servidor antes da resposta JSON-RPC.');
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (line === '') {
            flushBlock();
          } else if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            currentData.push(line.slice(5).trim());
          }
        }
      }
      return queue.shift()!;
    };

    // 1. Aguarda o evento endpoint com a URL de sessão (/messages/?session_id=...)
    let messageUrl = '';
    for (let i = 0; i < 10; i++) {
      const ev = await readNextEvent();
      if (ev.event === 'endpoint' && ev.data) {
        messageUrl = new URL(ev.data, sseUrl).toString();
        break;
      }
      if (ev.data && (ev.data.startsWith('/') || /^https?:\/\//i.test(ev.data))) {
        messageUrl = new URL(ev.data, sseUrl).toString();
        break;
      }
    }
    if (!messageUrl) {
      throw new Error('Servidor SSE não enviou evento "endpoint" com URL de sessão.');
    }

    const postRpc = async (body: Record<string, unknown>) => {
      const resp = await fetch(messageUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...authHeaders,
        },
        body: JSON.stringify(body),
        signal: abortController.signal,
      });
      if (!resp.ok && resp.status !== 202) {
        const txt = await resp.text().catch(() => '');
        throw new Error(`POST MCP SSE retornou HTTP ${resp.status}${txt ? `: ${txt.slice(0, 200)}` : ''}`);
      }
    };

    const waitForRpcId = async (expectedId: string | number): Promise<unknown> => {
      for (let i = 0; i < 50; i++) {
        const ev = await readNextEvent();
        if (!ev.data) continue;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(ev.data) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (String(parsed.id) === String(expectedId)) {
          return parsed;
        }
      }
      throw new Error(`Resposta JSON-RPC para id=${expectedId} não chegou no stream SSE.`);
    };

    const initId = `init-${Date.now()}`;
    if (method === 'initialize') {
      await postRpc({
        jsonrpc: '2.0',
        id: targetId,
        method: 'initialize',
        params: rpcParams ?? {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'nvisor', version: '1.0.0' },
        },
      });
      const rpcResponse = await waitForRpcId(targetId);
      return { latencyMs: Date.now() - startedAt, rpcResponse };
    }

    // 2. Handshake initialize + notifications/initialized para chamadas subsequentes
    await postRpc({
      jsonrpc: '2.0',
      id: initId,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'nvisor', version: '1.0.0' },
      },
    });
    await waitForRpcId(initId);
    await postRpc({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });

    // 3. Executa o método solicitado
    await postRpc({
      jsonrpc: '2.0',
      id: targetId,
      method,
      ...(rpcParams !== undefined ? { params: rpcParams } : {}),
    });
    const rpcResponse = await waitForRpcId(targetId);
    return { latencyMs: Date.now() - startedAt, rpcResponse };
  } finally {
    clearTimeout(timer);
    abortController.abort();
    if (reader) {
      await reader.cancel().catch(() => undefined);
    }
  }
}

interface EngineLevelRow {
  level: number;
  total: number;
  embedded: number;
}

interface EngineOverviewPayload {
  ok?: boolean;
  health?: { engine?: string; postgres?: string; ollama?: string };
  flags?: { keep_models_resident?: boolean; embedding_cache_enabled?: boolean };
  vram_models?: Array<{ name: string; size_vram: number; expires_at?: string | null }>;
  queue?: {
    counts?: Record<string, number>;
    failed?: Array<{ fs_path: string; attempts: number; last_error?: string | null; updated_at?: string | null }>;
  };
  levels?: EngineLevelRow[];
  embedding_cache?: { total?: number; by_model?: Array<Record<string, unknown>> };
  recent_blobs?: Array<{
    id: string;
    fs_path: string;
    project?: string | null;
    version?: number;
    ast_parsed?: boolean;
    last_ingested_at?: string | null;
  }>;
}

interface EngineTracePayload {
  ok?: boolean;
  summary?: {
    fs_path?: string;
    stage?: string;
    queue_status?: string | null;
    queue_attempts?: number | null;
    last_error?: string | null;
    blob_version?: number | null;
    l0_count?: number;
    l1_count?: number;
    l2_count?: number;
    l4_count?: number;
    embedded_count?: number;
    edges_out?: number;
    edges_in?: number;
    reflections_count?: number;
  };
  queue?: {
    fs_path?: string;
    status?: string;
    attempts?: number;
    last_error?: string | null;
    updated_at?: string | null;
  } | null;
  blob?: {
    id?: string;
    fs_path?: string;
    project?: string | null;
    version?: number;
    is_current?: boolean;
    ast_parsed?: boolean;
    source_hash?: string | null;
    content_hash?: string | null;
    prev_blob_id?: string | null;
    last_ingested_at?: string | null;
  } | null;
  topology?: {
    outgoing?: Array<{
      target_fs_path?: string | null;
      criteria?: string;
      rationale?: string | null;
      base_weight?: number | null;
      ast_validated?: boolean | null;
    }>;
    incoming?: Array<{
      source_fs_path?: string | null;
      criteria?: string;
      rationale?: string | null;
      base_weight?: number | null;
    }>;
    reflections?: Array<{
      id?: number;
      insight_type?: string | null;
      insight?: string;
      model_used?: string | null;
      created_at?: string | null;
    }>;
  };
}

const LEVEL_META: Record<number, { id: string; label: string; desc: string }> = {
  0: { id: 'L0', label: 'L0 · Chunks Raw (T2/T3)', desc: 'Texto literal em chunks (~2000 chars)' },
  1: { id: 'L1', label: 'L1 · AST Estrutural (T2/T3)', desc: 'Símbolos e esqueleto extraídos via ast-grep' },
  2: { id: 'L2', label: 'L2 · Síntese Semântica (T2/T3)', desc: 'Resumo semântico por LLM' },
  4: { id: 'T4-FILE', label: 'T4 · File Nodes (Nó de Arquivo)', desc: 'Posição level=4 no grafo T4 (arquivo físico; não confundir com L4 cognitivo)' },
};

function baseName(fsPath: string): string {
  const parts = fsPath.split('/').filter(Boolean);
  return parts[parts.length - 1] || fsPath;
}

function fileExtensionType(fsPath: string, stage?: string): string {
  if (stage === 'failed') return 'falha_ingestao';
  const name = baseName(fsPath);
  const idx = name.lastIndexOf('.');
  if (idx > 0 && idx < name.length - 1) {
    return name.slice(idx + 1).toLowerCase();
  }
  return 'arquivo';
}

function pickEntityLevel(summary: NonNullable<EngineTracePayload['summary']>): {
  levelId: string;
  levelLabel: string;
  levelOrder: number;
} {
  if ((summary.l4_count ?? 0) > 0) {
    return { levelId: 'T4-FILE', levelLabel: LEVEL_META[4].label, levelOrder: 4 };
  }
  if ((summary.l2_count ?? 0) > 0) {
    return { levelId: 'L2', levelLabel: LEVEL_META[2].label, levelOrder: 2 };
  }
  if ((summary.l1_count ?? 0) > 0) {
    return { levelId: 'L1', levelLabel: LEVEL_META[1].label, levelOrder: 1 };
  }
  return { levelId: 'L0', levelLabel: LEVEL_META[0].label, levelOrder: 0 };
}

function mapEngineToWorkspace(
  overview: EngineOverviewPayload,
  traces: EngineTracePayload[],
) {
  const now = new Date().toISOString();
  const levels = (overview.levels || []).map((row) => {
    const meta = LEVEL_META[row.level] || {
      id: `L${row.level}`,
      label: `L${row.level}`,
      desc: 'Camada de abstração do NEXUS',
    };
    return {
      id: meta.id,
      order: row.level,
      label: meta.label,
      description: `${meta.desc} (${row.embedded} com embedding)`,
      entityCount: row.total,
    };
  });

  const entities: Array<Record<string, unknown>> = [];
  const snapshots: Array<Record<string, unknown>> = [];
  const insights: Array<Record<string, unknown>> = [];
  const seenInsightIds = new Set<string>();
  const pathToEntityId = new Map<string, string>();

  for (const tr of traces) {
    const fsPath = tr.summary?.fs_path || tr.blob?.fs_path || tr.queue?.fs_path;
    if (!fsPath) continue;
    const entityId = tr.blob?.id || fsPath;
    pathToEntityId.set(fsPath, entityId);
  }

  for (const tr of traces) {
    const summary = tr.summary || {};
    const fsPath = summary.fs_path || tr.blob?.fs_path || tr.queue?.fs_path;
    if (!fsPath) continue;
    const entityId = tr.blob?.id || fsPath;
    const lvl = pickEntityLevel(summary);
    const updatedAt =
      tr.blob?.last_ingested_at || tr.queue?.updated_at || now;
    const outgoing = tr.topology?.outgoing || [];
    const incoming = tr.topology?.incoming || [];

    const relations = [
      ...outgoing.map((edge) => {
        const targetPath = edge.target_fs_path || 'nó-desconhecido';
        return {
          targetId: pathToEntityId.get(targetPath) || targetPath,
          targetName: baseName(targetPath),
          targetPath,
          relationType: edge.criteria || 'links_to',
          direction: 'vertical_up' as const,
        };
      }),
      ...incoming.map((edge) => {
        const sourcePath = edge.source_fs_path || 'nó-desconhecido';
        return {
          targetId: pathToEntityId.get(sourcePath) || sourcePath,
          targetName: baseName(sourcePath),
          targetPath: sourcePath,
          relationType: edge.criteria || 'referenced_by',
          direction: 'vertical_down' as const,
        };
      }),
    ];

    const layerCountsText = `L0:${summary.l0_count ?? 0} L1:${summary.l1_count ?? 0} L2:${summary.l2_count ?? 0} T4-FILE:${summary.l4_count ?? 0}`;
    const summaryText = summary.last_error
      ? `Etapa: ${summary.stage || 'failed'} · ${layerCountsText} · Erro: ${summary.last_error}`
      : `Etapa: ${summary.stage || 'ingested'} · ${layerCountsText} · Emb: ${summary.embedded_count ?? 0} · Arestas: ${summary.edges_out ?? 0}→/${summary.edges_in ?? 0}←`;

    const attributes: Record<string, string | number | boolean> = {
      stage: summary.stage || 'unknown',
      blob_version: tr.blob?.version ?? summary.blob_version ?? 0,
      ast_parsed: Boolean(tr.blob?.ast_parsed),
      l0_count: summary.l0_count ?? 0,
      l1_count: summary.l1_count ?? 0,
      l2_count: summary.l2_count ?? 0,
      l4_count: summary.l4_count ?? 0,
      embedded_count: summary.embedded_count ?? 0,
      edges_out: summary.edges_out ?? 0,
      edges_in: summary.edges_in ?? 0,
      queue_status: summary.queue_status || 'unknown',
      queue_attempts: summary.queue_attempts ?? 0,
    };
    if (tr.blob?.source_hash) attributes.source_hash = tr.blob.source_hash;
    if (summary.last_error) attributes.last_error = summary.last_error;

    entities.push({
      id: entityId,
      name: baseName(fsPath),
      path: fsPath,
      project: tr.blob?.project || 'nexus-platform',
      type: fileExtensionType(fsPath, summary.stage),
      levelId: lvl.levelId,
      levelLabel: lvl.levelLabel,
      levelOrder: lvl.levelOrder,
      updatedAt,
      summary: summaryText,
      attributes,
      relations,
      sourceOrigin: 'live',
    });

    if (tr.blob?.id) {
      snapshots.push({
        versionId: `v${tr.blob.version ?? 1}`,
        entityId,
        timestamp: updatedAt,
        sourceTool: 'nexus-engine:/v1/trace',
        summary: summaryText,
        attributes,
        relations: relations.map((rel) => ({
          targetId: rel.targetId,
          targetName: rel.targetName,
          relationType: rel.relationType,
          direction: rel.direction,
        })),
        causalEvidence: summary.last_error || tr.blob.prev_blob_id || null,
      });
    }

    for (const refl of tr.topology?.reflections || []) {
      const insId = `refl-${refl.id ?? `${entityId}-${seenInsightIds.size}`}`;
      if (seenInsightIds.has(insId)) continue;
      seenInsightIds.add(insId);
      insights.push({
        id: insId,
        title: `${refl.insight_type || 'Reflection'} · ${baseName(fsPath)}`,
        originTool: refl.model_used || 'nexus-engine:reflections',
        timestamp: refl.created_at || updatedAt,
        contextScope: fsPath,
        observedEvidence: [
          `Blob: ${fsPath} (v${tr.blob?.version ?? 1})`,
          `Camadas: ${layerCountsText}`,
        ],
        modelInterpretation: refl.insight || '',
        relatedEntityIds: [entityId],
      });
    }
  }

  const vramText = (overview.vram_models || []).length
    ? (overview.vram_models || [])
        .map((m) => `${m.name} (${Math.round((m.size_vram || 0) / 1048576)} MiB)`)
        .join(', ')
    : 'nenhum modelo residente';

  const qc = overview.queue?.counts || {};
  const events: Array<Record<string, unknown>> = [
    {
      id: `evt-cell-health-${Date.now()}`,
      timestamp: now,
      type: 'abstraction_sync',
      title: `Célula Core: engine=${overview.health?.engine ?? '?'} · pg=${overview.health?.postgres ?? '?'} · ollama=${overview.health?.ollama ?? '?'}`,
      status: overview.health?.postgres === 'green' ? 'success' : 'warning',
      summary: `VRAM: ${vramText} · embedding_cache: ${overview.embedding_cache?.total ?? 0} linha(s) · Fila: ${qc.completed ?? 0} ok / ${qc.pending ?? 0} pend / ${qc.failed ?? 0} falhas`,
      toolName: 'nexus-engine:/v1/trace/overview',
    },
  ];

  for (const b of (overview.recent_blobs || []).slice(0, 10)) {
    events.push({
      id: `evt-blob-${b.id}`,
      timestamp: b.last_ingested_at || now,
      type: 'abstraction_sync',
      title: `Ingerido: ${baseName(b.fs_path)}`,
      status: b.ast_parsed ? 'success' : 'warning',
      summary: `${b.fs_path} · v${b.version ?? 1} · ${b.ast_parsed ? 'AST ok' : 'sem AST'}`,
      toolName: 'nexus-engine:/v1/trace',
      entityId: b.id,
    });
  }

  for (const fail of (overview.queue?.failed || []).slice(0, 5)) {
    events.push({
      id: `evt-fail-${fail.fs_path}`,
      timestamp: fail.updated_at || now,
      type: 'tool_call',
      title: `Falha na fila: ${baseName(fail.fs_path)}`,
      status: 'error',
      summary: `attempts=${fail.attempts} · ${fail.last_error || '(sem last_error gravado)'}`,
      toolName: 'ingest_queue',
      entityId: pathToEntityId.get(fail.fs_path) || fail.fs_path,
    });
  }

  return {
    levels,
    entities,
    events,
    insights,
    snapshots,
    engineOverview: overview,
  };
}

function buildServerAuthHeaders(): Record<string, string> {
  const token = process.env.MCP_GATEWAY_TOKEN;
  if (!token) return {};
  const headerName = (process.env.MCP_AUTH_HEADER_NAME || 'Authorization').trim();
  const scheme = (process.env.MCP_AUTH_SCHEME ?? 'Bearer').trim();
  return {
    [headerName]: scheme ? `${scheme} ${token}` : token,
  };
}

function parseSseJsonRpc(rawText: string): unknown {
  const lines = rawText.split(/\r?\n/);
  const dataChunks: string[] = [];
  for (const line of lines) {
    if (line.startsWith('data:')) {
      dataChunks.push(line.slice(5).trim());
    }
  }
  if (dataChunks.length === 0) return null;
  const lastChunk = dataChunks[dataChunks.length - 1];
  return JSON.parse(lastChunk);
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/nvisor/state', (_req, res) => {
    const state = readPersistedNvisorState();
    res.json(state);
  });

  app.put('/api/nvisor/state', (req, res) => {
    try {
      const current = readPersistedNvisorState();
      const body = req.body ?? {};
      const next: PersistedNvisorState = { ...current };

      if (typeof body.depth === 'string' && VALID_DEPTHS.has(body.depth)) {
        next.depth = body.depth as PersistedNvisorState['depth'];
      }
      if (typeof body.theme === 'string' && VALID_THEMES.has(body.theme)) {
        next.theme = body.theme as PersistedNvisorState['theme'];
      }
      if (typeof body.readingRelief === 'boolean') {
        next.readingRelief = body.readingRelief;
      }
      if (body.chunkStatuses && typeof body.chunkStatuses === 'object') {
        const cleanedStatuses: PersistedNvisorState['chunkStatuses'] = {};
        for (const [k, v] of Object.entries(body.chunkStatuses)) {
          if (typeof v === 'string' && VALID_CHUNK_STATUSES.has(v)) {
            cleanedStatuses[k] = v as PersistedNvisorState['chunkStatuses'][string];
          }
        }
        next.chunkStatuses = cleanedStatuses;
      }
      if (body.appliedProposals && typeof body.appliedProposals === 'object') {
        next.appliedProposals = body.appliedProposals as Record<string, unknown>;
      }
      if (body.dslConfig && typeof body.dslConfig === 'object') {
        next.dslConfig = body.dslConfig as Record<string, unknown>;
      }
      if (Array.isArray(body.capturedErrors)) {
        next.capturedErrors = body.capturedErrors.slice(0, 40);
      }

      const saved = writePersistedNvisorState(next);
      return res.json(saved);
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Falha ao persistir estado do nvisor.',
      });
    }
  });

  app.get('/api/nvisor/snapshots', (_req, res) => {
    const state = readPersistedNvisorState();
    const savedDocs = readSavedDocs();
    return res.json({
      syncedAt: new Date().toISOString(),
      persistedState: state,
      savedDocs,
    });
  });

  app.post('/api/nvisor/snapshots', (req, res) => {
    try {
      const doc = req.body;
      if (!doc || typeof doc !== 'object' || typeof doc.markdown !== 'string') {
        return res.status(400).json({ error: 'Documento de snapshot inválido.' });
      }
      const savedDocs = writeSavedDoc(doc);
      return res.json({ ok: true, savedDocs });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Falha ao gravar snapshot analítico.',
      });
    }
  });

  app.post('/api/nexus/generate', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        ok: false,
        errorCode: 'GEMINI_UNCONFIGURED',
        message:
          'GEMINI_API_KEY não configurada no servidor. Entre com Google OAuth Web ou configure a chave nas secrets do servidor.',
      });
    }

    const body = req.body ?? {};
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const groundingMode =
      body.groundingMode === 'search' || body.groundingMode === 'maps'
        ? body.groundingMode
        : 'none';
    const latLng =
      body.latLng &&
      typeof body.latLng.latitude === 'number' &&
      typeof body.latLng.longitude === 'number'
        ? body.latLng
        : null;

    if (!prompt) {
      return res.status(400).json({
        ok: false,
        errorCode: 'INVALID_REQUEST',
        message: 'Campo "prompt" é obrigatório.',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
      });

      const config: Record<string, unknown> = {};
      if (groundingMode === 'search') {
        config.tools = [{ googleSearch: {} }];
      } else if (groundingMode === 'maps') {
        config.tools = [{ googleMaps: {} }];
        if (latLng) {
          config.toolConfig = {
            retrievalConfig: {
              latLng: {
                latitude: latLng.latitude,
                longitude: latLng.longitude,
              },
            },
          };
        }
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config,
      });

      const rawChunks =
        (response.candidates?.[0]?.groundingMetadata?.groundingChunks as Array<{
          web?: { uri?: string; title?: string };
          maps?: {
            uri?: string;
            title?: string;
            placeAnswerSources?: { reviewSnippets?: Array<{ content?: string }> };
          };
        }>) || [];

      const citations: Array<{
        kind: 'web' | 'maps';
        title: string;
        uri: string;
        snippet?: string;
      }> = [];
      for (const chunk of rawChunks) {
        if (chunk.web?.uri) {
          citations.push({
            kind: 'web',
            title: chunk.web.title || chunk.web.uri,
            uri: chunk.web.uri,
          });
        } else if (chunk.maps?.uri) {
          citations.push({
            kind: 'maps',
            title: chunk.maps.title || 'Google Maps Place',
            uri: chunk.maps.uri,
            snippet: chunk.maps.placeAnswerSources?.reviewSnippets?.[0]?.content,
          });
        }
        if (citations.length >= 12) break;
      }

      return res.json({
        ok: true,
        model: 'gemini-4-hydrogen',
        text: response.text || '',
        groundingMode,
        citations,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erro ao executar inferência Gemini no servidor.';
      return res.status(502).json({
        ok: false,
        errorCode: 'GEMINI_UPSTREAM_ERROR',
        message,
      });
    }
  });

  app.post('/api/nexus/suggest-intervention', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        ok: false,
        errorCode: 'GEMINI_UNCONFIGURED',
        message:
          'GEMINI_API_KEY não configurada no servidor (Settings > Secrets). O cálculo determinístico local continua disponível.',
      });
    }

    const body = req.body ?? {};
    const traceTitle = typeof body.traceTitle === 'string' ? body.traceTitle.trim() : '';
    const symptom = typeof body.symptom === 'string' ? body.symptom.trim() : '';
    const culpritChunkId = typeof body.culpritChunkId === 'string' ? body.culpritChunkId.trim() : '';
    const patchBefore = typeof body.patchBefore === 'string' ? body.patchBefore : '';
    const baseProposal = typeof body.baseProposal === 'string' ? body.baseProposal : '';

    if (!traceTitle || !culpritChunkId) {
      return res.status(400).json({
        ok: false,
        errorCode: 'INVALID_REQUEST',
        message: 'Informe traceTitle e culpritChunkId para refinar o commit intermediário.',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
      });

      const prompt = [
        'Você é um engenheiro de sistemas analisando um rastreio causal no NEXUS (nvisor).',
        'Aplique o princípio da Mudança Mínima Necessária (MNC, "O Fim da Eternidade"): proponha um commit intermediário cirúrgico entre a versão saudável anterior e a versão culpada, preservando os chunks seguintes sem rollback global destrutivo.',
        `Erro observado: ${traceTitle}`,
        `Sintoma: ${symptom}`,
        `Chunk culpado: ${culpritChunkId}`,
        `Código/Contrato anterior:\n${patchBefore}`,
        `Proposta determinística base:\n${baseProposal}`,
        'Retorne JSON estrito em português do Brasil com summary (1 frase clara), patchAfter (código ou contrato mínimo corrigido) e rationale (explicando como evita a cascata preservando invariantes).',
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              patchAfter: { type: Type.STRING },
              rationale: { type: Type.STRING },
            },
            required: ['summary', 'patchAfter', 'rationale'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        summary?: string;
        patchAfter?: string;
        rationale?: string;
      };

      return res.json({
        ok: true,
        model: 'gemini-4-hydrogen',
        summary: parsed.summary || 'Refinamento MNC concluído.',
        patchAfter: parsed.patchAfter || baseProposal,
        rationale: parsed.rationale || '',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erro ao consultar Gemini no servidor.';
      return res.status(502).json({
        ok: false,
        errorCode: 'GEMINI_UPSTREAM_ERROR',
        message,
      });
    }
  });

  app.get('/api/mcp/status', async (req, res) => {
    const base = {
      configured: Boolean(runtimeConfig.gatewayUrl || runtimeConfig.engineUrl),
      gatewayUrl: runtimeConfig.gatewayUrl,
      engineUrl: runtimeConfig.engineUrl,
      transport: runtimeConfig.transport,
      hasServerSecret: Boolean(process.env.MCP_GATEWAY_TOKEN),
      authHeaderName: process.env.MCP_AUTH_HEADER_NAME || 'Authorization',
      timeoutMs: runtimeConfig.timeoutMs,
      pollingIntervalMs: runtimeConfig.pollingIntervalMs,
      toolBindings: runtimeConfig.toolBindings,
    };

    if (req.query.probe === '1') {
      let mcpReachable = false;
      let mcpError: string | null = null;
      let engineReachable = false;
      let engineError: string | null = null;

      const probeEngine = async () => {
        if (!runtimeConfig.engineUrl) return;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2000);
        try {
          const upstream = await fetch(`${runtimeConfig.engineUrl}/v1/trace/overview`, {
            method: 'GET',
            signal: controller.signal,
          });
          engineReachable = upstream.ok;
          engineError = upstream.ok ? null : `Engine HTTP ${upstream.status}`;
        } catch (err) {
          engineReachable = false;
          engineError = err instanceof Error ? err.message : 'Engine inacessível';
        } finally {
          clearTimeout(timer);
        }
      };

      const probeMcp = async () => {
        if (!runtimeConfig.gatewayUrl) return;
        try {
          if (isSseTransport(runtimeConfig.transport, runtimeConfig.gatewayUrl)) {
            await callMcpSseJsonRpc({
              sseUrl: runtimeConfig.gatewayUrl,
              method: 'initialize',
              rpcParams: {
                protocolVersion: '2025-03-26',
                capabilities: {},
                clientInfo: { name: 'nvisor-probe', version: '1.0.0' },
              },
              timeoutMs: Math.min(runtimeConfig.timeoutMs, 3500),
              authHeaders: buildServerAuthHeaders(),
            });
            mcpReachable = true;
            mcpError = null;
            return;
          }
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), Math.min(runtimeConfig.timeoutMs, 2000));
          try {
            const upstream = await fetch(runtimeConfig.gatewayUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json, text/event-stream',
                ...buildServerAuthHeaders(),
              },
              body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: {
                  protocolVersion: '2025-03-26',
                  capabilities: {},
                  clientInfo: { name: 'nvisor-probe', version: '1.0.0' },
                },
              }),
              signal: controller.signal,
            });
            mcpReachable = upstream.ok;
            mcpError = upstream.ok ? null : `HTTP ${upstream.status}`;
          } finally {
            clearTimeout(timer);
          }
        } catch (err) {
          mcpReachable = false;
          mcpError = err instanceof Error ? err.message : 'Gateway inacessível';
        }
      };

      await Promise.all([probeEngine(), probeMcp()]);
      const reachable = Boolean(mcpReachable || engineReachable);
      return res.json({
        ...base,
        reachable,
        mcpReachable,
        engineReachable,
        probeError: reachable ? null : mcpError || engineError || 'Célula inacessível',
      });
    }

    return res.json(base);
  });

  app.get('/api/engine/overview', async (_req, res) => {
    if (!runtimeConfig.engineUrl) {
      return res.status(503).json({ ok: false, error: 'NEXUS_ENGINE_URL não configurado.' });
    }
    try {
      const upstream = await fetch(`${runtimeConfig.engineUrl}/v1/trace/overview`, {
        signal: AbortSignal.timeout(runtimeConfig.timeoutMs),
      });
      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao consultar /v1/trace/overview.',
      });
    }
  });

  app.get('/api/engine/trace', async (req, res) => {
    if (!runtimeConfig.engineUrl) {
      return res.status(503).json({ ok: false, error: 'NEXUS_ENGINE_URL não configurado.' });
    }
    const params = new URLSearchParams();
    if (typeof req.query.path === 'string' && req.query.path) params.set('path', req.query.path);
    if (typeof req.query.blob_id === 'string' && req.query.blob_id) params.set('blob_id', req.query.blob_id);
    if (typeof req.query.depth === 'string' && req.query.depth) params.set('depth', req.query.depth);
    try {
      const upstream = await fetch(`${runtimeConfig.engineUrl}/v1/trace?${params.toString()}`, {
        signal: AbortSignal.timeout(runtimeConfig.timeoutMs),
      });
      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao consultar /v1/trace.',
      });
    }
  });

  app.get('/api/engine/board', async (req, res) => {
    if (!runtimeConfig.engineUrl) {
      return res.status(503).json({ ok: false, error: 'NEXUS_ENGINE_URL não configurado.' });
    }
    const params = new URLSearchParams();
    if (typeof req.query.limit === 'string' && req.query.limit) params.set('limit', req.query.limit);
    if (typeof req.query.project === 'string' && req.query.project) params.set('project', req.query.project);
    try {
      const qs = params.toString();
      const upstream = await fetch(
        `${runtimeConfig.engineUrl}/v1/trace/board${qs ? `?${qs}` : ''}`,
        { signal: AbortSignal.timeout(runtimeConfig.timeoutMs) },
      );
      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao consultar /v1/trace/board.',
      });
    }
  });

  app.get('/api/engine/timeline', async (req, res) => {
    if (!runtimeConfig.engineUrl) {
      return res.status(503).json({ ok: false, error: 'NEXUS_ENGINE_URL não configurado.' });
    }
    const fsPath = typeof req.query.path === 'string' ? req.query.path.trim() : '';
    if (!fsPath) {
      return res.status(400).json({ ok: false, error: 'Parâmetro "path" obrigatório.' });
    }
    try {
      const upstream = await fetch(
        `${runtimeConfig.engineUrl}/v1/trace/timeline?path=${encodeURIComponent(fsPath)}`,
        { signal: AbortSignal.timeout(runtimeConfig.timeoutMs) },
      );
      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao consultar /v1/trace/timeline.',
      });
    }
  });

  app.post('/api/engine/context-compose', async (req, res) => {
    if (!runtimeConfig.engineUrl) {
      return res.status(503).json({ ok: false, error: 'NEXUS_ENGINE_URL não configurado.' });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const queryText = typeof body.query === 'string' ? body.query.trim() : '';
    if (!queryText) {
      return res.status(400).json({ ok: false, error: 'Informe o texto da consulta ("query").' });
    }
    const topK =
      typeof body.top_k === 'number' && Number.isFinite(body.top_k)
        ? Math.min(Math.max(Math.round(body.top_k), 1), 25)
        : 8;
    const subgraphDepth =
      typeof body.subgraph_depth === 'number' && Number.isFinite(body.subgraph_depth)
        ? Math.min(Math.max(Math.round(body.subgraph_depth), 0), 3)
        : 2;
    const payload: Record<string, unknown> = {
      query: queryText,
      top_k: topK,
      response_mode: 'packs',
      include_trace: true,
      context_radius: typeof body.context_radius === 'number' ? body.context_radius : 1,
      max_chunks_per_path: typeof body.max_chunks_per_path === 'number' ? body.max_chunks_per_path : 2,
    };
    if (subgraphDepth > 0) {
      // L0 chunks connect to T4-FILE via `part_of`, and T4-FILE nodes connect to neighbors via `depends_on:imports`/`semantic_bridge`/`successor`.
      payload.subgraph_depth = Math.min(subgraphDepth + 1, 3);
      payload.allowed_relations = Array.isArray(body.allowed_relations) && body.allowed_relations.length > 0
        ? body.allowed_relations.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        : ['part_of', 'depends_on:imports', 'semantic_bridge', 'successor'];
    }
    if (typeof body.exact_node === 'string' && body.exact_node.trim()) {
      payload.exact_node = body.exact_node.trim();
    }
    if (typeof body.collection === 'string' && body.collection.trim()) {
      payload.collection = body.collection.trim();
    }
    if (Array.isArray(body.ext) && body.ext.length > 0) {
      payload.ext = body.ext.filter((e): e is string => typeof e === 'string' && e.trim().length > 0);
    }

    const started = Date.now();
    try {
      const upstream = await fetch(`${runtimeConfig.engineUrl}/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(Math.max(runtimeConfig.timeoutMs, 25000)),
      });
      const data = (await upstream.json()) as Record<string, unknown>;
      return res.status(upstream.status).json({
        ...data,
        duration_ms: Date.now() - started,
        requested_subgraph_depth: subgraphDepth,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao consultar POST /query no nexus-engine.',
        duration_ms: Date.now() - started,
      });
    }
  });

  app.get('/api/engine/workspace', async (_req, res) => {
    if (!runtimeConfig.engineUrl) {
      return res.status(503).json({ ok: false, error: 'NEXUS_ENGINE_URL não configurado.' });
    }
    try {
      const ovResp = await fetch(`${runtimeConfig.engineUrl}/v1/trace/overview`, {
        signal: AbortSignal.timeout(runtimeConfig.timeoutMs),
      });
      if (!ovResp.ok) {
        return res.status(502).json({
          ok: false,
          error: `nexus-engine retornou HTTP ${ovResp.status} em /v1/trace/overview.`,
        });
      }
      const overview = (await ovResp.json()) as EngineOverviewPayload;

      const candidatePaths = new Set<string>();
      for (const b of (overview.recent_blobs || []).slice(0, 10)) {
        if (b.fs_path) candidatePaths.add(b.fs_path);
      }
      for (const f of (overview.queue?.failed || []).slice(0, 5)) {
        if (f.fs_path) candidatePaths.add(f.fs_path);
      }

      const traceResults = await Promise.allSettled(
        Array.from(candidatePaths).map(async (fsPath) => {
          const url = `${runtimeConfig.engineUrl}/v1/trace?path=${encodeURIComponent(fsPath)}&depth=topology`;
          const trResp = await fetch(url, { signal: AbortSignal.timeout(runtimeConfig.timeoutMs) });
          if (!trResp.ok) return null;
          return (await trResp.json()) as EngineTracePayload;
        }),
      );

      const traces: EngineTracePayload[] = [];
      for (const r of traceResults) {
        if (r.status === 'fulfilled' && r.value && r.value.ok) {
          traces.push(r.value);
        }
      }

      return res.json({
        ok: true,
        ...mapEngineToWorkspace(overview, traces),
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao montar workspace real a partir do nexus-engine.',
      });
    }
  });

  app.post('/api/mcp/config', (req, res) => {
    try {
      const body = req.body ?? {};
      if (typeof body.gatewayUrl === 'string') {
        runtimeConfig.gatewayUrl = sanitizeGatewayUrl(body.gatewayUrl);
      }
      if (typeof body.transport === 'string') {
        if (!VALID_TRANSPORTS.includes(body.transport as McpTransport)) {
          return res.status(400).json({ error: 'Transporte MCP inválido.' });
        }
        runtimeConfig.transport = body.transport as McpTransport;
      }
      if (typeof body.timeoutMs === 'number' && Number.isFinite(body.timeoutMs)) {
        runtimeConfig.timeoutMs = Math.min(Math.max(Math.round(body.timeoutMs), 2000), 60000);
      }
      if (typeof body.pollingIntervalMs === 'number' && Number.isFinite(body.pollingIntervalMs)) {
        runtimeConfig.pollingIntervalMs = Math.min(Math.max(Math.round(body.pollingIntervalMs), 5000), 120000);
      }
      if (body.toolBindings && typeof body.toolBindings === 'object') {
        const cleaned: ToolBindings = {};
        const allowedKeys: (keyof ToolBindings)[] = [
          'search',
          'entityDetail',
          'abstractions',
          'history',
          'insights',
          'promptStudio',
        ];
        for (const key of allowedKeys) {
          const val = body.toolBindings[key];
          if (typeof val === 'string' && val.trim()) {
            cleaned[key] = val.trim();
          }
        }
        runtimeConfig.toolBindings = cleaned;
      }

      return res.json({
        configured: Boolean(runtimeConfig.gatewayUrl || runtimeConfig.engineUrl),
        gatewayUrl: runtimeConfig.gatewayUrl,
        engineUrl: runtimeConfig.engineUrl,
        transport: runtimeConfig.transport,
        hasServerSecret: Boolean(process.env.MCP_GATEWAY_TOKEN),
        authHeaderName: process.env.MCP_AUTH_HEADER_NAME || 'Authorization',
        timeoutMs: runtimeConfig.timeoutMs,
        pollingIntervalMs: runtimeConfig.pollingIntervalMs,
        toolBindings: runtimeConfig.toolBindings,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Configuração inválida.';
      return res.status(400).json({ error: message });
    }
  });

  app.post('/api/mcp/rpc', async (req, res) => {
    if (!runtimeConfig.gatewayUrl) {
      return res.status(503).json({
        ok: false,
        errorCode: 'UNCONFIGURED',
        message: 'Nenhum endpoint real de gateway-MCP foi configurado no servidor (MCP_GATEWAY_URL).',
      });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || typeof body.method !== 'string') {
      return res.status(400).json({
        ok: false,
        errorCode: 'INVALID_REQUEST',
        message: 'Requisição JSON-RPC 2.0 inválida: campo "method" é obrigatório.',
      });
    }

    const payload = {
      jsonrpc: '2.0',
      id: body.id ?? Date.now(),
      method: body.method,
      ...(body.params !== undefined ? { params: body.params } : {}),
    };

    if (isSseTransport(runtimeConfig.transport, runtimeConfig.gatewayUrl)) {
      const startedAt = Date.now();
      try {
        const result = await callMcpSseJsonRpc({
          sseUrl: runtimeConfig.gatewayUrl,
          method: payload.method,
          rpcParams: payload.params,
          id: payload.id,
          timeoutMs: runtimeConfig.timeoutMs,
          authHeaders: buildServerAuthHeaders(),
        });
        return res.json({
          ok: true,
          latencyMs: result.latencyMs,
          rpcResponse: result.rpcResponse,
        });
      } catch (err) {
        const latencyMs = Date.now() - startedAt;
        const message = err instanceof Error ? err.message : 'Falha SSE JSON-RPC ao conectar ao gateway-MCP.';
        return res.status(502).json({
          ok: false,
          errorCode: err instanceof Error && err.name === 'AbortError' ? 'TIMEOUT' : 'DISCONNECTED',
          latencyMs,
          message,
        });
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), runtimeConfig.timeoutMs);
    const startedAt = Date.now();

    try {
      const upstream = await fetch(runtimeConfig.gatewayUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...buildServerAuthHeaders(),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startedAt;
      const contentType = upstream.headers.get('content-type') || '';
      const rawText = await upstream.text();

      if (!upstream.ok) {
        return res.status(502).json({
          ok: false,
          errorCode: 'HTTP_ERROR',
          httpStatus: upstream.status,
          latencyMs,
          message: `Gateway-MCP retornou HTTP ${upstream.status}${rawText ? `: ${rawText.slice(0, 240)}` : ''}`,
        });
      }

      let parsed: unknown;
      try {
        if (contentType.includes('text/event-stream')) {
          parsed = parseSseJsonRpc(rawText);
        } else {
          parsed = rawText ? JSON.parse(rawText) : null;
        }
      } catch {
        return res.status(502).json({
          ok: false,
          errorCode: 'INVALID_JSON',
          latencyMs,
          message: 'Resposta do gateway-MCP não está em formato JSON-RPC 2.0 válido.',
        });
      }

      return res.json({
        ok: true,
        latencyMs,
        rpcResponse: parsed,
      });
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      if (err instanceof Error && err.name === 'AbortError') {
        return res.status(504).json({
          ok: false,
          errorCode: 'TIMEOUT',
          latencyMs,
          message: `Tempo limite excedido (${runtimeConfig.timeoutMs} ms) ao aguardar o gateway-MCP.`,
        });
      }
      const message = err instanceof Error ? err.message : 'Falha de rede ao conectar ao gateway-MCP.';
      return res.status(502).json({
        ok: false,
        errorCode: 'DISCONNECTED',
        latencyMs,
        message,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/mcp/events', async (req, res) => {
    if (!runtimeConfig.gatewayUrl) {
      return res.status(503).json({
        supported: false,
        reason: 'Nenhum gateway-MCP configurado.',
      });
    }
    if (runtimeConfig.transport !== 'sse') {
      return res.status(501).json({
        supported: false,
        reason: `O transporte ativo (${runtimeConfig.transport}) não utiliza stream SSE contínuo; utilize atualização sob demanda ou polling moderado.`,
      });
    }

    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    try {
      const upstream = await fetch(runtimeConfig.gatewayUrl, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          ...buildServerAuthHeaders(),
        },
        signal: abortController.signal,
      });

      if (!upstream.ok || !upstream.body) {
        return res.status(502).json({
          supported: false,
          reason: `Endpoint SSE indisponível (HTTP ${upstream.status}).`,
        });
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }
      res.end();
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({
          supported: false,
          reason: err instanceof Error ? err.message : 'Conexão SSE encerrada.',
        });
      } else {
        res.end();
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`nvisor (nexus-visor) server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
