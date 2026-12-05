import type {
  ChunkStatus,
  IntermediateCommitProposal,
  IrMappingTuple,
  NexusChunk,
  PersistedNvisorState,
  QuantaWalkNode,
  TemporalErrorTrace,
} from '../types/nexus';

export interface StressCurvePoint {
  delta: number;
  cosineStress: number;
  hamiltonianStress: number;
}

/**
 * Compares flat-gradient Cosine distance near Δ=0 against linear-slope NEXUS H_ust.
 */
export function computeHamiltonianVsCosineCurve(
  deltaThreshold = 0.08,
  massCoupling = 1.0,
): StressCurvePoint[] {
  const points: StressCurvePoint[] = [];
  for (let i = 0; i <= 20; i++) {
    const delta = Number((i * 0.05).toFixed(2));
    const cosineStress = Number((1 - Math.cos(delta * Math.PI * 0.5)).toFixed(4));
    const rawEnergy = Math.max(0, delta * delta - deltaThreshold * deltaThreshold);
    const hamiltonianStress = Number(
      (Math.min(1.4, rawEnergy * massCoupling * 1.15 + (delta > deltaThreshold ? 0.14 * delta : 0))).toFixed(4),
    );
    points.push({ delta, cosineStress, hamiltonianStress });
  }
  return points;
}

export interface ManifoldBoundarySample {
  dimension: number;
  cartesianBoundaryRatio: number;
  poincareEffectiveMargin: number;
}

/**
 * Computes measure concentration 1 - (1 - ε)^d in Cartesian R^d vs Poincaré disk margin.
 */
export function computeBoundaryConcentration(
  dimensions: number[],
  epsilon = 0.08,
): ManifoldBoundarySample[] {
  return dimensions.map((d) => {
    const cartesian = 1 - Math.pow(1 - epsilon, d);
    const poincare = 1 / (1 + Math.log2(Math.max(2, d)) * 0.42);
    return {
      dimension: d,
      cartesianBoundaryRatio: Number(cartesian.toFixed(4)),
      poincareEffectiveMargin: Number(poincare.toFixed(4)),
    };
  });
}

export interface PprFlowNode {
  id: 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
  label: string;
  mass: number;
  energyWithoutGravity: number;
  energyWithGravity: number;
}

export function computePprFlow(gravityEnabled: boolean): {
  nodes: PprFlowNode[];
  sinkWarning: boolean;
  asymmetryDelta: number;
} {
  const nodes: PprFlowNode[] = [
    {
      id: 'L0',
      label: 'L0 · Artefatos',
      mass: 1,
      energyWithoutGravity: 0.08,
      energyWithGravity: 0.21,
    },
    {
      id: 'L1',
      label: 'L1 · Contratos',
      mass: 10,
      energyWithoutGravity: 0.11,
      energyWithGravity: 0.22,
    },
    {
      id: 'L2',
      label: 'L2 · Vetores / Fluxos',
      mass: 100,
      energyWithoutGravity: 0.14,
      energyWithGravity: 0.20,
    },
    {
      id: 'L3',
      label: 'L3 · ADRs',
      mass: 1000,
      energyWithoutGravity: 0.15,
      energyWithGravity: 0.19,
    },
    {
      id: 'L4',
      label: 'L4 · Axiomas / Sink',
      mass: 10000,
      energyWithoutGravity: 0.52,
      energyWithGravity: 0.18,
    },
  ];
  return {
    nodes,
    sinkWarning: !gravityEnabled,
    asymmetryDelta: gravityEnabled ? 0.04 : 0.44,
  };
}

export type IrFormatId = 'openai' | 'gemini' | 'interactions' | 'antigravity';

const SCHEMA_TUPLES: Record<Exclude<IrFormatId, 'interactions'>, IrMappingTuple[]> = {
  openai: [
    {
      srcPath: 'messages[].role',
      dstPath: 'turns[].step_type',
      fwdOp: 'role_to_step',
      invOp: 'step_to_role',
    },
    {
      srcPath: 'choices[].finish_reason',
      dstPath: 'turns[].outcome',
      fwdOp: 'finish_to_step',
      invOp: 'step_to_finish',
    },
    {
      srcPath: 'tool_calls[]',
      dstPath: 'turns[function_call]',
      fwdOp: 'tool_calls_to_steps',
      invOp: 'steps_to_tool_calls',
    },
    {
      srcPath: 'usage',
      dstPath: 'telemetry.tokens',
      fwdOp: 'usage_openai_to_ir',
      invOp: 'usage_ir_to_openai',
    },
  ],
  gemini: [
    {
      srcPath: 'systemInstruction',
      dstPath: 'context.system_parts',
      fwdOp: 'system_parts_to_instruction',
      invOp: 'instruction_to_system_parts',
    },
    {
      srcPath: 'candidates[].finishReason',
      dstPath: 'turns[].outcome',
      fwdOp: 'gemini_finish_to_step',
      invOp: 'step_to_gemini_finish',
    },
    {
      srcPath: 'functionCalls[]',
      dstPath: 'turns[function_call]',
      fwdOp: 'fcs_to_steps',
      invOp: 'step_to_gemini_fc',
    },
    {
      srcPath: 'usageMetadata',
      dstPath: 'telemetry.tokens',
      fwdOp: 'usage_gemini_to_ir',
      invOp: 'usage_ir_to_gemini',
    },
  ],
  antigravity: [
    {
      srcPath: 'agentEnvelope.intent',
      dstPath: 'turns[].step_type',
      fwdOp: 'intent_to_step',
      invOp: 'step_to_intent',
    },
    {
      srcPath: 'streamCodec.quantaNode',
      dstPath: 'turns[].content',
      fwdOp: 'translate_chunk',
      invOp: 'emit_quanta_chunk',
    },
    {
      srcPath: 'hide_thoughts (None|True|False)',
      dstPath: 'display.policy_gate',
      fwdOp: 'stamp_hide_thoughts',
      invOp: 'apply_display_policy',
    },
  ],
};

export function computeIrHubRoute(
  src: IrFormatId,
  dst: IrFormatId,
): {
  hops: IrFormatId[];
  routeMode: 'identity' | 'direct_hub' | 'bridged_via_hub';
  mappings: IrMappingTuple[];
  collapsedComplexityNote: string;
} {
  if (src === dst) {
    return {
      hops: [src],
      routeMode: 'identity',
      mappings: src === 'interactions' ? [] : SCHEMA_TUPLES[src],
      collapsedComplexityNote: 'Mesmo formato: transformação identidade (0 saltos via hub).',
    };
  }
  if (src === 'interactions' && dst !== 'interactions') {
    return {
      hops: ['interactions', dst],
      routeMode: 'direct_hub',
      mappings: SCHEMA_TUPLES[dst].map((m) => ({
        srcPath: m.dstPath,
        dstPath: m.srcPath,
        fwdOp: m.invOp,
        invOp: m.fwdOp,
      })),
      collapsedComplexityNote: '1 salto hub → destino com inversão direta das 4-tuplas.',
    };
  }
  if (dst === 'interactions' && src !== 'interactions') {
    return {
      hops: [src, 'interactions'],
      routeMode: 'direct_hub',
      mappings: SCHEMA_TUPLES[src],
      collapsedComplexityNote: '1 salto origem → hub canônico interactions.',
    };
  }
  const firstLeg = SCHEMA_TUPLES[src as Exclude<IrFormatId, 'interactions'>];
  const secondLeg = SCHEMA_TUPLES[dst as Exclude<IrFormatId, 'interactions'>].map((m) => ({
    srcPath: m.dstPath,
    dstPath: m.srcPath,
    fwdOp: m.invOp,
    invOp: m.fwdOp,
  }));
  return {
    hops: [src, 'interactions', dst],
    routeMode: 'bridged_via_hub',
    mappings: [...firstLeg, ...secondLeg],
    collapsedComplexityNote: 'Ponte M+N em 2 saltos via hub canônico interactions (evita matriz M×N).',
  };
}

export const ALL_QUANTA_NODES: QuantaWalkNode[] = [
  {
    key: 'q_root_adr033',
    type: 'quanta_node',
    depth: 1,
    relation: 'root',
    targetLabel: 'quanta(k="adr-033", v=JSONB)',
    nullableEliminated: 12,
  },
  {
    key: 'q_rel_middleware',
    type: 'middleware_stage',
    depth: 1,
    relation: 'part_of',
    targetLabel: 'thought_display_middleware',
    nullableEliminated: 9,
  },
  {
    key: 'q_rel_codec',
    type: 'stream_codec',
    depth: 2,
    relation: 'semantic_bridge',
    targetLabel: 'StreamCodec · translate_chunk()',
    nullableEliminated: 10,
  },
  {
    key: 'q_rel_adr027',
    type: 'bijection_lock',
    depth: 2,
    relation: 'governs',
    targetLabel: 'ADR-027 · UUID(t) ≡ PointID(v)',
    nullableEliminated: 11,
  },
  {
    key: 'q_rel_walk_limit',
    type: 'cte_guard',
    depth: 3,
    relation: 'semantic_bridge',
    targetLabel: 'walk.rs · MAX_WALK_DEPTH = 3',
    nullableEliminated: 12,
  },
];

export function buildQuantaWalkSubgraph(
  maxDepth: 1 | 2 | 3,
  allowedRelations: Array<'part_of' | 'semantic_bridge' | 'governs'>,
): QuantaWalkNode[] {
  return ALL_QUANTA_NODES.filter((node) => {
    if (node.depth > maxDepth) return false;
    if (node.relation === 'root') return true;
    return allowedRelations.includes(node.relation);
  });
}

export interface CulpritTraceAnalysis {
  traceId: string;
  culpritChunkId: string;
  culpritVersionId: string;
  baselineVersionId: string;
  activeCulpritStatus: ChunkStatus;
  affectedCount: number;
  preservedByMnc: number;
  proposal: IntermediateCommitProposal;
}

export function findCulpritTrace(
  trace: TemporalErrorTrace,
  chunkStatuses: Record<string, ChunkStatus>,
  appliedProposals: Record<string, IntermediateCommitProposal>,
): CulpritTraceAnalysis {
  const existingProposal = appliedProposals[trace.id] || trace.defaultProposal;
  const activeCulpritStatus = chunkStatuses[trace.culpritChunkId] || 'culprit';
  const affectedCount = trace.affectedChunkIds.length;
  return {
    traceId: trace.id,
    culpritChunkId: trace.culpritChunkId,
    culpritVersionId: trace.culpritVersionId,
    baselineVersionId: trace.baselineVersionId,
    activeCulpritStatus,
    affectedCount,
    preservedByMnc: existingProposal.preservedChunkCount,
    proposal: existingProposal,
  };
}

export function mergePersistedNvisorState(
  chunks: NexusChunk[],
  persisted: Partial<PersistedNvisorState> | null | undefined,
): {
  chunkStatuses: Record<string, ChunkStatus>;
  appliedProposals: Record<string, IntermediateCommitProposal>;
} {
  const chunkStatuses: Record<string, ChunkStatus> = {};
  for (const chunk of chunks) {
    chunkStatuses[chunk.id] =
      persisted?.chunkStatuses?.[chunk.id] ?? chunk.defaultStatus;
  }
  const appliedProposals: Record<string, IntermediateCommitProposal> =
    persisted?.appliedProposals && typeof persisted.appliedProposals === 'object'
      ? { ...persisted.appliedProposals }
      : {};
  return { chunkStatuses, appliedProposals };
}
