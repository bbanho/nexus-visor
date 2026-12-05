import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_CHUNKS, DEMO_TEMPORAL_TRACES } from '../data/nvisorDomainData';
import { mergePersistedNvisorState } from './causalEngine';

test('mergePersistedNvisorState handles empty or null persisted state gracefully', () => {
  const merged = mergePersistedNvisorState(DEMO_CHUNKS, null);
  assert.equal(Object.keys(merged.chunkStatuses).length, DEMO_CHUNKS.length);
  assert.equal(merged.chunkStatuses['chk-01-sha'], 'processed');
  assert.equal(merged.chunkStatuses['chk-03-adr033'], 'culprit');
});

test('mergePersistedNvisorState retains applied MNC intermediate commit proposals', () => {
  const sampleProposal = {
    ...DEMO_TEMPORAL_TRACES[0].defaultProposal,
    refinementSource: 'gemini' as const,
    appliedAt: '2026-12-05T01:00:00Z',
  };
  const merged = mergePersistedNvisorState(DEMO_CHUNKS, {
    appliedProposals: { 'trace-quanta-leak': sampleProposal },
  });
  assert.equal(merged.appliedProposals['trace-quanta-leak'].refinementSource, 'gemini');
  assert.equal(merged.appliedProposals['trace-quanta-leak'].appliedAt, '2026-12-05T01:00:00Z');
});
