import { useMemo, useState } from 'react';
import { GitCompare, Info } from 'lucide-react';
import type {
  CapturedErrorEvent,
  ChunkStatus,
  GitCommitNode,
  IntermediateCommitProposal,
  TemporalErrorTrace,
  WorkspaceSnapshot,
} from '../types/nexus';
import { eventTypeLabel, formatDateTime, formatShortDate } from '../utils/formatters';
import { buildTemporalTraceFromCapturedError } from '../utils/gitCausalGraph';
import { compareEntityVersions } from '../utils/nexusDiff';
import { GitTreeTimeline } from './visuals/GitTreeTimeline';
import { TemporalTimelinePanel } from './visuals/TemporalTimelinePanel';

interface HistoryViewProps {
  workspace: WorkspaceSnapshot;
  selectedEntityId: string | null;
  onSelectEntity: (entityId: string) => void;
  traces: TemporalErrorTrace[];
  selectedTraceId: string;
  onSelectTraceId: (id: string) => void;
  chunkStatuses: Record<string, ChunkStatus>;
  appliedProposals: Record<string, IntermediateCommitProposal>;
  onApplyProposal: (traceId: string, proposal: IntermediateCommitProposal) => void;
  onMitigateChunk: (chunkId: string) => void;
  gitCommits: GitCommitNode[];
  capturedErrors: CapturedErrorEvent[];
}

export function HistoryView({
  workspace,
  selectedEntityId,
  onSelectEntity,
  traces,
  selectedTraceId,
  onSelectTraceId,
  chunkStatuses,
  appliedProposals,
  onApplyProposal,
  onMitigateChunk,
  gitCommits,
  capturedErrors,
}: HistoryViewProps) {
  const combinedTraces = useMemo(() => {
    const errorTraces = capturedErrors.map((err) =>
      buildTemporalTraceFromCapturedError(err, gitCommits),
    );
    return [...errorTraces, ...traces];
  }, [capturedErrors, gitCommits, traces]);

  const activeTrace = useMemo(
    () => combinedTraces.find((t) => t.id === selectedTraceId) || combinedTraces[0] || null,
    [combinedTraces, selectedTraceId],
  );
  const entitiesWithSnapshots = useMemo(() => {
    const ids = new Set(workspace.snapshots.map((s) => s.entityId));
    return workspace.entities.filter((e) => ids.has(e.id));
  }, [workspace.entities, workspace.snapshots]);

  const activeEntityId = useMemo(() => {
    if (
      selectedEntityId &&
      workspace.snapshots.some((s) => s.entityId === selectedEntityId)
    ) {
      return selectedEntityId;
    }
    return entitiesWithSnapshots[0]?.id || '';
  }, [selectedEntityId, workspace.snapshots, entitiesWithSnapshots]);

  const entitySnapshots = useMemo(
    () =>
      workspace.snapshots
        .filter((s) => s.entityId === activeEntityId)
        .sort(
          (a, b) =>
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
        ),
    [workspace.snapshots, activeEntityId],
  );

  const [stateAId, setStateAId] = useState<string>('');
  const [stateBId, setStateBId] = useState<string>('');
  const [eventFilter, setEventFilter] = useState<string>('all');

  const resolvedStateA =
    entitySnapshots.find((s) => s.versionId === stateAId) ||
    entitySnapshots[0] ||
    null;
  const resolvedStateB =
    entitySnapshots.find((s) => s.versionId === stateBId) ||
    entitySnapshots[entitySnapshots.length - 1] ||
    null;

  const diff = useMemo(() => {
    if (!resolvedStateA || !resolvedStateB) return null;
    return compareEntityVersions(resolvedStateA, resolvedStateB);
  }, [resolvedStateA, resolvedStateB]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return workspace.events;
    return workspace.events.filter((e) => e.type === eventFilter);
  }, [workspace.events, eventFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
          Histórico, rastreio causal e linha evolutiva
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
          Navegue no tempo até o chunk culpado, simule o commit intermediário MNC e compare snapshots lado a lado.
        </p>
      </div>

      {/* Causal Time Machine + Minimum Necessary Change */}
      <TemporalTimelinePanel
        traces={combinedTraces}
        selectedTraceId={selectedTraceId}
        onSelectTraceId={onSelectTraceId}
        chunkStatuses={chunkStatuses}
        appliedProposals={appliedProposals}
        mode={workspace.mode}
        onApplyProposal={onApplyProposal}
        onMitigateChunk={onMitigateChunk}
      />

      {/* Navigable Git DAG & AST Tree Diff Timeline */}
      <GitTreeTimeline
        baseCommits={gitCommits}
        appliedProposals={appliedProposals}
        highlightedCommitHash={activeTrace?.culpritVersionId}
        onSelectCommitChunk={(chkId) => {
          const match = combinedTraces.find(
            (t) => t.culpritChunkId === chkId || t.affectedChunkIds.includes(chkId),
          );
          if (match) onSelectTraceId(match.id);
        }}
      />

      {/* State Comparison Section */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-[#26334D] pb-4">
          <div className="flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Comparação de versões por entidade
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#93A4BE]">
                Selecione a entidade e os dois snapshots temporais para inspecionar mudanças estruturais.
              </p>
            </div>
          </div>

          {entitiesWithSnapshots.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full md:w-auto">
              <div>
                <label
                  htmlFor="history-entity-select"
                  className="block text-xs font-medium text-slate-700 dark:text-[#DCE4F0] mb-1"
                >
                  Entidade
                </label>
                <select
                  id="history-entity-select"
                  value={activeEntityId}
                  onChange={(e) => {
                    onSelectEntity(e.target.value);
                    setStateAId('');
                    setStateBId('');
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#DCE4F0]"
                >
                  {entitiesWithSnapshots.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="history-state-a"
                  className="block text-xs font-medium text-slate-700 dark:text-[#DCE4F0] mb-1"
                >
                  Estado A (referência)
                </label>
                <select
                  id="history-state-a"
                  value={resolvedStateA?.versionId || ''}
                  onChange={(e) => setStateAId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
                >
                  {entitySnapshots.map((snap) => (
                    <option key={snap.versionId} value={snap.versionId}>
                      {snap.versionId} · {formatShortDate(snap.timestamp)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="history-state-b"
                  className="block text-xs font-medium text-slate-700 dark:text-[#DCE4F0] mb-1"
                >
                  Estado B (comparado)
                </label>
                <select
                  id="history-state-b"
                  value={resolvedStateB?.versionId || ''}
                  onChange={(e) => setStateBId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
                >
                  {entitySnapshots.map((snap) => (
                    <option key={snap.versionId} value={snap.versionId}>
                      {snap.versionId} · {formatShortDate(snap.timestamp)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {entitySnapshots.length < 2 || !diff ? (
          <div className="py-6 text-sm text-slate-600 dark:text-[#93A4BE]">
            Dados insuficientes para comparação: são necessários pelo menos 2 snapshots temporais registrados para esta entidade.
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3.5 flex items-start gap-2.5 text-xs text-slate-700 dark:text-[#DCE4F0]">
              <Info className="w-4 h-4 text-slate-600 dark:text-[#93A4BE] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  Origem temporal e escopo da comparação:{' '}
                </span>
                {diff.epistemicNotice}
                {diff.causalEvidenceText && (
                  <p className="mt-1 font-medium text-slate-900 dark:text-[#DCE4F0]">
                    Evidência registrada: {diff.causalEvidenceText}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50/50 dark:bg-[#0B111E] p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#93A4BE]">
                  <span className="font-mono font-semibold text-slate-800 dark:text-[#DCE4F0]">
                    Estado A · {diff.stateA.versionId}
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatShortDate(diff.stateA.timestamp)}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-[#93A4BE]">
                  Origem: <span className="font-mono">{diff.stateA.sourceTool}</span>
                </div>
                <p className="text-sm text-slate-800 dark:text-[#DCE4F0] pt-1">{diff.stateA.summary}</p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50/50 dark:bg-[#0B111E] p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#93A4BE]">
                  <span className="font-mono font-semibold text-slate-800 dark:text-[#DCE4F0]">
                    Estado B · {diff.stateB.versionId}
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatShortDate(diff.stateB.timestamp)}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-[#93A4BE]">
                  Origem: <span className="font-mono">{diff.stateB.sourceTool}</span>
                </div>
                <p className="text-sm text-slate-800 dark:text-[#DCE4F0] pt-1">{diff.stateB.summary}</p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-500 dark:text-[#93A4BE] mb-2">
                Mudanças em atributos
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#26334D]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0B111E] text-slate-600 dark:text-[#93A4BE] border-b border-slate-200 dark:border-[#26334D]">
                    <tr>
                      <th className="px-3.5 py-2 font-medium">Atributo</th>
                      <th className="px-3.5 py-2 font-medium">Situação</th>
                      <th className="px-3.5 py-2 font-medium">Estado A</th>
                      <th className="px-3.5 py-2 font-medium">Estado B</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#26334D]">
                    {diff.attributeDiffs.map((item) => (
                      <tr key={item.key}>
                        <td className="px-3.5 py-2 font-mono font-medium text-slate-900 dark:text-[#DCE4F0]">
                          {item.key}
                        </td>
                        <td className="px-3.5 py-2">
                          <span
                            className={`font-medium ${
                              item.status === 'added'
                                ? 'text-emerald-700 dark:text-[#34D399]'
                                : item.status === 'removed'
                                  ? 'text-red-700 dark:text-[#F87171]'
                                  : item.status === 'changed'
                                    ? 'text-amber-700 dark:text-[#E5A033]'
                                    : 'text-slate-500 dark:text-[#93A4BE]'
                            }`}
                          >
                            {item.status === 'added'
                              ? 'Adicionado'
                              : item.status === 'removed'
                                ? 'Removido'
                                : item.status === 'changed'
                                  ? 'Alterado'
                                  : 'Preservado'}
                          </span>
                        </td>
                        <td className="px-3.5 py-2 font-mono tabular-nums text-slate-600 dark:text-[#93A4BE]">
                          {item.before !== undefined ? String(item.before) : '—'}
                        </td>
                        <td className="px-3.5 py-2 font-mono tabular-nums text-slate-900 dark:text-[#DCE4F0]">
                          {item.after !== undefined ? String(item.after) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Chronological Operations Log */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-[#26334D] px-5 py-3.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Registro cronológico de operações e consultas
          </h2>
          <div className="flex items-center gap-2">
            <label htmlFor="history-event-filter" className="text-xs text-slate-600 dark:text-[#93A4BE]">
              Tipo:
            </label>
            <select
              id="history-event-filter"
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1 text-xs text-slate-900 dark:text-[#DCE4F0]"
            >
              <option value="all">Todos</option>
              <option value="query">Consultas</option>
              <option value="tool_call">Tools</option>
              <option value="abstraction_sync">Abstrações</option>
              <option value="insight">Insights</option>
              <option value="prompt_studio">Prompt Studio</option>
              <option value="connection">Conexão</option>
            </select>
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="p-6 text-sm text-slate-600 dark:text-[#93A4BE]">
            Nenhum evento registrado para o filtro selecionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#0B111E] text-slate-600 dark:text-[#93A4BE] border-b border-slate-200 dark:border-[#26334D]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Horário</th>
                  <th className="px-4 py-2.5 font-medium">Tipo</th>
                  <th className="px-4 py-2.5 font-medium">Operação</th>
                  <th className="px-4 py-2.5 font-medium">Estado</th>
                  <th className="px-4 py-2.5 font-medium text-right">Duração</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#26334D]">
                {filteredEvents.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50/70 dark:hover:bg-[#172236]">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600 dark:text-[#93A4BE] whitespace-nowrap">
                      {formatDateTime(evt.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-[#DCE4F0] whitespace-nowrap">
                      {eventTypeLabel(evt.type)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-[#DCE4F0]">{evt.title}</div>
                      <div className="text-slate-600 dark:text-[#93A4BE]">{evt.summary}</div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          evt.status === 'error'
                            ? 'text-red-700 dark:text-[#F87171]'
                            : evt.status === 'warning'
                              ? 'text-amber-700 dark:text-[#E5A033]'
                              : 'text-emerald-700 dark:text-[#34D399]'
                        }`}
                      >
                        {evt.status === 'error'
                          ? 'Falha'
                          : evt.status === 'warning'
                            ? 'Atenção'
                            : 'Concluído'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-600 dark:text-[#93A4BE] whitespace-nowrap">
                      {typeof evt.durationMs === 'number' ? `${evt.durationMs} ms` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
