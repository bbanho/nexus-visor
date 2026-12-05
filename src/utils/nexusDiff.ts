import type { NexusVersionSnapshot, SnapshotRelation } from '../types/nexus';

export interface AttributeDiffItem {
  key: string;
  status: 'added' | 'removed' | 'changed' | 'unchanged';
  before?: string | number | boolean;
  after?: string | number | boolean;
}

export interface VersionComparisonResult {
  entityId: string;
  stateA: NexusVersionSnapshot;
  stateB: NexusVersionSnapshot;
  attributeDiffs: AttributeDiffItem[];
  relationsAdded: SnapshotRelation[];
  relationsRemoved: SnapshotRelation[];
  relationsPreserved: SnapshotRelation[];
  summaryChanged: boolean;
  hasCausalEvidence: boolean;
  causalEvidenceText: string | null;
  epistemicNotice: string;
}

function relationKey(rel: SnapshotRelation): string {
  return `${rel.targetId}::${rel.relationType}::${rel.direction}`;
}

export function compareEntityVersions(
  stateA: NexusVersionSnapshot,
  stateB: NexusVersionSnapshot,
): VersionComparisonResult {
  const allKeys = Array.from(
    new Set([
      ...Object.keys(stateA.attributes),
      ...Object.keys(stateB.attributes),
    ]),
  ).sort();

  const attributeDiffs: AttributeDiffItem[] = allKeys.map((key) => {
    const hasA = Object.prototype.hasOwnProperty.call(stateA.attributes, key);
    const hasB = Object.prototype.hasOwnProperty.call(stateB.attributes, key);
    const valA = stateA.attributes[key];
    const valB = stateB.attributes[key];

    if (!hasA && hasB) {
      return { key, status: 'added', after: valB };
    }
    if (hasA && !hasB) {
      return { key, status: 'removed', before: valA };
    }
    if (valA !== valB) {
      return { key, status: 'changed', before: valA, after: valB };
    }
    return { key, status: 'unchanged', before: valA, after: valB };
  });

  const mapA = new Map<string, SnapshotRelation>();
  for (const rel of stateA.relations) {
    mapA.set(relationKey(rel), rel);
  }

  const mapB = new Map<string, SnapshotRelation>();
  for (const rel of stateB.relations) {
    mapB.set(relationKey(rel), rel);
  }

  const relationsAdded: SnapshotRelation[] = [];
  const relationsRemoved: SnapshotRelation[] = [];
  const relationsPreserved: SnapshotRelation[] = [];

  for (const [key, rel] of mapB.entries()) {
    if (mapA.has(key)) {
      relationsPreserved.push(rel);
    } else {
      relationsAdded.push(rel);
    }
  }

  for (const [key, rel] of mapA.entries()) {
    if (!mapB.has(key)) {
      relationsRemoved.push(rel);
    }
  }

  const causalEvidenceText =
    stateB.causalEvidence && stateB.causalEvidence.trim().length > 0
      ? stateB.causalEvidence.trim()
      : null;

  return {
    entityId: stateB.entityId || stateA.entityId,
    stateA,
    stateB,
    attributeDiffs,
    relationsAdded,
    relationsRemoved,
    relationsPreserved,
    summaryChanged: stateA.summary !== stateB.summary,
    hasCausalEvidence: Boolean(causalEvidenceText),
    causalEvidenceText,
    epistemicNotice: causalEvidenceText
      ? 'Evidência causal registrada diretamente pelo NEXUS neste estado.'
      : 'Comparação estrutural entre dois registros temporais observados. As diferenças não comprovam causalidade porque o NEXUS não forneceu evidência causal para esta transição.',
  };
}
