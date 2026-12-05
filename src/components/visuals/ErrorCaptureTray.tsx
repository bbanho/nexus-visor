import { useEffect, useRef, useState } from 'react';
import { AlertOctagon, ChevronDown, ChevronUp, GitBranch, Trash2 } from 'lucide-react';
import type { CapturedErrorEvent } from '../../types/nexus';
import { formatDateTime } from '../../utils/formatters';

interface ErrorCaptureTrayProps {
  capturedErrors: CapturedErrorEvent[];
  onTraceErrorInHistory: (errorEvent: CapturedErrorEvent) => void;
  onSimulateCapture: () => void;
  onClearResolved: () => void;
}

const SOURCE_LABELS: Record<CapturedErrorEvent['source'], string> = {
  runtime: 'Runtime JS',
  promise: 'Promise não tratada',
  react: 'Árvore React',
  network: 'Rede / HTTP',
  mcp: 'Gateway MCP',
};

export function ErrorCaptureTray({
  capturedErrors,
  onTraceErrorInHistory,
  onSimulateCapture,
  onClearResolved,
}: ErrorCaptureTrayProps) {
  const [expanded, setExpanded] = useState(capturedErrors.length > 0);
  const prevCountRef = useRef(capturedErrors.length);

  useEffect(() => {
    if (capturedErrors.length > prevCountRef.current) {
      setExpanded(true);
    }
    prevCountRef.current = capturedErrors.length;
  }, [capturedErrors.length]);

  const openCount = capturedErrors.filter((e) => e.status === 'open').length;

  return (
    <section
      aria-label="Captura automática de erros"
      className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B]"
    >
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-2 text-left text-xs font-semibold text-slate-900 dark:text-[#DCE4F0]"
        >
          <AlertOctagon
            className={`w-4 h-4 ${
              openCount > 0
                ? 'text-red-600 dark:text-[#F87171]'
                : 'text-emerald-700 dark:text-[#34D399]'
            }`}
            aria-hidden="true"
          />
          <span>
            Captura automática de erros ({capturedErrors.length} registrado
            {capturedErrors.length === 1 ? '' : 's'}
            {openCount > 0 ? ` · ${openCount} aberto(s)` : ''})
          </span>
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          )}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              onSimulateCapture();
            }}
            className="rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#172236]"
          >
            Capturar incidente de teste
          </button>
          {capturedErrors.length > 0 && (
            <button
              type="button"
              onClick={onClearResolved}
              title="Limpar incidentes registrados"
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2 py-1 text-xs text-slate-600 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-[#DCE4F0]"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              <span>Limpar</span>
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-200 dark:border-[#26334D]">
          {capturedErrors.length === 0 ? (
            <div className="px-4 py-4 text-xs text-slate-600 dark:text-[#93A4BE]">
              Sentinela ativa para <code className="font-mono">window.onerror</code>,{' '}
              <code className="font-mono">unhandledrejection</code>, React ErrorBoundary e falhas MCP/HTTP. Nenhum erro em aberto no momento.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#26334D] max-h-60 overflow-y-auto">
              {capturedErrors.slice(0, 8).map((err) => (
                <li
                  key={err.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs hover:bg-slate-50/70 dark:hover:bg-[#172236]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-[#93A4BE]">
                      <span className="font-mono tabular-nums">
                        {formatDateTime(err.timestamp)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-800 dark:text-[#DCE4F0]">
                        {SOURCE_LABELS[err.source]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-amber-700 dark:text-[#E5A033]">
                        {err.estimatedLayer} → {err.probableChunkId} ({err.probableCommitHash})
                      </span>
                    </div>
                    <p className="font-mono text-slate-900 dark:text-[#DCE4F0] truncate">
                      {err.message}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onTraceErrorInHistory(err)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Rastrear até commit culpado</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
