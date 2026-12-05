export type DataSourceMode = 'demo' | 'live';

export type ConnectionState =
  | 'connected'
  | 'connecting'
  | 'disconnected'
  | 'error'
  | 'unconfigured';

export type McpTransport = 'streamable-http' | 'http-jsonrpc' | 'sse';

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
