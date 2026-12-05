import type {
  McpToolDefinition,
  NexusAbstractionLevel,
  NexusEntity,
  NexusEvent,
  NexusInsight,
  NexusVersionSnapshot,
} from '../types/nexus';

export const DEMO_TOOLS: McpToolDefinition[] = [
  {
    name: 'nexus.search',
    description:
      '[Demo] Busca semântica e estrutural no grafo de conhecimento do NEXUS.',
    mutating: false,
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: {
          type: 'string',
          description: 'Consulta em linguagem natural ou caminho de arquivo.',
        },
        project: {
          type: 'string',
          description: 'Filtro opcional de projeto.',
        },
        limit: {
          type: 'integer',
          description: 'Quantidade máxima de resultados.',
          default: 10,
        },
      },
    },
  },
  {
    name: 'nexus.abstractions.traverse',
    description:
      '[Demo] Recupera vizinhos verticais (níveis) e horizontais (relacionados) de uma entidade.',
    mutating: false,
    inputSchema: {
      type: 'object',
      required: ['entityId'],
      properties: {
        entityId: {
          type: 'string',
          description: 'Identificador da entidade âncora.',
        },
        axis: {
          type: 'string',
          enum: ['vertical', 'horizontal', 'both'],
          description: 'Direção da navegação estrutural.',
          default: 'both',
        },
      },
    },
  },
  {
    name: 'nexus.history.compare',
    description:
      '[Demo] Lista snapshots temporais de uma entidade para comparação estrutural.',
    mutating: false,
    inputSchema: {
      type: 'object',
      required: ['entityId'],
      properties: {
        entityId: {
          type: 'string',
          description: 'Entidade cujo histórico será consultado.',
        },
      },
    },
  },
  {
    name: 'nexus.prompt.refine',
    description:
      '[Demo] Usa o NEXUS via gateway-MCP para recuperar contexto e refinar prompts.',
    mutating: false,
    inputSchema: {
      type: 'object',
      required: ['objective'],
      properties: {
        objective: {
          type: 'string',
          description: 'Objetivo do prompt a ser gerado/refinado.',
        },
        scope: {
          type: 'string',
          description: 'Escopo de projetos ou entidades.',
        },
        detailLevel: {
          type: 'string',
          enum: ['concise', 'balanced', 'exhaustive'],
          default: 'balanced',
        },
      },
    },
  },
  {
    name: 'nexus.index.rebuild',
    description:
      '[Demo] Dispara reindexação do grafo de abstrações (operação com efeito colateral).',
    mutating: true,
    inputSchema: {
      type: 'object',
      required: ['project'],
      properties: {
        project: {
          type: 'string',
          description: 'Nome do projeto alvo para reindexação.',
        },
        forceFullScan: {
          type: 'boolean',
          description: 'Reprocessar todos os arquivos mesmo sem alteração.',
          default: false,
        },
      },
    },
  },
];

export const DEMO_LEVELS: NexusAbstractionLevel[] = [
  {
    id: 'L3',
    order: 3,
    label: 'Nível 3 · Princípios e Decisões',
    description:
      'Invariantes arquiteturais, ADRs e políticas transversais extraídas pelo NEXUS.',
    entityCount: 2,
  },
  {
    id: 'L2',
    order: 2,
    label: 'Nível 2 · Fluxos e Domínios',
    description:
      'Cadeias operacionais que conectam múltiplos serviços, filas e garantias de entrega.',
    entityCount: 2,
  },
  {
    id: 'L1',
    order: 1,
    label: 'Nível 1 · Componentes e Contratos',
    description:
      'Módulos, adaptadores, validadores de borda e contratos de API.',
    entityCount: 3,
  },
  {
    id: 'L0',
    order: 0,
    label: 'Nível 0 · Artefatos e Implementação',
    description:
      'Arquivos concretos, funções críticas e configurações observadas no repositório.',
    entityCount: 4,
  },
];

export const DEMO_ENTITIES: NexusEntity[] = [
  {
    id: 'ent-adr-004',
    name: 'ADR-004: Idempotência Ponta a Ponta',
    path: 'docs/adr/004-idempotencia-pagamentos.md',
    project: 'pagamentos-core',
    type: 'decisão-arquitetural',
    levelId: 'L3',
    levelLabel: 'Nível 3 · Princípios e Decisões',
    levelOrder: 3,
    updatedAt: '2026-12-04T21:10:00Z',
    summary:
      'Define que toda mutação financeira deve carregar chave idempotente determinística validada antes da escrita no razão contábil.',
    attributes: {
      status: 'aprovado',
      criticidade: 'alta',
      cobertura_observada: '94%',
      revisao: 3,
    },
    relations: [
      {
        targetId: 'ent-flow-settlement',
        targetName: 'Fluxo de Liquidação e Retentativa',
        targetPath: 'domains/settlement/overview',
        relationType: 'governa_fluxo',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-adr-007',
        targetName: 'ADR-007: Isolamento de Webhooks Externos',
        targetPath: 'docs/adr/007-webhooks-externos.md',
        relationType: 'complementa',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-adr-007',
    name: 'ADR-007: Isolamento de Webhooks Externos',
    path: 'docs/adr/007-webhooks-externos.md',
    project: 'integracoes-gateway',
    type: 'decisão-arquitetural',
    levelId: 'L3',
    levelLabel: 'Nível 3 · Princípios e Decisões',
    levelOrder: 3,
    updatedAt: '2026-12-04T19:45:00Z',
    summary:
      'Exige verificação criptográfica de assinatura e desacoplamento imediato para fila antes de qualquer processamento de negócio.',
    attributes: {
      status: 'aprovado',
      criticidade: 'alta',
      revisao: 2,
    },
    relations: [
      {
        targetId: 'ent-flow-webhook',
        targetName: 'Fluxo de Ingestão de Webhooks',
        targetPath: 'domains/webhooks/ingestion',
        relationType: 'governa_fluxo',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-adr-004',
        targetName: 'ADR-004: Idempotência Ponta a Ponta',
        targetPath: 'docs/adr/004-idempotencia-pagamentos.md',
        relationType: 'complementa',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-flow-settlement',
    name: 'Fluxo de Liquidação e Retentativa',
    path: 'domains/settlement/overview',
    project: 'pagamentos-core',
    type: 'fluxo-operacional',
    levelId: 'L2',
    levelLabel: 'Nível 2 · Fluxos e Domínios',
    levelOrder: 2,
    updatedAt: '2026-12-04T22:18:00Z',
    summary:
      'Coordena captura, proteção contra duplicidade, backoff exponencial e gravação no razão financeiro.',
    attributes: {
      etapas: 4,
      janela_retentativa_seg: 900,
      taxa_sucesso_nominal: '99.4%',
    },
    relations: [
      {
        targetId: 'ent-adr-004',
        targetName: 'ADR-004: Idempotência Ponta a Ponta',
        targetPath: 'docs/adr/004-idempotencia-pagamentos.md',
        relationType: 'implementa_principio',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-comp-guard',
        targetName: 'Event Idempotency Guard',
        targetPath: 'src/guards/idempotencyGuard.ts',
        relationType: 'compoe',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-comp-ledger',
        targetName: 'Ledger Writer Adapter',
        targetPath: 'src/adapters/ledgerWriter.ts',
        relationType: 'compoe',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-flow-webhook',
        targetName: 'Fluxo de Ingestão de Webhooks',
        targetPath: 'domains/webhooks/ingestion',
        relationType: 'consome_eventos_de',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-flow-webhook',
    name: 'Fluxo de Ingestão de Webhooks',
    path: 'domains/webhooks/ingestion',
    project: 'integracoes-gateway',
    type: 'fluxo-operacional',
    levelId: 'L2',
    levelLabel: 'Nível 2 · Fluxos e Domínios',
    levelOrder: 2,
    updatedAt: '2026-12-04T20:55:00Z',
    summary:
      'Recebe notificações de provedores externos, valida assinatura HMAC e publica eventos normalizados no barramento interno.',
    attributes: {
      etapas: 3,
      provedores_ativos: 3,
      fila_destino: 'events.webhooks.normalized',
    },
    relations: [
      {
        targetId: 'ent-adr-007',
        targetName: 'ADR-007: Isolamento de Webhooks Externos',
        targetPath: 'docs/adr/007-webhooks-externos.md',
        relationType: 'implementa_principio',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-comp-webhook',
        targetName: 'Webhook Signature Verifier',
        targetPath: 'src/webhooks/signatureVerifier.ts',
        relationType: 'compoe',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-flow-settlement',
        targetName: 'Fluxo de Liquidação e Retentativa',
        targetPath: 'domains/settlement/overview',
        relationType: 'entrega_eventos_para',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-comp-guard',
    name: 'Event Idempotency Guard',
    path: 'src/guards/idempotencyGuard.ts',
    project: 'pagamentos-core',
    type: 'componente',
    levelId: 'L1',
    levelLabel: 'Nível 1 · Componentes e Contratos',
    levelOrder: 1,
    updatedAt: '2026-12-04T22:40:00Z',
    summary:
      'Intercepta comandos de liquidação, verifica chave idempotente em cache distribuído e previne reexecuções concorrentes.',
    attributes: {
      ttl_horas: 24,
      bloqueio_distribuido: true,
      dependencias: 2,
    },
    relations: [
      {
        targetId: 'ent-flow-settlement',
        targetName: 'Fluxo de Liquidação e Retentativa',
        targetPath: 'domains/settlement/overview',
        relationType: 'pertence_ao_fluxo',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-retry',
        targetName: 'retryPolicy.ts',
        targetPath: 'services/checkout/retryPolicy.ts',
        relationType: 'orquestra',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-file-redis',
        targetName: 'idempotencyStore.ts',
        targetPath: 'services/checkout/idempotencyStore.ts',
        relationType: 'persiste_em',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-comp-ledger',
        targetName: 'Ledger Writer Adapter',
        targetPath: 'src/adapters/ledgerWriter.ts',
        relationType: 'precede_execucao',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-comp-ledger',
    name: 'Ledger Writer Adapter',
    path: 'src/adapters/ledgerWriter.ts',
    project: 'pagamentos-core',
    type: 'componente',
    levelId: 'L1',
    levelLabel: 'Nível 1 · Componentes e Contratos',
    levelOrder: 1,
    updatedAt: '2026-12-04T22:15:00Z',
    summary:
      'Garante escrita atômica de partidas dobradas no banco contábil com verificação de saldo e hash de integridade.',
    attributes: {
      transacional: true,
      isolamento: 'serializable',
      timeout_ms: 3500,
    },
    relations: [
      {
        targetId: 'ent-flow-settlement',
        targetName: 'Fluxo de Liquidação e Retentativa',
        targetPath: 'domains/settlement/overview',
        relationType: 'pertence_ao_fluxo',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-ledger',
        targetName: 'ledgerRepository.ts',
        targetPath: 'services/ledger/ledgerRepository.ts',
        relationType: 'delega_para',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-comp-guard',
        targetName: 'Event Idempotency Guard',
        targetPath: 'src/guards/idempotencyGuard.ts',
        relationType: 'protegido_por',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-comp-webhook',
    name: 'Webhook Signature Verifier',
    path: 'src/webhooks/signatureVerifier.ts',
    project: 'integracoes-gateway',
    type: 'componente',
    levelId: 'L1',
    levelLabel: 'Nível 1 · Componentes e Contratos',
    levelOrder: 1,
    updatedAt: '2026-12-04T21:05:00Z',
    summary:
      'Valida assinaturas HMAC-SHA256 e janela de timestamp anti-replay antes de aceitar payloads de parceiros.',
    attributes: {
      algoritmo: 'HMAC-SHA256',
      janela_replay_seg: 300,
      validacao_estrita: true,
    },
    relations: [
      {
        targetId: 'ent-flow-webhook',
        targetName: 'Fluxo de Ingestão de Webhooks',
        targetPath: 'domains/webhooks/ingestion',
        relationType: 'pertence_ao_fluxo',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-hmac',
        targetName: 'hmacTimingSafe.ts',
        targetPath: 'services/webhooks/hmacTimingSafe.ts',
        relationType: 'usa_primitiva',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-comp-guard',
        targetName: 'Event Idempotency Guard',
        targetPath: 'src/guards/idempotencyGuard.ts',
        relationType: 'encaminha_chave_para',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-file-retry',
    name: 'retryPolicy.ts',
    path: 'services/checkout/retryPolicy.ts',
    project: 'pagamentos-core',
    type: 'arquivo',
    levelId: 'L0',
    levelLabel: 'Nível 0 · Artefatos e Implementação',
    levelOrder: 0,
    updatedAt: '2026-12-04T22:42:00Z',
    summary:
      'Calcula backoff exponencial com jitter limitado e interrompe retentativas imediatamente para erros 4xx não recuperáveis.',
    attributes: {
      max_tentativas: 5,
      base_ms: 400,
      jitter: true,
      linhas: 118,
    },
    relations: [
      {
        targetId: 'ent-comp-guard',
        targetName: 'Event Idempotency Guard',
        targetPath: 'src/guards/idempotencyGuard.ts',
        relationType: 'controlado_por',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-redis',
        targetName: 'idempotencyStore.ts',
        targetPath: 'services/checkout/idempotencyStore.ts',
        relationType: 'consulta_estado_em',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-file-redis',
    name: 'idempotencyStore.ts',
    path: 'services/checkout/idempotencyStore.ts',
    project: 'pagamentos-core',
    type: 'arquivo',
    levelId: 'L0',
    levelLabel: 'Nível 0 · Artefatos e Implementação',
    levelOrder: 0,
    updatedAt: '2026-12-04T22:39:00Z',
    summary:
      'Implementa aquisição atômica SET NX PX e registro de resposta serializada para replay seguro.',
    attributes: {
      backend: 'Redis Cluster',
      prefixo_chave: 'idem:v2:',
      linhas: 146,
    },
    relations: [
      {
        targetId: 'ent-comp-guard',
        targetName: 'Event Idempotency Guard',
        targetPath: 'src/guards/idempotencyGuard.ts',
        relationType: 'implementa_armazenamento',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-retry',
        targetName: 'retryPolicy.ts',
        targetPath: 'services/checkout/retryPolicy.ts',
        relationType: 'sinaliza_conflito_para',
        direction: 'horizontal',
      },
      {
        targetId: 'ent-file-ledger',
        targetName: 'ledgerRepository.ts',
        targetPath: 'services/ledger/ledgerRepository.ts',
        relationType: 'compartilha_chave_com',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-file-ledger',
    name: 'ledgerRepository.ts',
    path: 'services/ledger/ledgerRepository.ts',
    project: 'pagamentos-core',
    type: 'arquivo',
    levelId: 'L0',
    levelLabel: 'Nível 0 · Artefatos e Implementação',
    levelOrder: 0,
    updatedAt: '2026-12-04T22:14:00Z',
    summary:
      'Executa inserção parametrizada de lançamentos contábeis com restrição UNIQUE em idempotency_key.',
    attributes: {
      linhas: 214,
      constraint_unica: true,
      tabela: 'ledger_entries',
    },
    relations: [
      {
        targetId: 'ent-comp-ledger',
        targetName: 'Ledger Writer Adapter',
        targetPath: 'src/adapters/ledgerWriter.ts',
        relationType: 'pertence_a',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-redis',
        targetName: 'idempotencyStore.ts',
        targetPath: 'services/checkout/idempotencyStore.ts',
        relationType: 'valida_chave_com',
        direction: 'horizontal',
      },
    ],
    sourceOrigin: 'demo',
  },
  {
    id: 'ent-file-hmac',
    name: 'hmacTimingSafe.ts',
    path: 'services/webhooks/hmacTimingSafe.ts',
    project: 'integracoes-gateway',
    type: 'arquivo',
    levelId: 'L0',
    levelLabel: 'Nível 0 · Artefatos e Implementação',
    levelOrder: 0,
    updatedAt: '2026-12-04T21:02:00Z',
    summary:
      'Compara digests em tempo constante com crypto.timingSafeEqual para mitigar ataques de temporização.',
    attributes: {
      linhas: 54,
      constante_tempo: true,
    },
    relations: [
      {
        targetId: 'ent-comp-webhook',
        targetName: 'Webhook Signature Verifier',
        targetPath: 'src/webhooks/signatureVerifier.ts',
        relationType: 'usado_por',
        direction: 'vertical_up',
      },
    ],
    sourceOrigin: 'demo',
  },
];

export const DEMO_EVENTS: NexusEvent[] = [
  {
    id: 'evt-106',
    timestamp: '2026-12-04T23:39:12Z',
    type: 'query',
    title: 'Consulta estrutural: garantias de idempotência',
    status: 'success',
    summary: '4 entidades relacionadas retornadas entre níveis L0 e L3.',
    toolName: 'nexus.search',
    durationMs: 42,
    entityId: 'ent-comp-guard',
  },
  {
    id: 'evt-105',
    timestamp: '2026-12-04T23:35:40Z',
    type: 'abstraction_sync',
    title: 'Mapeamento vertical de Fluxo de Liquidação',
    status: 'success',
    summary: 'Atualizou vínculos entre ADR-004, Event Idempotency Guard e retryPolicy.ts.',
    toolName: 'nexus.abstractions.traverse',
    durationMs: 65,
    entityId: 'ent-flow-settlement',
  },
  {
    id: 'evt-104',
    timestamp: '2026-12-04T23:28:05Z',
    type: 'insight',
    title: 'Cluster de risco identificado em retentativas sem jitter',
    status: 'warning',
    summary: 'Observada convergência de picos entre webhook ingestion e retryPolicy.',
    toolName: 'nexus.search',
    durationMs: 118,
    entityId: 'ent-file-retry',
  },
  {
    id: 'evt-103',
    timestamp: '2026-12-04T23:19:51Z',
    type: 'prompt_studio',
    title: 'Refinamento de prompt para revisão de ADR-004',
    status: 'success',
    summary: 'Contexto recuperado de 3 fontes de pagamentos-core.',
    toolName: 'nexus.prompt.refine',
    durationMs: 184,
    entityId: 'ent-adr-004',
  },
  {
    id: 'evt-102',
    timestamp: '2026-12-04T22:50:10Z',
    type: 'tool_call',
    title: 'Snapshot temporal registrado: retryPolicy.ts',
    status: 'success',
    summary: 'Nova versão registrada após adição de limite de jitter.',
    toolName: 'nexus.history.compare',
    durationMs: 29,
    entityId: 'ent-file-retry',
  },
];

export const DEMO_SNAPSHOTS: NexusVersionSnapshot[] = [
  {
    versionId: 'v1-retry',
    entityId: 'ent-file-retry',
    timestamp: '2026-11-28T14:20:00Z',
    sourceTool: 'nexus.history.compare',
    summary:
      'Política inicial com retentativa fixa de 3 tentativas sem jitter nem distinção de erros 4xx.',
    attributes: {
      max_tentativas: 3,
      base_ms: 1000,
      jitter: false,
      linhas: 84,
    },
    relations: [
      {
        targetId: 'ent-comp-guard',
        targetName: 'Event Idempotency Guard',
        relationType: 'controlado_por',
        direction: 'vertical_up',
      },
    ],
    causalEvidence: null,
  },
  {
    versionId: 'v2-retry',
    entityId: 'ent-file-retry',
    timestamp: '2026-12-01T16:45:00Z',
    sourceTool: 'nexus.history.compare',
    summary:
      'Introduz backoff exponencial com jitter e consulta prévia ao armazenamento de idempotência.',
    attributes: {
      max_tentativas: 5,
      base_ms: 500,
      jitter: true,
      linhas: 106,
    },
    relations: [
      {
        targetId: 'ent-comp-guard',
        targetName: 'Event Idempotency Guard',
        relationType: 'controlado_por',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-redis',
        targetName: 'idempotencyStore.ts',
        relationType: 'consulta_estado_em',
        direction: 'horizontal',
      },
    ],
    causalEvidence: null,
  },
  {
    versionId: 'v3-retry',
    entityId: 'ent-file-retry',
    timestamp: '2026-12-04T22:42:00Z',
    sourceTool: 'nexus.history.compare',
    summary:
      'Calcula backoff exponencial com jitter limitado e interrompe retentativas imediatamente para erros 4xx não recuperáveis.',
    attributes: {
      max_tentativas: 5,
      base_ms: 400,
      jitter: true,
      linhas: 118,
    },
    relations: [
      {
        targetId: 'ent-comp-guard',
        targetName: 'Event Idempotency Guard',
        relationType: 'controlado_por',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-redis',
        targetName: 'idempotencyStore.ts',
        relationType: 'consulta_estado_em',
        direction: 'horizontal',
      },
    ],
    causalEvidence: null,
  },
  {
    versionId: 'v1-guard',
    entityId: 'ent-comp-guard',
    timestamp: '2026-11-30T10:15:00Z',
    sourceTool: 'nexus.history.compare',
    summary:
      'Validação simples em memória local sem bloqueio distribuído para execuções simultâneas.',
    attributes: {
      ttl_horas: 12,
      bloqueio_distribuido: false,
      dependencias: 1,
    },
    relations: [
      {
        targetId: 'ent-flow-settlement',
        targetName: 'Fluxo de Liquidação e Retentativa',
        relationType: 'pertence_ao_fluxo',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-retry',
        targetName: 'retryPolicy.ts',
        relationType: 'orquestra',
        direction: 'vertical_down',
      },
    ],
    causalEvidence: null,
  },
  {
    versionId: 'v2-guard',
    entityId: 'ent-comp-guard',
    timestamp: '2026-12-04T22:40:00Z',
    sourceTool: 'nexus.history.compare',
    summary:
      'Intercepta comandos de liquidação, verifica chave idempotente em cache distribuído e previne reexecuções concorrentes.',
    attributes: {
      ttl_horas: 24,
      bloqueio_distribuido: true,
      dependencias: 2,
    },
    relations: [
      {
        targetId: 'ent-flow-settlement',
        targetName: 'Fluxo de Liquidação e Retentativa',
        relationType: 'pertence_ao_fluxo',
        direction: 'vertical_up',
      },
      {
        targetId: 'ent-file-retry',
        targetName: 'retryPolicy.ts',
        relationType: 'orquestra',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-file-redis',
        targetName: 'idempotencyStore.ts',
        relationType: 'persiste_em',
        direction: 'vertical_down',
      },
      {
        targetId: 'ent-comp-ledger',
        targetName: 'Ledger Writer Adapter',
        relationType: 'precede_execucao',
        direction: 'horizontal',
      },
    ],
    causalEvidence: null,
  },
];

export const DEMO_INSIGHTS: NexusInsight[] = [
  {
    id: 'ins-01',
    title: 'Dupla barreira de idempotência entre cache distribuído e razão contábil',
    originTool: 'nexus.abstractions.traverse',
    timestamp: '2026-12-04T23:20:00Z',
    contextScope: 'pagamentos-core · Níveis L0 → L3',
    observedEvidence: [
      'idempotencyStore.ts aplica SET NX PX com prefixo "idem:v2:" e TTL de 24h.',
      'ledgerRepository.ts mantém restrição UNIQUE em idempotency_key na tabela ledger_entries.',
      'ADR-004 referencia ambos os caminhos através do componente Event Idempotency Guard.',
    ],
    modelInterpretation:
      'Mesmo que o cache Redis expire após 24 horas ou sofra eviction, a restrição UNIQUE no banco contábil continua impedindo lançamentos duplicados, formando defesa em profundidade consistente com a ADR-004.',
    confidenceNote:
      'Síntese interpretativa baseada nas relações indexadas; validar manualmente comportamento de replay após expiração do TTL.',
    relatedEntityIds: ['ent-adr-004', 'ent-comp-guard', 'ent-file-redis', 'ent-file-ledger'],
  },
  {
    id: 'ins-02',
    title: 'Acoplamento lateral entre ingestão de webhooks e janela de retentativa',
    originTool: 'nexus.search',
    timestamp: '2026-12-04T23:12:00Z',
    contextScope: 'integracoes-gateway ↔ pagamentos-core',
    observedEvidence: [
      'Webhook Signature Verifier encaminha chave derivada do payload para Event Idempotency Guard.',
      'Fluxo de Ingestão de Webhooks possui janela anti-replay de 300 segundos, enquanto o Fluxo de Liquidação opera com janela de retentativa de 900 segundos.',
    ],
    modelInterpretation:
      'Reenvios tardios de webhooks externos acima de 300 segundos serão rejeitados na borda antes de consultar o estado idempotente em pagamentos-core, o que pode exigir reconciliação assíncrona explícita.',
    confidenceNote:
      'Interpretação derivada de atributos temporais declarados nos dois fluxos; não mede tráfego real em produção.',
    relatedEntityIds: ['ent-flow-webhook', 'ent-comp-webhook', 'ent-flow-settlement'],
  },
];
