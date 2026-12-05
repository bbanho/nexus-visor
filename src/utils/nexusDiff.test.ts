import test from 'node:test';
import assert from 'node:assert/strict';
import { compareEntityVersions } from './nexusDiff';
import type { NexusVersionSnapshot } from '../types/nexus';

const stateA: NexusVersionSnapshot = {
  versionId: 'v1',
  entityId: 'ent-retry',
  timestamp: '2026-11-28T14:20:00Z',
  sourceTool: 'nexus.history.compare',
  summary: 'Initial fixed retry',
  attributes: {
    max_tentativas: 3,
    jitter: false,
    legacy_flag: 'deprecated',
  },
  relations: [
    {
      targetId: 'ent-guard',
      targetName: 'Guard',
      relationType: 'controlado_por',
      direction: 'vertical_up',
    },
    {
      targetId: 'ent-old',
      targetName: 'Old Store',
      relationType: 'lia_de',
      direction: 'horizontal',
    },
  ],
  causalEvidence: null,
};

const stateB: NexusVersionSnapshot = {
  versionId: 'v2',
  entityId: 'ent-retry',
  timestamp: '2026-12-01T16:45:00Z',
  sourceTool: 'nexus.history.compare',
  summary: 'Exponential backoff with jitter',
  attributes: {
    max_tentativas: 5,
    jitter: true,
    base_ms: 500,
  },
  relations: [
    {
      targetId: 'ent-guard',
      targetName: 'Guard',
      relationType: 'controlado_por',
      direction: 'vertical_up',
    },
    {
      targetId: 'ent-redis',
      targetName: 'Redis Store',
      relationType: 'consulta_estado_em',
      direction: 'horizontal',
    },
  ],
  causalEvidence: null,
};

test('compareEntityVersions identifies added, removed, changed, and preserved fields', () => {
  const diff = compareEntityVersions(stateA, stateB);

  assert.equal(diff.summaryChanged, true);
  assert.equal(diff.hasCausalEvidence, false);
  assert.match(diff.epistemicNotice, /não comprovam causalidade/i);

  const byKey = new Map(diff.attributeDiffs.map((item) => [item.key, item]));
  assert.equal(byKey.get('max_tentativas')?.status, 'changed');
  assert.equal(byKey.get('max_tentativas')?.before, 3);
  assert.equal(byKey.get('max_tentativas')?.after, 5);
  assert.equal(byKey.get('base_ms')?.status, 'added');
  assert.equal(byKey.get('legacy_flag')?.status, 'removed');

  assert.equal(diff.relationsPreserved.length, 1);
  assert.equal(diff.relationsPreserved[0]?.targetId, 'ent-guard');
  assert.equal(diff.relationsAdded.length, 1);
  assert.equal(diff.relationsAdded[0]?.targetId, 'ent-redis');
  assert.equal(diff.relationsRemoved.length, 1);
  assert.equal(diff.relationsRemoved[0]?.targetId, 'ent-old');
});

test('compareEntityVersions surfaces causal evidence only when explicitly provided', () => {
  const withEvidence: NexusVersionSnapshot = {
    ...stateB,
    causalEvidence: 'Commit #4912 ligado ao incidente INC-88',
  };
  const diff = compareEntityVersions(stateA, withEvidence);
  assert.equal(diff.hasCausalEvidence, true);
  assert.equal(diff.causalEvidenceText, 'Commit #4912 ligado ao incidente INC-88');
});
