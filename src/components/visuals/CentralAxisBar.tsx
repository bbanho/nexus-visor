import { Filter, X } from 'lucide-react';
import type { AxisFilterState, CompositionKind, MemoryLayer } from '../../types/nexus';

interface CentralAxisBarProps {
  axisFilter: AxisFilterState;
  onChangeAxisFilter: (next: AxisFilterState) => void;
  availableTypes: string[];
  matchedEntityCount: number;
  totalEntityCount: number;
  compact?: boolean;
}

const DEFAULT_AXIS: AxisFilterState = {
  entityType: 'all',
  abstractionLevel: 'all',
  tier: 'ALL',
  compositionKind: 'all',
};

const TIERS: Array<MemoryLayer | 'ALL'> = ['ALL', 'T1', 'T2', 'T3', 'T4'];
const LEVELS: Array<AxisFilterState['abstractionLevel']> = ['all', 'L0', 'L1', 'L2', 'L3', 'L4'];
const COMPOSITIONS: Array<{ id: 'all' | CompositionKind; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'relational', label: 'Relacional (SQL)' },
  { id: 'vector', label: 'Vetorial (T3)' },
  { id: 'ast', label: 'AST Estático' },
  { id: 'quanta', label: 'Quanta (k,v)' },
];

export function CentralAxisBar({
  axisFilter,
  onChangeAxisFilter,
  availableTypes,
  matchedEntityCount,
  totalEntityCount,
  compact = false,
}: CentralAxisBarProps) {
  const isDirty =
    axisFilter.entityType !== 'all' ||
    axisFilter.abstractionLevel !== 'all' ||
    axisFilter.tier !== 'ALL' ||
    axisFilter.compositionKind !== 'all';

  return (
    <section
      aria-label="Lente multi-eixo da arquitetura NEXUS"
      className="rounded-xl border border-slate-200 dark:border-[#26334D] bg-white dark:bg-[#121A2B] px-4 py-3 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-blue-700 dark:text-[#60A5FA]" aria-hidden="true" />
          <h2 className="text-xs font-semibold text-slate-900 dark:text-[#DCE4F0]">
            Lente central · Tipo, Nível, Patamar e Composição
          </h2>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="font-mono tabular-nums text-slate-600 dark:text-[#93A4BE]">
            {matchedEntityCount}/{totalEntityCount} entidades
          </span>
          {isDirty && (
            <button
              type="button"
              onClick={() => onChangeAxisFilter(DEFAULT_AXIS)}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-[#60A5FA] hover:underline"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              <span>Limpar lente</span>
            </button>
          )}
        </div>
      </div>

      <div className={`grid grid-cols-1 sm:grid-cols-2 ${compact ? 'lg:grid-cols-4' : 'lg:grid-cols-4'} gap-2.5 text-xs`}>
        <div>
          <label
            htmlFor="axis-entity-type"
            className="block text-[11px] font-medium text-slate-600 dark:text-[#93A4BE] mb-1"
          >
            Tipo estrutural
          </label>
          <select
            id="axis-entity-type"
            value={axisFilter.entityType}
            onChange={(e) =>
              onChangeAxisFilter({ ...axisFilter, entityType: e.target.value })
            }
            className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#DCE4F0]"
          >
            <option value="all">Todos os tipos</option>
            {availableTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="axis-abstraction-level"
            className="block text-[11px] font-medium text-slate-600 dark:text-[#93A4BE] mb-1"
          >
            Nível vertical (L0–L4)
          </label>
          <select
            id="axis-abstraction-level"
            value={axisFilter.abstractionLevel}
            onChange={(e) =>
              onChangeAxisFilter({
                ...axisFilter,
                abstractionLevel: e.target.value as AxisFilterState['abstractionLevel'],
              })
            }
            className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
          >
            {LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl === 'all' ? 'Todos (L0–L4)' : lvl}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="axis-tier"
            className="block text-[11px] font-medium text-slate-600 dark:text-[#93A4BE] mb-1"
          >
            Patamar de memória (T1–T4)
          </label>
          <select
            id="axis-tier"
            value={axisFilter.tier}
            onChange={(e) =>
              onChangeAxisFilter({
                ...axisFilter,
                tier: e.target.value as AxisFilterState['tier'],
              })
            }
            className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-[#DCE4F0]"
          >
            {TIERS.map((tier) => (
              <option key={tier} value={tier}>
                {tier === 'ALL' ? 'Todos (T1–T4)' : tier}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="axis-composition"
            className="block text-[11px] font-medium text-slate-600 dark:text-[#93A4BE] mb-1"
          >
            Composição / Armazenamento
          </label>
          <select
            id="axis-composition"
            value={axisFilter.compositionKind}
            onChange={(e) =>
              onChangeAxisFilter({
                ...axisFilter,
                compositionKind: e.target.value as AxisFilterState['compositionKind'],
              })
            }
            className="w-full rounded-lg border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#DCE4F0]"
          >
            {COMPOSITIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
}
