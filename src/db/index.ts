import fs from "node:fs";
import path from "node:path";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { Pool } from "pg";
import { DEFAULT_LOCAL_SETTINGS_ROWS, LOCAL_POSTGRES_DDL } from "./bootstrap.ts";
import * as schema from "./schema.ts";

export type AppDatabase = NodePgDatabase<typeof schema>;

declare global {
  var _postgresPool: Pool | undefined;
  var _appDb: AppDatabase | undefined;
  var _pgliteClient: unknown;
  var _dbReadyPromise: Promise<void> | undefined;
}

export function isExternalPostgresConfigured(): boolean {
  return Boolean(
    process.env["SQL_HOST"]?.trim() &&
    process.env["SQL_USER"]?.trim() &&
    process.env["SQL_PASSWORD"]?.trim() &&
    process.env["SQL_DB_NAME"]?.trim(),
  );
}

export function getLocalDbDirectory(): string {
  const customDir = process.env["LOCAL_DB_DIR"]?.trim();
  return customDir ? path.resolve(customDir) : path.resolve(process.cwd(), ".local-db");
}

function getPool(): Pool {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env["SQL_HOST"],
      user: process.env["SQL_USER"],
      password: process.env["SQL_PASSWORD"],
      database: process.env["SQL_DB_NAME"],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
}

async function initLocalPgliteDb(): Promise<AppDatabase> {
  if (global._appDb) return global._appDb;

  const { PGlite } = await import("@electric-sql/pglite");
  const dataDir = getLocalDbDirectory();
  fs.mkdirSync(dataDir, { recursive: true });

  const distDir = path.resolve(process.cwd(), "node_modules/@electric-sql/pglite/dist");
  const pgliteWasmPath = path.join(distDir, "pglite.wasm");
  const initdbWasmPath = path.join(distDir, "initdb.wasm");
  const fsBundlePath = path.join(distDir, "pglite.data");

  let client: InstanceType<typeof PGlite>;
  if (
    fs.existsSync(pgliteWasmPath) &&
    fs.existsSync(initdbWasmPath) &&
    fs.existsSync(fsBundlePath)
  ) {
    const [pgliteWasmModule, initdbWasmModule] = await Promise.all([
      WebAssembly.compile(fs.readFileSync(pgliteWasmPath)),
      WebAssembly.compile(fs.readFileSync(initdbWasmPath)),
    ]);
    const fsBundle = new Blob([fs.readFileSync(fsBundlePath)]);
    client = new PGlite({
      dataDir,
      pgliteWasmModule,
      initdbWasmModule,
      fsBundle,
    });
  } else {
    client = new PGlite(dataDir);
  }

  await client.waitReady;
  await client.exec(LOCAL_POSTGRES_DDL);

  for (const [key, value] of DEFAULT_LOCAL_SETTINGS_ROWS) {
    await client.query(
      `INSERT INTO system_settings (setting_key, setting_value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (setting_key) DO NOTHING`,
      [key, JSON.stringify(value)],
    );
  }

  global._pgliteClient = client;
  global._appDb = drizzlePglite(client, { schema }) as unknown as AppDatabase;
  return global._appDb;
}

export async function ensureDbReady(): Promise<AppDatabase> {
  if (global._appDb) {
    if (global._dbReadyPromise) await global._dbReadyPromise;
    return global._appDb;
  }

  if (isExternalPostgresConfigured()) {
    global._appDb = drizzle(getPool(), { schema });
    global._dbReadyPromise = Promise.resolve();
    return global._appDb;
  }

  if (!global._dbReadyPromise) {
    global._dbReadyPromise = initLocalPgliteDb()
      .then(() => undefined)
      .catch((err) => {
        global._dbReadyPromise = undefined;
        throw err;
      });
  }
  await global._dbReadyPromise;
  if (!global._appDb) {
    throw new Error("Local PostgreSQL database failed to initialize.");
  }
  return global._appDb;
}

function getSyncDb(): AppDatabase {
  if (global._appDb) return global._appDb;
  if (isExternalPostgresConfigured()) {
    global._appDb = drizzle(getPool(), { schema });
    return global._appDb;
  }
  throw new Error(
    "Database not initialized yet. Ensure ensureDbReady() is awaited before querying.",
  );
}

export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    const instance = getSyncDb();
    const value = Reflect.get(instance as object, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
