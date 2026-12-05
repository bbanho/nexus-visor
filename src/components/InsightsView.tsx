import { ArrowRight, Eye, Lightbulb } from 'lucide-react';
import type { WorkspaceSnapshot } from '../types/nexus';
import { formatShortDate } from '../utils/formatters';

interface InsightsViewProps {
  workspace: WorkspaceSnapshot;
  onOpenEntity: (entityId: string) => void;
}

export function InsightsView({ workspace, onOpenEntity }: InsightsViewProps) {
  const entityMap = new Map(workspace.entities.map((e) => [e.id, e]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Insights e relações descobertas
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Cada insight separa explicitamente evidências observadas nos artefatos de interpretações geradas por modelo.
        </p>
      </div>

      {workspace.insights.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          Nenhum insight disponível no momento. No modo Gateway Real, vincule a tool de insights no adaptador MCP para consultar reflexões reais do NEXUS.
        </div>
      ) : (
        <div className="space-y-5">
          {workspace.insights.map((insight) => (
            <article
              key={insight.id}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <header className="space-y-1 border-b border-slate-100 pb-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono text-slate-700">{insight.originTool}</span>
                  <span aria-hidden="true">·</span>
                  <span>{insight.contextScope}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {formatShortDate(insight.timestamp)}
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {insight.title}
                </h2>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Observed Facts */}
                <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Eye className="w-4 h-4 text-slate-700" aria-hidden="true" />
                    <span>Evidências observadas diretamente</span>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
                    {insight.observedEvidence.map((item, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Model Interpretation */}
                <section className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-900">
                    <Lightbulb className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    <span>Interpretação gerada por modelo</span>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">
                    {insight.modelInterpretation}
                  </p>
                  {insight.confidenceNote && (
                    <p className="text-xs text-slate-600 pt-1 border-t border-blue-100">
                      {insight.confidenceNote}
                    </p>
                  )}
                </section>
              </div>

              {/* Linked Entities */}
              <footer className="pt-1">
                <div className="text-xs font-medium text-slate-500 mb-2">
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
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <span>{ent ? ent.name : id}</span>
                        <ArrowRight className="w-3 h-3 text-slate-500" aria-hidden="true" />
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
