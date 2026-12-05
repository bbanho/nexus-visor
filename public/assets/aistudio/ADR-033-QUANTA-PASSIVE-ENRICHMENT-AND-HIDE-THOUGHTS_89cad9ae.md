# ADR-033: Enriquecimento Passivo da Quanta num Ponto Canônico + Tri-estado de `hide_thoughts`

* **Status**: Aceito
* **Data**: 2026-10-03
* **Decisores**: Bruno Banho, Axi (Hermes/default)
* **Branch**: `fix/quanta-thought-leak` (commits `65f3a5e`, `259256e`)
* **Relacionado**: ADR-009 (Quanta AST), ADR-011 (simetria hexagonal do stream codec), cards `t_aa7bdbf3` (middleware) e `t_98324448` (política de exibição)
* **Cartas**: `t_aa7bdbf3`, `t_98324448` (board `nexus-gateway`)

> Numeração: 033 e 034 estavam livres. Este documento reivindica 033 porque é o
> próximo livre acima de ADR-032; 034 fica reservado e não é citado aqui.
> A versão anterior deste arquivo dizia "ADR-034" — uma referência que não
> existia no repositório. Um ADR que cita um ADR inexistente não é auditável.

## Contexto

Fase 3.6 do plano Quanta pedia um campo interno `hide_thoughts` para que o
`inbound_adapter` pudesse suprimir chunks apenas-reasoning numa única decisão.
O plano (`docs/QNTA_FASE_3.md`) sugeria a flag como *default* `False`, com o
adapter verificando `if quanta.hide_thoughts or (not show_thoughts and
quanta.thoughts)`.

A implementação que apareceu no commit `b52af51` foi mais ambitiousa em um
ponto e mais perigosa em outro: `thought_display_middleware` passou a ser **o
único** lugar do sistema que remove conteúdo de pensamento. Isso é a arquitetura
correta — adapter não decide política. Mas mover a decisão para um único ponto
só é seguro se o marcador de pensamento continuar **separável** até esse ponto.

Não era. Três defeitos composeados faziam o caminho público vazar raciocínio:

1. **Default do flag.** `QuantaNode.hide_thoughts` era `bool = False`, não
   `None`. O middleware de exibição resolve `None` como "não definido → aplicar
   `default_hide`". Um default `False` é indistinguível de uma decisão explícita
   de expor, então `default_hide=True` era derrotado em **todo** nó, sem erro,
   sem log.
2. **O transform fundia o marcador.** `thought_transform_middleware` movia
   `thoughts` para dentro de `content`. Uma vez em `content`, não existe mais
   chave `thoughts` para o estágio de exibição remover — o texto já é
   indistinguível da resposta. O único ponto de remoção fica inócuo por
   construção.
3. **Parâmetro aceito e descartado.** `default_pipeline()` recebia
   `strip_thoughts` e `log_thoughts` e **não os ligava** ao pipeline. O
   transform rodava com o próprio default, carimbando `hide_thoughts=True`
   mesmo quando o chamador havia pedido explicitamente para ver o raciocínio.

O teste que deveria ter pego isso (`tests/test_quanta_middleware.py`, criado
pelo próprio card) chegou ao repo em estado **vermelho**: 5 failed / 22 passed.

## Decisão

**1. `hide_thoughts` é tri-estado.**

| Valor | Significado |
|---|---|
| `None` | não definido → a política `default_hide` do pipeline decide |
| `True` | remover raciocínio deste nó |
| `False` | decisão explícita de expor, sobrepõe `default_hide=True` |

`None` é o default. Um default `False` seria indistinguível de "expor" e
transformaria a política de exibição em decorativa.

**2. O transform nunca move texto.** `thought_transform_middleware` carimba
`hide_thoughts=True` no nó que carrega raciocínio e nada mais. `content`
permanece intocado sob as duas configurações. Manter o marcador separável é o
que torna a política de exibição aplicável.

**3. Todo keyword aceito é ligado.** `default_pipeline()` amarra
`strip_thoughts` e `log_thoughts` via `functools.partial`. Aceitar um parâmetro
e ignorá-lo é regressão silenciosa de segurança, não conveniência.

**4. Nós não-MAP são devolvidos intactos** pelo middleware de exibição: um
primitivo não carrega raciocínio para esconder, então não há nada para remover
nem para marcar.

## Consequências

- O caminho público com `default_pipeline()` não vaza mais raciocínio:
  `test_default_pipeline_preserves_content_and_strips_reasoning` é a prova
  executável disso, e ela falhava.
- Adaptadores seguem format-agnostic e nunca inspecionam o flag.
- A ordem `metrics → logging → transform → display → error` é preservada, de
  modo que a métrica de pensamento reflete o comprimento **pré-strip**.
- Um nó com `hide_thoughts=False` explícito agora sobrevive a um pipeline
  `hide_thoughts=True`. Isso é intencional: é o contrato do tri-estado.

## Testes

`tests/test_quanta_middleware.py` — **27 passed** (era 5 failed / 22 passed em
`b52af51`). Suite completa: **466 passed, 3 deselected** em 7.36s.

> Um ADR que declara uma contagem de testes é uma afirmação executável e deve
> ser conferida contra a suite, não acreditada. (Lição já registrada em
> ADR-032, que anunciava 18 unitários onde havia 14.)

## Defeito adjacente — a suite não terminava

Enquanto verificava este ADR, a suite imprimia `466 passed` e **não saía
nunca**. `aiosqlite` abre uma thread de worker **não-daemon** por conexão, e o
CPython faz `join` de threads não-daemon no encerramento do interpretador — logo
um `SqliteKeyRepository` não fechado trava o encerramento.

`tests/test_key_manager_predictive_limits.py` já tinha o teardown e já
documentava o perigo; `tests/test_repo_connection_lifecycle.py` já fixava o
invariante. `tests/test_key_manager_hotpath_io.py` era o único arquivo sem
teardown, e seus casos de shutdown chamam `km.shutdown()` (que fecha o repo) e
depois leem dele, reabrindo uma conexão que só o teardown libera.

Este modo de falha é **silencioso**: o processo supervisor vê um PID vivo e
nenhum resultado, indistinguível de um worker realmente travado. Todo passo de
CI, worker de kanban ou cron que use esta suite queimava o timeout inteiro.

Medido: antes, a suite consumia o timeout completo com todos os testes verdes.
Depois, 7.8s de wall com saída limpa.

## Decisões em aberto (não pertencem a este ADR)

- **Não implantado.** `docker exec nexus-gateway grep -rl RetryBudgetRegistry
  /app/src` retorna zero matches (`inner_rc=1`); imagem `sha256:49b8991a`
  criada em 2026-10-02T14:03:15Z enquanto o código segue evoluindo. Um rebuild
  assa a árvore atual na imagem e exige um go explícito.
- **Catálogo.** `/v1/models` ainda lista `gemini-2.5-flash`, que responde 404
  upstream após ~30s por tentativa. Opção 2 das "Aberturas" do ADR-032 continua
  indecisa.