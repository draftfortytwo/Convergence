/**
 * Adds a site the editor can work on (or updates it).
 *
 *   npm run seed -- pesu-trident "PESU TRIDENT 2027" draftfortytwo/pesu-trident https://pesu-trident.vercel.app
 *
 * Then invite people with `npm run invite`.
 */
import { db, schema, runMigrations } from '../lib/db';

async function main() {
  const [slug, name, repo, siteUrl] = process.argv.slice(2);
  if (!slug || !name || !repo?.includes('/') || !siteUrl) {
    throw new Error('usage: npm run seed -- <slug> <name> <owner/repo> <site url>');
  }
  await runMigrations();
  const [repoOwner, repoName] = repo.split('/');
  const values = { slug, name, repoOwner, repoName, siteUrl: siteUrl.replace(/\/$/, '') };
  await db.insert(schema.sites).values(values)
    .onConflictDoUpdate({ target: schema.sites.slug, set: values });
  console.log(`convergence: site ${slug} → ${repo} (${values.siteUrl})`);
}

main().then(() => process.exit(0), e => { console.error(e.message); process.exit(1); });
