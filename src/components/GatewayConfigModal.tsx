import { useEffect, useState } from 'react';
import { Code2, Lock, Plus, Server, X } from 'lucide-react';
import type {
  DataSourceMode,
  DslConfigState,
  DslDialect,
  GatewayStatusInfo,
  McpToolDefinition,
  McpTransport,
  OAuthUserProfile,
  ToolBindings,
} from '../types/nexus';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GatewayConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: DataSourceMode;
  onModeChange: (mode: DataSourceMode) => void;
  gatewayStatus: GatewayStatusInfo;
  discoveredTools: McpToolDefinition[];
  dslConfig: DslConfigState;
  onSaveDslConfig: (next: DslConfigState) => void;
  oauthProfile: OAuthUserProfile | null;
  oauthHasToken: boolean;
  oauthBusy: boolean;
  oauthError: string | null;
  onOAuthSignIn: () => void;
  onOAuthSignOut: () => void;
  onSaveConfig: (config: {
    gatewayUrl: string;
    transport: McpTransport;
    pollingIntervalMs: number;
    toolBindings: ToolBindings;
  }) => Promise<void>;
  saving: boolean;
  saveError: string | null;
}

export function GatewayConfigModal({
  isOpen,
  onClose,
  mode,
  onModeChange,
  gatewayStatus,
  discoveredTools,
  dslConfig,
  onSaveDslConfig,
  oauthProfile,
  oauthHasToken,
  oauthBusy,
  oauthError,
  onOAuthSignIn,
  onOAuthSignOut,
  onSaveConfig,
  saving,
  saveError,
}: GatewayConfigModalProps) {
  const [gatewayUrl, setGatewayUrl] = useState(gatewayStatus.gatewayUrl);
  const [transport, setTransport] = useState<McpTransport>(gatewayStatus.transport);
  const [pollingSec, setPollingSec] = useState(
    Math.round(gatewayStatus.pollingIntervalMs / 1000),
  );
  const [bindings, setBindings] = useState<ToolBindings>(gatewayStatus.toolBindings);
  const [draftDsl, setDraftDsl] = useState<DslConfigState>(dslConfig);
  const [newRuleLabel, setNewRuleLabel] = useState('');
  const [newRulePattern, setNewRulePattern] = useState('');

  useEffect(() => {
    if (isOpen) {
      setGatewayUrl(gatewayStatus.gatewayUrl);
      setTransport(gatewayStatus.transport);
      setPollingSec(Math.round(gatewayStatus.pollingIntervalMs / 1000));
      setBindings(gatewayStatus.toolBindings);
      setDraftDsl(dslConfig);
    }
  }, [isOpen, gatewayStatus, dslConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const bindingFields: { key: keyof ToolBindings; label: string }[] = [
    { key: 'search', label: 'Tool de Busca / Entidades (Explorar)' },
    { key: 'abstractions', label: 'Tool de Abstrações (Níveis & Relações)' },
    { key: 'history', label: 'Tool de Histórico / Snapshots' },
    { key: 'insights', label: 'Tool de Insights / Clusters' },
    { key: 'promptStudio', label: 'Tool do Prompt Studio (NEXUS)' },
  ];

  const handleAddRule = () => {
    if (!newRuleLabel.trim() || !newRulePattern.trim()) return;
    const nextDsl: DslConfigState = {
      ...draftDsl,
      rules: [
        ...draftDsl.rules,
        {
          id: `rule-custom-${Date.now()}`,
          label: newRuleLabel.trim(),
          pattern: newRulePattern.trim(),
          expansion: 'CUSTOM_BRIDGE',
          active: true,
        },
      ],
    };
    setDraftDsl(nextDsl);
    setNewRuleLabel('');
    setNewRulePattern('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onSaveDslConfig(draftDsl);
    await onSaveConfig({
      gatewayUrl,
      transport,
      pollingIntervalMs: Math.max(5, pollingSec) * 1000,
      toolBindings: bindings,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gateway-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#26334D] px-6 py-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <Server className="w-5 h-5 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
            <h2
              id="gateway-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-[#DCE4F0]"
            >
              Adaptador gateway-MCP e NEXUS
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configuração do gateway"
            className="rounded-lg p-1.5 text-slate-500 dark:text-[#93A4BE] hover:bg-slate-100 dark:hover:bg-[#172236] hover:text-slate-900 dark:hover:text-[#DCE4F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <section className="space-y-2">
            <span className="block text-sm font-medium text-slate-900 dark:text-[#DCE4F0]">
              Fonte de dados da interface
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onModeChange('demo')}
                className={`text-left rounded-lg border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  mode === 'demo'
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0]'
                    : 'border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#0B111E] text-slate-700 dark:text-[#93A4BE] hover:bg-slate-50 dark:hover:bg-[#172236]'
                }`}
              >
                <div className="text-sm font-semibold">Modo Demonstração (Mock)</div>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#93A4BE]">
                  Usa catálogo determinístico simulado e identifica claramente que não há gateway real conectado.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onModeChange('live')}
                className={`text-left rounded-lg border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  mode === 'live'
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0]'
                    : 'border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#0B111E] text-slate-700 dark:text-[#93A4BE] hover:bg-slate-50 dark:hover:bg-[#172236]'
                }`}
              >
                <div className="text-sm font-semibold">Gateway Real (MCP)</div>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#93A4BE]">
                  Conecta via proxy backend (/api/mcp/*) usando contratos reais descobertos via JSON-RPC 2.0.
                </p>
              </button>
            </div>
          </section>

          <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-4 flex items-start gap-3">
            <Lock className="w-4 h-4 text-slate-700 dark:text-[#93A4BE] mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-xs text-slate-700 dark:text-[#93A4BE] space-y-1">
              <p className="font-medium text-slate-900 dark:text-[#DCE4F0]">
                Segurança de credenciais no servidor
              </p>
              <p>
                Tokens de autenticação nunca são enviados ou armazenados no navegador. Estado atual no servidor:{' '}
                <strong className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  {gatewayStatus.hasServerSecret
                    ? `Credencial configurada (${gatewayStatus.authHeaderName})`
                    : 'Nenhuma credencial definida em MCP_GATEWAY_TOKEN'}
                </strong>
                .
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="mcp-gateway-url"
                className="block text-sm font-medium text-slate-800 dark:text-[#DCE4F0] mb-1.5"
              >
                URL do endpoint gateway-MCP
              </label>
              <input
                id="mcp-gateway-url"
                type="url"
                value={gatewayUrl}
                onChange={(e) => setGatewayUrl(e.target.value)}
                placeholder="https://seu-gateway-mcp.exemplo/mcp"
                className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-3 py-2 text-sm text-slate-900 dark:text-[#DCE4F0] font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="mcp-transport"
                className="block text-sm font-medium text-slate-800 dark:text-[#DCE4F0] mb-1.5"
              >
                Transporte suportado
              </label>
              <select
                id="mcp-transport"
                value={transport}
                onChange={(e) => setTransport(e.target.value as McpTransport)}
                className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-3 py-2 text-sm text-slate-900 dark:text-[#DCE4F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <option value="streamable-http">Streamable HTTP (MCP JSON-RPC)</option>
                <option value="http-jsonrpc">HTTP JSON-RPC 2.0 (Sob demanda)</option>
                <option value="sse">SSE (Server-Sent Events)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="mcp-polling-sec"
                className="block text-sm font-medium text-slate-800 dark:text-[#DCE4F0] mb-1.5"
              >
                Intervalo de polling moderado (segundos)
              </label>
              <input
                id="mcp-polling-sec"
                type="number"
                min={5}
                max={120}
                value={pollingSec}
                onChange={(e) => setPollingSec(Number(e.target.value) || 15)}
                className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-3 py-2 text-sm text-slate-900 dark:text-[#DCE4F0] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          </div>

          <section className="space-y-3 border-t border-slate-200 dark:border-[#26334D] pt-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Mapeamento explícito de tools MCP
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
                Vincule apenas nomes reais de tools retornados por <code className="font-mono">tools/list</code>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {bindingFields.map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={`binding-${field.key}`}
                    className="block text-xs font-medium text-slate-700 dark:text-[#93A4BE] mb-1"
                  >
                    {field.label}
                  </label>
                  <input
                    id={`binding-${field.key}`}
                    type="text"
                    list="discovered-mcp-tools"
                    value={bindings[field.key] || ''}
                    onChange={(e) =>
                      setBindings((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    placeholder="Nome exato da tool MCP (opcional)"
                    className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>
              ))}
            </div>
            <datalist id="discovered-mcp-tools">
              {discoveredTools.map((tool) => (
                <option key={tool.name} value={tool.name} />
              ))}
            </datalist>
          </section>

          {/* Meta-Linguagem / DSL Configuration */}
          <section className="space-y-3 border-t border-slate-200 dark:border-[#26334D] pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-emerald-700 dark:text-[#34D399]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  Meta-linguagem &amp; DSL simplificada
                </h3>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-[#DCE4F0]">
                <input
                  type="checkbox"
                  checked={draftDsl.enabled}
                  onChange={(e) => setDraftDsl({ ...draftDsl, enabled: e.target.checked })}
                />
                <span>Ativa</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label
                  htmlFor="dsl-dialect-select"
                  className="block font-medium text-slate-700 dark:text-[#93A4BE] mb-1"
                >
                  Dialeto proposto
                </label>
                <select
                  id="dsl-dialect-select"
                  value={draftDsl.dialect}
                  onChange={(e) =>
                    setDraftDsl({ ...draftDsl, dialect: e.target.value as DslDialect })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
                >
                  <option value="nexus-pipe">nexus-pipe (@axis |&gt; @t3 |&gt; @sql)</option>
                  <option value="sql-tensor">sql-tensor (SELECT ... WHERE AST_MATCH)</option>
                </select>
              </div>
              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-[#DCE4F0]">
                  <input
                    type="checkbox"
                    checked={draftDsl.autoSuggest}
                    onChange={(e) =>
                      setDraftDsl({ ...draftDsl, autoSuggest: e.target.checked })
                    }
                  />
                  <span>Sugerir expressão DSL nas queries combinadas</span>
                </label>
              </div>
            </div>

            <ul className="space-y-1.5 text-xs">
              {draftDsl.rules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] px-3 py-1.5"
                >
                  <label className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={rule.active}
                      onChange={() =>
                        setDraftDsl({
                          ...draftDsl,
                          rules: draftDsl.rules.map((r) =>
                            r.id === rule.id ? { ...r, active: !r.active } : r,
                          ),
                        })
                      }
                    />
                    <span className="font-medium text-slate-900 dark:text-[#DCE4F0] truncate">
                      {rule.label}
                    </span>
                  </label>
                  <code className="font-mono text-[11px] text-slate-600 dark:text-[#93A4BE] truncate max-w-[260px]">
                    {rule.pattern}
                  </code>
                </li>
              ))}
            </ul>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input
                type="text"
                value={newRuleLabel}
                onChange={(e) => setNewRuleLabel(e.target.value)}
                placeholder="Nome da regra DSL"
                className="sm:col-span-4 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#DCE4F0]"
              />
              <input
                type="text"
                value={newRulePattern}
                onChange={(e) => setNewRulePattern(e.target.value)}
                placeholder="Ex: @t4.poincare(r<0.6)"
                className="sm:col-span-6 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
              />
              <button
                type="button"
                onClick={handleAddRule}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Incluir</span>
              </button>
            </div>
          </section>

          {/* Google OAuth Web Priority Section */}
          <section className="space-y-2.5 border-t border-slate-200 dark:border-[#26334D] pt-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Autenticação Gemini no navegador (Google OAuth Web)
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
                Quando conectado, o token OAuth permanece apenas na RAM do navegador e tem prioridade para geração de documentos, Prompt Studio e Grounding.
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
          </section>

          {saveError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-[#F87171]/50 bg-red-50 dark:bg-[#172236] px-3.5 py-2.5 text-xs text-red-800 dark:text-[#F87171]"
            >
              {saveError}
            </div>
          )}

          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-[#26334D] bg-slate-50/70 dark:bg-[#0B111E] px-6 py-3.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-4 py-2 text-sm font-medium text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#1E2C47]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? 'Aplicando...' : 'Salvar e reconectar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
