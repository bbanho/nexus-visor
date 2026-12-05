import { useMemo, useState } from 'react';
import { GitBranch, GitCommit, Layers } from 'lucide-react';
import type { GitCommitNode, IntermediateCommitProposal } from '../../types/nexus';
import { formatShortDate } from '../../utils/formatters';
import { buildGitTimelineWithMnc } from '../../utils/gitCausalGraph';

interface GitTreeTimelineProps {
  baseCommits: GitCommitNode[];
  appliedProposals: Record<string, IntermediateCommitProposal>;
  highlightedCommitHash?: string;
  onSelectCommitChunk?: (chunkId: string) => void;
}

const BRANCH_COLORS = ['#60A5FA', '#A78BFA', '#34D399', '#E5A033'];

export function GitTreeTimeline({
  baseCommits,
  appliedProposals,
  highlightedCommitHash,
  onSelectCommitChunk,
}: GitTreeTimelineProps) {
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [selectedHash, setSelectedHash] = useState<string>('');

  const dag = useMemo(
    () => buildGitTimelineWithMnc(baseCommits, appliedProposals),
    [baseCommits, appliedProposals],
  );

  const visibleNodes = useMemo(() => {
    if (branchFilter === 'all') return dag.positioned;
    return dag.positioned.filter((p) => p.commit.branch === branchFilter);
  }, [dag.positioned, branchFilter]);

  const activeCommit = useMemo(() => {
    if (selectedHash) {
      const found = dag.commits.find((c) => c.hash === selectedHash || c.shortHash === selectedHash);
      if (found) return found;
    }
    if (highlightedCommitHash) {
      const hi = dag.commits.find(
        (c) => c.shortHash === highlightedCommitHash || c.hash === highlightedCommitHash,
      );
      if (hi) return hi;
    }
    return dag.commits.find((c) => c.isCulprit) || dag.commits[dag.commits.length - 1] || null;
  }, [dag.commits, selectedHash, highlightedCommitHash]);

  const svgWidth = Math.max(760, dag.positioned.length * 144 + 80);
  const svgHeight = Math.max(168, dag.branches.length * 56 + 44);

  return (
    <section
      aria-label="Linha do tempo Git e árvore de AST"
      className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-[#26334D] pb-3">
        <div className="flex items-center gap-2">
          <GitBranch className="w-5 h-5 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#DCE4F0]">
              Grafo Git evolutivo &amp; árvore AST por commit
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#93A4BE] mt-0.5">
              Ramos <code className="font-mono">main</code>, experimentos e commits intermediários{' '}
              <code className="font-mono">mnc/*</code> materializados como arestas no DAG.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="git-branch-filter" className="text-slate-600 dark:text-[#93A4BE]">
            Ramo:
          </label>
          <select
            id="git-branch-filter"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-[#DCE4F0]"
          >
            <option value="all">Todos os ramos ({dag.branches.length})</option>
            {dag.branches.map((br) => (
              <option key={br} value={br}>
                {br}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Horizontal Git DAG Canvas */}
      <div className="overflow-x-auto max-w-full">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full min-w-[660px] rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E]"
          style={{ height: `${svgHeight}px` }}
          role="img"
          aria-label="Grafo acíclico dirigido de commits Git e intervenções MNC"
        >
          {/* Branch guide rails */}
          {dag.branches.map((br, laneIdx) => {
            const y = 44 + laneIdx * 56;
            const color = br.startsWith('mnc/')
              ? '#34D399'
              : BRANCH_COLORS[laneIdx % BRANCH_COLORS.length];
            return (
              <g key={br}>
                <line
                  x1={14}
                  y1={y}
                  x2={svgWidth - 16}
                  y2={y}
                  stroke={color}
                  strokeOpacity={0.22}
                  strokeWidth={1.5}
                />
                <text
                  x={14}
                  y={y - 14}
                  className="fill-slate-500 dark:fill-[#93A4BE] text-[10px] font-mono"
                >
                  {br}
                </text>
              </g>
            );
          })}

          {/* Edges between commits */}
          {dag.edges.map((edge) => {
            const mx = (edge.x1 + edge.x2) / 2;
            const d = `M ${edge.x1} ${edge.y1} C ${mx} ${edge.y1}, ${mx} ${edge.y2}, ${edge.x2} ${edge.y2}`;
            return (
              <path
                key={`${edge.fromHash}-${edge.toHash}`}
                d={d}
                fill="none"
                stroke={edge.isMncEdge ? '#34D399' : '#64748B'}
                strokeWidth={edge.isMncEdge ? 2.4 : 1.7}
                strokeDasharray={edge.isMncEdge ? '5 3' : undefined}
              />
            );
          })}

          {/* Commit nodes */}
          {visibleNodes.map(({ commit, x, y, lane }) => {
            const isActive = activeCommit?.hash === commit.hash;
            const strokeColor = commit.isMncIntervention
              ? '#34D399'
              : commit.isCulprit
                ? '#F87171'
                : BRANCH_COLORS[lane % BRANCH_COLORS.length];

            return (
              <g
                key={commit.hash}
                onClick={() => setSelectedHash(commit.hash)}
                className="cursor-pointer"
              >
                {commit.isMncIntervention ? (
                  <polygon
                    points={`${x},${y - 12} ${x + 12},${y} ${x},${y + 12} ${x - 12},${y}`}
                    className="fill-white dark:fill-[#172236]"
                    stroke={strokeColor}
                    strokeWidth={isActive ? 3 : 2}
                  />
                ) : commit.isCulprit ? (
                  <polygon
                    points={`${x},${y - 12} ${x + 12},${y + 10} ${x - 12},${y + 10}`}
                    className="fill-white dark:fill-[#172236]"
                    stroke={strokeColor}
                    strokeWidth={isActive ? 3 : 2}
                  />
                ) : (
                  <circle
                    cx={x}
                    cy={y}
                    r={isActive ? 11 : 9}
                    className="fill-white dark:fill-[#172236]"
                    stroke={strokeColor}
                    strokeWidth={isActive ? 3 : 2}
                  />
                )}
                <text
                  x={x}
                  y={y + 24}
                  textAnchor="middle"
                  className="fill-slate-900 dark:fill-[#DCE4F0] text-[10px] font-mono font-semibold"
                >
                  {commit.shortHash}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Commit & AST Tree Delta Inspector */}
      {activeCommit && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-[#DCE4F0]">
                <GitCommit className="w-3.5 h-3.5 text-blue-600 dark:text-[#60A5FA]" aria-hidden="true" />
                <span>{activeCommit.shortHash}</span>
              </span>
              <span className="font-mono text-slate-500 dark:text-[#93A4BE]">
                {activeCommit.branch} · {activeCommit.layer}
              </span>
            </div>

            <p className="text-sm font-medium text-slate-900 dark:text-[#DCE4F0]">
              {activeCommit.message}
            </p>

            <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-[#93A4BE] font-mono tabular-nums">
              <span>Autor: {activeCommit.author}</span>
              <span>ΔH: {activeCommit.hamiltonianDelta.toFixed(2)}</span>
              <span>{formatShortDate(activeCommit.timestamp)}</span>
            </div>

            {activeCommit.touchedChunkIds.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 dark:text-[#93A4BE]">Chunks:</span>
                {activeCommit.touchedChunkIds.map((chk) => (
                  <button
                    key={chk}
                    type="button"
                    onClick={() => onSelectCommitChunk?.(chk)}
                    className="rounded border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#172236] px-2 py-0.5 font-mono text-[11px] text-blue-700 dark:text-[#60A5FA] hover:underline"
                  >
                    {chk}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#26334D] bg-slate-50 dark:bg-[#0B111E] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-[#DCE4F0]">
              <Layers className="w-3.5 h-3.5 text-emerald-700 dark:text-[#34D399]" aria-hidden="true" />
              <span>Árvore de nós AST modificados neste commit ({activeCommit.astTreeDelta.length})</span>
            </div>

            <ul className="space-y-2 text-xs">
              {activeCommit.astTreeDelta.map((node) => (
                <li
                  key={node.id}
                  className="rounded border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] p-2.5 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-[#DCE4F0]">
                      {node.nodePath}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-medium ${
                        node.change === 'added'
                          ? 'text-emerald-700 dark:text-[#34D399]'
                          : node.change === 'modified'
                            ? 'text-amber-700 dark:text-[#E5A033]'
                            : node.change === 'removed'
                              ? 'text-red-700 dark:text-[#F87171]'
                              : 'text-slate-500 dark:text-[#93A4BE]'
                      }`}
                    >
                      {node.nodeKind} · {node.change}
                    </span>
                  </div>
                  {node.beforeExpr && (
                    <div className="font-mono text-[11px] text-red-700 dark:text-[#F87171] truncate">
                      - {node.beforeExpr}
                    </div>
                  )}
                  {node.afterExpr && (
                    <div className="font-mono text-[11px] text-emerald-700 dark:text-[#34D399] truncate">
                      + {node.afterExpr}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
