import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { Pool } from "pg";
import { LOCAL_POSTGRES_DDL } from "./bootstrap.ts";
import * as schema from "./schema.ts";

export type AppDatabase = NodePgDatabase<typeof schema>;

declare global {
  var _postgresPool: Pool | undefined;
  var _appDb: AppDatabase | undefined;
  var _pgliteClient: unknown;
  var _dbReadyPromise: Promise<void> | undefined;
}

function getExternalConnectionString(): string | null {
  const url =
    process.env["DATABASE_URL"]?.trim() ||
    process.env["POSTGRES_URL"]?.trim() ||
    process.env["POSTGRES_PRISMA_URL"]?.trim();
  return url || null;
}

export function isExternalPostgresConfigured(): boolean {
  if (getExternalConnectionString()) return true;
  return Boolean(
    process.env["SQL_HOST"]?.trim() &&
    process.env["SQL_USER"]?.trim() &&
    process.env["SQL_PASSWORD"]?.trim() &&
    process.env["SQL_DB_NAME"]?.trim(),
  );
}

export function getLocalDbDirectory(): string {
  const customDir = process.env["LOCAL_DB_DIR"]?.trim();
  if (customDir) return path.resolve(customDir);
  if (process.env["VERCEL"]) return "/tmp/.local-db";
  return path.resolve(process.cwd(), ".local-db");
}

function getPool(): Pool {
  if (!global._postgresPool) {
    const connectionString = getExternalConnectionString();
    if (connectionString) {
      const isLocalhost =
        connectionString.includes("localhost") || connectionString.includes("127.0.0.1");
      global._postgresPool = new Pool({
        connectionString,
        max: 10,
        connectionTimeoutMillis: 15000,
        ...(isLocalhost ? {} : { ssl: { rejectUnauthorized: false } }),
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env["SQL_HOST"],
        user: process.env["SQL_USER"],
        password: process.env["SQL_PASSWORD"],
        database: process.env["SQL_DB_NAME"],
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    }

    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
}

function findPgliteAssetDir(): string | null {
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), "pglite"),
    path.resolve(moduleDir, "pglite"),
    path.resolve(moduleDir, "../pglite"),
    path.resolve(process.cwd(), "node_modules/@electric-sql/pglite/dist"),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, "pglite.wasm")) &&
      fs.existsSync(path.join(dir, "initdb.wasm")) &&
      fs.existsSync(path.join(dir, "pglite.data"))
    ) {
      return dir;
    }
  }
  return null;
}

async function initExternalPostgresDb(): Promise<AppDatabase> {
  if (global._appDb) return global._appDb;
  const pool = getPool();
  await pool.query(LOCAL_POSTGRES_DDL);
  global._appDb = drizzle(pool, { schema });
  return global._appDb;
}

async function initLocalPgliteDb(): Promise<AppDatabase> {
  if (global._appDb) return global._appDb;

  const { PGlite } = await import("@electric-sql/pglite");
  const dataDir = getLocalDbDirectory();
  fs.mkdirSync(dataDir, { recursive: true });

  const distDir = findPgliteAssetDir();

  let client: InstanceType<typeof PGlite>;
  if (distDir) {
    const [pgliteWasmModule, initdbWasmModule] = await Promise.all([
      WebAssembly.compile(fs.readFileSync(path.join(distDir, "pglite.wasm"))),
      WebAssembly.compile(fs.readFileSync(path.join(distDir, "initdb.wasm"))),
    ]);
    const fsBundle = new Blob([fs.readFileSync(path.join(distDir, "pglite.data"))]);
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

  global._pgliteClient = client;
  global._appDb = drizzlePglite(client, { schema }) as unknown as AppDatabase;
  return global._appDb;
}

export async function ensureDbReady(): Promise<AppDatabase> {
  if (global._appDb) {
    if (global._dbReadyPromise) await global._dbReadyPromise;
    return global._appDb;
  }

  if (!global._dbReadyPromise) {
    const initFn = isExternalPostgresConfigured() ? initExternalPostgresDb : initLocalPgliteDb;
    global._dbReadyPromise = initFn()
      .then(() => undefined)
      .catch((err) => {
        global._dbReadyPromise = undefined;
        throw err;
      });
  }
  await global._dbReadyPromise;
  if (!global._appDb) {
    throw new Error("PostgreSQL database failed to initialize.");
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
