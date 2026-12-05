import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_ENTITIES, DEMO_TOOLS } from '../data/demoNexusData';
import {
  filterEntities,
  getAvailableFilters,
  getHorizontalNeighbors,
  getVerticalNeighbors,
  rankEntitiesByRelevance,
  validateToolArguments,
} from './nexusFilter';

test('filterEntities matches natural language queries and project/level filters', () => {
  const all = filterEntities(DEMO_ENTITIES, {
    query: '',
    project: 'all',
    type: 'all',
    levelId: 'all',
  });
  assert.equal(all.length, DEMO_ENTITIES.length);

  const filtered = filterEntities(DEMO_ENTITIES, {
    query: 'backoff jitter',
    project: 'pagamentos-core',
    type: 'arquivo',
    levelId: 'L0',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.id, 'ent-file-retry');
});

test('getAvailableFilters sorts levels by order and extracts unique projects and types', () => {
  const filters = getAvailableFilters(DEMO_ENTITIES);
  assert.deepEqual(filters.projects, ['integracoes-gateway', 'pagamentos-core']);
  assert.equal(filters.levels[0]?.id, 'L0');
  assert.equal(filters.levels[filters.levels.length - 1]?.id, 'L3');
});

test('vertical and horizontal neighbor traversal separates axes cleanly', () => {
  const guard = DEMO_ENTITIES.find((e) => e.id === 'ent-comp-guard');
  assert.ok(guard);

  const vertical = getVerticalNeighbors(guard, DEMO_ENTITIES);
  assert.equal(vertical.parents.length, 1);
  assert.equal(vertical.parents[0]?.id, 'ent-flow-settlement');
  assert.equal(vertical.children.length, 2);

  const horizontal = getHorizontalNeighbors(guard, DEMO_ENTITIES);
  assert.equal(horizontal.length, 1);
  assert.equal(horizontal[0]?.entity.id, 'ent-comp-ledger');
});

test('validateToolArguments catches missing required fields and invalid enums', () => {
  const traverseTool = DEMO_TOOLS.find((t) => t.name === 'nexus.abstractions.traverse');
  assert.ok(traverseTool);

  const invalid = validateToolArguments(traverseTool, { entityId: '', axis: 'diagonal' });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.length, 2);

  const valid = validateToolArguments(traverseTool, { entityId: 'ent-comp-guard', axis: 'both' });
  assert.equal(valid.valid, true);
  assert.equal(valid.errors.length, 0);
});

test('rankEntitiesByRelevance ranks entities matching multi-word natural language sentences', () => {
  const ranked = rankEntitiesByRelevance(
    DEMO_ENTITIES,
    'Revisar backoff e jitter em retryPolicy.ts',
  );
  assert.ok(ranked.length > 0);
  assert.equal(ranked[0]?.id, 'ent-file-retry');
});
