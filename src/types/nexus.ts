export type DataSourceMode = 'demo' | 'live';

export type ConnectionState =
  | 'connected'
  | 'connecting'
  | 'disconnected'
  | 'error'
  | 'unconfigured';

export type McpTransport = 'streamable-http' | 'http-jsonrpc' | 'sse';

export type NvisorDepthMode = 'simple' | 'layers' | 'topology';
export type NvisorThemeMode = 'dark' | 'light';
export type MemoryLayer = 'T1' | 'T2' | 'T3' | 'T4';
export type ChunkStatus = 'pending' | 'processing' | 'processed' | 'culprit' | 'mitigated';
export type HideThoughtsState = 'none' | 'true' | 'false';

export interface ToolBindings {
  search?: string;
  entityDetail?: string;
  abstractions?: string;
  history?: string;
  insights?: string;
  promptStudio?: string;
}

export interface GatewayStatusInfo {
  configured: boolean;
  gatewayUrl: string;
  engineUrl?: string;
  engineReachable?: boolean;
  transport: McpTransport;
  hasServerSecret: boolean;
  authHeaderName: string;
  timeoutMs: number;
  pollingIntervalMs: number;
  toolBindings: ToolBindings;
  reachable?: boolean;
  probeError?: string | null;
}

export interface McpSchemaProperty {
  type?: string;
  description?: string;
  enum?: string[];
  default?: unknown;
}

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: {
    type?: string;
    properties?: Record<string, McpSchemaProperty>;
    required?: string[];
  };
  mutating?: boolean;
}

export interface NexusRelation {
  targetId: string;
  targetName: string;
  targetPath: string;
  relationType: string;
  direction: 'vertical_up' | 'vertical_down' | 'horizontal';
}

export interface NexusEntity {
  id: string;
  name: string;
  path: string;
  project: string;
  type: string;
  levelId: string;
  levelLabel: string;
  levelOrder: number;
  updatedAt: string;
  summary: string;
  attributes: Record<string, string | number | boolean>;
  relations: NexusRelation[];
  sourceOrigin: DataSourceMode;
}

export interface NexusAbstractionLevel {
  id: string;
  order: number;
  label: string;
  description: string;
  entityCount: number;
}

export interface NexusEvent {
  id: string;
  timestamp: string;
  type:
    | 'query'
    | 'tool_call'
    | 'abstraction_sync'
    | 'insight'
    | 'prompt_studio'
    | 'connection';
  title: string;
  status: 'success' | 'running' | 'error' | 'warning';
  summary: string;
  toolName?: string;
  durationMs?: number;
  entityId?: string;
}

export interface SnapshotRelation {
  targetId: string;
  targetName: string;
  relationType: string;
  direction: 'vertical_up' | 'vertical_down' | 'horizontal';
}

export interface NexusVersionSnapshot {
  versionId: string;
  entityId: string;
  timestamp: string;
  sourceTool: string;
  summary: string;
  attributes: Record<string, string | number | boolean>;
  relations: SnapshotRelation[];
  causalEvidence?: string | null;
}

export interface NexusInsight {
  id: string;
  title: string;
  originTool: string;
  timestamp: string;
  contextScope: string;
  observedEvidence: string[];
  modelInterpretation: string;
  confidenceNote?: string;
  relatedEntityIds: string[];
}

export interface ChunkTopologyMetrics {
  beraTau: number;
  hamiltonianStress: number;
  ricciCurvature: number;
  banachGamma: number;
  spectralEntropy: number;
}

export interface NexusChunk {
  id: string;
  docId: string;
  docTitle: string;
  docCategory: 'Espectral' | 'Topologia' | 'Arquitetura' | 'Schema-Quanta' | 'ADRs';
  chunkIndex: number;
  title: string;
  sha256: string;
  layer: MemoryLayer;
  levelId: 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
  defaultStatus: ChunkStatus;
  tokens: number;
  dependencies: string[];
  topology: ChunkTopologyMetrics;
  excerpt: string;
}

export interface TemporalVersionNode {
  versionId: string;
  timestamp: string;
  label: string;
  chunkId: string;
  isCulprit: boolean;
  isHealthyBaseline: boolean;
  hamiltonianDelta: number;
  annihilationVector: string;
  summary: string;
}

export interface IntermediateCommitProposal {
  id: string;
  traceId: string;
  insertedBetween: [string, string];
  culpritChunkId: string;
  culpritVersionId: string;
  summary: string;
  patchBefore: string;
  patchAfter: string;
  preservedChunkCount: number;
  contaminatedAvoidedCount: number;
  refinementSource: 'deterministic' | 'mcp' | 'gemini';
  refinedNotes?: string;
  appliedAt?: string;
}

export interface TemporalErrorTrace {
  id: string;
  title: string;
  observedSymptom: string;
  layer: MemoryLayer;
  severity: 'high' | 'medium';
  detectedAt: string;
  culpritChunkId: string;
  culpritVersionId: string;
  baselineVersionId: string;
  affectedChunkIds: string[];
  versions: TemporalVersionNode[];
  defaultProposal: IntermediateCommitProposal;
}

export type DslDialect = 'nexus-pipe' | 'sql-tensor';

export interface DslRule {
  id: string;
  label: string;
  pattern: string;
  expansion: string;
  active: boolean;
}

export interface DslConfigState {
  enabled: boolean;
  autoSuggest: boolean;
  dialect: DslDialect;
  rules: DslRule[];
}

export type CompositionKind = 'relational' | 'vector' | 'ast' | 'quanta';

export interface AxisFilterState {
  entityType: string;
  abstractionLevel: 'all' | 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
  tier: MemoryLayer | 'ALL';
  compositionKind: 'all' | CompositionKind;
}

export type ErrorCaptureSource = 'runtime' | 'promise' | 'react' | 'network' | 'mcp';

export interface CapturedErrorEvent {
  id: string;
  timestamp: string;
  source: ErrorCaptureSource;
  message: string;
  stackExcerpt: string;
  estimatedLayer: MemoryLayer;
  probableChunkId: string;
  probableCommitHash: string;
  status: 'open' | 'traced' | 'mitigated_mnc';
  endpoint?: string;
}

export interface PersistedNvisorState {
  depth: NvisorDepthMode;
  theme: NvisorThemeMode;
  readingRelief: boolean;
  chunkStatuses: Record<string, ChunkStatus>;
  appliedProposals: Record<string, IntermediateCommitProposal>;
  dslConfig?: DslConfigState;
  capturedErrors?: CapturedErrorEvent[];
  updatedAt: string;
}

export interface KnowledgeRadarSector {
  id: string;
  axis: string;
  agentADelta: number;
  agentBDelta: number;
  epsilonLimit: number;
  epistemicHole: boolean;
}

export interface IrMappingTuple {
  srcPath: string;
  dstPath: string;
  fwdOp: string;
  invOp: string;
}

export interface QuantaWalkNode {
  key: string;
  type: string;
  depth: 1 | 2 | 3;
  relation: 'root' | 'part_of' | 'semantic_bridge' | 'governs';
  targetLabel: string;
  nullableEliminated: number;
}

export interface RecombinableAddress {
  entityId: string;
  sqlUuid: string;
  vectorPointId: string;
  tier: MemoryLayer;
  levelId: 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
  compositionKinds: CompositionKind[];
  astSnippet: string;
  metaSqlSchema: string;
  vector8d: number[];
  poincareRadius: number;
  hamiltonianStress: number;
}

export interface AstTreeNodeSummary {
  id: string;
  kind: string;
  label: string;
  depth: number;
  children: AstTreeNodeSummary[];
}

export interface AstExtractionResult {
  language: 'js_ts' | 'sql_quanta' | 'conceptual';
  validSyntax: boolean;
  rootNodeType: string;
  nodeKinds: string[];
  identifiers: string[];
  treeDepth: number;
  astTree: AstTreeNodeSummary;
  approxPattern: string;
  parseDiagnostic?: string;
}

export interface QueryModalitiesState {
  naturalLanguage: boolean;
  staticAst: boolean;
  approxAst: boolean;
  vectorSimilarity: boolean;
  metaSql: boolean;
}

export type VectorMetricMode = 'cosine' | 'hamiltonian' | 'poincare';

export interface HybridQueryRequest {
  queryText: string;
  codeOrAstInput: string;
  metaSqlInput: string;
  modalities: QueryModalitiesState;
  vectorMetric: VectorMetricMode;
  axisFilter: AxisFilterState;
}

export interface AddressedRouteHop {
  stage: string;
  store: 'vector_t3' | 'bijection_lock' | 'sql_t2' | 'ast_l0' | 'quanta_t2';
  addressedIds: string[];
  detail: string;
}

export interface HybridQueryResult {
  entity: NexusEntity;
  address: RecombinableAddress;
  totalScore: number;
  breakdown: {
    ln: number;
    staticAst: number;
    approxAst: number;
    vector: number;
    metaSql: number;
  };
  matchedSignals: string[];
}

export interface HybridQueryExecution {
  results: HybridQueryResult[];
  extractedAst: AstExtractionResult | null;
  approxAstPattern: string;
  addressedHops: AddressedRouteHop[];
  suggestedDsl: string | null;
}

export interface AstTreeDeltaNode {
  id: string;
  nodePath: string;
  nodeKind: string;
  change: 'added' | 'removed' | 'modified' | 'preserved';
  beforeExpr?: string;
  afterExpr?: string;
}

export interface GitCommitNode {
  hash: string;
  shortHash: string;
  branch: string;
  parents: string[];
  timestamp: string;
  author: string;
  message: string;
  layer: MemoryLayer;
  touchedChunkIds: string[];
  touchedEntityIds: string[];
  hamiltonianDelta: number;
  isCulprit?: boolean;
  isMncIntervention?: boolean;
  astTreeDelta: AstTreeDeltaNode[];
}

export type GroundingMode = 'none' | 'search' | 'maps';
export type GeminiAuthMode = 'oauth_web' | 'server_proxy';

export interface OAuthUserProfile {
  name: string;
  email: string;
  photoUrl?: string;
}

export interface GroundingCitation {
  kind: 'web' | 'maps';
  title: string;
  uri: string;
  snippet?: string;
}

export interface DuckDbQueryResult {
  engine: 'duckdb-wasm' | 'memory-sql-fallback';
  columns: string[];
  rows: Record<string, string | number | boolean | null>[];
  executionMs: number;
  notice?: string;
}

export interface SavedAnalyticalDoc {
  id: string;
  title: string;
  createdAt: string;
  authMode: GeminiAuthMode;
  groundingMode: GroundingMode;
  sqlUsed: string;
  markdown: string;
  citations: GroundingCitation[];
}

export type PromptDetailLevel = 'concise' | 'balanced' | 'exhaustive';
export type PromptFormat =
  | 'structured_instruction'
  | 'technical_plan'
  | 'critical_analysis'
  | 'system_prompt';

export interface PromptStudioRequest {
  objective: string;
  context: string;
  scope: string;
  format: PromptFormat;
  detailLevel: PromptDetailLevel;
  constraints: string;
  groundingMode?: GroundingMode;
}

export interface PromptSourceRef {
  id: string;
  label: string;
  path: string;
  levelLabel: string;
}

export interface PromptPipelineStep {
  step: string;
  status: 'completed' | 'warning' | 'failed';
  detail: string;
}

export interface PromptStudioRecord {
  id: string;
  createdAt: string;
  mode: DataSourceMode;
  request: PromptStudioRequest;
  generatedPrompt: string;
  editedPrompt: string;
  origin: 'nexus_model' | 'user_edited';
  sources: PromptSourceRef[];
  warnings: string[];
  pipelineSteps: PromptPipelineStep[];
  gatewayToolUsed?: string;
  authMode?: GeminiAuthMode;
  groundingMode?: GroundingMode;
  citations?: GroundingCitation[];
}

export interface EngineLevelRow {
  level: number;
  total: number;
  embedded: number;
}

export interface EngineFailedQueueItem {
  fs_path: string;
  attempts: number;
  last_error?: string | null;
  updated_at?: string | null;
}

export interface EngineRecentBlobItem {
  id: string;
  fs_path: string;
  project?: string | null;
  version?: number;
  ast_parsed?: boolean;
  last_ingested_at?: string | null;
}

export interface EngineOverviewData {
  ok?: boolean;
  health?: { engine?: string; postgres?: string; ollama?: string };
  flags?: { keep_models_resident?: boolean; embedding_cache_enabled?: boolean };
  vram_models?: Array<{ name: string; size_vram: number; expires_at?: string | null }>;
  queue?: {
    counts?: Record<string, number>;
    failed?: EngineFailedQueueItem[];
  };
  levels?: EngineLevelRow[];
  embedding_cache?: {
    total?: number;
    by_model?: Array<{ model?: string; dim?: number; task_type?: string; count?: number }>;
  };
  recent_blobs?: EngineRecentBlobItem[];
}

export interface EngineTraceChunkL0 {
  id: string;
  chunk_index?: number | null;
  has_embedding: boolean;
  content_bytes: number;
  preview: string;
}

export interface EngineTraceContentLayer {
  id: string;
  has_embedding: boolean;
  model_used?: string | null;
  content: string;
}

export interface EngineTraceL4Item {
  id: string;
  metadata: Record<string, unknown>;
}

export interface EngineTraceEdgeOut {
  target_fs_path?: string | null;
  criteria: string;
  rationale?: string | null;
  base_weight?: number | null;
  ast_validated?: boolean | null;
}

export interface EngineTraceEdgeIn {
  source_fs_path?: string | null;
  criteria: string;
  rationale?: string | null;
  base_weight?: number | null;
}

export interface EngineTraceReflection {
  id: number;
  insight_type?: string | null;
  insight: string;
  model_used?: string | null;
  created_at?: string | null;
}

export interface EngineTraceData {
  ok: boolean;
  error?: string;
  query?: { path?: string | null; blob_id?: string | null };
  depth?: 'simple' | 'layers' | 'topology';
  matches?: string[];
  summary?: {
    fs_path: string;
    stage: string;
    queue_status?: string | null;
    queue_attempts?: number | null;
    last_error?: string | null;
    blob_version?: number | null;
    l0_count: number;
    l1_count: number;
    l2_count: number;
    l4_count: number;
    embedded_count: number;
    edges_out: number;
    edges_in: number;
    reflections_count: number;
  };
  queue?: {
    fs_path: string;
    status: string;
    attempts: number;
    last_error?: string | null;
    updated_at?: string | null;
  } | null;
  blob?: {
    id: string;
    fs_path: string;
    project?: string | null;
    version: number;
    is_current: boolean;
    ast_parsed: boolean;
    source_hash?: string | null;
    content_hash?: string | null;
    prev_blob_id?: string | null;
    last_ingested_at?: string | null;
  } | null;
  layers?: {
    l0: EngineTraceChunkL0[];
    l1: EngineTraceContentLayer[];
    l2: EngineTraceContentLayer[];
    l4: EngineTraceL4Item[];
  };
  topology?: {
    outgoing: EngineTraceEdgeOut[];
    incoming: EngineTraceEdgeIn[];
    reflections: EngineTraceReflection[];
  };
}

export interface EngineBoardCard {
  fs_path: string;
  project?: string | null;
  blob_id?: string | null;
  version?: number | null;
  stage: 'queued' | 'l0_raw' | 'l1_ast' | 'l2_semantic' | 'complete' | 'failed';
  queue_status?: string | null;
  attempts: number;
  last_error?: string | null;
  l0_count: number;
  l1_count: number;
  l2_count: number;
  l4_count: number;
  reflections_count: number;
  updated_at?: string | null;
}

export interface EngineBoardColumn {
  id: 'queued' | 'l0_raw' | 'l1_ast' | 'l2_semantic' | 'complete' | 'failed';
  label: string;
  total: number;
  cards: EngineBoardCard[];
}

export interface EngineFailureGroup {
  signature: string;
  count: number;
  max_attempts: number;
  latest_at?: string | null;
  sample_paths: string[];
}

export interface EngineGroupedEvent {
  key: string;
  stage: string;
  project: string;
  signature: string;
  count: number;
  latest_at?: string | null;
  sample_paths: string[];
}

export interface EngineBoardData {
  ok: boolean;
  error?: string;
  generated_at?: string;
  project_filter?: string | null;
  projects?: string[];
  columns: EngineBoardColumn[];
  failure_groups: EngineFailureGroup[];
  grouped_events: EngineGroupedEvent[];
}

export type TimelineLayerKey = 'l0' | 'l1' | 'l2' | 'l3' | 't4_file';

export interface EngineTimelineVersion {
  version: number;
  blob_id: string;
  project?: string | null;
  is_current: boolean;
  ast_parsed: boolean;
  source_hash?: string | null;
  content_hash?: string | null;
  prev_blob_id?: string | null;
  last_ingested_at?: string | null;
  layers: {
    l0: {
      count: number;
      embedded: number;
      total_bytes: number;
      preview: string;
      chunks: EngineTraceChunkL0[];
    };
    l1: {
      count: number;
      embedded: number;
      model_used?: string | null;
      content: string;
    };
    l2: {
      count: number;
      embedded: number;
      model_used?: string | null;
      content: string;
    };
    l3: {
      count: number;
      items: EngineTraceReflection[];
    };
    t4_file: {
      count: number;
      metadata: Record<string, unknown>[];
      edges_out: EngineTraceEdgeOut[];
      edges_in: EngineTraceEdgeIn[];
    };
  };
}

export interface EngineTimelineData {
  ok: boolean;
  error?: string;
  fs_path?: string;
  matches?: string[];
  version_count?: number;
  versions: EngineTimelineVersion[];
}

export interface ContextComposeRequest {
  query: string;
  top_k?: number;
  subgraph_depth?: number;
  exact_node?: string;
  collection?: string;
  ext?: string[];
  context_radius?: number;
  max_chunks_per_path?: number;
}

export interface EngineQueryResultItem {
  abs_id: string;
  blob_id: string;
  fs_path: string;
  chunk_index: number;
  version: number;
  content: string;
  score: number;
  provenance?: string[] | null;
}

export interface EngineContextPack {
  fs_path: string;
  blob_id: string;
  version: number;
  content_date?: string | null;
  center_abs_id: string;
  center_chunk_index: number;
  center_score: number;
  start_chunk_index: number;
  end_chunk_index: number;
  chunks: EngineQueryResultItem[];
}

export interface EngineSubgraphNode {
  id: string;
  fs_path: string;
  chunk_index: number;
  level: number;
  depth: number;
  score: number;
}

export interface EngineSubgraphEdge {
  source: string;
  target: string;
  criteria: string;
  energy: number;
  depth: number;
}

export interface EngineSubgraphResponse {
  seeds: string[];
  depth: number;
  min_energy: number;
  allowed_relations: string[];
  node_count: number;
  edge_count: number;
  nodes: EngineSubgraphNode[];
  edges: EngineSubgraphEdge[];
}

export interface ContextComposeResponse {
  ok: boolean;
  error?: string;
  mode?: string;
  query?: string;
  top_k?: number;
  duration_ms?: number;
  requested_subgraph_depth?: number;
  results?: EngineQueryResultItem[];
  packs?: EngineContextPack[];
  metrics?: {
    edge_flow: number;
    region_density: number;
    query_drift: number;
  } | null;
  trace?: {
    seed_count: number;
    returned_seed_count: number;
    pack_count: number;
    dropped_seed_count: number;
    unique_paths_in_seeds: number;
    unique_paths_in_packs: number;
  } | null;
  subgraph?: EngineSubgraphResponse | null;
}

export type ContextBlockOrigin = 't3_direct' | 't4_hop_1' | 't4_hop_2' | 't4_hop_n';

export interface ContextBlockItem {
  id: string;
  fsPath: string;
  blobId?: string;
  absId?: string;
  version?: number;
  origin: ContextBlockOrigin;
  originLabel: string;
  hopDepth: number;
  score: number;
  chunkRange?: string;
  edgeCriteria?: string[];
  edgeEnergy?: number;
  l0Excerpt: string;
  chunkCount: number;
}

export interface ContextCompositionRun {
  id: string;
  label: string;
  createdAt: string;
  request: ContextComposeRequest;
  response: ContextComposeResponse;
  blocks: ContextBlockItem[];
}

export interface WorkspaceSnapshot {
  mode: DataSourceMode;
  connectionState: ConnectionState;
  lastUpdatedAt: string | null;
  lastError: string | null;
  transportNotice: string;
  tools: McpToolDefinition[];
  entities: NexusEntity[];
  levels: NexusAbstractionLevel[];
  events: NexusEvent[];
  snapshots: NexusVersionSnapshot[];
  insights: NexusInsight[];
  engineOverview?: EngineOverviewData;
}
