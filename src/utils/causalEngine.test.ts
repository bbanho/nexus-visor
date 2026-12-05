import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuantaWalkSubgraph,
  computeBoundaryConcentration,
  computeHamiltonianVsCosineCurve,
  computeIrHubRoute,
  computePprFlow,
  findCulpritTrace,
  mergePersistedNvisorState,
} from './causalEngine';
import { DEMO_CHUNKS, DEMO_TEMPORAL_TRACES } from '../data/nvisorDomainData';

test('Hamiltonian H_ust stays active above delta threshold while Cosine flattens near 0', () => {
  const curve = computeHamiltonianVsCosineCurve(0.08, 1.0);
  assert.equal(curve.length, 21);
  const nearZero = curve[1]; // delta = 0.05
  assert.ok(nearZero.cosineStress < 0.01);
  const aboveThreshold = curve[4]; // delta = 0.20
  assert.ok(aboveThreshold.hamiltonianStress > aboveThreshold.cosineStress);
});

test('Cartesian boundary concentration approaches 1 faster than Poincaré disk margin', () => {
  const samples = computeBoundaryConcentration([2, 16, 128, 768], 0.08);
  assert.equal(samples.length, 4);
  const d768 = samples[3];
  assert.ok(d768.cartesianBoundaryRatio > 0.999);
  assert.ok(d768.poincareEffectiveMargin < 0.3);
});

test('PPR gravity edges prevent L4 sink accumulation', () => {
  const withoutGravity = computePprFlow(false);
  const withGravity = computePprFlow(true);
  const l4Without = withoutGravity.nodes.find((n) => n.id === 'L4')!;
  const l4With = withGravity.nodes.find((n) => n.id === 'L4')!;
  assert.equal(withoutGravity.sinkWarning, true);
  assert.equal(withGravity.sinkWarning, false);
  assert.ok(l4Without.energyWithoutGravity > l4With.energyWithGravity);
});

test('IR Hub collapses M x N into M + N via interactions bridge', () => {
  const bridged = computeIrHubRoute('openai', 'gemini');
  assert.equal(bridged.routeMode, 'bridged_via_hub');
  assert.deepEqual(bridged.hops, ['openai', 'interactions', 'gemini']);
  assert.ok(bridged.mappings.length >= 6);

  const direct = computeIrHubRoute('gemini', 'interactions');
  assert.equal(direct.routeMode, 'direct_hub');
  assert.deepEqual(direct.hops, ['gemini', 'interactions']);
});

test('walk.rs bounded expansion respects maxDepth and allowedRelations', () => {
  const d1 = buildQuantaWalkSubgraph(1, ['part_of']);
  assert.ok(d1.every((n) => n.depth <= 1));
  const d3BridgeOnly = buildQuantaWalkSubgraph(3, ['semantic_bridge']);
  assert.ok(
    d3BridgeOnly.every((n) => n.relation === 'root' || n.relation === 'semantic_bridge'),
  );
  assert.ok(d3BridgeOnly.some((n) => n.depth === 3));
});

test('findCulpritTrace resolves culprit chunk, baseline version, and MNC proposal', () => {
  const trace = DEMO_TEMPORAL_TRACES[0];
  const analysis = findCulpritTrace(trace, { [trace.culpritChunkId]: 'mitigated' }, {});
  assert.equal(analysis.culpritChunkId, 'chk-03-adr033');
  assert.equal(analysis.baselineVersionId, 'a90c11d');
  assert.equal(analysis.activeCulpritStatus, 'mitigated');
  assert.equal(analysis.affectedCount, 2);
  assert.ok(analysis.proposal.patchAfter.includes('Optional[bool] = None'));
});

test('mergePersistedNvisorState restores saved chunk markings over defaults', () => {
  const merged = mergePersistedNvisorState(DEMO_CHUNKS, {
    chunkStatuses: { 'chk-03-adr033': 'mitigated', 'chk-07-poincare': 'processed' },
  });
  assert.equal(merged.chunkStatuses['chk-03-adr033'], 'mitigated');
  assert.equal(merged.chunkStatuses['chk-07-poincare'], 'processed');
  assert.equal(merged.chunkStatuses['chk-01-sha'], 'processed');
});
