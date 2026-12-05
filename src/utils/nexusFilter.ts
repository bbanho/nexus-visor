import type { McpToolDefinition, NexusEntity } from '../types/nexus';

export interface EntityFilterCriteria {
  query: string;
  project: string;
  type: string;
  levelId: string;
}

export function filterEntities(
  entities: NexusEntity[],
  criteria: EntityFilterCriteria,
): NexusEntity[] {
  const normalizedQuery = criteria.query.trim().toLowerCase();

  return entities.filter((entity) => {
    if (criteria.project && criteria.project !== 'all' && entity.project !== criteria.project) {
      return false;
    }
    if (criteria.type && criteria.type !== 'all' && entity.type !== criteria.type) {
      return false;
    }
    if (criteria.levelId && criteria.levelId !== 'all' && entity.levelId !== criteria.levelId) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      entity.name,
      entity.path,
      entity.summary,
      entity.project,
      entity.type,
      entity.levelLabel,
      ...entity.relations.map((r) => `${r.targetName} ${r.relationType}`),
      ...Object.entries(entity.attributes).map(([k, v]) => `${k} ${String(v)}`),
    ]
      .join(' ')
      .toLowerCase();

    const terms = normalizedQuery.split(/\s+/).filter(Boolean);
    return terms.every((term) => haystack.includes(term));
  });
}

const PORTUGUESE_STOPWORDS = new Set([
  'para',
  'como',
  'com',
  'sem',
  'que',
  'dos',
  'das',
  'nos',
  'nas',
  'uma',
  'uns',
  'umas',
  'por',
  'sobre',
  'entre',
  'ponta',
  'fluxo',
]);

export function rankEntitiesByRelevance(
  entities: NexusEntity[],
  rawText: string,
): NexusEntity[] {
  const tokens = Array.from(
    new Set(
      rawText
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(/[^a-z0-9_.-]+/)
        .filter((t) => t.length >= 3 && !PORTUGUESE_STOPWORDS.has(t)),
    ),
  );

  if (tokens.length === 0) return [];

  const scored = entities
    .map((entity) => {
      const identityText = `${entity.name} ${entity.path}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      const haystack = [
        entity.name,
        entity.path,
        entity.summary,
        entity.project,
        entity.type,
        entity.levelLabel,
        ...entity.relations.map((r) => `${r.targetName} ${r.relationType}`),
      ]
        .join(' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      let score = 0;
      for (const token of tokens) {
        if (identityText.includes(token)) {
          score += 3;
        } else if (haystack.includes(token)) {
          score += 1;
        }
      }
      return { entity, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.map((entry) => entry.entity);
}

export function getAvailableFilters(entities: NexusEntity[]): {
  projects: string[];
  types: string[];
  levels: { id: string; label: string; order: number }[];
} {
  const projects = Array.from(new Set(entities.map((e) => e.project))).sort();
  const types = Array.from(new Set(entities.map((e) => e.type))).sort();

  const levelMap = new Map<string, { id: string; label: string; order: number }>();
  for (const entity of entities) {
    if (!levelMap.has(entity.levelId)) {
      levelMap.set(entity.levelId, {
        id: entity.levelId,
        label: entity.levelLabel,
        order: entity.levelOrder,
      });
    }
  }

  const levels = Array.from(levelMap.values()).sort((a, b) => a.order - b.order);
  return { projects, types, levels };
}

export function getVerticalNeighbors(
  entity: NexusEntity,
  allEntities: NexusEntity[],
): { parents: NexusEntity[]; children: NexusEntity[] } {
  const byId = new Map(allEntities.map((item) => [item.id, item]));
  const parents: NexusEntity[] = [];
  const children: NexusEntity[] = [];

  for (const rel of entity.relations) {
    const target = byId.get(rel.targetId);
    if (!target) continue;
    if (rel.direction === 'vertical_up') {
      parents.push(target);
    } else if (rel.direction === 'vertical_down') {
      children.push(target);
    }
  }

  return { parents, children };
}

export function getHorizontalNeighbors(
  entity: NexusEntity,
  allEntities: NexusEntity[],
): { entity: NexusEntity; relationType: string }[] {
  const byId = new Map(allEntities.map((item) => [item.id, item]));
  const related: { entity: NexusEntity; relationType: string }[] = [];

  for (const rel of entity.relations) {
    if (rel.direction !== 'horizontal') continue;
    const target = byId.get(rel.targetId);
    if (target) {
      related.push({ entity: target, relationType: rel.relationType });
    }
  }

  return related;
}

export function validateToolArguments(
  tool: McpToolDefinition,
  args: Record<string, unknown>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const schema = tool.inputSchema;

  if (!schema || !schema.properties) {
    return { valid: true, errors };
  }

  const required = schema.required ?? [];
  for (const reqField of required) {
    const value = args[reqField];
    if (
      value === undefined ||
      value === null ||
      (typeof value === 'string' && value.trim() === '')
    ) {
      errors.push(`O campo obrigatório "${reqField}" deve ser preenchido.`);
    }
  }

  for (const [key, prop] of Object.entries(schema.properties)) {
    const value = args[key];
    if (value === undefined || value === null || value === '') continue;

    if (prop.type === 'number' || prop.type === 'integer') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push(`O campo "${key}" deve ser numérico.`);
      }
    } else if (prop.type === 'boolean') {
      if (typeof value !== 'boolean') {
        errors.push(`O campo "${key}" deve ser booleano.`);
      }
    } else if (prop.type === 'string' && prop.enum && prop.enum.length > 0) {
      if (!prop.enum.includes(String(value))) {
        errors.push(
          `O campo "${key}" deve ser um dos valores: ${prop.enum.join(', ')}.`,
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
