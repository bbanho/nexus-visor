import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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

const VALID_TRANSPORTS: McpTransport[] = ['streamable-http', 'http-jsonrpc', 'sse'];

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

  app.get('/api/mcp/status', (_req, res) => {
    res.json({
      configured: Boolean(runtimeConfig.gatewayUrl),
      gatewayUrl: runtimeConfig.gatewayUrl,
      transport: runtimeConfig.transport,
      hasServerSecret: Boolean(process.env.MCP_GATEWAY_TOKEN),
      authHeaderName: process.env.MCP_AUTH_HEADER_NAME || 'Authorization',
      timeoutMs: runtimeConfig.timeoutMs,
      pollingIntervalMs: runtimeConfig.pollingIntervalMs,
      toolBindings: runtimeConfig.toolBindings,
    });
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
    console.log(`NEXUS Explorer server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
