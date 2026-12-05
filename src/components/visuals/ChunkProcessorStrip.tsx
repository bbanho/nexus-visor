import { useMemo } from 'react';
import { Check, Clock, AlertTriangle, ShieldCheck } from 'lucide-react';
import type { ChunkStatus, MemoryLayer, NexusChunk, NvisorDepthMode } from '../../types/nexus';

interface ChunkProcessorStripProps {
  chunks: NexusChunk[];
  chunkStatuses: Record<string, ChunkStatus>;
  selectedLayer: MemoryLayer | 'ALL';
  depth: NvisorDepthMode;
  saving: boolean;
  onChangeChunkStatus: (chunkId: string, nextStatus: ChunkStatus) => void;
  onInspectCulpritInTimeline: (chunkId: string) => void;
}

const STATUS_LABELS: Record<ChunkStatus, string> = {
  pending: 'Pendente',
  processing: 'Processando',
  processed: 'Processado',
  culprit: 'Culpado',
  mitigated: 'Mitigado',
};

export function ChunkProcessorStrip({
  chunks,
  chunkStatuses,
  selectedLayer,
  depth,
  saving,
  onChangeChunkStatus,
  onInspectCulpritInTimeline,
}: ChunkProcessorStripProps) {
  const visibleChunks = useMemo(() => {
    if (selectedLayer === 'ALL') return chunks;
    return chunks.filter((c) => c.layer === selectedLayer);
  }, [chunks, selectedLayer]);

  const counts = useMemo(() => {
    let done = 0;
    let culprit = 0;
    for (const c of chunks) {
      const st = chunkStatuses[c.id] || c.defaultStatus;
      if (st === 'processed' || st === 'mitigated') done++;
      if (st === 'culprit') culprit++;
    }
    return { done, total: chunks.length, culprit };
  }, [chunks, chunkStatuses]);

  return (
    <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 dark:border-[#26334D] pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Chunks dos documentos conceituais · Marcação persistente
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
            {counts.done}/{counts.total} concluídos/mitigados · {counts.culprit} marcado(s) como culpado(s) ·{' '}
            {saving ? 'Salvando progresso no servidor...' : 'Progresso sincronizado localmente'}
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-[#93A4BE]">
          Camada ativa: {selectedLayer === 'ALL' ? 'T1–T4' : selectedLayer}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visibleChunks.map((chunk) => {
          const status = chunkStatuses[chunk.id] || chunk.defaultStatus;
          const isCulprit = status === 'culprit';
          const isDone = status === 'processed' || status === 'mitigated';

          return (
            <article
              key={chunk.id}
              className={`rounded-lg border p-3.5 space-y-2.5 ${
                isCulprit
                  ? 'border-red-400/70 dark:border-[#F87171]/60 bg-red-50/40 dark:bg-[#172236]'
                  : 'border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#93A4BE] font-mono">
                    <span>#{chunk.chunkIndex}</span>
                    <span aria-hidden="true">·</span>
                    <span>{chunk.layer}</span>
                    <span aria-hidden="true">·</span>
                    <span>{chunk.levelId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{chunk.docCategory}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0] mt-0.5">
                    {chunk.title}
                  </h3>
                </div>

                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
                    isCulprit
                      ? 'text-red-700 dark:text-[#F87171]'
                      : isDone
                        ? 'text-emerald-700 dark:text-[#34D399]'
                        : 'text-amber-700 dark:text-[#E5A033]'
                  }`}
                >
                  {isCulprit ? (
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : status === 'mitigated' ? (
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : isDone ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{STATUS_LABELS[status]}</span>
                </span>
              </div>

              <p className="text-xs text-slate-600 dark:text-[#93A4BE] leading-relaxed">
                {chunk.excerpt}
              </p>

              {depth !== 'simple' && (
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#93A4BE] pt-0.5">
                  <span>SHA:{chunk.sha256.slice(0, 10)}</span>
                  <span>τ={chunk.topology.beraTau.toFixed(2)}</span>
                  <span>H_ust={chunk.topology.hamiltonianStress.toFixed(2)}</span>
                  {depth === 'topology' && (
                    <>
                      <span>γ={chunk.topology.banachGamma.toFixed(3)}</span>
                      <span>H_n={chunk.topology.spectralEntropy.toFixed(2)}</span>
                    </>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-[#26334D]">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ['pending', 'Pendente'],
                      ['processing', 'Em curso'],
                      ['processed', 'Processado'],
                      ['culprit', 'Culpado'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeChunkStatus(chunk.id, val)}
                      aria-pressed={status === val}
                      className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                        status === val
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#172236] text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-100 dark:hover:bg-[#1E2C47]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {isCulprit && (
                  <button
                    type="button"
                    onClick={() => onInspectCulpritInTimeline(chunk.id)}
                    className="text-xs font-semibold text-red-700 dark:text-[#F87171] hover:underline whitespace-nowrap"
                  >
                    Rastrear no tempo →
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
