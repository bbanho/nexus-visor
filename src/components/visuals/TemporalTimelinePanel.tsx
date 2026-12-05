import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, GitCommitHorizontal, RotateCcw, Sparkles } from 'lucide-react';
import type {
  ChunkStatus,
  DataSourceMode,
  IntermediateCommitProposal,
  TemporalErrorTrace,
} from '../../types/nexus';
import { findCulpritTrace } from '../../utils/causalEngine';
import { formatShortDate } from '../../utils/formatters';
import { requestGeminiMncRefinement } from '../../services/nexusClient';

interface TemporalTimelinePanelProps {
  traces: TemporalErrorTrace[];
  selectedTraceId: string;
  onSelectTraceId: (id: string) => void;
  chunkStatuses: Record<string, ChunkStatus>;
  appliedProposals: Record<string, IntermediateCommitProposal>;
  mode: DataSourceMode;
  onApplyProposal: (traceId: string, proposal: IntermediateCommitProposal) => void;
  onMitigateChunk: (chunkId: string) => void;
}

export function TemporalTimelinePanel({
  traces,
  selectedTraceId,
  onSelectTraceId,
  chunkStatuses,
  appliedProposals,
  onApplyProposal,
  onMitigateChunk,
}: TemporalTimelinePanelProps) {
  const activeTrace = useMemo(
    () => traces.find((t) => t.id === selectedTraceId) || traces[0],
    [traces, selectedTraceId],
  );

  const analysis = useMemo(
    () => findCulpritTrace(activeTrace, chunkStatuses, appliedProposals),
    [activeTrace, chunkStatuses, appliedProposals],
  );

  const [selectedVersionId, setSelectedVersionId] = useState<string>(
    activeTrace.culpritVersionId,
  );
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [refinedProposal, setRefinedProposal] =
    useState<IntermediateCommitProposal | null>(null);

  const displayProposal =
    refinedProposal?.traceId === activeTrace.id ? refinedProposal : analysis.proposal;

  const focusedVersion =
    activeTrace.versions.find((v) => v.versionId === selectedVersionId) ||
    activeTrace.versions.find((v) => v.isCulprit) ||
    activeTrace.versions[0];

  const isApplied = Boolean(appliedProposals[activeTrace.id]?.appliedAt);

  const handleRefineWithGemini = async () => {
    setRefining(true);
    setRefineError(null);
    try {
      const res = await requestGeminiMncRefinement({
        traceTitle: activeTrace.title,
        symptom: activeTrace.observedSymptom,
        culpritChunkId: activeTrace.culpritChunkId,
        patchBefore: displayProposal.patchBefore,
        baseProposal: displayProposal.patchAfter,
      });
      if (!res.ok) {
        setRefineError(
          res.message || 'Falha ao refinar proposta via IA no servidor.',
        );
        return;
      }
      setRefinedProposal({
        ...displayProposal,
        summary: res.summary || displayProposal.summary,
        patchAfter: res.patchAfter || displayProposal.patchAfter,
        refinedNotes: res.rationale,
        refinementSource: 'gemini',
      });
    } finally {
      setRefining(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 dark:border-[#26334D] pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Máquina do Tempo Causal · Rastreio até o chunk culpado &amp; Commit Intermediário MNC
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
            Percorra a linha regressiva até a versão culpada e insira a Mudança Mínima Necessária entre v_{'{k-1}'} e v_k.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {traces.map((tr) => (
            <button
              key={tr.id}
              type="button"
              onClick={() => {
                onSelectTraceId(tr.id);
                setSelectedVersionId(tr.culpritVersionId);
                setRefineError(null);
                setRefinedProposal(null);
              }}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium text-left transition-colors ${
                tr.id === activeTrace.id
                  ? 'border-blue-600 bg-blue-50 dark:bg-[#172236] text-blue-900 dark:text-[#DCE4F0]'
                  : 'border-slate-200 dark:border-[#26334D] text-slate-700 dark:text-[#93A4BE] hover:bg-slate-50 dark:hover:bg-[#172236]'
              }`}
            >
              {tr.layer} · {tr.title.slice(0, 38)}…
            </button>
          ))}
        </div>
      </div>

      {/* Symptom + Causal Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="rounded-lg border border-red-300/70 dark:border-[#F87171]/50 bg-red-50/50 dark:bg-[#172236] p-3.5">
          <div className="font-semibold text-red-800 dark:text-[#F87171] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Sintoma observado</span>
          </div>
          <p className="mt-1 text-slate-800 dark:text-[#DCE4F0] leading-relaxed">
            {activeTrace.observedSymptom}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3.5">
          <div className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Chunk &amp; versão culpada
          </div>
          <div className="mt-1 font-mono text-red-700 dark:text-[#F87171]">
            {analysis.culpritChunkId} @ {analysis.culpritVersionId}
          </div>
          <div className="mt-1 text-slate-600 dark:text-[#93A4BE]">
            Estado atual: <span className="font-mono">{analysis.activeCulpritStatus}</span> ·{' '}
            {analysis.affectedCount} chunk(s) contaminados depois
          </div>
        </div>

        <div className="rounded-lg border border-emerald-400/60 dark:border-[#34D399]/40 bg-emerald-50/40 dark:bg-[#0B111E] p-3.5">
          <div className="font-semibold text-emerald-800 dark:text-[#34D399]">
            Aniquilação T&apos; = -T (preservação)
          </div>
          <p className="mt-1 text-slate-700 dark:text-[#DCE4F0]">
            Intervenção cirúrgica preserva <span className="font-mono font-semibold">{displayProposal.preservedChunkCount}</span> chunks e evita{' '}
            <span className="font-mono font-semibold">{displayProposal.contaminatedAvoidedCount}</span> cascatas sem ROLLBACK destrutivo.
          </p>
        </div>
      </div>

      {/* Interactive Reverse Timeline Graph with Intermediate Commit Node */}
      <div className="overflow-x-auto">
        <svg
          viewBox="0 0 880 156"
          className="w-full min-w-[680px] h-40 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]"
          role="img"
          aria-label="Linha do tempo regressiva com nó de commit intermediário MNC entre versão saudável e culpada"
        >
          {/* Baseline line */}
          <line x1={60} y1={72} x2={820} y2={72} stroke="#475569" strokeWidth="2" />

          {/* Intermediate MNC Amber Node placed visually between v_{k-1} and v_k */}
          <line
            x1={238}
            y1={72}
            x2={238}
            y2={122}
            stroke="#E5A033"
            strokeWidth="2"
            strokeDasharray="3 2"
          />
          <rect
            x={168}
            y={112}
            width={140}
            height={32}
            rx={6}
            className="fill-amber-50 dark:fill-[#172236]"
            stroke="#E5A033"
            strokeWidth="1.8"
          />
          <text
            x={238}
            y={132}
            textAnchor="middle"
            className="fill-amber-800 dark:fill-[#E5A033] text-[10.5px] font-mono font-semibold"
          >
            ★ Commit MNC (T⁻¹)
          </text>

          {activeTrace.versions.map((ver, idx) => {
            const x = 96 + idx * 222;
            const isSelected = focusedVersion.versionId === ver.versionId;
            const color = ver.isHealthyBaseline
              ? '#34D399'
              : ver.isCulprit
                ? '#F87171'
                : '#60A5FA';
            return (
              <g
                key={ver.versionId}
                onClick={() => setSelectedVersionId(ver.versionId)}
                className="cursor-pointer"
              >
                <rect
                  x={x - 74}
                  y={24}
                  width={148}
                  height={62}
                  rx={8}
                  className="fill-white dark:fill-[#172236]"
                  stroke={color}
                  strokeWidth={isSelected ? 2.6 : 1.5}
                />
                <text
                  x={x}
                  y={44}
                  textAnchor="middle"
                  className="fill-slate-900 dark:fill-[#DCE4F0] text-[11px] font-mono font-semibold"
                >
                  {ver.versionId}
                </text>
                <text
                  x={x}
                  y={60}
                  textAnchor="middle"
                  className="fill-slate-600 dark:fill-[#93A4BE] text-[9.5px]"
                >
                  {ver.label}
                </text>
                <text
                  x={x}
                  y={76}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-[#93A4BE] text-[9.5px] font-mono tabular-nums"
                >
                  ΔH={ver.hamiltonianDelta.toFixed(2)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Focused Version + MNC Patch Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 min-w-0 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-4 space-y-2 text-xs">
          <div className="font-mono font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Versão selecionada: {focusedVersion.versionId}
          </div>
          <div className="text-slate-500 dark:text-[#93A4BE] font-mono tabular-nums">
            {formatShortDate(focusedVersion.timestamp)} · Chunk {focusedVersion.chunkId}
          </div>
          <p className="text-slate-800 dark:text-[#DCE4F0] leading-relaxed">
            {focusedVersion.summary}
          </p>
          <div className="pt-1 font-mono text-amber-700 dark:text-[#E5A033]">
            Operador: {focusedVersion.annihilationVector}
          </div>
        </div>

        <div className="lg:col-span-8 min-w-0 rounded-lg border border-amber-400/50 dark:border-[#E5A033]/50 bg-slate-50 dark:bg-[#0B111E] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-[#DCE4F0]">
              <GitCommitHorizontal className="w-4 h-4 text-amber-600 dark:text-[#E5A033]" aria-hidden="true" />
              <span>
                Commit intermediário sugerido ({displayProposal.insertedBetween[0]} ↔{' '}
                {displayProposal.insertedBetween[1]})
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-600 dark:text-[#93A4BE]">
              Fonte: {displayProposal.refinementSource === 'gemini' ? 'Gemini (gemini-4-hydrogen)' : 'Cálculo determinístico local'}
            </span>
          </div>

          <p className="text-xs text-slate-800 dark:text-[#DCE4F0]">{displayProposal.summary}</p>
          {displayProposal.refinedNotes && (
            <p className="text-xs text-blue-800 dark:text-blue-300">
              {displayProposal.refinedNotes}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
            <div className="rounded border border-red-300/60 dark:border-[#F87171]/40 bg-white dark:bg-[#121A2B] p-3 overflow-x-auto">
              <div className="text-[11px] text-red-700 dark:text-[#F87171] mb-1.5">
                − Estado culpado ({activeTrace.culpritVersionId})
              </div>
              <pre className="text-slate-700 dark:text-[#93A4BE] whitespace-pre-wrap">
                {displayProposal.patchBefore}
              </pre>
            </div>
            <div className="rounded border border-emerald-400/60 dark:border-[#34D399]/40 bg-white dark:bg-[#121A2B] p-3 overflow-x-auto">
              <div className="text-[11px] text-emerald-700 dark:text-[#34D399] mb-1.5">
                + Commit intermediário MNC
              </div>
              <pre className="text-slate-900 dark:text-[#DCE4F0] whitespace-pre-wrap">
                {displayProposal.patchAfter}
              </pre>
            </div>
          </div>

          {refineError && (
            <div
              role="alert"
              className="rounded border border-amber-300 dark:border-[#E5A033]/50 bg-amber-50 dark:bg-[#172236] px-3 py-2 text-xs text-amber-900 dark:text-[#E5A033]"
            >
              {refineError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleRefineWithGemini()}
              disabled={refining}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-100 dark:hover:bg-[#1E2C47] disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-[#A78BFA]" aria-hidden="true" />
              <span>{refining ? 'Refinando via IA...' : 'Refinar via IA (servidor)'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onApplyProposal(activeTrace.id, {
                  ...displayProposal,
                  appliedAt: new Date().toISOString(),
                });
                onMitigateChunk(activeTrace.culpritChunkId);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 dark:bg-[#1D7A56] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 dark:hover:bg-[#238F65] whitespace-nowrap"
            >
              {isApplied ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Intervenção aplicada &amp; salva</span>
                </>
              ) : (
                <>
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Aplicar MNC e mitigar chunk</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
