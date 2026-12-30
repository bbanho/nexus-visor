import type {
  ContextBlockItem,
  ContextBlockOrigin,
  ContextComposeResponse,
  ContextCompositionRun,
  EngineBoardData,
  EngineGroupedEvent,
  EngineTimelineVersion,
  TimelineLayerKey,
} from '../types/nexus';

export interface LayerDiffLine {
  kind: 'added' | 'removed' | 'unchanged';
  text: string;
}

export interface LayerDiffResult {
  layer: TimelineLayerKey;
  vA: number;
  vB: number;
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
  lines: LayerDiffLine[];
  summary: string;
}

export function extractLayerTextForDiff(
  version: EngineTimelineVersion,
  layer: TimelineLayerKey,
): string[] {
  if (layer === 'l0') {
    if (version.layers.l0.chunks.length > 0) {
      return version.layers.l0.chunks.map(
        (c, idx) =>
          `[chunk #${c.chunk_index ?? idx} · ${c.content_bytes}B · emb:${c.has_embedding ? 'sim' : 'não'}] ${c.preview.replace(/\s+/g, ' ').trim()}`,
      );
    }
    return version.layers.l0.preview ? version.layers.l0.preview.split('\n') : [];
  }
  if (layer === 'l1') {
    return version.layers.l1.content
      ? version.layers.l1.content.split('\n').map((l) => l.trimEnd())
      : [];
  }
  if (layer === 'l2') {
    return version.layers.l2.content
      ? version.layers.l2.content.split('\n').map((l) => l.trimEnd())
      : [];
  }
  if (layer === 'l3') {
    return version.layers.l3.items.map(
      (item) =>
        `[${item.insight_type || 'reflection'}] ${item.insight.replace(/\s+/g, ' ').trim()}`,
    );
  }
  // t4_file
  const outLines = version.layers.t4_file.edges_out.map(
    (e) =>
      `OUT ${e.criteria} → ${e.target_fs_path || '(sem destino)'}${
        e.ast_validated === true ? ' [AST✓]' : e.ast_validated === false ? ' [AST✗]' : ''
      }${e.rationale ? ` — ${e.rationale}` : ''}`,
  );
  const inLines = version.layers.t4_file.edges_in.map(
    (e) =>
      `IN  ${e.source_fs_path || '(sem origem)'} → ${e.criteria}${
        e.rationale ? ` — ${e.rationale}` : ''
      }`,
  );
  return [...outLines, ...inLines];
}

/**
 * Simple deterministic line diff (LCS-based for bounded inputs, set-diff fallback for huge inputs).
 */
export function computeLayerDiff(
  layer: TimelineLayerKey,
  versionA: EngineTimelineVersion,
  versionB: EngineTimelineVersion,
): LayerDiffResult {
  const linesA = extractLayerTextForDiff(versionA, layer);
  const linesB = extractLayerTextForDiff(versionB, layer);

  const lines: LayerDiffLine[] = [];
  if (linesA.length * linesB.length <= 40000) {
    // Classic LCS DP
    const m = linesA.length;
    const n = linesB.length;
    const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (linesA[i] === linesB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (linesA[i] === linesB[j]) {
        lines.push({ kind: 'unchanged', text: linesA[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        lines.push({ kind: 'removed', text: linesA[i] });
        i++;
      } else {
        lines.push({ kind: 'added', text: linesB[j] });
        j++;
      }
    }
    while (i < m) {
      lines.push({ kind: 'removed', text: linesA[i++] });
    }
    while (j < n) {
      lines.push({ kind: 'added', text: linesB[j++] });
    }
  } else {
    const setA = new Set(linesA);
    const setB = new Set(linesB);
    for (const l of linesA) {
      lines.push({ kind: setB.has(l) ? 'unchanged' : 'removed', text: l });
    }
    for (const l of linesB) {
      if (!setA.has(l)) {
        lines.push({ kind: 'added', text: l });
      }
    }
  }

  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;
  for (const l of lines) {
    if (l.kind === 'added') addedCount++;
    else if (l.kind === 'removed') removedCount++;
    else unchangedCount++;
  }

  const summary =
    addedCount === 0 && removedCount === 0
      ? `Sem alterações entre v${versionA.version} e v${versionB.version} nesta camada.`
      : `+${addedCount} adicionado(s), -${removedCount} removido(s), =${unchangedCount} preservado(s).`;

  return {
    layer,
    vA: versionA.version,
    vB: versionB.version,
    addedCount,
    removedCount,
    unchangedCount,
    lines,
    summary,
  };
}

/**
 * Filters and consolidates grouped events from the pipeline board (anti-flood).
 */
export function filterAndConsolidateBoardEvents(
  board: EngineBoardData | null,
  options: { stageFilter?: string; pathSearch?: string; consolidateByPath?: boolean },
): EngineGroupedEvent[] {
  if (!board) return [];
  const stageFilter = (options.stageFilter || 'all').trim();
  const q = (options.pathSearch || '').trim().toLowerCase();

  let list = board.grouped_events || [];
  if (stageFilter !== 'all') {
    list = list.filter((e) => e.stage === stageFilter);
  }
  if (q) {
    list = list.filter(
      (e) =>
        e.signature.toLowerCase().includes(q) ||
        e.project.toLowerCase().includes(q) ||
        e.sample_paths.some((p) => p.toLowerCase().includes(q)),
    );
  }

  if (!options.consolidateByPath) {
    return list;
  }

  // Consolidate cards across columns by fs_path (1 latest state per file)
  const byPath = new Map<string, EngineGroupedEvent>();
  for (const col of board.columns || []) {
    if (stageFilter !== 'all' && col.id !== stageFilter) continue;
    for (const card of col.cards || []) {
      if (
        q &&
        !card.fs_path.toLowerCase().includes(q) &&
        !(card.project || '').toLowerCase().includes(q) &&
        !(card.last_error || '').toLowerCase().includes(q)
      ) {
        continue;
      }
      const existing = byPath.get(card.fs_path);
      if (!existing || (card.updated_at || '') > (existing.latest_at || '')) {
        byPath.set(card.fs_path, {
          key: `path::${card.fs_path}`,
          stage: col.id,
          project: card.project || 'ingest_queue',
          signature: card.last_error
            ? card.last_error.slice(0, 120)
            : `${col.label} · L0:${card.l0_count} L1:${card.l1_count} L2:${card.l2_count} T4:${card.l4_count}`,
          count: 1,
          latest_at: card.updated_at || null,
          sample_paths: [card.fs_path],
        });
      }
    }
  }
  return Array.from(byPath.values()).sort((a, b) =>
    (b.latest_at || '').localeCompare(a.latest_at || ''),
  );
}

function originForHop(hopDepth: number): { origin: ContextBlockOrigin; label: string } {
  if (hopDepth <= 0) return { origin: 't3_direct', label: 'T3 direto' };
  if (hopDepth === 1) return { origin: 't4_hop_1', label: 'T4 hop 1' };
  if (hopDepth === 2) return { origin: 't4_hop_2', label: 'T4 hop 2' };
  return { origin: 't4_hop_n', label: `T4 hop ${hopDepth}` };
}

/**
 * Builds unified, provenance-tagged context blocks from POST /query response
 * (T3 direct seeds/packs + optional T4 subgraph expansion nodes).
 */
export function buildContextBlocksFromCompose(
  response: ContextComposeResponse,
): ContextBlockItem[] {
  const blocks: ContextBlockItem[] = [];
  const seenPaths = new Set<string>();

  const packs = response.packs || [];
  const results = response.results || [];
  const subgraph = response.subgraph || null;

  // Map nodeId -> incoming edge criteria/energy from subgraph (skipping pure containment `part_of`)
  const edgeMetaByNode = new Map<string, { criteria: Set<string>; maxEnergy: number }>();
  if (subgraph) {
    for (const edge of subgraph.edges || []) {
      const entry = edgeMetaByNode.get(edge.target) || {
        criteria: new Set<string>(),
        maxEnergy: 0,
      };
      if (edge.criteria !== 'part_of') {
        entry.criteria.add(edge.criteria);
      }
      if (edge.energy > entry.maxEnergy) entry.maxEnergy = edge.energy;
      edgeMetaByNode.set(edge.target, entry);
    }
  }

  // 1. Hydrated packs (primary T3 direct hits, merged per fs_path to avoid duplicate-key collisions)
  const packIndexByPath = new Map<string, number>();
  for (const pack of packs) {
    if (!pack.fs_path) continue;
    const firstChunk = pack.chunks?.[0];
    const score = Number.isFinite(pack.center_score) ? pack.center_score : firstChunk?.score ?? 0;
    const excerpt = (pack.chunks || [])
      .map((c) => c.content)
      .filter(Boolean)
      .join('\n---\n')
      .slice(0, 1200);
    const rangeLabel =
      pack.start_chunk_index === pack.end_chunk_index
        ? `#${pack.start_chunk_index}`
        : `#${pack.start_chunk_index}–#${pack.end_chunk_index}`;
    const existingIdx = packIndexByPath.get(pack.fs_path);
    if (existingIdx !== undefined) {
      const existing = blocks[existingIdx];
      existing.score = Math.max(existing.score, score);
      existing.chunkCount += pack.chunks?.length || 1;
      if (existing.chunkRange && !existing.chunkRange.includes(rangeLabel)) {
        existing.chunkRange = `${existing.chunkRange}, ${rangeLabel}`;
      }
      if (excerpt && existing.l0Excerpt.length < 1200) {
        existing.l0Excerpt = `${existing.l0Excerpt}\n---\n${excerpt}`.slice(0, 1200);
      }
      continue;
    }
    seenPaths.add(pack.fs_path);
    packIndexByPath.set(pack.fs_path, blocks.length);
    blocks.push({
      id: `pack:${pack.center_abs_id || pack.blob_id || pack.fs_path}`,
      fsPath: pack.fs_path,
      blobId: pack.blob_id,
      absId: pack.center_abs_id,
      version: pack.version,
      origin: 't3_direct',
      originLabel: 'T3 direto',
      hopDepth: 0,
      score,
      chunkRange: rangeLabel,
      l0Excerpt: excerpt,
      chunkCount: pack.chunks?.length || 1,
    });
  }

  // 2. Any direct results not already represented by packs
  for (const item of results) {
    if (!item.fs_path || seenPaths.has(item.fs_path)) continue;
    seenPaths.add(item.fs_path);
    blocks.push({
      id: `seed:${item.abs_id || item.fs_path}`,
      fsPath: item.fs_path,
      blobId: item.blob_id,
      absId: item.abs_id,
      version: item.version,
      origin: 't3_direct',
      originLabel: 'T3 direto',
      hopDepth: 0,
      score: item.score,
      chunkRange: `#${item.chunk_index}`,
      l0Excerpt: (item.content || '').slice(0, 1200),
      chunkCount: 1,
    });
  }

  // 3. Optional T4 subgraph expansion nodes (depth >= 1, not already in T3 direct)
  if (subgraph && Array.isArray(subgraph.nodes)) {
    const usesPartOfBridge = (subgraph.allowed_relations || []).includes('part_of');
    const t4ByPath = new Map<string, ContextBlockItem>();
    for (const node of subgraph.nodes) {
      if (!node.fs_path || node.depth <= 0 || seenPaths.has(node.fs_path)) continue;
      const meta = edgeMetaByNode.get(node.id);
      // When traversing L0 --part_of--> own T4-FILE (depth 1, skipped via seenPaths) --imports--> neighbor (depth 2),
      // normalize file-to-file hop count so neighbor is T4 hop 1 instead of T4 hop 2.
      const effectiveHop = usesPartOfBridge && node.depth >= 2 ? node.depth - 1 : node.depth;
      const { origin, label } = originForHop(effectiveHop);
      const existing = t4ByPath.get(node.fs_path);
      if (!existing || effectiveHop < existing.hopDepth) {
        t4ByPath.set(node.fs_path, {
          id: `t4:${node.id}`,
          fsPath: node.fs_path,
          absId: node.id,
          origin,
          originLabel: label,
          hopDepth: effectiveHop,
          score: node.score || meta?.maxEnergy || 0,
          chunkRange: node.level === 4 ? 'T4-FILE' : `#${node.chunk_index}`,
          edgeCriteria: meta && meta.criteria.size > 0 ? Array.from(meta.criteria) : undefined,
          edgeEnergy: meta?.maxEnergy,
          l0Excerpt: '',
          chunkCount: 0,
        });
      }
    }
    const sortedT4 = Array.from(t4ByPath.values()).sort(
      (a, b) => a.hopDepth - b.hopDepth || b.score - a.score,
    );
    blocks.push(...sortedT4);
  }

  return blocks;
}

export interface CompositionComparison {
  shared: Array<{
    fsPath: string;
    originA: string;
    originB: string;
    scoreA: number;
    scoreB: number;
    originChanged: boolean;
  }>;
  onlyInA: ContextBlockItem[];
  onlyInB: ContextBlockItem[];
}

export function compareContextCompositions(
  runA: ContextCompositionRun,
  runB: ContextCompositionRun,
): CompositionComparison {
  const mapA = new Map(runA.blocks.map((b) => [b.fsPath, b]));
  const mapB = new Map(runB.blocks.map((b) => [b.fsPath, b]));

  const shared: CompositionComparison['shared'] = [];
  const onlyInA: ContextBlockItem[] = [];
  const onlyInB: ContextBlockItem[] = [];

  for (const [fsPath, blockA] of mapA) {
    const blockB = mapB.get(fsPath);
    if (blockB) {
      shared.push({
        fsPath,
        originA: blockA.originLabel,
        originB: blockB.originLabel,
        scoreA: blockA.score,
        scoreB: blockB.score,
        originChanged: blockA.origin !== blockB.origin,
      });
    } else {
      onlyInA.push(blockA);
    }
  }
  for (const [fsPath, blockB] of mapB) {
    if (!mapA.has(fsPath)) {
      onlyInB.push(blockB);
    }
  }

  return { shared, onlyInA, onlyInB };
}
