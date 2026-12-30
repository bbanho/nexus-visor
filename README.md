# nvisor (`nexus-visor`)

Interface web de observabilidade e rastreabilidade para a célula única da plataforma **NEXUS** (`bbanho/nexus-platform`).

## Arquitetura

```text
Navegador (:3010)
  └── server.ts (Express proxy local)
        ├── nexus-engine (http://127.0.0.1:8000)   → /v1/trace/*, /v1/context, /query
        └── nexus-mcp    (http://127.0.0.1:7474/sse, transporte streamable-http)
```

> **Transporte MCP:** o servidor FastMCP do `nexus-mcp` usa o caminho `/sse`, porém fala nativamente `streamable-http` (não SSE legado com `GET /messages`). Mantenha `MCP_GATEWAY_TRANSPORT="streamable-http"`.

## Taxonomia Canônica (`T × L`)

- **Camadas técnicas (`T`):** `T1` (filesystem/fila), `T2` (Postgres `blobs`/`abstractions`), `T3` (`pgvector` `halfvec(768)` / cache / VRAM), `T4` (grafo `agent_links`), `T6` (histórico/versões).
- **Níveis de abstração (`L`):** `L0` (raw chunks), `L1` (AST), `L2` (semântico), `L3` (reflexões).
- **`abstractions.level = 4`** representa nós estruturais **`T4-FILE`** (criados na ingestão L0), e não um nível cognitivo L4.

## Significado das Colunas do Kanban (`PipelineBoardView`)

Cada blob vigente (`blobs.is_current = true`) aparece em **exatamente uma** coluna, correspondente ao seu estágio atual na esteira:

| Coluna | Regra |
| :--- | :--- |
| `Fila T1` (`queued`) | Blob sem `L0` ainda ou aguardando ingestão |
| `L0 Raw` (`l0_raw`) | `L0 > 0` e `L1 = 0` |
| `L1 AST` (`l1_ast`) | `L1 > 0` e `L2 = 0` |
| **`L2 Semântico` (`l2_semantic`)** | **`L2 > 0` e `reflections = 0` (aguardando L3)** |
| `Completo T4+L3` (`complete`) | `L2 > 0` e `reflections > 0` |
| `Falhas` (`failed`) | Erro na fila `ingest_queue` |

Quando **`L2 Semântico` exibe `0`**, isso **não** significa ausência de abstrações L2 no banco: indica que **todos os blobs com L2 já receberam reflexões L3** e foram promovidos para **`Completo T4+L3`**.

## Configuração (`.env`)

Copie `.env.example` para `.env` e ajuste apenas o necessário:

- `NEXUS_ENGINE_URL` — URL do `nexus-engine` (padrão `http://127.0.0.1:8000`).
- `MCP_GATEWAY_URL` — URL do `nexus-mcp` (padrão `http://127.0.0.1:7474/sse`).
- `MCP_GATEWAY_TRANSPORT` — `streamable-http` (padrão recomendado para FastMCP).
- `MCP_GATEWAY_TOKEN` — segredo opcional mantido apenas no servidor (`server.ts`, nunca em `VITE_*`).
- `GEMINI_API_KEY` — opcional (server-side) para síntese assistida.
- `VITE_FIREBASE_*` — opcionais. O login Google OAuth Web só é inicializado se `VITE_FIREBASE_API_KEY` e `VITE_FIREBASE_PROJECT_ID` estiverem preenchidos. **Nunca** comite `firebase-applet-config.json` ou chaves reais.

## Comandos

```bash
npm run lint     # tsc --noEmit
npm test         # testes unitários (tsx --test)
npm run build    # build de produção (vite build)
npm run dev      # servidor Express + Vite em desenvolvimento
npm start        # servidor em produção (NODE_ENV=production tsx server.ts)
```

Para subir em produção na porta `3010`:

```bash
PORT=3010 npm start
```
