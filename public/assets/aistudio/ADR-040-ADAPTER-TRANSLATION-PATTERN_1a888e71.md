# ADR-040: Padrão de Tradução de Adapters — Template Method + Rota Explícita

## Status
Accepted

## Context

Spin-off de ADR-012 e ADR-039. Após ADR-012 separar adapters por
formato, duas dívidas estruturais permaneceram:

1. **Seleção de inbound por sniffing de body** (routes.py):
   `messages` → OpenAIInboundAdapter, `agent`/`interactions` →
   InteractionsInboundAdapter, **else** → GeminiInboundAdapter.
   A OpenAI Responses API (usada pelo DBeaver AI assistant) envia
   `input` em vez de `messages` e tools no formato flat — cai no
   GeminiInboundAdapter **por acidente**, não por design.
2. **Parsing de tools duplicado 3×** com cobertura inconsistente:
   `gemini_inbound._parse_tools`, `interactions_inbound._parse_tools`
   e a coerção implícita do pydantic em `openai_inbound` (que só
   funciona porque o shape aninhado do Chat Completions espelha o
   schema `ToolDef`). O shape flat da Responses parseava com
   `name=""` e chegava ao Google como `"name": ""` → HTTP 400
   "Invalid function name" (o bug do ADR-039).
3. **Nomenclatura confunde provider com direção**: `gemini_inbound`
   (protocolo de cliente) vs `google_upstream` (provider upstream) —
   mesmo provider, dois nomes, duas direções.

## Decision

### 1. Parser único de tools no domínio

`domain/tool_parsing.py::parse_tools()` é a **única** implementação
que normaliza os três shapes de wire:

- Gemini nativo: `{"functionDeclarations": [...]}`
- OpenAI Chat Completions: `{"type": "function", "function": {...}}`
- OpenAI Responses API (flat): `{"type": "function", "name": ...}`

Regra de segurança: tool **sem nome é pulado com log** — nunca
renomeado. Um nome sentinela (`""`, `"unknown"`) chegaria ao
upstream Google e derrubaria a request inteira com 400.

### 2. Template Method nas ports

- **Inbound** (`InboundProtocolPort`): `translate_request` é o
  esqueleto final; variam apenas `extract_model` /
  `extract_messages` e os hooks de geração (temperatura,
  max_tokens — Gemini aninha em `generationConfig`, OpenAI é
  top-level, logo é hook, não field fixo).
- **Outbound** (`OutboundProviderPort`): variam `build_base` e
  `serialize_tools` por protocolo.
- Campos **originados no gateway** (thoughtSignature dummy,
  thinkingConfig) ficam na subclass Google — nunca em uma base
  que muta o payload para todos os providers (vazaria metadado
  interno para upstreams que não o esperam).

### 3. Rota explícita (strangler)

Path normalizado → adapter de entrada, consultado **antes** do
sniffing. O sniffing de body permanece apenas como **fallback
deprecado** para paths não mapeados, removido após um ciclo de
observação. Path desconhecido → 404 claro.

### 4. Parsing tolerante como defesa em profundidade

`parse_tools` aceita todos os shapes **independentemente da rota**,
absorvendo drift de contrato de provedor sem camada de negociação
de conteúdo (que reintroduziria sniffing em outra camada).

## Consequences

### Positive

- Taxa de erro de roteamento (`R_err`) torna-se determinística:
  path errado → 404, não misroute silencioso (o DBeaver era a
  prova empírica do `R_err > 0` no sniffing).
- Novo protocolo = nova subclass + entrada na tabela (OCP via
  extensão; a tabela é simultaneamente a factory).
- `GatewayRequest` permanece **superconjunto** dos wire formats:
  `thinking`, `context`, `previous_interaction_id` e
  `thought_signature` não existem em nenhum protocolo cliente nem
  no Google — os adapters adicionam/removem campos nas duas
  direções, que é exatamente o trabalho deles.
- DBeaver (Responses API) roteado explicitamente, não por acidente.

### Negative / Risks

- Renomeações de arquivo (`gemini_inbound` → `gemini_native_inbound`,
  `google_upstream` → `google_outbound`) ficam para o próximo ciclo
  do strangler — os nomes ainda confundem provider/direção.
- Sniffing legado ainda ativo para paths não mapeados (débito
  temporário e declarado).
- `openai_inbound` ainda coage tools via pydantic (funciona só
  para o shape aninhado) — migração listada abaixo.

## Future Work

- Migrar `openai_inbound` e `interactions_inbound` para
  `parse_tools` compartilhado (elimina a última cópia do parser).
- Renomear adapters por `(protocolo, direção)`.
- `QuantaNode` como detalhe interno do cache, não terceiro formato
  canônico.
- Remover o fallback de sniffing após ciclo de observação.
