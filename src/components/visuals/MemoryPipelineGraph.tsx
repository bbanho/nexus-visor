import { useMemo, useState } from 'react';
import type {
  ChunkStatus,
  HideThoughtsState,
  MemoryLayer,
  NexusChunk,
  NvisorDepthMode,
} from '../../types/nexus';

interface MemoryPipelineGraphProps {
  chunks: NexusChunk[];
  chunkStatuses: Record<string, ChunkStatus>;
  depth: NvisorDepthMode;
  selectedLayer: MemoryLayer | 'ALL';
  onSelectLayer: (layer: MemoryLayer | 'ALL') => void;
}

const LAYER_META: {
  id: MemoryLayer;
  title: string;
  subtitle: string;
  color: string;
  equation: string;
  shapeLabel: string;
}[] = [
  {
    id: 'T1',
    title: 'T1 · Solo Físico',
    subtitle: 'SHA-256 em disco',
    color: '#E5A033',
    equation: 'H(blob) = SHA-256',
    shapeLabel: 'Hexágono',
  },
  {
    id: 'T2',
    title: 'T2 · Âncora Quanta',
    subtitle: 'Postgres (k, v) & L0–L4',
    color: '#60A5FA',
    equation: 'UUID(t) ≡ PointID(v)',
    shapeLabel: 'Retângulo',
  },
  {
    id: 'T3',
    title: 'T3 · GPS Vetorial',
    subtitle: 'Qdrant R^768 & Hub IR',
    color: '#A78BFA',
    equation: 't₁ ⋈_ε t₂ ⇔ ‖Δv‖ < ε',
    shapeLabel: 'Losango',
  },
  {
    id: 'T4',
    title: 'T4 · Mapa Topológico',
    subtitle: 'H_ust, PPR & Poincaré',
    color: '#34D399',
    equation: '∂² = 0 · γ < 1,0',
    shapeLabel: 'Círculo',
  },
];

const MIDDLEWARE_STAGES = [
  { id: 'metrics', label: 'metrics', role: 'Mede tokens pré-strip' },
  { id: 'logging', label: 'logging', role: 'Audita evento sem vazar' },
  { id: 'transform', label: 'transform', role: 'Carimba hide_thoughts' },
  { id: 'display', label: 'display', role: 'Único ponto que remove thoughts' },
  { id: 'error', label: 'error', role: 'Envelope canônico' },
];

export function MemoryPipelineGraph({
  chunks,
  chunkStatuses,
  depth,
  selectedLayer,
  onSelectLayer,
}: MemoryPipelineGraphProps) {
  const [hideThoughts, setHideThoughts] = useState<HideThoughtsState>('none');

  const layerStats = useMemo(() => {
    return LAYER_META.map((meta) => {
      const items = chunks.filter((c) => c.layer === meta.id);
      const processed = items.filter((c) => {
        const st = chunkStatuses[c.id] || c.defaultStatus;
        return st === 'processed' || st === 'mitigated';
      }).length;
      const culprits = items.filter(
        (c) => (chunkStatuses[c.id] || c.defaultStatus) === 'culprit',
      ).length;
      return { ...meta, total: items.length, processed, culprits };
    });
  }, [chunks, chunkStatuses]);

  const policyOutcome =
    hideThoughts === 'false'
      ? 'Exposição explícita (sobrepõe default_hide=True)'
      : hideThoughts === 'true'
        ? 'Removido em display (content intacto)'
        : 'Não definido → pipeline aplica default_hide';

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Grafo colorido do pipeline de memória (T1 → T2 → T3 → T4)
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
            Clique em qualquer etapa para filtrar os chunks da camada; cores associadas a formas e rótulos textuais.
          </p>
        </div>
        {selectedLayer !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectLayer('ALL')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Mostrar todas as camadas
          </button>
        )}
      </div>

      {/* Main Color-Coded Pipeline Graph */}
      <div className="overflow-x-auto max-w-full">
        <svg
          viewBox="0 0 888 176"
          className="w-full min-w-[660px] h-44 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]"
          role="img"
          aria-label="Diagrama colorido das camadas T1, T2, T3 e T4 do NEXUS"
        >
          {/* Connecting directed edges */}
          {[0, 1, 2].map((idx) => {
            const x1 = 16 + idx * 222 + 190;
            const x2 = x1 + 32;
            return (
              <g key={`edge-${idx}`}>
                <line
                  x1={x1}
                  y1={84}
                  x2={x2}
                  y2={84}
                  stroke="#64748B"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
                <polygon points={`${x2},84 ${x2 - 8},79 ${x2 - 8},89`} fill="#64748B" />
              </g>
            );
          })}

          {layerStats.map((node, idx) => {
            const x = 16 + idx * 222;
            const isSelected = selectedLayer === node.id;
            const hasCulprit = node.culprits > 0;
            const strokeColor = hasCulprit ? '#F87171' : node.color;

            return (
              <g
                key={node.id}
                onClick={() => onSelectLayer(isSelected ? 'ALL' : node.id)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={24}
                  width={190}
                  height={122}
                  rx={10}
                  className="fill-white dark:fill-[#172236]"
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                />
                {/* Top color band */}
                <rect x={x} y={24} width={190} height={8} rx={4} fill={strokeColor} />

                {/* Distinct shape marker per layer (never hue-only) */}
                {node.id === 'T1' && (
                  <polygon
                    points={`${x + 22},49 ${x + 28},53 ${x + 28},60 ${x + 22},64 ${x + 16},60 ${x + 16},53`}
                    fill={strokeColor}
                  />
                )}
                {node.id === 'T2' && (
                  <rect x={x + 16} y={50} width={12} height={12} rx={2} fill={strokeColor} />
                )}
                {node.id === 'T3' && (
                  <polygon
                    points={`${x + 22},48 ${x + 29},56 ${x + 22},64 ${x + 15},56`}
                    fill={strokeColor}
                  />
                )}
                {node.id === 'T4' && <circle cx={x + 22} cy={56} r={6} fill={strokeColor} />}

                <text
                  x={x + 36}
                  y={60}
                  className="fill-slate-900 dark:fill-[#DCE4F0] text-[12px] font-semibold"
                >
                  {node.title}
                </text>
                <text
                  x={x + 14}
                  y={80}
                  className="fill-slate-600 dark:fill-[#93A4BE] text-[10px]"
                >
                  {node.subtitle}
                </text>
                <text
                  x={x + 14}
                  y={102}
                  className="fill-slate-800 dark:fill-[#DCE4F0] text-[11px] font-mono tabular-nums"
                >
                  {node.processed}/{node.total} concluídos
                </text>
                <text
                  x={x + 14}
                  y={120}
                  className={
                    hasCulprit
                      ? 'fill-red-600 dark:fill-[#F87171] text-[10px] font-semibold'
                      : 'fill-slate-500 dark:fill-[#93A4BE] text-[10px]'
                  }
                >
                  {hasCulprit ? `▲ ${node.culprits} chunk culpado` : '● Nominal'}
                </text>
                {depth === 'topology' && (
                  <text
                    x={x + 14}
                    y={137}
                    className="fill-slate-500 dark:fill-[#93A4BE] text-[9.5px] font-mono"
                  >
                    {node.equation}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Layer + Topology depth adds live Hexagonal + Quanta Middleware Pipeline */}
      {depth !== 'simple' && (
        <div className="border-t border-slate-200 dark:border-[#26334D] pt-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Pipeline Hexagonal Quanta · Enriquecimento Passivo (ADR-033)
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE]">
                {policyOutcome}
              </p>
            </div>
            <div
              role="group"
              aria-label="Controle tri-estado hide_thoughts"
              className="inline-flex flex-wrap max-w-full items-center gap-1 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-100 dark:bg-[#0B111E] p-1 self-start"
            >
              {(
                [
                  ['none', 'hide_thoughts: None'],
                  ['true', 'True (ocultar)'],
                  ['false', 'False (expor)'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setHideThoughts(val)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    hideThoughts === val
                      ? 'bg-white dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0] shadow-xs border border-slate-200 dark:border-[#3A4D73]'
                      : 'text-slate-600 dark:text-[#93A4BE] hover:text-slate-900 dark:hover:text-[#DCE4F0]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            {MIDDLEWARE_STAGES.map((stage, idx) => {
              const isTransform = stage.id === 'transform';
              const isDisplay = stage.id === 'display';
              const activeHighlight =
                (isTransform && hideThoughts === 'none') ||
                (isDisplay && hideThoughts !== 'none');

              return (
                <div
                  key={stage.id}
                  className={`rounded-lg border px-3 py-2.5 text-xs ${
                    activeHighlight
                      ? 'border-blue-500/70 bg-blue-50/70 dark:bg-[#172236]'
                      : 'border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]'
                  }`}
                >
                  <div className="font-mono font-semibold text-slate-900 dark:text-[#DCE4F0]">
                    {idx + 1}. {stage.label}
                  </div>
                  <div className="text-slate-600 dark:text-[#93A4BE] mt-0.5">
                    {isDisplay && hideThoughts === 'false'
                      ? 'Preserva thoughts no nó'
                      : isDisplay && hideThoughts === 'true'
                        ? 'Remove thoughts (content intacto)'
                        : stage.role}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
