import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  MapPin,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type {
  GatewayStatusInfo,
  GroundingMode,
  NexusEntity,
  OAuthUserProfile,
  PromptDetailLevel,
  PromptFormat,
  PromptStudioRecord,
  PromptStudioRequest,
  WorkspaceSnapshot,
} from '../types/nexus';
import { formatDateTime } from '../utils/formatters';
import { getAvailableFilters } from '../utils/nexusFilter';
import { GoogleSignInButton } from './GoogleSignInButton';

interface PromptStudioViewProps {
  workspace: WorkspaceSnapshot;
  gatewayStatus: GatewayStatusInfo;
  seedEntity: NexusEntity | null;
  history: PromptStudioRecord[];
  oauthProfile: OAuthUserProfile | null;
  oauthHasToken: boolean;
  oauthBusy: boolean;
  oauthError: string | null;
  onOAuthSignIn: () => void;
  onOAuthSignOut: () => void;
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
  oauthProfile,
  oauthHasToken,
  oauthBusy,
  oauthError,
  onOAuthSignIn,
  onOAuthSignOut,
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
  const [groundingMode, setGroundingMode] = useState<GroundingMode>('none');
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
        groundingMode,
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
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
            Prompt Studio · Gemini OAuth Web / gateway-MCP → Prompt
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
            Prioriza sessão Google OAuth Web em memória (com fallback seguro no servidor) e grounding opcional via Google Search ou Google Maps.
          </p>
        </div>

        <GoogleSignInButton
          profile={oauthProfile}
          hasInMemoryToken={oauthHasToken}
          busy={oauthBusy}
          errorMessage={oauthError}
          onSignIn={onOAuthSignIn}
          onSignOut={onOAuthSignOut}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4"
        >
          <div className="border-b border-slate-100 dark:border-[#26334D] pb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
              Solicitação de inferência e refinamento
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#93A4BE] mt-0.5">
              {oauthHasToken
                ? 'Rota ativa: Gemini OAuth Web direto no navegador (token apenas em RAM).'
                : workspace.mode === 'live' && gatewayStatus.toolBindings.promptStudio
                  ? `Tool MCP vinculada: ${gatewayStatus.toolBindings.promptStudio}`
                  : 'Rota alternativa: proxy Gemini protegido no servidor (/api/nexus/generate).'}
            </p>
          </div>

          <div>
            <label
              htmlFor="ps-objective"
              className="block text-xs font-medium text-slate-800 dark:text-[#DCE4F0] mb-1"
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
              className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-3 py-2 text-sm text-slate-900 dark:text-[#DCE4F0]"
            />
          </div>

          <div>
            <label
              htmlFor="ps-context"
              className="block text-xs font-medium text-slate-800 dark:text-[#DCE4F0] mb-1"
            >
              Contexto adicional / entidades de interesse
            </label>
            <textarea
              id="ps-context"
              rows={2}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Ex: Serviços de checkout, retryPolicy.ts, ADR-004..."
              className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-3 py-2 text-sm text-slate-900 dark:text-[#DCE4F0]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ps-scope"
                className="block text-xs font-medium text-slate-800 dark:text-[#DCE4F0] mb-1"
              >
                Escopo
              </label>
              <select
                id="ps-scope"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-2 text-xs text-slate-900 dark:text-[#DCE4F0]"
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
                className="block text-xs font-medium text-slate-800 dark:text-[#DCE4F0] mb-1"
              >
                Formato de saída
              </label>
              <select
                id="ps-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as PromptFormat)}
                className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-2 text-xs text-slate-900 dark:text-[#DCE4F0]"
              >
                <option value="structured_instruction">Instrução estruturada</option>
                <option value="technical_plan">Plano técnico</option>
                <option value="critical_analysis">Análise crítica</option>
                <option value="system_prompt">Prompt de sistema</option>
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-800 dark:text-[#DCE4F0] mb-1.5">
              Nível de detalhe
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 dark:bg-[#0B111E] p-1 border border-slate-200 dark:border-[#26334D]">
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
                      ? 'bg-white dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0] shadow-xs'
                      : 'text-slate-600 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-[#DCE4F0]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-800 dark:text-[#DCE4F0] mb-1.5">
              Grounding externo (exclusivo)
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 dark:bg-[#0B111E] p-1 border border-slate-200 dark:border-[#26334D]">
              {(
                [
                  ['none', 'Local', Sparkles],
                  ['search', 'Google Search', Globe],
                  ['maps', 'Google Maps', MapPin],
                ] as const
              ).map(([val, label, Icon]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setGroundingMode(val)}
                  className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 px-2 text-xs font-medium transition-colors ${
                    groundingMode === val
                      ? 'bg-white dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0] shadow-xs'
                      : 'text-slate-600 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-[#DCE4F0]'
                  }`}
                >
                  <Icon className="w-3 h-3" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="ps-constraints"
              className="block text-xs font-medium text-slate-800 dark:text-[#DCE4F0] mb-1"
            >
              Restrições
            </label>
            <input
              id="ps-constraints"
              type="text"
              value={constraints}
              onChange={(e) => setConstraints(e.target.value)}
              placeholder="Ex: Não inventar endpoints; manter compatibilidade retroativa"
              className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-3 py-2 text-xs text-slate-900 dark:text-[#DCE4F0]"
            />
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-[#F87171]/50 bg-red-50 dark:bg-[#172236] p-3 text-xs text-red-800 dark:text-[#F87171]"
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
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>
              {submitting
                ? 'Consultando NEXUS via gateway-MCP...'
                : 'Gerar prompt via NEXUS'}
            </span>
          </button>
        </form>

        <div className="lg:col-span-7 space-y-5">
          {!activeRecord ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-8 text-center space-y-2">
              <Sparkles className="w-6 h-6 text-slate-400 dark:text-[#93A4BE] mx-auto" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Nenhum prompt gerado nesta sessão
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE] max-w-md mx-auto">
                Preencha o objetivo à esquerda e clique em &ldquo;Gerar prompt via NEXUS&rdquo; para acompanhar o fluxo gateway-MCP → NEXUS e revisar o texto resultante.
              </p>
            </div>
          ) : (
            <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-5">
              <div className="space-y-2 border-b border-slate-100 dark:border-[#26334D] pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    {activeRecord.origin === 'nexus_model' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-blue-800 dark:text-[#60A5FA]">
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Gerado pelo NEXUS (modelo)</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-[#E5A033]">
                        <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Editado pelo usuário</span>
                      </span>
                    )}
                    <span aria-hidden="true" className="text-slate-300 dark:text-[#26334D]">·</span>
                    <span className="text-slate-500 dark:text-[#93A4BE]">
                      {activeRecord.mode === 'demo' ? 'Modo Demonstração' : 'Gateway Real'}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-[#26334D]">·</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-[#93A4BE]">
                      {formatDateTime(activeRecord.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeRecord.origin === 'user_edited' && (
                      <button
                        type="button"
                        onClick={() => onRestoreOriginalPrompt(activeRecord.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-[#DCE4F0]"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Restaurar original</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-[#DCE4F0]"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-[#34D399]" aria-hidden="true" />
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
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-[#DCE4F0] disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Regenerar</span>
                    </button>
                  </div>
                </div>

                <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                  {activeRecord.pipelineSteps.map((step, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-3 py-2 text-xs"
                    >
                      <div className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                        {idx + 1}. {step.step}
                      </div>
                      <div className="text-slate-600 dark:text-[#93A4BE] mt-0.5">{step.detail}</div>
                    </li>
                  ))}
                </ol>
              </div>

              {activeRecord.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 dark:border-[#E5A033]/50 bg-amber-50 dark:bg-[#172236] p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-[#E5A033]">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Avisos de contexto e proveniência</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-amber-900 dark:text-[#DCE4F0] space-y-0.5">
                    {activeRecord.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <label
                  htmlFor="ps-result-editor"
                  className="block text-xs font-medium text-slate-700 dark:text-[#DCE4F0] mb-1.5"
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
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0] leading-relaxed"
                />
              </div>

              {activeRecord.citations && activeRecord.citations.length > 0 && (
                <div className="rounded-lg border border-blue-200 dark:border-[#60A5FA]/40 bg-blue-50/40 dark:bg-[#0B111E] p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-blue-900 dark:text-[#60A5FA]">
                    Citações de Grounding (
                    {activeRecord.groundingMode === 'maps' ? 'Google Maps' : 'Google Search'})
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {activeRecord.citations.map((cit, i) => (
                      <li key={`${cit.uri}-${i}`}>
                        <a
                          href={cit.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-[#60A5FA] hover:underline"
                        >
                          <span>{cit.title}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                        {cit.snippet && (
                          <p className="text-slate-600 dark:text-[#93A4BE] mt-0.5">{cit.snippet}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                  {activeRecord.groundingMode === 'maps' && (
                    <div className="text-[11px] font-medium text-slate-500 dark:text-[#93A4BE]">
                      Fonte: Google Maps
                    </div>
                  )}
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-slate-600 dark:text-[#93A4BE] mb-2">
                  Fontes e contexto recuperados ({activeRecord.sources.length})
                </h3>
                {activeRecord.sources.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#93A4BE]">
                    Nenhuma fonte estrutural vinculada neste registro.
                  </p>
                ) : (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeRecord.sources.map((src) => (
                      <li key={src.id}>
                        <button
                          type="button"
                          onClick={() => onOpenEntity(src.id)}
                          className="w-full text-left rounded-lg border border-slate-200 dark:border-[#26334D] px-3 py-2 hover:bg-slate-50 dark:hover:bg-[#172236] transition-colors"
                        >
                          <div className="text-xs font-semibold text-blue-700 dark:text-[#60A5FA] truncate">
                            {src.label}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-[#93A4BE] truncate mt-0.5">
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

          {history.length > 0 && (
            <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B]">
              <div className="border-b border-slate-200 dark:border-[#26334D] px-4 py-3 text-xs font-semibold text-slate-700 dark:text-[#DCE4F0]">
                Histórico de prompts ({history.length})
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-[#26334D] max-h-56 overflow-y-auto">
                {history.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setActiveRecordId(item.id)}
                      className={`w-full text-left px-4 py-2.5 text-xs transition-colors ${
                        activeRecord?.id === item.id
                          ? 'bg-blue-50/70 dark:bg-[#172236]'
                          : 'hover:bg-slate-50 dark:hover:bg-[#172236]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-[#DCE4F0] truncate">
                          {item.request.objective}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-[#93A4BE] shrink-0">
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>
                      <div className="text-slate-500 dark:text-[#93A4BE] mt-0.5">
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
