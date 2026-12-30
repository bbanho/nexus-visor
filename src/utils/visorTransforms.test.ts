import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  ContextComposeResponse,
  ContextCompositionRun,
  EngineBoardData,
  EngineTimelineVersion,
} from '../types/nexus';
import {
  buildContextBlocksFromCompose,
  compareContextCompositions,
  computeLayerDiff,
  filterAndConsolidateBoardEvents,
} from './visorTransforms';

function makeTimelineVersion(
  version: number,
  overrides?: Partial<EngineTimelineVersion['layers']>,
): EngineTimelineVersion {
  return {
    version,
    blob_id: `blob-${version}`,
    is_current: version === 2,
    ast_parsed: true,
    layers: {
      l0: {
        count: 1,
        embedded: 1,
        total_bytes: 100,
        preview: `raw v${version}`,
        chunks: [
          {
            id: `c-${version}`,
            chunk_index: 0,
            has_embedding: true,
            content_bytes: 100,
            preview: `raw v${version}`,
          },
        ],
      },
      l1: { count: 1, embedded: 1, model_used: 'ast', content: `fn alpha()\nfn v${version}()` },
      l2: { count: 1, embedded: 1, model_used: 'qwen', content: `Resumo comum\nDetalhe v${version}` },
      l3: {
        count: 1,
        items: [{ id: version, insight_type: 'arch', insight: `Reflexão v${version}` }],
      },
      t4_file: {
        count: 1,
        metadata: [],
        edges_out: [
          { target_fs_path: 'src/shared.rs', criteria: 'depends_on:imports', ast_validated: true },
          ...(version === 2
            ? [{ target_fs_path: 'src/new.rs', criteria: 'semantic_bridge', ast_validated: false }]
            : []),
        ],
        edges_in: [],
      },
      ...overrides,
    },
  };
}

test('computeLayerDiff detects added/removed lines in L1 and T4-FILE edges', () => {
  const v1 = makeTimelineVersion(1);
  const v2 = makeTimelineVersion(2);

  const l1Diff = computeLayerDiff('l1', v1, v2);
  assert.equal(l1Diff.unchangedCount, 1);
  assert.equal(l1Diff.removedCount, 1);
  assert.equal(l1Diff.addedCount, 1);

  const t4Diff = computeLayerDiff('t4_file', v1, v2);
  assert.equal(t4Diff.unchangedCount, 1);
  assert.equal(t4Diff.addedCount, 1);
  assert.equal(t4Diff.removedCount, 0);
  assert.ok(t4Diff.lines.some((l) => l.kind === 'added' && l.text.includes('src/new.rs')));
});

test('filterAndConsolidateBoardEvents supports stage filtering and per-path consolidation', () => {
  const board: EngineBoardData = {
    ok: true,
    columns: [
      {
        id: 'l2_semantic',
        label: 'L2 Semântico',
        total: 1,
        cards: [
          {
            fs_path: 'src/a.rs',
            project: 'nexus',
            stage: 'l2_semantic',
            attempts: 0,
            l0_count: 3,
            l1_count: 1,
            l2_count: 1,
            l4_count: 0,
            reflections_count: 0,
            updated_at: '2026-12-30T10:00:00Z',
          },
        ],
      },
      {
        id: 'failed',
        label: 'Falhas',
        total: 2,
        cards: [
          {
            fs_path: 'src/b.rs',
            stage: 'failed',
            attempts: 3,
            last_error: 'timeout 5000 ms',
            l0_count: 0,
            l1_count: 0,
            l2_count: 0,
            l4_count: 0,
            reflections_count: 0,
            updated_at: '2026-12-30T10:05:00Z',
          },
        ],
      },
    ],
    failure_groups: [],
    grouped_events: [
      {
        key: 'failed::ingest_queue::timeout',
        stage: 'failed',
        project: 'ingest_queue',
        signature: 'timeout <n> ms',
        count: 12,
        latest_at: '2026-12-30T10:05:00Z',
        sample_paths: ['src/b.rs'],
      },
      {
        key: 'l2_semantic::nexus::done',
        stage: 'l2_semantic',
        project: 'nexus',
        signature: 'L2 Semântico',
        count: 4,
        latest_at: '2026-12-30T10:00:00Z',
        sample_paths: ['src/a.rs'],
      },
    ],
  };

  const onlyFailed = filterAndConsolidateBoardEvents(board, { stageFilter: 'failed' });
  assert.equal(onlyFailed.length, 1);
  assert.equal(onlyFailed[0].count, 12);

  const byPath = filterAndConsolidateBoardEvents(board, { consolidateByPath: true });
  assert.equal(byPath.length, 2);
  assert.equal(byPath[0].sample_paths[0], 'src/b.rs');
});

test('buildContextBlocksFromCompose tags T3 direct vs T4 hop N and avoids duplicates', () => {
  const response: ContextComposeResponse = {
    ok: true,
    query: 'embedding cache',
    packs: [
      {
        fs_path: 'src/embedding.rs',
        blob_id: 'b1',
        version: 1,
        center_abs_id: 'a1',
        center_chunk_index: 0,
        center_score: 0.91,
        start_chunk_index: 0,
        end_chunk_index: 1,
        chunks: [
          {
            abs_id: 'a1',
            blob_id: 'b1',
            fs_path: 'src/embedding.rs',
            chunk_index: 0,
            version: 1,
            content: 'cache lookup',
            score: 0.91,
          },
        ],
      },
    ],
    subgraph: {
      seeds: ['a1'],
      depth: 2,
      min_energy: 0,
      allowed_relations: ['depends_on:imports'],
      node_count: 3,
      edge_count: 2,
      nodes: [
        { id: 'a1', fs_path: 'src/embedding.rs', chunk_index: 0, level: 0, depth: 0, score: 0.91 },
        { id: 'a2', fs_path: 'src/query.rs', chunk_index: 2, level: 0, depth: 1, score: 0.65 },
        { id: 'a3', fs_path: 'src/main.rs', chunk_index: 0, level: 0, depth: 2, score: 0.42 },
      ],
      edges: [
        { source: 'a1', target: 'a2', criteria: 'depends_on:imports', energy: 0.8, depth: 1 },
        { source: 'a2', target: 'a3', criteria: 'semantic_bridge', energy: 0.5, depth: 2 },
      ],
    },
  };

  const blocks = buildContextBlocksFromCompose(response);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].origin, 't3_direct');
  assert.equal(blocks[0].fsPath, 'src/embedding.rs');
  assert.equal(blocks[1].origin, 't4_hop_1');
  assert.deepEqual(blocks[1].edgeCriteria, ['depends_on:imports']);
  assert.equal(blocks[2].origin, 't4_hop_2');
});

test('compareContextCompositions computes shared, onlyInA, onlyInB and origin changes', () => {
  const runA: ContextCompositionRun = {
    id: 'c1',
    label: 'C1',
    createdAt: '2026-12-30T10:00:00Z',
    request: { query: 'cache' },
    response: { ok: true },
    blocks: [
      {
        id: '1',
        fsPath: 'src/a.rs',
        origin: 't3_direct',
        originLabel: 'T3 direto',
        hopDepth: 0,
        score: 0.9,
        l0Excerpt: '',
        chunkCount: 1,
      },
      {
        id: '2',
        fsPath: 'src/b.rs',
        origin: 't4_hop_1',
        originLabel: 'T4 hop 1',
        hopDepth: 1,
        score: 0.5,
        l0Excerpt: '',
        chunkCount: 0,
      },
    ],
  };
  const runB: ContextCompositionRun = {
    id: 'c2',
    label: 'C2',
    createdAt: '2026-12-30T10:01:00Z',
    request: { query: 'cache v2' },
    response: { ok: true },
    blocks: [
      {
        id: '3',
        fsPath: 'src/b.rs',
        origin: 't3_direct',
        originLabel: 'T3 direto',
        hopDepth: 0,
        score: 0.85,
        l0Excerpt: '',
        chunkCount: 1,
      },
      {
        id: '4',
        fsPath: 'src/c.rs',
        origin: 't4_hop_1',
        originLabel: 'T4 hop 1',
        hopDepth: 1,
        score: 0.6,
        l0Excerpt: '',
        chunkCount: 0,
      },
    ],
  };

  const cmp = compareContextCompositions(runA, runB);
  assert.equal(cmp.shared.length, 1);
  assert.equal(cmp.shared[0].fsPath, 'src/b.rs');
  assert.equal(cmp.shared[0].originChanged, true);
  assert.equal(cmp.onlyInA.length, 1);
  assert.equal(cmp.onlyInA[0].fsPath, 'src/a.rs');
  assert.equal(cmp.onlyInB.length, 1);
  assert.equal(cmp.onlyInB[0].fsPath, 'src/c.rs');
});

test('buildContextBlocksFromCompose merges duplicate fs_path packs and normalizes part_of T4 hops', () => {
  const response: ContextComposeResponse = {
    ok: true,
    query: 'walk graph',
    packs: [
      {
        fs_path: 'src/walk.rs',
        blob_id: 'b1',
        version: 1,
        center_abs_id: 'a1',
        center_chunk_index: 0,
        center_score: 0.88,
        start_chunk_index: 0,
        end_chunk_index: 0,
        chunks: [
          { abs_id: 'a1', blob_id: 'b1', fs_path: 'src/walk.rs', chunk_index: 0, version: 1, content: 'chunk 0', score: 0.88 },
        ],
      },
      {
        fs_path: 'src/walk.rs',
        blob_id: 'b1',
        version: 1,
        center_abs_id: 'a2',
        center_chunk_index: 4,
        center_score: 0.92,
        start_chunk_index: 4,
        end_chunk_index: 5,
        chunks: [
          { abs_id: 'a2', blob_id: 'b1', fs_path: 'src/walk.rs', chunk_index: 4, version: 1, content: 'chunk 4', score: 0.92 },
        ],
      },
    ],
    subgraph: {
      seeds: ['a1'],
      depth: 2,
      min_energy: 0,
      allowed_relations: ['part_of', 'depends_on:imports'],
      node_count: 3,
      edge_count: 2,
      nodes: [
        { id: 'a1', fs_path: 'src/walk.rs', chunk_index: 0, level: 0, depth: 0, score: 0.88 },
        { id: 'f1', fs_path: 'src/walk.rs', chunk_index: 0, level: 4, depth: 1, score: 0 },
        { id: 'f2', fs_path: 'src/query.rs', chunk_index: 0, level: 4, depth: 2, score: 0 },
      ],
      edges: [
        { source: 'a1', target: 'f1', criteria: 'part_of', energy: 1.0, depth: 0 },
        { source: 'f1', target: 'f2', criteria: 'depends_on:imports', energy: 0.9, depth: 1 },
      ],
    },
  };

  const blocks = buildContextBlocksFromCompose(response);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].fsPath, 'src/walk.rs');
  assert.equal(blocks[0].score, 0.92);
  assert.equal(blocks[0].chunkCount, 2);
  assert.equal(blocks[1].fsPath, 'src/query.rs');
  assert.equal(blocks[1].origin, 't4_hop_1');
  assert.equal(blocks[1].chunkRange, 'T4-FILE');
  assert.deepEqual(blocks[1].edgeCriteria, ['depends_on:imports']);
});
