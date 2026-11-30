/**
 * Brings the database schema up to date.
 *   npm run db:migrate                 always (local PGlite or DATABASE_URL)
 *   tsx scripts/migrate.ts --if-configured   only when DATABASE_URL is set; runs on every Vercel build
 */
import { runMigrations } from '../lib/db';

if (process.argv.includes('--if-configured') && !process.env.DATABASE_URL) {
  console.log('convergence: no DATABASE_URL, skipping migrations');
  process.exit(0);
}
runMigrations().then(() => { console.log('convergence: database up to date'); process.exit(0); },
  e => { console.error(e); process.exit(1); });
