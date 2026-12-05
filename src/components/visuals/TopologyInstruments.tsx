import { useMemo, useState } from 'react';
import { KNOWLEDGE_RADAR_SECTORS } from '../../data/nvisorDomainData';
import {
  computeBoundaryConcentration,
  computeHamiltonianVsCosineCurve,
  computePprFlow,
} from '../../utils/causalEngine';

const FINITUDE_GAUGES = [
  { label: 'Max Rounds', value: '3', ratio: 0.75, note: 'Fast-fail', color: '#E5A033' },
  { label: 'Atenção', value: 'Monot.', ratio: 0.62, note: 'Orçamento fixo', color: '#60A5FA' },
  { label: 'Consenso ε', value: '0.35', ratio: 0.35, note: 'Limiar Bêra', color: '#34D399' },
  { label: 'Teto Prompt', value: '4k ch', ratio: 0.8, note: 'Corte C4', color: '#A78BFA' },
];

export function TopologyInstruments() {
  const [selectedSectorId, setSelectedSectorId] = useState<string>(
    KNOWLEDGE_RADAR_SECTORS[2].id,
  );
  const [hoverDeltaIdx, setHoverDeltaIdx] = useState<number>(8);
  const [gravityEnabled, setGravityEnabled] = useState<boolean>(true);
  const [dimension, setDimension] = useState<number>(128);

  const stressCurve = useMemo(() => computeHamiltonianVsCosineCurve(0.08, 1.0), []);
  const pprState = useMemo(() => computePprFlow(gravityEnabled), [gravityEnabled]);
  const boundaryData = useMemo(
    () => computeBoundaryConcentration([2, 16, 64, dimension, 768], 0.08),
    [dimension],
  );
  const activeBoundary = boundaryData[3];
  const activeStressPoint = stressCurve[hoverDeltaIdx] || stressCurve[8];
  const activeSector =
    KNOWLEDGE_RADAR_SECTORS.find((s) => s.id === selectedSectorId) ||
    KNOWLEDGE_RADAR_SECTORS[0];

  // Polar Radar helper
  const cx = 135;
  const cy = 122;
  const radius = 84;
  const toPoint = (idx: number, val: number) => {
    const angle = (Math.PI * 2 * idx) / KNOWLEDGE_RADAR_SECTORS.length - Math.PI / 2;
    const r = Math.min(1, val / 0.6) * radius;
    return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
  };

  const agentAPoly = KNOWLEDGE_RADAR_SECTORS.map((s, i) => toPoint(i, s.agentADelta)).join(' ');
  const agentBPoly = KNOWLEDGE_RADAR_SECTORS.map((s, i) => toPoint(i, s.agentBDelta)).join(' ');
  const epsPoly = KNOWLEDGE_RADAR_SECTORS.map((s, i) => toPoint(i, s.epsilonLimit)).join(' ');

  return (
    <div className="space-y-6">
      {/* Row 1: Knowledge Radar + Hamiltonian vs Cosine */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Knowledge Radar */}
        <section className="min-w-0 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Radar de Conhecimento · Fronteira Epistêmica (∂² = 0)
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE]">
                Mapeia Δ(Agente A, Agente B) contra o contorno ε = 0,35 sem transitividade cega.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <svg
              viewBox="0 0 270 245"
              className="sm:col-span-7 w-full h-56 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]"
              role="img"
              aria-label="Radar polar de lacunas epistêmicas entre agentes NEXUS"
            >
              {[0.25, 0.5, 0.75, 1].map((ring) => (
                <circle
                  key={ring}
                  cx={cx}
                  cy={cy}
                  r={radius * ring}
                  fill="none"
                  stroke="#334155"
                  strokeWidth="0.8"
                  strokeDasharray="3 3"
                />
              ))}
              {KNOWLEDGE_RADAR_SECTORS.map((sec, idx) => {
                const angle =
                  (Math.PI * 2 * idx) / KNOWLEDGE_RADAR_SECTORS.length - Math.PI / 2;
                const x2 = cx + radius * Math.cos(angle);
                const y2 = cy + radius * Math.sin(angle);
                const lx = cx + (radius + 18) * Math.cos(angle);
                const ly = cy + (radius + 14) * Math.sin(angle);
                return (
                  <g
                    key={sec.id}
                    onClick={() => setSelectedSectorId(sec.id)}
                    className="cursor-pointer"
                  >
                    <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="#475569" strokeWidth="1" />
                    <circle
                      cx={x2}
                      cy={y2}
                      r={sec.epistemicHole ? 4.5 : 3}
                      fill={sec.epistemicHole ? '#F87171' : '#34D399'}
                    />
                    <text
                      x={lx}
                      y={ly}
                      textAnchor="middle"
                      className="fill-slate-700 dark:fill-[#DCE4F0] text-[8.5px] font-mono"
                    >
                      {sec.axis.split(' ')[0]}
                    </text>
                  </g>
                );
              })}

              <polygon
                points={epsPoly}
                fill="none"
                stroke="#E5A033"
                strokeWidth="1.4"
                strokeDasharray="4 3"
              />
              <polygon
                points={agentAPoly}
                fill="#60A5FA"
                fillOpacity="0.2"
                stroke="#60A5FA"
                strokeWidth="1.8"
              />
              <polygon
                points={agentBPoly}
                fill="#34D399"
                fillOpacity="0.16"
                stroke="#34D399"
                strokeWidth="1.6"
              />
            </svg>

            <div className="sm:col-span-5 space-y-2 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-3 space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
                  {activeSector.axis}
                </div>
                <div className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
                  Agente A: {activeSector.agentADelta.toFixed(2)}
                </div>
                <div className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  Agente B: {activeSector.agentBDelta.toFixed(2)}
                </div>
                <div
                  className={
                    activeSector.epistemicHole
                      ? 'font-semibold text-red-600 dark:text-[#F87171]'
                      : 'text-emerald-700 dark:text-[#34D399]'
                  }
                >
                  {activeSector.epistemicHole
                    ? '▲ Buraco epistêmico (d > ε)'
                    : '● Contorno estável'}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {KNOWLEDGE_RADAR_SECTORS.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setSelectedSectorId(sec.id)}
                    className={`px-2 py-1 rounded border text-[11px] font-mono ${
                      sec.id === activeSector.id
                        ? 'border-blue-500 bg-blue-50 dark:bg-[#172236] text-slate-900 dark:text-[#DCE4F0]'
                        : 'border-slate-200 dark:border-[#26334D] text-slate-600 dark:text-[#93A4BE]'
                    }`}
                  >
                    {sec.axis.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Hamiltonian vs Cosine Curve */}
        <section className="min-w-0 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Estresse Hamiltoniano (H_ust) vs. Cosseno (H_py)
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE]">
                Inclinação ativa acima de δ vs. platô morto do cosseno em Δ → 0.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-800 dark:text-[#DCE4F0]">
              Δ={activeStressPoint.delta.toFixed(2)} · H_ust={activeStressPoint.hamiltonianStress.toFixed(3)} · Cos={activeStressPoint.cosineStress.toFixed(3)}
            </div>
          </div>

          <svg
            viewBox="0 0 420 185"
            className="w-full h-44 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]"
            role="img"
            aria-label="Curva comparativa entre estresse Hamiltoniano H_ust e distância de Cosseno"
          >
            {/* Axes */}
            <line x1={38} y1={155} x2={400} y2={155} stroke="#475569" strokeWidth="1" />
            <line x1={38} y1={20} x2={38} y2={155} stroke="#475569" strokeWidth="1" />

            {/* Cosine curve (dashed violet) */}
            <polyline
              fill="none"
              stroke="#A78BFA"
              strokeWidth="2"
              strokeDasharray="5 3"
              points={stressCurve
                .map((p, i) => `${38 + i * 18},${155 - p.cosineStress * 95}`)
                .join(' ')}
            />

            {/* Hamiltonian curve (solid emerald) */}
            <polyline
              fill="none"
              stroke="#34D399"
              strokeWidth="2.4"
              points={stressCurve
                .map((p, i) => `${38 + i * 18},${155 - p.hamiltonianStress * 95}`)
                .join(' ')}
            />

            {/* Crosshair */}
            <line
              x1={38 + hoverDeltaIdx * 18}
              y1={20}
              x2={38 + hoverDeltaIdx * 18}
              y2={155}
              stroke="#E5A033"
              strokeWidth="1.2"
              strokeDasharray="3 2"
            />
            <circle
              cx={38 + hoverDeltaIdx * 18}
              cy={155 - activeStressPoint.hamiltonianStress * 95}
              r={4.5}
              fill="#34D399"
            />
            <circle
              cx={38 + hoverDeltaIdx * 18}
              cy={155 - activeStressPoint.cosineStress * 95}
              r={4}
              fill="#A78BFA"
            />

            <text x={44} y={32} className="fill-emerald-600 dark:fill-[#34D399] text-[10px] font-mono">
              — H_ust (sensível após δ)
            </text>
            <text x={205} y={32} className="fill-violet-600 dark:fill-[#A78BFA] text-[10px] font-mono">
              -- Cosseno (platô Δ→0)
            </text>
          </svg>

          <div className="flex items-center gap-3 text-xs">
            <label htmlFor="delta-scrubber" className="text-slate-600 dark:text-[#93A4BE] shrink-0">
              Medir Δ:
            </label>
            <input
              id="delta-scrubber"
              type="range"
              min={0}
              max={20}
              value={hoverDeltaIdx}
              onChange={(e) => setHoverDeltaIdx(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>
        </section>
      </div>

      {/* Row 2: PPR Asymmetry Toggle + Poincaré vs Cartesian & Finitude 4 Gauges */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* PPR Gravity Edges */}
        <section className="lg:col-span-6 min-w-0 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Fluxo PPR Direcionado & Arestas de Gravidade
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE]">
                Assimetria H(A→B) ≠ H(B→A): sem gravidade, L4 (M=10⁴) vira sumidouro.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGravityEnabled((v) => !v)}
              aria-pressed={gravityEnabled}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 ${
                gravityEnabled
                  ? 'border-emerald-500/60 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : 'border-red-500/60 bg-red-50 dark:bg-red-500/15 text-red-800 dark:text-[#F87171]'
              }`}
            >
              {gravityEnabled ? '● Gravidade Bidirecional Ativa' : '▲ Modo Sumidouro L4'}
            </button>
          </div>

          <div className="space-y-2.5">
            {pprState.nodes.map((node) => {
              const energy = gravityEnabled
                ? node.energyWithGravity
                : node.energyWithoutGravity;
              const isSink = !gravityEnabled && node.id === 'L4';
              return (
                <div key={node.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-800 dark:text-[#DCE4F0]">
                      {node.label}{' '}
                      <span className="text-slate-500 dark:text-[#93A4BE]">
                        (M={node.mass})
                      </span>
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        isSink
                          ? 'text-red-600 dark:text-[#F87171]'
                          : 'text-emerald-700 dark:text-[#34D399]'
                      }`}
                    >
                      {Math.round(energy * 100)}% fluxo
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded bg-slate-100 dark:bg-[#0B111E] overflow-hidden border border-slate-200 dark:border-[#26334D]">
                    <div
                      className={`h-full transition-all ${
                        isSink ? 'bg-red-500 dark:bg-[#F87171]' : 'bg-blue-600 dark:bg-[#60A5FA]'
                      }`}
                      style={{ width: `${Math.min(100, Math.round(energy * 130))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Poincaré vs Cartesian + 4 Finitude Radial Gauges */}
        <section className="lg:col-span-6 min-w-0 rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
                Disco de Poincaré (B^k) & Finitude por Design
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#93A4BE]">
                Concentração cartesiana na borda vs. fronteira hiperbólica no infinito.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-800 dark:text-[#DCE4F0]">
              d={dimension} · Borda R^d: {(activeBoundary.cartesianBoundaryRatio * 100).toFixed(1)}%
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <label htmlFor="poincare-dim-slider" className="text-slate-600 dark:text-[#93A4BE] shrink-0">
              Dimensão d:
            </label>
            <input
              id="poincare-dim-slider"
              type="range"
              min={2}
              max={768}
              step={2}
              value={dimension}
              onChange={(e) => setDimension(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
          </div>

          {/* 4 Radial Cockpit Gauges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            {FINITUDE_GAUGES.map((g) => {
              const r = 24;
              const circ = 2 * Math.PI * r;
              const offset = circ * (1 - g.ratio);
              return (
                <div
                  key={g.label}
                  className="rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-2.5 flex flex-col items-center text-center"
                >
                  <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
                    <circle
                      cx="32"
                      cy="32"
                      r={r}
                      fill="none"
                      stroke="#26334D"
                      strokeWidth="5"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r={r}
                      fill="none"
                      stroke={g.color}
                      strokeWidth="5"
                      strokeDasharray={circ}
                      strokeDashoffset={offset}
                      strokeLinecap="round"
                      transform="rotate(-90 32 32)"
                    />
                    <text
                      x="32"
                      y="36"
                      textAnchor="middle"
                      className="fill-slate-900 dark:fill-[#DCE4F0] text-[10px] font-mono font-semibold"
                    >
                      {g.value}
                    </text>
                  </svg>
                  <div className="text-[11px] font-semibold text-slate-900 dark:text-[#DCE4F0] mt-1">
                    {g.label}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-[#93A4BE]">{g.note}</div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
