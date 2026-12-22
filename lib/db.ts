import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

type GlobalCache = typeof globalThis & {
  __ssweDb?: Promise<PGlite>;
  __ssweReady?: Promise<void>;
};
const g = globalThis as GlobalCache;

function migrationsDir() {
  return path.join(process.cwd(), "db", "migrations");
}

async function applyMigrations(db: PGlite) {
  await db.exec(`create table if not exists schema_migrations (
    name text primary key,
    applied_at timestamptz not null default now()
  )`);
  const dir = migrationsDir();
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const applied = await db.query<{ name: string }>(
      "select name from schema_migrations where name = $1",
      [file]
    );
    if (applied.rows.length > 0) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    await db.exec("begin");
    try {
      await db.exec(sql);
      await db.query("insert into schema_migrations(name) values ($1)", [file]);
      await db.exec("commit");
    } catch (e) {
      await db.exec("rollback");
      throw new Error(`Migration ${file} failed: ${(e as Error).message}`);
    }
  }
}

function createInstance(): Promise<PGlite> {
  const memory = process.env.SSWE_DB_MEMORY === "1" || process.env.NODE_ENV === "test";
  if (memory) {
    return PGlite.create();
  }
  const dataDir = process.env.SSWE_DATA_DIR || process.env.DATA_DIR || path.join(process.cwd(), "data", "pg");
  fs.mkdirSync(dataDir, { recursive: true });
  return PGlite.create(dataDir);
}

export function getDb(): Promise<PGlite> {
  if (!g.__ssweDb) {
    g.__ssweDb = createInstance().then(async (db) => {
      await applyMigrations(db);
      return db;
    });
    g.__ssweReady = g.__ssweDb.then(() => undefined);
    g.__ssweDb.catch(() => {
      g.__ssweDb = undefined;
      g.__ssweReady = undefined;
    });
  }
  return g.__ssweDb;
}

export async function ready(): Promise<void> {
  await getDb();
  if (g.__ssweReady) await g.__ssweReady;
}

/**
 * Runs a callback as the authenticated application role with Row Level Security
 * enforced and the acting user id bound to the transaction (`app.user_id`).
 */
export async function withUser<T>(userId: string, fn: (q: Queryable) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await tx.query("set local role app_authenticated");
    await tx.query("select set_config('app.user_id', $1, true)", [userId]);
    return fn(tx as unknown as Queryable);
  });
}

/**
 * Runs a callback with elevated rights (table owner) for trusted server-side
 * operations such as session lookup, cryptographic assignment persistence and
 * scheduled delivery. Never call with unvalidated user input as `p_actor`.
 */
export async function withSystem<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.transaction(async (tx) => fn(tx as unknown as Queryable));
}

/** Test utility: drop the singleton so each test file gets a clean database. */
export async function resetDatabaseForTests(opts?: { memory?: boolean }) {
  if (process.env.NODE_ENV !== "test" && process.env.SSWE_ALLOW_DB_RESET !== "1") {
    throw new Error("resetDatabaseForTests is only available in tests");
  }
  if (g.__ssweDb) {
    try {
      const db = await g.__ssweDb;
      await db.close();
    } catch {
      /* ignore */
    }
  }
  g.__ssweDb = undefined;
  g.__ssweReady = undefined;
  if (opts?.memory) process.env.SSWE_DB_MEMORY = "1";
  await getDb();
}
