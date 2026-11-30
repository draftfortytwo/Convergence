import { runMigrations } from '../lib/db';

runMigrations().then(() => { console.log('convergence: database up to date'); process.exit(0); },
  e => { console.error(e); process.exit(1); });
