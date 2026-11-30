import path from 'node:path';
import fs from 'node:fs';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { migrate as migrateNeon } from 'drizzle-orm/neon-http/migrator';
import { PGlite } from '@electric-sql/pglite';
import { neon } from '@neondatabase/serverless';
import * as schema from './schema';

export type DB = ReturnType<typeof drizzlePglite<typeof schema>>;

const MIGRATIONS = path.join(process.cwd(), 'migrations');
const LOCAL_DIR = path.join(process.cwd(), '.data', 'pglite');

/**
 * Postgres: Neon when DATABASE_URL is set (Vercel), otherwise PGlite, an
 * embedded Postgres stored in .data/ (local development). Same SQL either way.
 * Only one process can open the local database at a time: stop `next dev`
 * before running the seed or invite scripts.
 */
function create(): DB {
  if (process.env.DATABASE_URL) {
    return drizzleNeon(neon(process.env.DATABASE_URL), { schema }) as unknown as DB;
  }
  if (process.env.VERCEL) throw new Error('DATABASE_URL must be set on Vercel');
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  return drizzlePglite(new PGlite(LOCAL_DIR), { schema });
}

const g = globalThis as unknown as { __convergenceDb?: DB };
const real = (): DB => g.__convergenceDb ?? (g.__convergenceDb = create());

/**
 * The database, connected on first use rather than on import, so building
 * the app (which loads every route) never needs DATABASE_URL.
 */
export const db: DB = new Proxy({} as DB, {
  get(_, prop) {
    const target = real() as unknown as Record<PropertyKey, unknown>;
    const value = target[prop];
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
  },
});

export async function runMigrations() {
  if (process.env.DATABASE_URL) await migrateNeon(real() as never, { migrationsFolder: MIGRATIONS });
  else await migratePglite(real(), { migrationsFolder: MIGRATIONS });
}

export { schema };
