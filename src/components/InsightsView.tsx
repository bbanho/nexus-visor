import { ArrowRight, Eye, Lightbulb } from 'lucide-react';
import type {
  CapturedErrorEvent,
  ChunkStatus,
  GitCommitNode,
  NexusChunk,
  NvisorDepthMode,
  SavedAnalyticalDoc,
  WorkspaceSnapshot,
} from '../types/nexus';
import { formatShortDate } from '../utils/formatters';
import { DuckDbSnapshotLab } from './visuals/DuckDbSnapshotLab';
import { TopologyInstruments } from './visuals/TopologyInstruments';

interface InsightsViewProps {
  workspace: WorkspaceSnapshot;
  depth: NvisorDepthMode;
  chunks: NexusChunk[];
  chunkStatuses: Record<string, ChunkStatus>;
  commits: GitCommitNode[];
  capturedErrors: CapturedErrorEvent[];
  savedDocs: SavedAnalyticalDoc[];
  oauthAuthenticated: boolean;
  onSaveAnalyticalDoc: (doc: SavedAnalyticalDoc) => Promise<void>;
  onOpenEntity: (entityId: string) => void;
}

export function InsightsView({
  workspace,
  depth,
  chunks,
  chunkStatuses,
  commits,
  capturedErrors,
  savedDocs,
  oauthAuthenticated,
  onSaveAnalyticalDoc,
  onOpenEntity,
}: InsightsViewProps) {
  const entityMap = new Map(workspace.entities.map((e) => [e.id, e]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
          Insights, DuckDB &amp; fronteiras epistêmicas
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
          Sincronize snapshots no DuckDB-Wasm, compare hipóteses A/B e separe evidências observadas de interpretações.
        </p>
      </div>

      <DuckDbSnapshotLab
        chunks={chunks}
        chunkStatuses={chunkStatuses}
        entities={workspace.entities}
        commits={commits}
        capturedErrors={capturedErrors}
        savedDocs={savedDocs}
        oauthAuthenticated={oauthAuthenticated}
        onSaveAnalyticalDoc={onSaveAnalyticalDoc}
      />

      {depth !== 'simple' && <TopologyInstruments />}

      {workspace.insights.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-8 text-sm text-slate-600 dark:text-[#93A4BE]">
          Nenhum insight disponível no momento. No modo Gateway Real, vincule a tool de insights no adaptador MCP para consultar reflexões reais do NEXUS.
        </div>
      ) : (
        <div className="space-y-5">
          {workspace.insights.map((insight) => (
            <article
              key={insight.id}
              className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-6 space-y-5"
            >
              <header className="space-y-1 border-b border-slate-100 dark:border-[#26334D] pb-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#93A4BE]">
                  <span className="font-mono text-slate-700 dark:text-[#DCE4F0]">{insight.originTool}</span>
                  <span aria-hidden="true">·</span>
                  <span>{insight.contextScope}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {formatShortDate(insight.timestamp)}
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  {insight.title}
                </h2>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <section className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-[#DCE4F0]">
                    <Eye className="w-4 h-4 text-slate-700 dark:text-[#93A4BE]" aria-hidden="true" />
                    <span>Evidências observadas diretamente</span>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-700 dark:text-[#DCE4F0] list-disc pl-4">
                    {insight.observedEvidence.map((item, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="rounded-lg border border-blue-200 dark:border-[#60A5FA]/40 bg-blue-50/40 dark:bg-[#172236] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-900 dark:text-[#60A5FA]">
                    <Lightbulb className="w-4 h-4 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
                    <span>Interpretação gerada por modelo</span>
                  </div>
                  <p className="text-xs text-slate-800 dark:text-[#DCE4F0] leading-relaxed">
                    {insight.modelInterpretation}
                  </p>
                  {insight.confidenceNote && (
                    <p className="text-xs text-slate-600 dark:text-[#93A4BE] pt-1 border-t border-blue-100 dark:border-[#26334D]">
                      {insight.confidenceNote}
                    </p>
                  )}
                </section>
              </div>

              <footer className="pt-1">
                <div className="text-xs font-medium text-slate-500 dark:text-[#93A4BE] mb-2">
                  Entidades relacionadas ({insight.relatedEntityIds.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {insight.relatedEntityIds.map((id) => {
                    const ent = entityMap.get(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onOpenEntity(id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#1E2C47]"
                      >
                        <span>{ent ? ent.name : id}</span>
                        <ArrowRight className="w-3 h-3 text-slate-500 dark:text-[#93A4BE]" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </footer>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
