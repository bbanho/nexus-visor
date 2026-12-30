import { useMemo, useState } from 'react';
import { ArrowRight, Info } from 'lucide-react';
import type { WorkspaceSnapshot } from '../types/nexus';

interface AbstractionsViewProps {
  workspace: WorkspaceSnapshot;
  onOpenPathInExplore: (fsPath: string) => void;
}

const T_TIERS = [
  { id: 'T1', tech: 'Filesystem + ingest_queue', role: 'Origem dos arquivos no disco e fila de ingestão' },
  { id: 'T2', tech: 'PostgreSQL', role: 'Armazenamento relacional de blobs, abstractions e metadados' },
  { id: 'T3', tech: 'pgvector + embedding_cache + Ollama', role: 'Espaço vetorial (768d / halfvec) e cache de embeddings' },
  { id: 'T4', tech: 'Grafo (agent_links)', role: 'Arestas direcionadas entre nós (part_of, depends_on, semantic_bridge, contradicts)' },
  { id: 'T6', tech: 'Histórico temporal', role: 'Versões encadeadas de blobs (version, prev_blob_id, nexus_versions, nexus_diff)' },
];

const L_LEVELS = [
  { dbLevel: 0, id: 'L0', name: 'Raw (Chunk)', desc: 'Texto literal fatiado (~2000 chars)' },
  { dbLevel: 1, id: 'L1', name: 'AST Estrutural', desc: 'Símbolos/esqueleto extraídos via ast-grep' },
  { dbLevel: 2, id: 'L2', name: 'Semântico', desc: 'Resumo semântico gerado por LLM' },
  { dbLevel: 4, id: 'T4-FILE', name: 'File Node (T4 level=4)', desc: 'Nó estrutural de arquivo no grafo T4 — não é L4 cognitivo' },
];

export function AbstractionsView({
  workspace,
  onOpenPathInExplore,
}: AbstractionsViewProps) {
  const [selectedLayerId, setSelectedLayerId] = useState<string>('T4-FILE');
  const levelCounts = useMemo(() => {
    const map = new Map<number, { total: number; embedded: number }>();
    for (const row of workspace.engineOverview?.levels || []) {
      map.set(row.level, { total: row.total, embedded: row.embedded });
    }
    return map;
  }, [workspace.engineOverview?.levels]);

  const entitiesInLayer = useMemo(() => {
    return workspace.entities.filter((e) => e.levelId === selectedLayerId);
  }, [workspace.entities, selectedLayerId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#DCE4F0]">
          Taxonomia Canônica (T × L) e Camadas
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#93A4BE]">
          Separação ortogonal entre <strong>T</strong> (pilha tecnológica) e <strong>L</strong> (abstração cognitiva), com totais globais reais do Postgres.
        </p>
      </div>

      {/* Warning note distinguishing T4 level=4 vs cognitive L4 */}
      <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 dark:border-[#60A5FA]/40 bg-blue-50/70 dark:bg-[#172236] p-3.5 text-xs text-blue-950 dark:text-[#DCE4F0]">
        <Info className="w-4 h-4 text-blue-600 dark:text-[#60A5FA] shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Atenção:</strong> no banco (`public.abstractions`), <code>level=4</code> representa um{' '}
          <strong>File Node</strong> (arquivo físico na hierarquia do grafo <strong>T4</strong>) e{' '}
          <strong>não</strong> o nível cognitivo L4 (padrões emergentes de clusters). L3 corresponde às{' '}
          <code>reflections</code>.
        </span>
      </div>

      {/* T Tiers table */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
          T Tiers — Pilhas Tecnológicas
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#26334D] text-slate-500 dark:text-[#93A4BE]">
                <th className="py-2 pr-3 font-mono">Tier</th>
                <th className="py-2 pr-3">Tecnologia</th>
                <th className="py-2">Papel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#26334D]">
              {T_TIERS.map((t) => (
                <tr key={t.id}>
                  <td className="py-2 pr-3 font-mono font-bold text-blue-700 dark:text-[#60A5FA]">
                    {t.id}
                  </td>
                  <td className="py-2 pr-3 font-mono text-slate-900 dark:text-[#DCE4F0]">{t.tech}</td>
                  <td className="py-2 text-slate-600 dark:text-[#93A4BE]">{t.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* L Levels global DB counts */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
          Camadas em public.abstractions (totais globais do banco)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {L_LEVELS.map((lvl) => {
            const counts = levelCounts.get(lvl.dbLevel);
            const active = selectedLayerId === lvl.id;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setSelectedLayerId(lvl.id)}
                className={`text-left rounded-xl border p-4 space-y-1.5 transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-[#172236]'
                    : 'border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] hover:border-blue-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-blue-700 dark:text-[#60A5FA]">
                    {lvl.id}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    db level={lvl.dbLevel}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  {lvl.name}
                </div>
                <div className="text-xl font-bold font-mono text-slate-900 dark:text-[#DCE4F0]">
                  {counts?.total ?? 0}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                  {counts?.embedded ?? 0} com embedding (T3)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-[#93A4BE]">{lvl.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Entities in selected layer from current workspace sample */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Entidades na amostra atual — {selectedLayerId} ({entitiesInLayer.length})
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-[#93A4BE]">
            Clique para abrir chunks e vizinhança T4 no Explorador
          </span>
        </div>

        {entitiesInLayer.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-[#93A4BE]">
            Nenhum blob da amostra recente está estacionado nesta camada. Use a busca no Explorador para inspecionar qualquer caminho.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#26334D]">
            {entitiesInLayer.map((ent) => (
              <div
                key={ent.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-slate-900 dark:text-[#DCE4F0] break-all">
                    {ent.path}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-[#93A4BE]">
                    {ent.summary}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPathInExplore(ent.path)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#26334D] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-[#DCE4F0] hover:border-blue-500 shrink-0"
                >
                  <span>Abrir no Explorador</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
