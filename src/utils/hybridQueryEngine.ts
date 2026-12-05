import * as acorn from 'acorn';
import { RECOMBINABLE_ADDRESSES } from '../data/nvisorDomainData';
import type {
  AddressedRouteHop,
  AstExtractionResult,
  AstTreeNodeSummary,
  AxisFilterState,
  DslConfigState,
  HybridQueryExecution,
  HybridQueryRequest,
  HybridQueryResult,
  NexusEntity,
  RecombinableAddress,
  VectorMetricMode,
} from '../types/nexus';

interface AcornLikeNode {
  type: string;
  name?: string;
  value?: unknown;
  id?: { name?: string };
  callee?: { name?: string; property?: { name?: string } };
  [key: string]: unknown;
}

const IGNORED_KEYS = new Set(['type', 'start', 'end', 'loc', 'range', 'raw']);

function isSqlOrQuantaInput(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return /^\s*(SELECT|WITH|INSERT|UPDATE|CREATE|TABLE|FROM|MATCH|quanta\s*\()/i.test(trimmed) ||
    (/\bSELECT\b/i.test(trimmed) && /\bFROM\b/i.test(trimmed));
}

function stripSimpleTsAnnotations(code: string): string {
  return code
    .replace(/:\s*(?:string|number|boolean|unknown|any|void|Promise<[^>]+>|Record<[^>]+>)/g, '')
    .replace(/\s+as\s+[A-Za-z0-9_<>\[\]|]+/g, '');
}

function walkAcornNode(
  node: AcornLikeNode,
  depth: number,
  nodeKinds: Set<string>,
  identifiers: Set<string>,
  counter: { idx: number },
): AstTreeNodeSummary {
  nodeKinds.add(node.type);
  if (node.type === 'Identifier' && typeof node.name === 'string') {
    identifiers.add(node.name);
  }
  const label =
    typeof node.name === 'string'
      ? `${node.type}(${node.name})`
      : node.id && typeof node.id.name === 'string'
        ? `${node.type}(${node.id.name})`
        : node.type;

  const children: AstTreeNodeSummary[] = [];
  if (depth < 5) {
    for (const [key, val] of Object.entries(node)) {
      if (IGNORED_KEYS.has(key) || !val) continue;
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item === 'object' && typeof (item as AcornLikeNode).type === 'string') {
            children.push(walkAcornNode(item as AcornLikeNode, depth + 1, nodeKinds, identifiers, counter));
          }
        }
      } else if (typeof val === 'object' && typeof (val as AcornLikeNode).type === 'string') {
        children.push(walkAcornNode(val as AcornLikeNode, depth + 1, nodeKinds, identifiers, counter));
      }
    }
  }

  counter.idx += 1;
  return {
    id: `ast-${counter.idx}`,
    kind: node.type,
    label,
    depth,
    children: children.slice(0, 12),
  };
}

function computeTreeDepth(node: AstTreeNodeSummary): number {
  if (!node.children || node.children.length === 0) return 1;
  return 1 + Math.max(...node.children.map(computeTreeDepth));
}

function extractSqlQuantaAst(input: string): AstExtractionResult {
  const tokens = input
    .replace(/[(),;]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const keywords = tokens.filter((t) =>
    /^(SELECT|FROM|JOIN|USING|WHERE|WITH|RECURSIVE|TABLE|INSERT|ON|CONFLICT|AND|OR|UUID|JSONB|QUANTA)$/i.test(t),
  );
  const identifiers = Array.from(
    new Set(
      tokens.filter(
        (t) =>
          !/^(SELECT|FROM|JOIN|USING|WHERE|WITH|RECURSIVE|TABLE|INSERT|ON|CONFLICT|AND|OR|AS|DO|NOTHING)$/i.test(t) &&
          /^[A-Za-z_][A-Za-z0-9_.*]*$/.test(t),
      ),
    ),
  ).slice(0, 16);

  const children: AstTreeNodeSummary[] = [];
  if (/\bSELECT\b|\bTABLE\b/i.test(input)) {
    children.push({
      id: 'sql-proj',
      kind: 'ProjectionClause',
      label: `Projection(${identifiers.slice(0, 3).join(', ') || '*'})`,
      depth: 1,
      children: [],
    });
  }
  if (/\bFROM\b|\bJOIN\b|\bquanta\b/i.test(input)) {
    children.push({
      id: 'sql-rel',
      kind: 'RelationBinding',
      label: `Relation(${identifiers.find((i) => /quanta|ledger|entities|adr|store/i.test(i)) || identifiers[0] || 'quanta'})`,
      depth: 1,
      children: /\bJOIN\b|\bUUID\b|\bPointID\b/i.test(input)
        ? [
            {
              id: 'sql-bij',
              kind: 'BijectionJoin',
              label: 'UUID(t) ≡ PointID(v)',
              depth: 2,
              children: [],
            },
          ]
        : [],
    });
  }
  if (/\bWHERE\b|\bCONFLICT\b/i.test(input)) {
    children.push({
      id: 'sql-pred',
      kind: 'PredicateFilter',
      label: `Predicate(${keywords.slice(-2).join(' ')})`,
      depth: 1,
      children: [],
    });
  }

  const nodeKinds = Array.from(
    new Set(['SqlMetaStatement', ...children.map((c) => c.kind), ...children.flatMap((c) => c.children.map((gc) => gc.kind))]),
  );
  const astTree: AstTreeNodeSummary = {
    id: 'sql-root',
    kind: 'SqlMetaStatement',
    label: keywords[0]?.toUpperCase() || 'SQL_META',
    depth: 0,
    children,
  };
  const approxPattern = buildApproximateAstFromTokens(nodeKinds, identifiers, input);

  return {
    language: 'sql_quanta',
    validSyntax: children.length > 0,
    rootNodeType: 'SqlMetaStatement',
    nodeKinds,
    identifiers,
    treeDepth: computeTreeDepth(astTree),
    astTree,
    approxPattern,
  };
}

export function buildApproximateAstFromTokens(
  nodeKinds: string[],
  identifiers: string[],
  rawInput: string,
): string {
  const parts: string[] = [];
  const joined = `${nodeKinds.join(' ')} ${identifiers.join(' ')} ${rawInput}`.toLowerCase();

  if (joined.includes('function') || joined.includes('arrow')) parts.push('FnShape');
  if (joined.includes('async') || joined.includes('await')) parts.push('AsyncBoundary');
  if (joined.includes('ifstatement') || /\bif\b|\bwhere\b/.test(joined)) parts.push('GuardBranch');
  if (joined.includes('call') || /\(/.test(rawInput)) parts.push('CallOp');
  if (joined.includes('sql') || /\bselect\b|\btable\b|\bjoin\b/.test(joined)) parts.push('MetaSqlShape');
  if (/uuid|pointid|biject|vector|cosine|poincare/.test(joined)) parts.push('BijectionBridge');
  if (/quanta|jsonb|walk|hide_thoughts/.test(joined)) parts.push('QuantaEnvelope');
  if (/retry|backoff|jitter|idempoten|unique|hmac/.test(joined)) parts.push('InvariantGuard');

  if (parts.length === 0) {
    return nodeKinds.slice(0, 3).join(' -> ') || 'ConceptFragment';
  }
  return Array.from(new Set(parts)).join(' |> ');
}

export function extractStaticAst(input: string): AstExtractionResult | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (isSqlOrQuantaInput(trimmed)) {
    return extractSqlQuantaAst(trimmed);
  }

  const attempts = [trimmed, stripSimpleTsAnnotations(trimmed)];
  for (const candidate of attempts) {
    for (const sourceType of ['module', 'script'] as const) {
      try {
        const parsed = acorn.parse(candidate, {
          ecmaVersion: 'latest',
          sourceType,
        }) as unknown as AcornLikeNode;
        const nodeKinds = new Set<string>();
        const identifiers = new Set<string>();
        const astTree = walkAcornNode(parsed, 0, nodeKinds, identifiers, { idx: 0 });
        const kindsArr = Array.from(nodeKinds);
        const idsArr = Array.from(identifiers).slice(0, 20);
        return {
          language: 'js_ts',
          validSyntax: true,
          rootNodeType: parsed.type,
          nodeKinds: kindsArr,
          identifiers: idsArr,
          treeDepth: computeTreeDepth(astTree),
          astTree,
          approxPattern: buildApproximateAstFromTokens(kindsArr, idsArr, trimmed),
        };
      } catch {
        // try next parse strategy
      }
    }
  }

  // Fallback conceptual AST for partial code fragments or natural language expressions
  const words = trimmed.match(/[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_]*/g) || [];
  const approxPattern = buildApproximateAstFromTokens(['ConceptualAst'], words, trimmed);
  const astTree: AstTreeNodeSummary = {
    id: 'concept-root',
    kind: 'ConceptualAst',
    label: 'Fragmento Aproximado',
    depth: 0,
    children: words.slice(0, 6).map((w, idx) => ({
      id: `concept-${idx}`,
      kind: 'ConceptSymbol',
      label: w,
      depth: 1,
      children: [],
    })),
  };

  return {
    language: 'conceptual',
    validSyntax: false,
    rootNodeType: 'ConceptualAst',
    nodeKinds: ['ConceptualAst', 'ConceptSymbol'],
    identifiers: Array.from(new Set(words)).slice(0, 12),
    treeDepth: 2,
    astTree,
    approxPattern,
    parseDiagnostic: 'Trecho parcial tratado como AST conceitual aproximado (acorn aguardando expressão JS/TS completa).',
  };
}

export function buildQueryVector8d(text: string): number[] {
  const lower = text.toLowerCase();
  const axes: RegExp[] = [
    /idempoten|retry|backoff|jitter|settlement|liquida/i,
    /webhook|hmac|assinatura|signature|replay/i,
    /quanta|jsonb|hide_thoughts|middleware|envelope/i,
    /ledger|contabil|atomic|unique|sql|tabela/i,
    /poincare|ppr|gravidade|topolog|hamilton|ricci|espectral/i,
    /ast|syntax|tree|walk|transcod|codec|hub/i,
    /erro|falha|culpado|mnc|commit|git/i,
    /bije|uuid|pointid|vector|cosine|similar/i,
  ];
  const vec = axes.map((rx) => (rx.test(lower) ? 0.85 : 0.15));
  const norm = Math.sqrt(vec.reduce((acc, x) => acc + x * x, 0)) || 1;
  return vec.map((x) => Number((x / norm).toFixed(4)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

export function scoreVectorMetric(
  queryVec: number[],
  address: RecombinableAddress,
  metric: VectorMetricMode,
): number {
  const cos = cosineSimilarity(queryVec, address.vector8d);
  if (metric === 'cosine') return cos;
  if (metric === 'hamiltonian') {
    const stressPenalty = Math.min(0.45, address.hamiltonianStress * 0.65);
    return Math.max(0, Number((cos * (1 - stressPenalty * 0.5)).toFixed(4)));
  }
  // Poincaré radial margin boosts hierarchical balance
  const hyperbolicMargin = 1 - Math.abs(address.poincareRadius - 0.55) * 0.45;
  return Math.max(0, Math.min(1, Number((cos * hyperbolicMargin).toFixed(4))));
}

function buildFallbackAddress(entity: NexusEntity): RecombinableAddress {
  const level = (['L0', 'L1', 'L2', 'L3', 'L4'].includes(entity.levelId)
    ? entity.levelId
    : 'L1') as RecombinableAddress['levelId'];
  const tier =
    level === 'L0' ? 'T1' : level === 'L1' ? 'T2' : level === 'L2' ? 'T3' : 'T4';
  return {
    entityId: entity.id,
    sqlUuid: `00000000-2026-4000-8000-${entity.id.slice(-6).padStart(12, '0')}`,
    vectorPointId: `vec_${entity.id}`,
    tier,
    levelId: level,
    compositionKinds: ['relational', 'vector'],
    astSnippet: `// ${entity.path}`,
    metaSqlSchema: `TABLE nexus_entities(sql_uuid UUID PK, path TEXT, type TEXT)`,
    vector8d: buildQueryVector8d(`${entity.name} ${entity.summary}`),
    poincareRadius: 0.5,
    hamiltonianStress: 0.2,
  };
}

export function getEntityAddress(entity: NexusEntity): RecombinableAddress {
  return RECOMBINABLE_ADDRESSES[entity.id] || buildFallbackAddress(entity);
}

export function passesAxisFilter(
  entity: NexusEntity,
  address: RecombinableAddress,
  axis: AxisFilterState,
): boolean {
  if (axis.entityType !== 'all' && entity.type !== axis.entityType) return false;
  if (axis.abstractionLevel !== 'all' && address.levelId !== axis.abstractionLevel) return false;
  if (axis.tier !== 'ALL' && address.tier !== axis.tier) return false;
  if (axis.compositionKind !== 'all' && !address.compositionKinds.includes(axis.compositionKind)) {
    return false;
  }
  return true;
}

export function suggestDslFromQuery(
  request: HybridQueryRequest,
  dslConfig: DslConfigState,
  extractedAst: AstExtractionResult | null,
): string | null {
  if (!dslConfig.enabled || !dslConfig.autoSuggest) return null;

  const qTerms = request.queryText
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .join(' ');
  const astTag = extractedAst?.approxPattern || 'FnShape |> CallOp';
  const metricLabel = request.vectorMetric;
  const activeRuleIds = new Set(dslConfig.rules.filter((r) => r.active).map((r) => r.id));

  if (dslConfig.dialect === 'sql-tensor') {
    const clauses: string[] = ['SELECT sql_uuid, vector_point_id, path FROM nexus_recombinable'];
    const whereParts: string[] = [];
    if (request.axisFilter.tier !== 'ALL') {
      whereParts.push(`tier = '${request.axisFilter.tier}'`);
    }
    if (request.axisFilter.abstractionLevel !== 'all') {
      whereParts.push(`level_id = '${request.axisFilter.abstractionLevel}'`);
    }
    if (request.modalities.vectorSimilarity) {
      whereParts.push(`SCORE_${metricLabel.toUpperCase()}('${qTerms || 'nexus'}') > 0.65`);
    }
    if (request.modalities.approxAst && activeRuleIds.has('rule-ast-approx')) {
      whereParts.push(`AST_MATCH('${astTag}')`);
    }
    if (request.modalities.metaSql && request.metaSqlInput.trim()) {
      whereParts.push(`META_SCHEMA('${request.metaSqlInput.trim().slice(0, 48)}')`);
    }
    return whereParts.length > 0
      ? `${clauses[0]} WHERE ${whereParts.join(' AND ')};`
      : `${clauses[0]};`;
  }

  // nexus-pipe dialect
  const pipeline: string[] = [];
  if (request.axisFilter.tier !== 'ALL' || request.axisFilter.abstractionLevel !== 'all') {
    pipeline.push(
      `@axis(tier=${request.axisFilter.tier}, level=${request.axisFilter.abstractionLevel}, comp=${request.axisFilter.compositionKind})`,
    );
  }
  if (request.modalities.naturalLanguage && qTerms) {
    pipeline.push(`@ln("${qTerms}")`);
  }
  if (request.modalities.vectorSimilarity && activeRuleIds.has('rule-vec-sql')) {
    pipeline.push(`@t3.${metricLabel}(top=5) |> @sql.rejoin(uuid=point_id)`);
  }
  if (
    (request.modalities.staticAst || request.modalities.approxAst) &&
    activeRuleIds.has('rule-ast-approx')
  ) {
    pipeline.push(`@ast.approx("${astTag}")`);
  }
  if (request.modalities.metaSql && activeRuleIds.has('rule-meta-sql')) {
    pipeline.push(
      `@meta.sql("${(request.metaSqlInput.trim() || 'TABLE quanta(k, v)').slice(0, 42)}")`,
    );
  }
  return pipeline.length > 0 ? pipeline.join(' |> ') : '@axis(all) |> @sql.rejoin(uuid=point_id)';
}

function tokenOverlapScore(tokens: string[], haystack: string): number {
  if (tokens.length === 0) return 0;
  const lower = haystack.toLowerCase();
  let hits = 0;
  for (const tok of tokens) {
    if (lower.includes(tok)) hits += 1;
  }
  return hits / tokens.length;
}

export function executeCombinedQuery(
  entities: NexusEntity[],
  request: HybridQueryRequest,
  dslConfig: DslConfigState,
): HybridQueryExecution {
  const combinedCodeInput = request.codeOrAstInput.trim() || request.metaSqlInput.trim();
  const extractedAst = combinedCodeInput ? extractStaticAst(combinedCodeInput) : null;
  const approxAstPattern = extractedAst?.approxPattern || '';

  const lnTokens = request.queryText
    .toLowerCase()
    .split(/[\s,.;:/()]+/)
    .filter((t) => t.length >= 2);
  const queryVec = buildQueryVector8d(
    `${request.queryText} ${request.codeOrAstInput} ${request.metaSqlInput}`,
  );
  const sqlTokens = request.metaSqlInput
    .toLowerCase()
    .split(/[\s,.;:()=*]+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        !/^(select|from|where|table|join|and|or|uuid|text|int|bool|not|null)$/i.test(t),
    );

  const results: HybridQueryResult[] = [];

  for (const entity of entities) {
    const address = getEntityAddress(entity);
    if (!passesAxisFilter(entity, address, request.axisFilter)) {
      continue;
    }

    const entityAst = extractStaticAst(address.astSnippet);
    const entityHaystack = `${entity.name} ${entity.path} ${entity.project} ${entity.type} ${entity.summary} ${Object.entries(entity.attributes).map(([k, v]) => `${k} ${v}`).join(' ')}`;

    const lnScore =
      request.modalities.naturalLanguage && lnTokens.length > 0
        ? tokenOverlapScore(lnTokens, entityHaystack)
        : 0;

    let staticAstScore = 0;
    if (request.modalities.staticAst && extractedAst && entityAst) {
      const kindOverlap = tokenOverlapScore(
        extractedAst.nodeKinds.map((k) => k.toLowerCase()),
        entityAst.nodeKinds.join(' '),
      );
      const idOverlap = tokenOverlapScore(
        extractedAst.identifiers.map((i) => i.toLowerCase()),
        `${address.astSnippet} ${entity.name} ${entity.path}`,
      );
      staticAstScore = Number((kindOverlap * 0.55 + idOverlap * 0.45).toFixed(4));
    }

    let approxAstScore = 0;
    if (request.modalities.approxAst && approxAstPattern && entityAst) {
      const patternTokens = approxAstPattern
        .toLowerCase()
        .split(/\s*\|>\s*/)
        .filter(Boolean);
      approxAstScore = tokenOverlapScore(
        patternTokens,
        `${entityAst.approxPattern} ${address.astSnippet} ${entity.summary}`,
      );
    }

    const vectorScore = request.modalities.vectorSimilarity
      ? scoreVectorMetric(queryVec, address, request.vectorMetric)
      : 0;

    let metaSqlScore = 0;
    if (request.modalities.metaSql && sqlTokens.length > 0) {
      metaSqlScore = tokenOverlapScore(
        sqlTokens,
        `${address.metaSqlSchema} ${entity.path} ${Object.keys(entity.attributes).join(' ')} ${entity.summary}`,
      );
    }

    const activeCount =
      (request.modalities.naturalLanguage && lnTokens.length > 0 ? 1 : 0) +
      (request.modalities.staticAst && extractedAst ? 1 : 0) +
      (request.modalities.approxAst && approxAstPattern ? 1 : 0) +
      (request.modalities.vectorSimilarity ? 1 : 0) +
      (request.modalities.metaSql && sqlTokens.length > 0 ? 1 : 0);

    const rawScore =
      activeCount > 0
        ? (lnScore * 1.1 +
            staticAstScore * 1.15 +
            approxAstScore * 1.0 +
            vectorScore * 0.9 +
            metaSqlScore * 1.1) /
          activeCount
        : 1 - address.hamiltonianStress;
    const totalScore = Number(Math.min(1, Math.max(0, rawScore)).toFixed(4));

    const matchedSignals: string[] = [];
    if (lnScore >= 0.35) matchedSignals.push(`LN ${(lnScore * 100).toFixed(0)}%`);
    if (staticAstScore >= 0.25) matchedSignals.push(`AST estático ${(staticAstScore * 100).toFixed(0)}%`);
    if (approxAstScore >= 0.3) matchedSignals.push(`AST aprox ${(approxAstScore * 100).toFixed(0)}%`);
    if (request.modalities.vectorSimilarity && vectorScore >= 0.55) {
      matchedSignals.push(`${request.vectorMetric} ${(vectorScore * 100).toFixed(0)}%`);
    }
    if (metaSqlScore >= 0.25) matchedSignals.push(`SQL meta ${(metaSqlScore * 100).toFixed(0)}%`);

    results.push({
      entity,
      address,
      totalScore,
      breakdown: {
        ln: Number(lnScore.toFixed(3)),
        staticAst: Number(staticAstScore.toFixed(3)),
        approxAst: Number(approxAstScore.toFixed(3)),
        vector: Number(vectorScore.toFixed(3)),
        metaSql: Number(metaSqlScore.toFixed(3)),
      },
      matchedSignals,
    });
  }

  results.sort((a, b) => b.totalScore - a.totalScore);

  const topThree = results.slice(0, 3);
  const addressedHops: AddressedRouteHop[] = [
    {
      stage: '1. Endereçamento Vetorial (T3)',
      store: 'vector_t3',
      addressedIds: topThree.map((r) => r.address.vectorPointId),
      detail: `Métrica ${request.vectorMetric} sobre R^8/Poincaré selecionou ${topThree.length} PointID(s).`,
    },
    {
      stage: '2. Bijeção ADR-027',
      store: 'bijection_lock',
      addressedIds: topThree.map((r) => `${r.address.vectorPointId} ≡ ${r.address.sqlUuid.slice(0, 8)}`),
      detail: 'Conversão determinística PointID(v) ↔ UUID(t) sem perda de identidade.',
    },
    {
      stage: '3. Recombinação SQL + Quanta (T2)',
      store: 'sql_t2',
      addressedIds: topThree.map((r) => r.address.sqlUuid.slice(0, 13)),
      detail: 'Projeção estrutural de schema e atributos NOT NULL via tabela relacional.',
    },
    {
      stage: '4. Casamento AST (L0–L1)',
      store: 'ast_l0',
      addressedIds: topThree.map((r) => r.entity.path),
      detail: extractedAst
        ? `Subárvore ${extractedAst.rootNodeType} (${extractedAst.approxPattern}) verificada nos artefatos.`
        : 'Subárvore padrão inspecionada nos artefatos endereçados.',
    },
  ];

  return {
    results,
    extractedAst,
    approxAstPattern,
    addressedHops,
    suggestedDsl: suggestDslFromQuery(request, dslConfig, extractedAst),
  };
}
