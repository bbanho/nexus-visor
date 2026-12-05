import { useMemo, useState } from 'react';
import {
  buildQuantaWalkSubgraph,
  computeIrHubRoute,
  type IrFormatId,
} from '../../utils/causalEngine';

const FORMAT_COORDS: Record<IrFormatId, { x: number; y: number; label: string; color: string }> = {
  interactions: { x: 250, y: 112, label: 'interactions (Hub IR)', color: '#34D399' },
  openai: { x: 88, y: 48, label: 'openai', color: '#60A5FA' },
  gemini: { x: 412, y: 48, label: 'gemini', color: '#A78BFA' },
  antigravity: { x: 250, y: 196, label: 'antigravity', color: '#E5A033' },
};

export function ArchitectureDiagrams({ showFormalBijection }: { showFormalBijection: boolean }) {
  const [srcFormat, setSrcFormat] = useState<IrFormatId>('openai');
  const [dstFormat, setDstFormat] = useState<IrFormatId>('gemini');

  const [walkDepth, setWalkDepth] = useState<1 | 2 | 3>(2);
  const [allowedRelations, setAllowedRelations] = useState<
    Array<'part_of' | 'semantic_bridge' | 'governs'>
  >(['part_of', 'semantic_bridge']);

  const [commutativePath, setCommutativePath] = useState<'sql_first' | 'vector_first'>('sql_first');

  const irRoute = useMemo(() => computeIrHubRoute(srcFormat, dstFormat), [srcFormat, dstFormat]);
  const walkNodes = useMemo(
    () => buildQuantaWalkSubgraph(walkDepth, allowedRelations),
    [walkDepth, allowedRelations],
  );

  const toggleRelation = (rel: 'part_of' | 'semantic_bridge' | 'governs') => {
    setAllowedRelations((prev) =>
      prev.includes(rel) ? prev.filter((item) => item !== rel) : [...prev, rel],
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. M+N IR Hub Star Diagram */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 dark:border-[#26334D] pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
              Hub de Transcodificação M + N (transcode_ir)
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
              {irRoute.collapsedComplexityNote}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-slate-700 dark:text-[#DCE4F0]">
              <span>Origem:</span>
              <select
                aria-label="Formato de origem IR"
                value={srcFormat}
                onChange={(e) => setSrcFormat(e.target.value as IrFormatId)}
                className="rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2 py-1 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
              >
                <option value="openai">openai</option>
                <option value="gemini">gemini</option>
                <option value="antigravity">antigravity</option>
                <option value="interactions">interactions</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-slate-700 dark:text-[#DCE4F0]">
              <span>Destino:</span>
              <select
                aria-label="Formato de destino IR"
                value={dstFormat}
                onChange={(e) => setDstFormat(e.target.value as IrFormatId)}
                className="rounded-md border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2 py-1 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
              >
                <option value="gemini">gemini</option>
                <option value="openai">openai</option>
                <option value="antigravity">antigravity</option>
                <option value="interactions">interactions</option>
              </select>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 min-w-0">
            <svg
              viewBox="0 0 500 232"
              className="w-full h-56 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]"
              role="img"
              aria-label={`Diagrama em estrela do Hub IR de ${srcFormat} para ${dstFormat}`}
            >
              {(['openai', 'gemini', 'antigravity'] as const).map((spoke) => {
                const isActive = irRoute.hops.includes(spoke);
                const pt = FORMAT_COORDS[spoke];
                const hub = FORMAT_COORDS.interactions;
                return (
                  <line
                    key={spoke}
                    x1={pt.x}
                    y1={pt.y}
                    x2={hub.x}
                    y2={hub.y}
                    stroke={isActive ? pt.color : '#334155'}
                    strokeWidth={isActive ? 3 : 1.5}
                    strokeDasharray={isActive ? undefined : '4 4'}
                  />
                );
              })}

              {(Object.keys(FORMAT_COORDS) as IrFormatId[]).map((id) => {
                const node = FORMAT_COORDS[id];
                const isSelected = irRoute.hops.includes(id);
                return (
                  <g key={id}>
                    <rect
                      x={node.x - 88}
                      y={node.y - 18}
                      width={176}
                      height={36}
                      rx={8}
                      className="fill-white dark:fill-[#172236]"
                      stroke={isSelected ? node.color : '#334155'}
                      strokeWidth={isSelected ? 2.2 : 1.2}
                    />
                    <text
                      x={node.x}
                      y={node.y + 4}
                      textAnchor="middle"
                      className="fill-slate-900 dark:fill-[#DCE4F0] text-[11px] font-mono font-semibold"
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="lg:col-span-7 min-w-0 overflow-x-auto max-w-full rounded-lg border border-slate-200 dark:border-[#26334D]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#0B111E] text-slate-600 dark:text-[#93A4BE] border-b border-slate-200 dark:border-[#26334D]">
                <tr>
                  <th className="px-3 py-2 font-medium">src_path</th>
                  <th className="px-3 py-2 font-medium">dst_path</th>
                  <th className="px-3 py-2 font-medium">transform_fwd</th>
                  <th className="px-3 py-2 font-medium">transform_inv</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#26334D] font-mono">
                {irRoute.mappings.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-slate-500 dark:text-[#93A4BE]">
                      Hub canônico selecionado como origem e destino (0 transformações necessárias).
                    </td>
                  </tr>
                ) : (
                  irRoute.mappings.map((m, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 text-slate-800 dark:text-[#DCE4F0]">{m.srcPath}</td>
                      <td className="px-3 py-2 text-blue-700 dark:text-blue-400">{m.dstPath}</td>
                      <td className="px-3 py-2 text-emerald-700 dark:text-emerald-400">{m.fwdOp}</td>
                      <td className="px-3 py-2 text-amber-700 dark:text-amber-400">{m.invOp}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 2. O Problema dos Nulos -> quanta(k,v) + walk.rs */}
      <section className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 dark:border-[#26334D] pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
              Colapso de Nulos: quanta(k, v JSONB) + walk.rs sob demanda
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
              Elimina 12 colunas NULL de blobs; recursão controlada na query até MAX_WALK_DEPTH = 3.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-100 dark:bg-[#0B111E] p-1">
              {([1, 2, 3] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setWalkDepth(d)}
                  className={`px-2.5 py-1 rounded-md font-mono whitespace-nowrap ${
                    walkDepth === d
                      ? 'bg-white dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0] border border-slate-200 dark:border-[#3A4D73]'
                      : 'text-slate-600 dark:text-[#93A4BE]'
                  }`}
                >
                  depth={d}
                </button>
              ))}
            </div>
            {(
              [
                ['part_of', 'part_of'],
                ['semantic_bridge', 'semantic_bridge'],
                ['governs', 'governs'],
              ] as const
            ).map(([rel, label]) => {
              const active = allowedRelations.includes(rel);
              return (
                <button
                  key={rel}
                  type="button"
                  onClick={() => toggleRelation(rel)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 rounded-md border font-mono text-xs whitespace-nowrap ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-[#26334D] text-slate-500 dark:text-[#93A4BE]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="md:col-span-5 min-w-0 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-red-700 dark:text-[#F87171]">
                Antes: blobs (12 cols NULL)
              </span>
              <span className="font-mono text-emerald-700 dark:text-[#34D399]">
                Agora: quanta (2 NOT NULL)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              <div className="rounded border border-red-300/60 dark:border-red-500/30 p-2 text-slate-700 dark:text-[#93A4BE]">
                <div>project: NULL</div>
                <div>prev_blob: NULL</div>
                <div>ast_parsed: NULL</div>
              </div>
              <div className="rounded border border-emerald-400/60 dark:border-emerald-500/40 p-2 text-slate-900 dark:text-[#DCE4F0]">
                <div>k: TEXT PK</div>
                <div>v: JSONB NOT NULL</div>
                <div>agent_links: arestas</div>
              </div>
            </div>
          </div>

          <div className="md:col-span-7 min-w-0 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F0]">
              Subgrafo expandido por walk.rs ({walkNodes.length} nós até profundidade {walkDepth})
            </div>
            <ul className="space-y-1.5">
              {walkNodes.map((n) => (
                <li
                  key={n.key}
                  className="flex items-center justify-between gap-3 rounded border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#172236] px-3 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-blue-700 dark:text-blue-400 shrink-0">
                      d={n.depth}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-[#93A4BE] shrink-0">
                      {n.relation}
                    </span>
                    <span className="font-medium text-slate-900 dark:text-[#DCE4F0] truncate">
                      {n.targetLabel}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                    -{n.nullableEliminated} NULLs
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 3. ADR-027 Commutative State Square (revealed in Topology depth) */}
      {showFormalBijection && (
        <section className="min-w-0 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Diagrama Comutativo ADR-027 · Bijeção M = R × R^n
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
                Invariante UUID(t) ≡ PointID(v): Migration SQL e rotação ortogonal W ∈ SO(n) convergem ao mesmo ponto (t₂, v₂).
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-100 dark:bg-[#0B111E] p-1 self-start">
              <button
                type="button"
                onClick={() => setCommutativePath('sql_first')}
                className={`px-2.5 py-1 text-xs font-mono rounded-md ${
                  commutativePath === 'sql_first'
                    ? 'bg-white dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0] border border-slate-200 dark:border-[#3A4D73]'
                    : 'text-slate-600 dark:text-[#93A4BE]'
                }`}
              >
                Rota SQL → W
              </button>
              <button
                type="button"
                onClick={() => setCommutativePath('vector_first')}
                className={`px-2.5 py-1 text-xs font-mono rounded-md ${
                  commutativePath === 'vector_first'
                    ? 'bg-white dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0] border border-slate-200 dark:border-[#3A4D73]'
                    : 'text-slate-600 dark:text-[#93A4BE]'
                }`}
              >
                Rota L0/L2 → SQL
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <svg
              viewBox="0 0 640 200"
              className="w-full min-w-[500px] h-48 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]"
              role="img"
              aria-label="Diagrama comutativo ADR-027 entre espaço relacional SQL e espaço vetorial SO(n)"
            >
              {/* Top horizontal: SQL Migration */}
              <line
                x1={165}
                y1={46}
                x2={475}
                y2={46}
                stroke={commutativePath === 'sql_first' ? '#60A5FA' : '#475569'}
                strokeWidth={commutativePath === 'sql_first' ? 3 : 1.5}
              />
              <text
                x={320}
                y={34}
                textAnchor="middle"
                className="fill-blue-700 dark:fill-blue-400 text-[11px] font-mono"
              >
                Migration Relacional (SQL)
              </text>

              {/* Right vertical: Enrichment */}
              <line
                x1={520}
                y1={66}
                x2={520}
                y2={138}
                stroke={commutativePath === 'sql_first' ? '#34D399' : '#475569'}
                strokeWidth={commutativePath === 'sql_first' ? 3 : 1.5}
              />
              <text
                x={532}
                y={104}
                className="fill-emerald-700 dark:fill-emerald-400 text-[10px] font-mono"
              >
                L0/L1→L2
              </text>

              {/* Left vertical: Enrichment */}
              <line
                x1={120}
                y1={66}
                x2={120}
                y2={138}
                stroke={commutativePath === 'vector_first' ? '#A78BFA' : '#475569'}
                strokeWidth={commutativePath === 'vector_first' ? 3 : 1.5}
              />
              <text
                x={26}
                y={104}
                className="fill-violet-700 dark:fill-violet-400 text-[10px] font-mono"
              >
                Enriquec. L2
              </text>

              {/* Bottom horizontal: Linear Transform W */}
              <line
                x1={165}
                y1={158}
                x2={475}
                y2={158}
                stroke={commutativePath === 'vector_first' ? '#34D399' : '#475569'}
                strokeWidth={commutativePath === 'vector_first' ? 3 : 1.5}
              />
              <text
                x={320}
                y={182}
                textAnchor="middle"
                className="fill-emerald-700 dark:fill-emerald-400 text-[11px] font-mono"
              >
                Transformação Linear W ∈ SO(n) · Contração γ = 0,1295
              </text>

              {/* 4 Corner State Nodes */}
              {[
                { x: 120, y: 46, label: '(t₁, v₁)', accent: '#E5A033' },
                { x: 520, y: 46, label: '(t₂, v₁)', accent: '#60A5FA' },
                { x: 120, y: 158, label: '(t₁, v₂)', accent: '#A78BFA' },
                { x: 520, y: 158, label: '(t₂, v₂) ★', accent: '#34D399' },
              ].map((pt) => (
                <g key={pt.label}>
                  <rect
                    x={pt.x - 46}
                    y={pt.y - 18}
                    width={92}
                    height={36}
                    rx={6}
                    className="fill-white dark:fill-[#172236]"
                    stroke={pt.accent}
                    strokeWidth={1.8}
                  />
                  <text
                    x={pt.x}
                    y={pt.y + 4}
                    textAnchor="middle"
                    className="fill-slate-900 dark:fill-[#DCE4F0] text-[12px] font-mono font-semibold"
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </section>
      )}
    </div>
  );
}
