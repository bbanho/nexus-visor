import { useMemo, useState } from 'react';
import { ArrowRight, Lightbulb, RefreshCw } from 'lucide-react';
import type { McpToolDefinition, WorkspaceSnapshot } from '../types/nexus';
import { formatShortDate } from '../utils/formatters';

interface InsightsViewProps {
  workspace: WorkspaceSnapshot;
  onOpenPathInExplore: (fsPath: string) => void;
  onExecuteTool: (
    tool: McpToolDefinition,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; output: unknown; errorMessage?: string; latencyMs: number }>;
}

export function InsightsView({
  workspace,
  onOpenPathInExplore,
  onExecuteTool,
}: InsightsViewProps) {
  const [filterText, setFilterText] = useState('');
  const [busy, setBusy] = useState(false);
  const [mcpRaw, setMcpRaw] = useState<unknown>(null);
  const [mcpError, setMcpError] = useState<string | null>(null);

  const reflectionsTool = workspace.tools.find((t) => t.name === 'nexus_reflections') || null;

  const filteredInsights = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return workspace.insights;
    return workspace.insights.filter(
      (ins) =>
        ins.title.toLowerCase().includes(q) ||
        ins.modelInterpretation.toLowerCase().includes(q) ||
        ins.contextScope.toLowerCase().includes(q),
    );
  }, [workspace.insights, filterText]);

  const handleLoadReflections = async () => {
    if (!reflectionsTool) return;
    setBusy(true);
    setMcpError(null);
    try {
      const res = await onExecuteTool(reflectionsTool, { limit: 25 });
      if (!res.ok) {
        setMcpError(res.errorMessage || 'Erro ao chamar nexus_reflections.');
        setMcpRaw(null);
        return;
      }
      setMcpRaw(res.output);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
            Insights e Reflections (L3)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
            Sínteses reais registradas em <code>public.reflections</code> e consulta direta via <code>nexus_reflections</code>.
          </p>
        </div>

        <button
          type="button"
          disabled={!reflectionsTool || busy}
          onClick={() => void handleLoadReflections()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{busy ? 'Carregando...' : 'Carregar Reflections (nexus_reflections)'}</span>
        </button>
      </div>

      <input
        type="text"
        value={filterText}
        onChange={(e) => setFilterText(e.target.value)}
        placeholder="Filtrar reflections por texto, título ou fs_path..."
        className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
      />

      {mcpError && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs font-mono text-rose-800 dark:text-rose-300">
          {mcpError}
        </div>
      )}

      {mcpRaw !== null && (
        <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Retorno direto de nexus_reflections (limit=25)
          </h2>
          <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 text-[11px] font-mono whitespace-pre-wrap break-words">
            {typeof mcpRaw === 'string' ? mcpRaw : JSON.stringify(mcpRaw, null, 2)}
          </pre>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
          Reflections coletadas nos traces da amostra ({filteredInsights.length})
        </h2>

        {filteredInsights.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-6 text-xs text-slate-500">
            Nenhuma reflection encontrada para o filtro atual.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredInsights.map((ins) => (
              <article
                key={ins.id}
                className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                      {ins.title}
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                    {ins.originTool} · {formatShortDate(ins.timestamp)}
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-[#DCE4F0] whitespace-pre-wrap">
                  {ins.modelInterpretation}
                </p>

                {ins.contextScope && (
                  <button
                    type="button"
                    onClick={() => onOpenPathInExplore(ins.contextScope)}
                    className="inline-flex items-center gap-1 text-xs font-mono text-blue-700 dark:text-[#60A5FA] hover:underline break-all"
                  >
                    <span>{ins.contextScope}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
