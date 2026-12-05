import { useEffect, useState } from 'react';
import {
  Database,
  Download,
  ExternalLink,
  FileText,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  DUCKDB_PRESETS,
  runDuckDbQuery,
  syncSnapshotsToDuckDb,
} from '../../services/duckdbEngine';
import { generateWithGeminiPriority } from '../../services/geminiWebClient';
import type {
  CapturedErrorEvent,
  ChunkStatus,
  DuckDbQueryResult,
  GeminiAuthMode,
  GitCommitNode,
  GroundingMode,
  NexusChunk,
  NexusEntity,
  SavedAnalyticalDoc,
} from '../../types/nexus';
import { formatDateTime } from '../../utils/formatters';

interface DuckDbSnapshotLabProps {
  chunks: NexusChunk[];
  chunkStatuses: Record<string, ChunkStatus>;
  entities: NexusEntity[];
  commits: GitCommitNode[];
  capturedErrors: CapturedErrorEvent[];
  savedDocs: SavedAnalyticalDoc[];
  oauthAuthenticated: boolean;
  onSaveAnalyticalDoc: (doc: SavedAnalyticalDoc) => Promise<void>;
}

export function DuckDbSnapshotLab({
  chunks,
  chunkStatuses,
  entities,
  commits,
  capturedErrors,
  savedDocs,
  oauthAuthenticated,
  onSaveAnalyticalDoc,
}: DuckDbSnapshotLabProps) {
  const [selectedPresetId, setSelectedPresetId] = useState(DUCKDB_PRESETS[0].id);
  const [sqlText, setSqlText] = useState(DUCKDB_PRESETS[0].sql);
  const [syncInfo, setSyncInfo] = useState<{
    engine: string;
    syncedRows: number;
    notice?: string;
  } | null>(null);
  const [runningSql, setRunningSql] = useState(false);
  const [queryResult, setQueryResult] = useState<DuckDbQueryResult | null>(null);

  const [groundingMode, setGroundingMode] = useState<GroundingMode>('none');
  const [generatingDoc, setGeneratingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [activeDoc, setActiveDoc] = useState<SavedAnalyticalDoc | null>(
    savedDocs[0] || null,
  );

  useEffect(() => {
    if (!activeDoc && savedDocs.length > 0) {
      setActiveDoc(savedDocs[0]);
    }
  }, [savedDocs, activeDoc]);

  const payload = {
    chunks,
    chunkStatuses,
    entities,
    commits,
    capturedErrors,
  };

  const handleSync = async () => {
    setRunningSql(true);
    try {
      const res = await syncSnapshotsToDuckDb(payload);
      setSyncInfo(res);
    } finally {
      setRunningSql(false);
    }
  };

  const handleRunSql = async (overrideSql?: string) => {
    const queryToRun = overrideSql ?? sqlText;
    setRunningSql(true);
    try {
      const res = await runDuckDbQuery(queryToRun, payload);
      setQueryResult(res);
      setSyncInfo({
        engine: res.engine,
        syncedRows: chunks.length + entities.length + commits.length + capturedErrors.length,
        notice: res.notice,
      });
    } finally {
      setRunningSql(false);
    }
  };

  useEffect(() => {
    void handleRunSql(DUCKDB_PRESETS[0].sql);
    // Run initial snapshot sync once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGenerateDoc = async () => {
    setGeneratingDoc(true);
    setDocError(null);
    try {
      const currentRes =
        queryResult || (await runDuckDbQuery(sqlText, payload));
      const previewJson = JSON.stringify(currentRes.rows.slice(0, 12), null, 2);
      const prompt = [
        'Atue como analista arquitetural do ecossistema NEXUS.',
        'Com base nos resultados DuckDB abaixo extraídos dos snapshots sincronizados (chunks T1–T4, bijeção SQL↔Vetorial ADR-027, histórico Git/MNC e erros capturados), redija um documento analítico técnico conciso em Markdown em Português comparando as hipóteses A/B e recomendando ações.',
        '',
        'SQL executado:',
        sqlText,
        '',
        'Amostra de linhas resultantes:',
        previewJson,
      ].join('\n');

      const gen = await generateWithGeminiPriority({
        prompt,
        groundingMode,
        preferOAuth: true,
      });

      if (!gen.ok) {
        setDocError(gen.errorMessage || 'Falha ao gerar documento analítico.');
        return;
      }

      const newDoc: SavedAnalyticalDoc = {
        id: `doc-${Date.now()}`,
        title:
          DUCKDB_PRESETS.find((p) => p.id === selectedPresetId)?.label ||
          'Relatório Analítico DuckDB',
        createdAt: new Date().toISOString(),
        authMode: gen.authMode as GeminiAuthMode,
        groundingMode: gen.groundingMode,
        sqlUsed: sqlText,
        markdown: gen.text,
        citations: gen.citations,
      };
      setActiveDoc(newDoc);
      await onSaveAnalyticalDoc(newDoc);
    } finally {
      setGeneratingDoc(false);
    }
  };

  const handleDownloadMarkdown = (doc: SavedAnalyticalDoc) => {
    const blob = new Blob([doc.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.id}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label="Laboratório analítico DuckDB-Wasm e geração de documentos"
      className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 dark:border-[#26334D] pb-4">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-emerald-700 dark:text-[#34D399]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
              Laboratório DuckDB no cliente · Snapshots, Hipóteses &amp; Documentos
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
              Sincroniza <code className="font-mono">chunks</code>,{' '}
              <code className="font-mono">entities_vec_sql</code>,{' '}
              <code className="font-mono">git_commits</code> e{' '}
              <code className="font-mono">error_events</code> no navegador e sintetiza documentos via Gemini ({oauthAuthenticated ? 'OAuth Web prioritário' : 'Proxy servidor ativo'}).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {syncInfo && (
            <span className="font-mono tabular-nums text-slate-600 dark:text-[#93A4BE]">
              {syncInfo.engine} · {syncInfo.syncedRows} reg.
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={runningSql}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#172236]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${runningSql ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Ressincronizar tabelas</span>
          </button>
        </div>
      </div>

      {/* Presets and SQL Editor */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {DUCKDB_PRESETS.map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setSelectedPresetId(preset.id);
                  setSqlText(preset.sql);
                  void handleRunSql(preset.sql);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 dark:bg-[#172236] text-blue-900 dark:text-[#60A5FA]'
                    : 'border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] text-slate-700 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-[#DCE4F0]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          <label htmlFor="duckdb-sql-editor" className="sr-only">
            Consulta SQL no DuckDB local
          </label>
          <textarea
            id="duckdb-sql-editor"
            rows={4}
            value={sqlText}
            onChange={(e) => setSqlText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRunSql()}
                disabled={runningSql}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{runningSql ? 'Executando SQL...' : 'Executar SQL no DuckDB'}</span>
              </button>
              {queryResult && (
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-[#93A4BE]">
                  {queryResult.rows.length} linha(s) · {queryResult.executionMs} ms ({queryResult.engine})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="duckdb-grounding-mode" className="text-xs text-slate-600 dark:text-[#93A4BE]">
                Grounding:
              </label>
              <select
                id="duckdb-grounding-mode"
                value={groundingMode}
                onChange={(e) => setGroundingMode(e.target.value as GroundingMode)}
                className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#DCE4F0]"
              >
                <option value="none">Somente snapshot local</option>
                <option value="search">Google Search</option>
                <option value="maps">Google Maps</option>
              </select>
              <button
                type="button"
                onClick={() => void handleGenerateDoc()}
                disabled={generatingDoc}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{generatingDoc ? 'Sintetizando...' : 'Gerar documento analítico'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {queryResult?.notice && (
        <div className="rounded-lg border border-amber-300/60 dark:border-[#E5A033]/40 bg-amber-50/70 dark:bg-[#172236] px-3 py-2 text-xs text-amber-900 dark:text-[#E5A033]">
          {queryResult.notice}
        </div>
      )}

      {/* Results Table */}
      {queryResult && queryResult.rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#26334D]">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B111E] text-slate-600 dark:text-[#93A4BE] border-b border-slate-200 dark:border-[#26334D]">
              <tr>
                {queryResult.columns.map((col) => (
                  <th key={col} className="px-3 py-2 font-mono font-medium whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#26334D] font-mono tabular-nums">
              {queryResult.rows.slice(0, 20).map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-[#172236]">
                  {queryResult.columns.map((col) => (
                    <td
                      key={col}
                      className="px-3 py-2 text-slate-900 dark:text-[#DCE4F0] max-w-[260px] truncate"
                    >
                      {row[col] === null || row[col] === undefined ? 'NULL' : String(row[col])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {docError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 dark:border-[#F87171]/50 bg-red-50 dark:bg-[#172236] px-3.5 py-2.5 text-xs text-red-800 dark:text-[#F87171]"
        >
          {docError}
        </div>
      )}

      {/* Analytical Document Preview + Saved Snapshots */}
      {activeDoc && (
        <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#26334D] pb-2.5">
            <div className="flex items-center gap-2 text-xs">
              <FileText className="w-4 h-4 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
              <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                {activeDoc.title}
              </span>
              <span className="font-mono text-slate-500 dark:text-[#93A4BE]">
                {activeDoc.authMode === 'oauth_web' ? 'OAuth Web' : 'Proxy Servidor'} ·{' '}
                {formatDateTime(activeDoc.createdAt)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleDownloadMarkdown(activeDoc)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-[#DCE4F0]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportar .md</span>
            </button>
          </div>

          <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 dark:text-[#DCE4F0] leading-relaxed max-h-64 overflow-y-auto">
            {activeDoc.markdown}
          </pre>

          {activeDoc.citations.length > 0 && (
            <div className="border-t border-slate-200 dark:border-[#26334D] pt-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-[#93A4BE]">
                Fontes Grounding ({activeDoc.groundingMode === 'maps' ? 'Google Maps' : 'Google Search'})
              </div>
              <ul className="flex flex-wrap gap-2">
                {activeDoc.citations.map((cit, i) => (
                  <li key={`${cit.uri}-${i}`}>
                    <a
                      href={cit.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-2.5 py-1 text-xs text-blue-700 dark:text-[#60A5FA] hover:underline"
                    >
                      <span>{cit.title}</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
              {activeDoc.groundingMode === 'maps' && (
                <div className="text-[11px] text-slate-500 dark:text-[#93A4BE]">
                  Atribuição: Google Maps
                </div>
              )}
            </div>
          )}

          {savedDocs.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
              <span className="text-slate-500 dark:text-[#93A4BE]">Snapshots salvos:</span>
              {savedDocs.slice(0, 5).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setActiveDoc(d)}
                  className={`rounded border px-2 py-0.5 text-[11px] font-mono ${
                    activeDoc.id === d.id
                      ? 'border-blue-600 text-blue-700 dark:text-[#60A5FA]'
                      : 'border-slate-300 dark:border-[#26334D] text-slate-600 dark:text-[#93A4BE]'
                  }`}
                >
                  {d.id.slice(-6)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
