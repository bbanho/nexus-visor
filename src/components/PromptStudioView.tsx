import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type {
  GatewayStatusInfo,
  NexusEntity,
  PromptDetailLevel,
  PromptFormat,
  PromptStudioRecord,
  PromptStudioRequest,
  WorkspaceSnapshot,
} from '../types/nexus';
import { formatDateTime } from '../utils/formatters';
import { getAvailableFilters } from '../utils/nexusFilter';

interface PromptStudioViewProps {
  workspace: WorkspaceSnapshot;
  gatewayStatus: GatewayStatusInfo;
  seedEntity: NexusEntity | null;
  history: PromptStudioRecord[];
  onGeneratePrompt: (
    request: PromptStudioRequest,
  ) => Promise<{ ok: boolean; record?: PromptStudioRecord; errorMessage?: string }>;
  onUpdateEditedPrompt: (recordId: string, editedText: string) => void;
  onRestoreOriginalPrompt: (recordId: string) => void;
  onOpenEntity: (entityId: string) => void;
}

export function PromptStudioView({
  workspace,
  gatewayStatus,
  seedEntity,
  history,
  onGeneratePrompt,
  onUpdateEditedPrompt,
  onRestoreOriginalPrompt,
  onOpenEntity,
}: PromptStudioViewProps) {
  const filters = getAvailableFilters(workspace.entities);

  const [objective, setObjective] = useState(
    seedEntity
      ? `Analisar riscos de acoplamento e idempotência em ${seedEntity.name}`
      : '',
  );
  const [context, setContext] = useState(
    seedEntity ? `${seedEntity.path} (${seedEntity.project})` : '',
  );
  const [scope, setScope] = useState<string>(seedEntity?.project || 'all');
  const [format, setFormat] = useState<PromptFormat>('structured_instruction');
  const [detailLevel, setDetailLevel] = useState<PromptDetailLevel>('balanced');
  const [constraints, setConstraints] = useState(
    'Usar apenas contratos reais observados; indicar lacunas de contexto explicitamente.',
  );

  useEffect(() => {
    if (seedEntity) {
      setObjective(`Analisar riscos e contratos de ${seedEntity.name}`);
      setContext(`${seedEntity.path} — ${seedEntity.summary}`);
      setScope(seedEntity.project);
    }
  }, [seedEntity]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeRecordId, setActiveRecordId] = useState<string | null>(
    history[0]?.id || null,
  );
  const [copied, setCopied] = useState(false);

  const activeRecord =
    history.find((item) => item.id === activeRecordId) || history[0] || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await onGeneratePrompt({
        objective,
        context,
        scope,
        format,
        detailLevel,
        constraints,
      });
      if (!res.ok) {
        setSubmitError(
          res.errorMessage || 'Não foi possível gerar o prompt via gateway-MCP.',
        );
      } else if (res.record) {
        setActiveRecordId(res.record.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!activeRecord) return;
    try {
      await navigator.clipboard.writeText(activeRecord.editedPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Prompt Studio · gateway-MCP → NEXUS → Prompt
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Envie o objetivo ao gateway-MCP para que o NEXUS recupere contexto estrutural e gere ou refine um prompt auditável.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Request Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Solicitação ao NEXUS via gateway-MCP
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {workspace.mode === 'demo'
                ? 'Executará simulação explícita usando o catálogo demonstrativo.'
                : gatewayStatus.toolBindings.promptStudio
                  ? `Tool vinculada: ${gatewayStatus.toolBindings.promptStudio}`
                  : 'Atenção: vincule uma tool MCP do Prompt Studio antes de enviar em modo real.'}
            </p>
          </div>

          <div>
            <label
              htmlFor="ps-objective"
              className="block text-xs font-medium text-slate-800 mb-1"
            >
              Objetivo desejado *
            </label>
            <textarea
              id="ps-objective"
              rows={3}
              required
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Ex: Revisar o fluxo de liquidação garantindo idempotência e tratamento seguro de retentativas..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="ps-context"
              className="block text-xs font-medium text-slate-800 mb-1"
            >
              Contexto adicional / entidades de interesse
            </label>
            <textarea
              id="ps-context"
              rows={2}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Ex: Serviços de checkout, retryPolicy.ts, ADR-004..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ps-scope"
                className="block text-xs font-medium text-slate-800 mb-1"
              >
                Escopo
              </label>
              <select
                id="ps-scope"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <option value="all">Todos os projetos</option>
                {filters.projects.map((p) => (
                  <option key={p} value={p}>
                    Projeto: {p}
                  </option>
                ))}
                {filters.levels.map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ps-format"
                className="block text-xs font-medium text-slate-800 mb-1"
              >
                Formato de saída
              </label>
              <select
                id="ps-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as PromptFormat)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <option value="structured_instruction">Instrução estruturada</option>
                <option value="technical_plan">Plano técnico</option>
                <option value="critical_analysis">Análise crítica</option>
                <option value="system_prompt">Prompt de sistema</option>
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-800 mb-1.5">
              Nível de detalhe
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['concise', 'Conciso'],
                  ['balanced', 'Balanceado'],
                  ['exhaustive', 'Exaustivo'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setDetailLevel(val)}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                    detailLevel === val
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="ps-constraints"
              className="block text-xs font-medium text-slate-800 mb-1"
            >
              Restrições
            </label>
            <input
              id="ps-constraints"
              type="text"
              value={constraints}
              onChange={(e) => setConstraints(e.target.value)}
              placeholder="Ex: Não inventar endpoints; manter compatibilidade retroativa"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <strong className="font-semibold block">
                Chamada ao gateway-MCP falhou
              </strong>
              <span className="mt-0.5 block">{submitError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !objective.trim()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>
              {submitting
                ? 'Consultando NEXUS via gateway-MCP...'
                : 'Gerar prompt via NEXUS'}
            </span>
          </button>
        </form>

        {/* Right: Result, Provenance & History */}
        <div className="lg:col-span-7 space-y-5">
          {!activeRecord ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-2">
              <Sparkles className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Nenhum prompt gerado nesta sessão
              </h2>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Preencha o objetivo à esquerda e clique em &ldquo;Gerar prompt via NEXUS&rdquo; para acompanhar o fluxo gateway-MCP → NEXUS e revisar o texto resultante.
              </p>
            </div>
          ) : (
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
              {/* Pipeline Execution Provenance */}
              <div className="space-y-2 border-b border-slate-100 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    {activeRecord.origin === 'nexus_model' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-blue-800">
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Gerado pelo NEXUS (modelo)</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800">
                        <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Editado pelo usuário</span>
                      </span>
                    )}
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="text-slate-500">
                      {activeRecord.mode === 'demo' ? 'Modo Demonstração' : 'Gateway Real'}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatDateTime(activeRecord.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeRecord.origin === 'user_edited' && (
                      <button
                        type="button"
                        onClick={() => onRestoreOriginalPrompt(activeRecord.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Restaurar original</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleSubmit}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Regenerar</span>
                    </button>
                  </div>
                </div>

                {/* Pipeline Steps */}
                <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                  {activeRecord.pipelineSteps.map((step, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="font-semibold text-slate-900">
                        {idx + 1}. {step.step}
                      </div>
                      <div className="text-slate-600 mt-0.5">{step.detail}</div>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Warnings */}
              {activeRecord.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                    <span>Avisos de contexto e proveniência</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-amber-900 space-y-0.5">
                    {activeRecord.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Editable Prompt Area */}
              <div>
                <label
                  htmlFor="ps-result-editor"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Prompt resultante (editável diretamente — alterações atualizam o marcador de autoria)
                </label>
                <textarea
                  id="ps-result-editor"
                  rows={12}
                  value={activeRecord.editedPrompt}
                  onChange={(e) =>
                    onUpdateEditedPrompt(activeRecord.id, e.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3.5 text-xs font-mono text-slate-900 leading-relaxed focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>

              {/* Sources */}
              <div>
                <h3 className="text-xs font-semibold text-slate-600 mb-2">
                  Fontes e contexto recuperados ({activeRecord.sources.length})
                </h3>
                {activeRecord.sources.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhuma fonte estrutural vinculada neste registro.
                  </p>
                ) : (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeRecord.sources.map((src) => (
                      <li key={src.id}>
                        <button
                          type="button"
                          onClick={() => onOpenEntity(src.id)}
                          className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <div className="text-xs font-semibold text-blue-700 truncate">
                            {src.label}
                          </div>
                          <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                            {src.path}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          {/* Prompt History */}
          {history.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700">
                Histórico de prompts ({history.length})
              </div>
              <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {history.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setActiveRecordId(item.id)}
                      className={`w-full text-left px-4 py-2.5 text-xs transition-colors ${
                        activeRecord?.id === item.id
                          ? 'bg-blue-50/70'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 truncate">
                          {item.request.objective}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        {item.origin === 'user_edited'
                          ? 'Editado pelo usuário'
                          : 'Gerado pelo NEXUS'}{' '}
                        · {item.mode === 'demo' ? 'Demo' : 'Real'} ·{' '}
                        {item.sources.length} fontes
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
