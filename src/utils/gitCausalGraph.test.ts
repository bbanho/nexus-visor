import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_CHUNKS, DEMO_GIT_COMMITS, DEMO_TEMPORAL_TRACES } from '../data/nvisorDomainData';
import {
  buildGitTimelineWithMnc,
  buildTemporalTraceFromCapturedError,
  classifyCapturedError,
} from './gitCausalGraph';

test('buildGitTimelineWithMnc materializes applied MNC proposal as an intermediate commit branch', () => {
  const baseProposal = DEMO_TEMPORAL_TRACES[0].defaultProposal;
  const result = buildGitTimelineWithMnc(DEMO_GIT_COMMITS, {
    [baseProposal.traceId]: {
      ...baseProposal,
      appliedAt: '2026-12-05T00:00:00Z',
    },
  });

  assert.equal(result.commits.length, DEMO_GIT_COMMITS.length + 1);
  const mncNode = result.commits.find((c) => c.isMncIntervention);
  assert.ok(mncNode);
  assert.ok(mncNode.branch.startsWith('mnc/'));
  assert.ok(result.edges.some((e) => e.isMncEdge));
});

test('classifyCapturedError maps network/MCP errors to T3 and DuckDB/WASM errors to T1', () => {
  const mcpErr = classifyCapturedError({
    source: 'mcp',
    message: 'Gateway-MCP retornou HTTP 502 ao chamar streamCodec',
    endpoint: '/api/mcp/rpc',
    chunks: DEMO_CHUNKS,
    commits: DEMO_GIT_COMMITS,
  });
  assert.equal(mcpErr.estimatedLayer, 'T3');
  assert.equal(mcpErr.probableChunkId, 'chk-05-irhub');

  const wasmErr = classifyCapturedError({
    source: 'runtime',
    message: 'Falha ao inicializar worker duckdb-wasm em disco',
    chunks: DEMO_CHUNKS,
    commits: DEMO_GIT_COMMITS,
  });
  assert.equal(wasmErr.estimatedLayer, 'T1');
  assert.equal(wasmErr.probableChunkId, 'chk-01-sha');
});

test('buildTemporalTraceFromCapturedError creates navigable 3-step trace with MNC patch', () => {
  const err = classifyCapturedError({
    source: 'runtime',
    message: 'TypeError: hide_thoughts undefined in middleware',
    chunks: DEMO_CHUNKS,
    commits: DEMO_GIT_COMMITS,
  });
  const trace = buildTemporalTraceFromCapturedError(err, DEMO_GIT_COMMITS);
  assert.equal(trace.versions.length, 3);
  assert.equal(trace.culpritChunkId, err.probableChunkId);
  assert.ok(trace.defaultProposal.patchAfter.includes('validateBoundary'));
});
