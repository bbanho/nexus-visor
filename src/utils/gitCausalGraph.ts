import type {
  CapturedErrorEvent,
  ErrorCaptureSource,
  GitCommitNode,
  IntermediateCommitProposal,
  MemoryLayer,
  NexusChunk,
  TemporalErrorTrace,
} from '../types/nexus';

export interface PositionedGitCommit {
  commit: GitCommitNode;
  x: number;
  y: number;
  lane: number;
}

export interface GitDagEdge {
  fromHash: string;
  toHash: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isMncEdge: boolean;
}

export function buildGitTimelineWithMnc(
  baseCommits: GitCommitNode[],
  appliedProposals: Record<string, IntermediateCommitProposal>,
): {
  commits: GitCommitNode[];
  positioned: PositionedGitCommit[];
  edges: GitDagEdge[];
  branches: string[];
} {
  const commits: GitCommitNode[] = baseCommits.map((c) => ({ ...c, parents: [...c.parents] }));

  // Materialize each applied MNC intervention as a real intermediate commit node in the Git DAG
  for (const proposal of Object.values(appliedProposals)) {
    if (!proposal.appliedAt) continue;
    const [parentShort, childShort] = proposal.insertedBetween;
    const parentCommit = commits.find((c) => c.shortHash === parentShort || c.hash.startsWith(parentShort));
    const childCommit = commits.find((c) => c.shortHash === childShort || c.hash.startsWith(childShort));

    const mncHash = `mnc${proposal.id.replace(/[^a-z0-9]/gi, '').slice(0, 9)}`;
    if (commits.some((c) => c.hash === mncHash)) continue;

    const mncTime = parentCommit
      ? new Date(new Date(parentCommit.timestamp).getTime() + 1800 * 1000).toISOString()
      : proposal.appliedAt;

    const mncNode: GitCommitNode = {
      hash: mncHash,
      shortHash: mncHash.slice(0, 7),
      branch: `mnc/${proposal.culpritVersionId}`,
      parents: parentCommit ? [parentCommit.hash] : [],
      timestamp: mncTime,
      author: 'nvisor-mnc',
      message: `MNC(T⁻¹): ${proposal.summary}`,
      layer: childCommit?.layer || 'T2',
      touchedChunkIds: [proposal.culpritChunkId],
      touchedEntityIds: childCommit?.touchedEntityIds || [],
      hamiltonianDelta: 0.07,
      isMncIntervention: true,
      astTreeDelta: [
        {
          id: `mnc-ast-${proposal.id}`,
          nodePath: `${proposal.culpritChunkId}::invariant_guard`,
          nodeKind: 'IntermediatePatch',
          change: 'added',
          beforeExpr: proposal.patchBefore.split('\n')[0],
          afterExpr: proposal.patchAfter.split('\n')[0],
        },
      ],
    };

    if (childCommit && !childCommit.parents.includes(mncHash)) {
      childCommit.parents.push(mncHash);
    }
    commits.push(mncNode);
  }

  commits.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const branchLanes = new Map<string, number>();
  branchLanes.set('main', 0);
  let nextLane = 1;
  for (const c of commits) {
    if (!branchLanes.has(c.branch)) {
      branchLanes.set(c.branch, nextLane++);
    }
  }

  const xStep = 144;
  const xStart = 76;
  const yStart = 44;
  const yStep = 56;

  const posMap = new Map<string, PositionedGitCommit>();
  const positioned: PositionedGitCommit[] = commits.map((commit, idx) => {
    const lane = branchLanes.get(commit.branch) ?? 0;
    const node: PositionedGitCommit = {
      commit,
      x: xStart + idx * xStep,
      y: yStart + lane * yStep,
      lane,
    };
    posMap.set(commit.hash, node);
    return node;
  });

  const edges: GitDagEdge[] = [];
  for (const node of positioned) {
    for (const parentHash of node.commit.parents) {
      const parentPos = posMap.get(parentHash);
      if (parentPos) {
        edges.push({
          fromHash: parentPos.commit.hash,
          toHash: node.commit.hash,
          x1: parentPos.x,
          y1: parentPos.y,
          x2: node.x,
          y2: node.y,
          isMncEdge: Boolean(node.commit.isMncIntervention || parentPos.commit.isMncIntervention),
        });
      }
    }
  }

  return {
    commits,
    positioned,
    edges,
    branches: Array.from(branchLanes.keys()),
  };
}

export function classifyCapturedError(params: {
  source: ErrorCaptureSource;
  message: string;
  stack?: string;
  endpoint?: string;
  chunks: NexusChunk[];
  commits: GitCommitNode[];
}): CapturedErrorEvent {
  const combined = `${params.message} ${params.stack || ''} ${params.endpoint || ''}`.toLowerCase();

  let estimatedLayer: MemoryLayer = 'T2';
  let probableChunkId = params.chunks[2]?.id || 'chk-03-adr033';

  if (/sha|disk|fs|blob|wasm|duckdb/.test(combined)) {
    estimatedLayer = 'T1';
    probableChunkId = 'chk-01-sha';
  } else if (/poincare|ppr|gravity|sink|espectral|fft|topolog|429|timeout/.test(combined)) {
    estimatedLayer = 'T4';
    probableChunkId = 'chk-06-ppr-sink';
  } else if (/mcp|rpc|codec|ir|vector|cosine|gemini|oauth|fetch|502|503/.test(combined)) {
    estimatedLayer = 'T3';
    probableChunkId = 'chk-05-irhub';
  } else if (/quanta|hide_thoughts|middleware|sql|null|typeerror|referenceerror/.test(combined)) {
    estimatedLayer = 'T2';
    probableChunkId = 'chk-03-adr033';
  }

  const matchingCommit =
    params.commits.find((c) => c.touchedChunkIds.includes(probableChunkId)) ||
    params.commits[params.commits.length - 1];

  return {
    id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    source: params.source,
    message: params.message.slice(0, 260),
    stackExcerpt: (params.stack || params.endpoint || 'Capturado automaticamente no cliente').slice(0, 260),
    estimatedLayer,
    probableChunkId,
    probableCommitHash: matchingCommit?.shortHash || 'b52af51',
    status: 'open',
    endpoint: params.endpoint,
  };
}

export function buildTemporalTraceFromCapturedError(
  errorEvent: CapturedErrorEvent,
  commits: GitCommitNode[],
): TemporalErrorTrace {
  const culpritCommit =
    commits.find((c) => c.shortHash === errorEvent.probableCommitHash) ||
    commits.find((c) => c.isCulprit) ||
    commits[0];
  const parentCommit =
    commits.find((c) => culpritCommit?.parents.includes(c.hash)) || commits[0];

  const baseShort = parentCommit?.shortHash || 'a90c11d';
  const culpritShort = culpritCommit?.shortHash || errorEvent.probableCommitHash;
  const traceId = `trace-err-${errorEvent.id}`;

  return {
    id: traceId,
    title: `Erro capturado (${errorEvent.source}): ${errorEvent.message.slice(0, 48)}`,
    observedSymptom: `${errorEvent.message} (${errorEvent.stackExcerpt})`,
    layer: errorEvent.estimatedLayer,
    severity: errorEvent.source === 'runtime' || errorEvent.source === 'react' ? 'high' : 'medium',
    detectedAt: errorEvent.timestamp,
    culpritChunkId: errorEvent.probableChunkId,
    culpritVersionId: culpritShort,
    baselineVersionId: baseShort,
    affectedChunkIds: [errorEvent.probableChunkId],
    versions: [
      {
        versionId: baseShort,
        timestamp: parentCommit?.timestamp || errorEvent.timestamp,
        label: 'v_{k-1} · Estado anterior estável',
        chunkId: errorEvent.probableChunkId,
        isCulprit: false,
        isHealthyBaseline: true,
        hamiltonianDelta: parentCommit?.hamiltonianDelta ?? 0.14,
        annihilationVector: 'T = +I',
        summary: parentCommit?.message || 'Estado base anterior à regressão capturada.',
      },
      {
        versionId: culpritShort,
        timestamp: culpritCommit?.timestamp || errorEvent.timestamp,
        label: 'v_k · Origem provável',
        chunkId: errorEvent.probableChunkId,
        isCulprit: true,
        isHealthyBaseline: false,
        hamiltonianDelta: culpritCommit?.hamiltonianDelta ?? 0.72,
        annihilationVector: "T' = -T (guarda requerida)",
        summary: culpritCommit?.message || 'Alteração sem guarda de fronteira.',
      },
      {
        versionId: `obs-${errorEvent.id.slice(-5)}`,
        timestamp: errorEvent.timestamp,
        label: 'v_n · Incidente capturado',
        chunkId: errorEvent.probableChunkId,
        isCulprit: false,
        isHealthyBaseline: false,
        hamiltonianDelta: 0.78,
        annihilationVector: `Fonte: ${errorEvent.source}`,
        summary: errorEvent.message,
      },
    ],
    defaultProposal: {
      id: `mnc-auto-${errorEvent.id.slice(-6)}`,
      traceId,
      insertedBetween: [baseShort, culpritShort],
      culpritChunkId: errorEvent.probableChunkId,
      culpritVersionId: culpritShort,
      summary: `Inserir guarda defensiva e fallback determinístico na camada ${errorEvent.estimatedLayer} antes de propagar para ${errorEvent.probableChunkId}.`,
      patchBefore: `// Estado sem guarda (${culpritShort})\nexecuteLayer(${errorEvent.estimatedLayer}, payload);`,
      patchAfter: `// Intervenção MNC (${baseShort} ↔ ${culpritShort})\nif (!validateBoundary("${errorEvent.estimatedLayer}", payload)) {\n  return recoverDeterministically("${errorEvent.probableChunkId}");\n}\nexecuteLayer(${errorEvent.estimatedLayer}, payload);`,
      preservedChunkCount: 6,
      contaminatedAvoidedCount: 2,
      refinementSource: 'deterministic',
    },
  };
}
