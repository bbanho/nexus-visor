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
  transport: getInitialTransport(),
  timeoutMs: 12000,
  pollingIntervalMs: 15000,
  toolBindings: {},
};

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
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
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
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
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
      configured: Boolean(runtimeConfig.gatewayUrl),
      gatewayUrl: runtimeConfig.gatewayUrl,
      transport: runtimeConfig.transport,
      hasServerSecret: Boolean(process.env.MCP_GATEWAY_TOKEN),
      authHeaderName: process.env.MCP_AUTH_HEADER_NAME || 'Authorization',
      timeoutMs: runtimeConfig.timeoutMs,
      pollingIntervalMs: runtimeConfig.pollingIntervalMs,
      toolBindings: runtimeConfig.toolBindings,
    };

    if (req.query.probe === '1' && runtimeConfig.gatewayUrl) {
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
        return res.json({
          ...base,
          reachable: upstream.ok,
          probeError: upstream.ok ? null : `HTTP ${upstream.status}`,
        });
      } catch (err) {
        return res.json({
          ...base,
          reachable: false,
          probeError: err instanceof Error ? err.message : 'Gateway inacessível',
        });
      } finally {
        clearTimeout(timer);
      }
    }

    return res.json(base);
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
        configured: Boolean(runtimeConfig.gatewayUrl),
        gatewayUrl: runtimeConfig.gatewayUrl,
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
