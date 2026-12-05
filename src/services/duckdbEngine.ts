import * as duckdb from '@duckdb/duckdb-wasm';
import duckdbWasmEh from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import duckdbWorkerEh from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import duckdbWasmMvp from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import duckdbWorkerMvp from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import type {
  CapturedErrorEvent,
  ChunkStatus,
  DuckDbQueryResult,
  GitCommitNode,
  NexusChunk,
  NexusEntity,
} from '../types/nexus';
import { getEntityAddress } from '../utils/hybridQueryEngine';

export interface DuckDbSyncPayload {
  chunks: NexusChunk[];
  chunkStatuses: Record<string, ChunkStatus>;
  entities: NexusEntity[];
  commits: GitCommitNode[];
  capturedErrors: CapturedErrorEvent[];
}

export interface DuckDbSqlPreset {
  id: string;
  label: string;
  description: string;
  sql: string;
}

export const DUCKDB_PRESETS: DuckDbSqlPreset[] = [
  {
    id: 'hypotheses-ab',
    label: 'Comparar Hipóteses A/B (Bijeção & Estresse)',
    description: 'Compara patamar de memória e estresse hamiltoniano médio entre chunks mitigados vs pendentes/culpados.',
    sql: `SELECT layer, status, COUNT(*) AS qtd_chunks, ROUND(AVG(hamiltonian_stress), 4) AS stress_medio, ROUND(AVG(spectral_entropy), 4) AS entropia_media
FROM chunks
GROUP BY layer, status
ORDER BY layer ASC, stress_medio DESC;`,
  },
  {
    id: 'recombinable-vec-sql',
    label: 'Entidades Recombináveis Vetorial ↔ SQL',
    description: 'Lista o mapeamento bijetivo ADR-027 (sql_uuid ≡ vector_point_id) por patamar T1–T4 e raio de Poincaré.',
    sql: `SELECT entity_id, name, tier, level_id, sql_uuid, vector_point_id, ROUND(poincare_radius, 3) AS poincare_r
FROM entities_vec_sql
ORDER BY tier ASC, level_id ASC;`,
  },
  {
    id: 'errors-by-layer',
    label: 'Correlação Erro × Patamar (T1–T4)',
    description: 'Agrupa incidentes capturados automaticamente por camada estimada e origem.',
    sql: `SELECT estimated_layer, source, status, COUNT(*) AS total_incidentes, MAX(timestamp) AS ultimo_evento
FROM error_events
GROUP BY estimated_layer, source, status
ORDER BY total_incidentes DESC;`,
  },
  {
    id: 'git-mnc-impact',
    label: 'Commits Git & Impacto MNC (ΔH)',
    description: 'Inspeciona ramos Git, deriva hamiltoniana ΔH e intervenções cirúrgicas MNC.',
    sql: `SELECT short_hash, branch, layer, ROUND(hamiltonian_delta, 3) AS delta_h, is_culprit, is_mnc, message
FROM git_commits
ORDER BY timestamp ASC;`,
  },
];

let dbInstance: duckdb.AsyncDuckDB | null = null;
let dbInitPromise: Promise<duckdb.AsyncDuckDB> | null = null;
let latestSyncData: DuckDbSyncPayload | null = null;

function esc(val: string): string {
  return val.replace(/'/g, "''");
}

async function ensureDuckDb(): Promise<duckdb.AsyncDuckDB> {
  if (dbInstance) return dbInstance;
  if (dbInitPromise) return dbInitPromise;

  dbInitPromise = (async () => {
    const manualBundles: duckdb.DuckDBBundles = {
      mvp: {
        mainModule: duckdbWasmMvp,
        mainWorker: duckdbWorkerMvp,
      },
      eh: {
        mainModule: duckdbWasmEh,
        mainWorker: duckdbWorkerEh,
      },
    };
    const bundle = await duckdb.selectBundle(manualBundles);
    if (!bundle.mainWorker) {
      throw new Error('Worker do DuckDB-Wasm indisponível neste ambiente.');
    }
    const worker = new Worker(bundle.mainWorker);
    const logger = new duckdb.VoidLogger();
    const db = new duckdb.AsyncDuckDB(logger, worker);
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    dbInstance = db;
    return db;
  })();

  return dbInitPromise;
}

export async function syncSnapshotsToDuckDb(
  payload: DuckDbSyncPayload,
): Promise<{ engine: 'duckdb-wasm' | 'memory-sql-fallback'; syncedRows: number; notice?: string }> {
  latestSyncData = payload;
  const totalRows =
    payload.chunks.length +
    payload.entities.length +
    payload.commits.length +
    payload.capturedErrors.length;

  try {
    const db = await ensureDuckDb();
    const conn = await db.connect();
    try {
      await conn.query(`
        CREATE OR REPLACE TABLE chunks (
          id VARCHAR,
          title VARCHAR,
          category VARCHAR,
          layer VARCHAR,
          level_id VARCHAR,
          status VARCHAR,
          tokens INTEGER,
          hamiltonian_stress DOUBLE,
          spectral_entropy DOUBLE,
          banach_gamma DOUBLE
        );
      `);
      for (const c of payload.chunks) {
        const st = payload.chunkStatuses[c.id] || c.defaultStatus;
        await conn.query(
          `INSERT INTO chunks VALUES ('${esc(c.id)}', '${esc(c.title)}', '${esc(c.docCategory)}', '${esc(c.layer)}', '${esc(c.levelId)}', '${esc(st)}', ${c.tokens}, ${c.topology.hamiltonianStress}, ${c.topology.spectralEntropy}, ${c.topology.banachGamma});`,
        );
      }

      await conn.query(`
        CREATE OR REPLACE TABLE entities_vec_sql (
          entity_id VARCHAR,
          name VARCHAR,
          project VARCHAR,
          type VARCHAR,
          tier VARCHAR,
          level_id VARCHAR,
          sql_uuid VARCHAR,
          vector_point_id VARCHAR,
          poincare_radius DOUBLE,
          hamiltonian_stress DOUBLE
        );
      `);
      for (const e of payload.entities) {
        const addr = getEntityAddress(e);
        await conn.query(
          `INSERT INTO entities_vec_sql VALUES ('${esc(e.id)}', '${esc(e.name)}', '${esc(e.project)}', '${esc(e.type)}', '${esc(addr.tier)}', '${esc(addr.levelId)}', '${esc(addr.sqlUuid)}', '${esc(addr.vectorPointId)}', ${addr.poincareRadius}, ${addr.hamiltonianStress});`,
        );
      }

      await conn.query(`
        CREATE OR REPLACE TABLE git_commits (
          hash VARCHAR,
          short_hash VARCHAR,
          branch VARCHAR,
          timestamp VARCHAR,
          layer VARCHAR,
          hamiltonian_delta DOUBLE,
          is_culprit BOOLEAN,
          is_mnc BOOLEAN,
          message VARCHAR
        );
      `);
      for (const g of payload.commits) {
        await conn.query(
          `INSERT INTO git_commits VALUES ('${esc(g.hash)}', '${esc(g.shortHash)}', '${esc(g.branch)}', '${esc(g.timestamp)}', '${esc(g.layer)}', ${g.hamiltonianDelta}, ${Boolean(g.isCulprit)}, ${Boolean(g.isMncIntervention)}, '${esc(g.message)}');`,
        );
      }

      await conn.query(`
        CREATE OR REPLACE TABLE error_events (
          id VARCHAR,
          timestamp VARCHAR,
          source VARCHAR,
          estimated_layer VARCHAR,
          probable_chunk_id VARCHAR,
          probable_commit_hash VARCHAR,
          status VARCHAR,
          message VARCHAR
        );
      `);
      for (const err of payload.capturedErrors) {
        await conn.query(
          `INSERT INTO error_events VALUES ('${esc(err.id)}', '${esc(err.timestamp)}', '${esc(err.source)}', '${esc(err.estimatedLayer)}', '${esc(err.probableChunkId)}', '${esc(err.probableCommitHash)}', '${esc(err.status)}', '${esc(err.message)}');`,
        );
      }
    } finally {
      await conn.close();
    }

    return { engine: 'duckdb-wasm', syncedRows: totalRows };
  } catch (err) {
    return {
      engine: 'memory-sql-fallback',
      syncedRows: totalRows,
      notice: `DuckDB-Wasm indisponível (${err instanceof Error ? err.message : 'worker bloqueado'}); avaliador relacional em memória ativo.`,
    };
  }
}

function runMemoryFallback(sql: string, data: DuckDbSyncPayload): DuckDbQueryResult {
  const lower = sql.toLowerCase();
  if (lower.includes('entities_vec_sql')) {
    const rows = data.entities.map((e) => {
      const addr = getEntityAddress(e);
      return {
        entity_id: e.id,
        name: e.name,
        tier: addr.tier,
        level_id: addr.levelId,
        sql_uuid: addr.sqlUuid,
        vector_point_id: addr.vectorPointId,
        poincare_r: Number(addr.poincareRadius.toFixed(3)),
      };
    });
    return {
      engine: 'memory-sql-fallback',
      columns: ['entity_id', 'name', 'tier', 'level_id', 'sql_uuid', 'vector_point_id', 'poincare_r'],
      rows,
      executionMs: 2,
    };
  }
  if (lower.includes('error_events')) {
    const rows = data.capturedErrors.map((err) => ({
      estimated_layer: err.estimatedLayer,
      source: err.source,
      status: err.status,
      probable_chunk_id: err.probableChunkId,
      message: err.message,
    }));
    return {
      engine: 'memory-sql-fallback',
      columns: ['estimated_layer', 'source', 'status', 'probable_chunk_id', 'message'],
      rows,
      executionMs: 1,
    };
  }
  if (lower.includes('git_commits')) {
    const rows = data.commits.map((g) => ({
      short_hash: g.shortHash,
      branch: g.branch,
      layer: g.layer,
      delta_h: Number(g.hamiltonianDelta.toFixed(3)),
      is_culprit: Boolean(g.isCulprit),
      is_mnc: Boolean(g.isMncIntervention),
      message: g.message,
    }));
    return {
      engine: 'memory-sql-fallback',
      columns: ['short_hash', 'branch', 'layer', 'delta_h', 'is_culprit', 'is_mnc', 'message'],
      rows,
      executionMs: 1,
    };
  }
  const rows = data.chunks.map((c) => ({
    id: c.id,
    layer: c.layer,
    status: data.chunkStatuses[c.id] || c.defaultStatus,
    hamiltonian_stress: c.topology.hamiltonianStress,
    spectral_entropy: c.topology.spectralEntropy,
  }));
  return {
    engine: 'memory-sql-fallback',
    columns: ['id', 'layer', 'status', 'hamiltonian_stress', 'spectral_entropy'],
    rows,
    executionMs: 2,
  };
}

export async function runDuckDbQuery(
  sql: string,
  payload: DuckDbSyncPayload,
): Promise<DuckDbQueryResult> {
  const started = performance.now();
  const syncRes = await syncSnapshotsToDuckDb(payload);

  if (syncRes.engine === 'duckdb-wasm' && dbInstance) {
    try {
      const conn = await dbInstance.connect();
      try {
        const result = await conn.query(sql);
        const columns = result.schema.fields.map((f) => f.name);
        const rows = result.toArray().map((row) => {
          const obj: Record<string, string | number | boolean | null> = {};
          const raw = row.toJSON() as Record<string, unknown>;
          for (const col of columns) {
            const val = raw[col];
            if (typeof val === 'bigint') {
              obj[col] = Number(val);
            } else if (
              val === null ||
              typeof val === 'string' ||
              typeof val === 'number' ||
              typeof val === 'boolean'
            ) {
              obj[col] = val;
            } else {
              obj[col] = val === undefined ? null : String(val);
            }
          }
          return obj;
        });
        return {
          engine: 'duckdb-wasm',
          columns,
          rows,
          executionMs: Math.max(1, Math.round(performance.now() - started)),
        };
      } finally {
        await conn.close();
      }
    } catch (err) {
      const fallback = runMemoryFallback(sql, latestSyncData || payload);
      return {
        ...fallback,
        notice: `Erro SQL no DuckDB-Wasm: ${err instanceof Error ? err.message : 'consulta inválida'}. Exibindo projeção de fallback.`,
      };
    }
  }

  const fallback = runMemoryFallback(sql, latestSyncData || payload);
  return {
    ...fallback,
    notice: syncRes.notice,
  };
}
