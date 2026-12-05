import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_ENTITIES } from '../data/demoNexusData';
import { DEFAULT_DSL_CONFIG } from '../data/nvisorDomainData';
import {
  executeCombinedQuery,
  extractStaticAst,
  suggestDslFromQuery,
} from './hybridQueryEngine';
import type { HybridQueryRequest } from '../types/nexus';

test('extractStaticAst parses JS/TS code with acorn and produces approximate AST pattern', () => {
  const ast = extractStaticAst(
    'export async function acquireGuard(key, ttl) { if (!key) return null; return store.setNxPx(key, ttl); }',
  );
  assert.ok(ast);
  assert.equal(ast.language, 'js_ts');
  assert.equal(ast.validSyntax, true);
  assert.ok(ast.nodeKinds.includes('FunctionDeclaration'));
  assert.ok(ast.identifiers.includes('acquireGuard'));
  assert.ok(ast.approxPattern.includes('FnShape'));
  assert.ok(ast.approxPattern.includes('GuardBranch'));
});

test('extractStaticAst parses SQL meta-representative query with bijection join', () => {
  const ast = extractStaticAst(
    'SELECT sql_uuid, idempotency_key FROM quanta JOIN vectors USING (UUID, PointID) WHERE ttl_horas >= 24;',
  );
  assert.ok(ast);
  assert.equal(ast.language, 'sql_quanta');
  assert.equal(ast.validSyntax, true);
  assert.ok(ast.nodeKinds.includes('BijectionJoin'));
  assert.ok(ast.approxPattern.includes('MetaSqlShape'));
});

test('executeCombinedQuery routes addressed traffic across Vector T3, Bijection Lock, SQL T2, and AST L0', () => {
  const request: HybridQueryRequest = {
    queryText: 'idempotency guard cache redis',
    codeOrAstInput: 'async function acquireGuard(key, ttl) { return store.setNxPx(key, ttl); }',
    metaSqlInput: 'TABLE quanta(ttl_horas, bloqueio_distribuido)',
    modalities: {
      naturalLanguage: true,
      staticAst: true,
      approxAst: true,
      vectorSimilarity: true,
      metaSql: true,
    },
    vectorMetric: 'cosine',
    axisFilter: {
      entityType: 'all',
      abstractionLevel: 'all',
      tier: 'ALL',
      compositionKind: 'all',
    },
  };

  const execution = executeCombinedQuery(DEMO_ENTITIES, request, DEFAULT_DSL_CONFIG);
  assert.ok(execution.results.length > 0);
  assert.equal(execution.results[0].entity.id, 'ent-comp-guard');
  assert.equal(execution.addressedHops.length, 4);
  assert.ok(execution.addressedHops[1].addressedIds[0].includes('≡'));
  assert.ok(execution.suggestedDsl?.includes('@t3.cosine'));
});

test('executeCombinedQuery respects multi-axis filters (tier + compositionKind)', () => {
  const request: HybridQueryRequest = {
    queryText: 'hmac',
    codeOrAstInput: '',
    metaSqlInput: '',
    modalities: {
      naturalLanguage: true,
      staticAst: false,
      approxAst: false,
      vectorSimilarity: true,
      metaSql: false,
    },
    vectorMetric: 'poincare',
    axisFilter: {
      entityType: 'all',
      abstractionLevel: 'L0',
      tier: 'T1',
      compositionKind: 'ast',
    },
  };

  const execution = executeCombinedQuery(DEMO_ENTITIES, request, DEFAULT_DSL_CONFIG);
  assert.ok(execution.results.every((r) => r.address.tier === 'T1' && r.address.levelId === 'L0'));
});

test('suggestDslFromQuery returns null when DSL config is disabled and sql-tensor when selected', () => {
  const req: HybridQueryRequest = {
    queryText: 'poincare',
    codeOrAstInput: '',
    metaSqlInput: 'TABLE adr_policies',
    modalities: {
      naturalLanguage: true,
      staticAst: false,
      approxAst: false,
      vectorSimilarity: true,
      metaSql: true,
    },
    vectorMetric: 'hamiltonian',
    axisFilter: {
      entityType: 'all',
      abstractionLevel: 'L3',
      tier: 'T4',
      compositionKind: 'all',
    },
  };

  const off = suggestDslFromQuery(req, { ...DEFAULT_DSL_CONFIG, enabled: false }, null);
  assert.equal(off, null);

  const sqlTensor = suggestDslFromQuery(
    req,
    { ...DEFAULT_DSL_CONFIG, dialect: 'sql-tensor' },
    null,
  );
  assert.ok(sqlTensor?.startsWith('SELECT sql_uuid, vector_point_id'));
  assert.ok(sqlTensor?.includes("tier = 'T4'"));
});
