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
}
