# ADR-034: Contrato Quanta nos Adapters — o Contrato Real é `translate_chunk`, e o Adapter Nunca Serializa Raciocínio

* **Status**: Aceito
* **Data**: 2026-10-03
* **Decisores**: Bruno Banho, Axi (Hermes/default)
* **Branch**: `fix/quanta-thought-leak`
* **Relacionado**: ADR-009 (Quanta AST), ADR-011 (StreamCodec hexagonal), ADR-012 (fronteiras dos inbound adapters), ADR-033 (política de exibição de thoughts), card `t_089694bc`
* **Cartas**: `t_089694bc`, `t_86cf0ecf` (board `nexus-gateway`)

> Número: 034 está reservado desde ADR-033, que o declarou livre e não citado.
> Este documento o reivindica agora porque corrige comportamento de payload
> público, o que a regra 4 do `AGENTS.md` exige documentar.

## Contexto

O card `t_089694bc` (Fase 3.3) pedia, literalmente, que **todos** os adapters
implementassem cinco métodos:

| Método | Assinatura pedida |
|---|---|
| `encode_request` | `(GatewayRequest) -> Quanta` |
| `encode_payload` | `(Quanta) -> dict\|bytes` |
| `decode_response` | `(raw) -> Quanta` |
| `translate_quanta_stream_chunk` | `(Quanta, bool) -> bytes` |
| `translate_quanta_stream_dict` | `(Quanta, bool) -> dict` |

Essa especificação vem de `docs/QNTA_FASE_3.md` §3.3 e é **anterior** a três ADRs
aceitos que já a contradizem:

1. **ADR-011** removeu deliberadamente o par `translate_quanta_stream_chunk` /
   `translate_quanta_stream_chunk_dict`. A razão registrada não é
   conveniência: *"Adapters speak of wire format — `translate_stream_chunk() ->
   bytes` pertence a un codec, no ao adapter"*. O substituto é
   `translate_chunk() -> dict`, e `StreamCodec` é o unico component que sabe
   envelopes. `InboundProtocolPort.translate_chunk` ainda carrega no docstring
   que "replaced the old translate_stream_chunk /
   translate_quanta_stream_chunk*".
2. **ADR-012** registry a remocao de `_build_candidates_dict_from_quanta` como
   codigo morto.
3. **ADR-033** tornou `thought_display_middleware` o **unico** lugar que
   remove raciocinio, com o argumento explicito de que *"adapter nunca inspeciona
   a flag"*.

Implementar o contrato como escrito seria reintroduzir, em quatro arquivos,
exatamente o que tres ADRs aceitos removeram: serializacao de bytes dentro do
adapter e decisao de politica devisao dentro do adapter.

Porem o card **esta certo** que o trabalho nao esta feito. A auditoria correta
(`grep 'Quanta' src/nexus_gateway/adapters/*.py` -> vazio) estava no caminho
errado: `src/nexus_gateway/adapters/` **nao existe**. Os adapters canonicos
vivem em `src/nexus_gateway/domain/adapters.py`, e ali havia defeitos reais.

### O que a inspecao do codigo encontrou

`domain/adapters.py` e importado apenas por `quanta_adapters.py` (que nao e
importado por ninguem) e por `tests/test_quanta.py`. Nao ha caller de
producao. Ainda assim, tres defeitos ali sao o material da Fase 3.3:

**Defeito 1 — `InteractionsAdapter.decode_stream_chunk` nunca foi metodo.**
O `def` estava em coluna 0 dentro do corpo da classe, entao vinculou como
funcao de **modulo** e ficou orfao. Instancias resolviam o nome para o default
de `BaseAdapter`, e o enquadramento SSE especifico de Interactions
(`event: step.delta`) era inalcancavel. Introduzido em `f53a013`, nunca
detectado porque nenhum teste exercitava o caminho.

**Defeito 2 — `InteractionsAdapter.decode_response` devolvia `str`.**
Todos os adapters irmãos devolvem `dict`. `BaseAdapter.decode_stream_chunk`
ramifica em `isinstance(result, dict)`; um `str` forca o ramo
`str(result).encode()`, que **serializa a string JSON como texto**, produzindo
`b'{"event": "step.delta", "data": {"output": {"text": ""}}}'` — JSON dentro de
JSON, sem framing SSE, e sempre com `text` vazio porque o ramo le `raw["content"]`
enquanto `response_to_quanta` produz `message.content`.

**Defeito 3 — `OllamaAdapter` despejava a arvore Quanta inteira no wire.**
`decode_response` faz `return quanta.to_python()`, e `decode_stream_chunk`
serializa isso. A chave `thoughts` e `thought_signature` vaem para o cliente
verbatim. Este e o mesmo vazamento que o commit `65f3a5e` fechou no pipeline
default, porem **esta rota nao passa pelo pipeline** — ela nao tem
`thought_display_middleware` algum.

## Decisao

### 1. O contrato de cinco metodos esta VOID. Nao reimplementado.

Reimplementar `translate_quanta_stream_chunk`/`_dict` e `encode_payload`
reverteria ADR-011 e ADR-033. A autoridade mais recente e a documentacao
aceita, nao a ficha do card. O que sobrevive dos cinco nomes e
`encode_request` (ja existe, assinatura `Any -> QuantaNode`, nao
`GatewayRequest -> Quanta`) e `decode_response` — corrigido abaixo.

### 2. Defeito 1 e 2 corrigidos: `decode_response` -> dict, `decode_stream_chunk` -> metodo

`decode_response` passa a devolver o corpo do evento como dict, como os irmaos;
`decode_stream_chunk` volta a ser metodo de classe e passa a ser o unico que
emite bytes. As duas metodos agora derivam o texto de **um** lugar
(`decode_response`), eliminando a divergencia `raw["content"]` vs
`message.content` que produzia `text` sempre vazio.

### 3. Defeito 3 corrigido no gargalo compartilhado, nao por adapter

`BaseAdapter.strip_reasoning` remove recursivamente `thoughts`,
`thought_signature` e `thoughtSignature` do payload, e e aplicado em **todos** os
quatro adapters imediatamente antes da serializacao.

Fixar por adapter seria quatro implementacoes do mesmo invariante. O gargalo
compartilhado torna o vazamento impossivel de reintroduzir em um adapter novo:
o default de `BaseAdapter.decode_stream_chunk` passa pela mesma funcao, e os
quatro adapters so precisam de uma linha porque constroem seu proprio envelope.

Isto **nao** move a politica para o adapter. `strip_reasoning` nao le
`hide_thoughts` e nao decide nada: `thought_display_middleware` continua sendo o
unico lugar que resolve a politica (ADR-033). O adapter apenas nunca serializa
raciocinio que nao foi exposto deliberadamente — a mesma postura do commit
`65f3a5e`, que carimba `hide_thoughts=True` e deixa a remocao para o estagio de
exibicao.

## Consequencias

- **A Fase 3.3 esta fechada no que sobrevive aos ADRs**, e fechada com prova
  executavel: `tests/test_quanta_adapter_contract.py`, 14 testes, todos
  vermelhos antes e verdes depois.
- **Suite completa: 480 passed, 3 deselected** (era 466 + 14 novos), 0 falhas.
- Nenhum caller de producao foi alterado — `decode_stream_chunk` e
  `decode_response` em `domain/adapters.py` nao tem consumidores no caminho vivo.
  A correcao e, portanto, de baixo risco por construcao.
- **O vazamento do Defeito 3 era real e nao dependia do pipeline.** Qualquer
  consumidor futuro de `OllamaAdapter.decode_stream_chunk` teria vazado
  reasoning sem passar por `thought_display_middleware`.
- **Fase 3.5 (`t_12c925e0`, "contract tests") deve ser reconciliada com este
  ADR** antes de escrever testes de contrato contra os nomes de QNTA_FASE_3.md;
  caso contrario ela vai re-falhar contra o mesmo conflito de especificacao.

## Nao decidido aqui

`domain/adapters.py` + `quanta_adapters.py` nao tem caller de producao. Sao
candidatos a remocao, mas isso e um card proprio: `Transcoder`
(`domain/transcoder.py`) e a API viva para traducao de formato e depende do
mesmo par `encode_request`/`encode_full_request`/`decode_response` que
`quanta_adapters.py` reexporta. Remover sem decidir o destino do `Transcoder`
quebraria a API publica.