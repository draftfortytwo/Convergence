/**
 * Invite someone, or change their role or sites.
 *
 *   npm run invite -- dhanush@draft42.in --staff
 *   npm run invite -- editor@pes.edu --site pesu-trident --name "Asha R"
 *
 * Clients see only the sites they're added to; staff see every site.
 * Run with `next dev` stopped when using the local database.
 */
import { eq } from 'drizzle-orm';
import { db, schema, runMigrations } from '../lib/db';

async function main() {
  const args = process.argv.slice(2);
  const email = args.find(a => a.includes('@'))?.trim().toLowerCase();
  const flag = (f: string) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  if (!email) throw new Error('usage: npm run invite -- <email> [--staff] [--site <slug>] [--name <name>]');
  await runMigrations();

  const role = args.includes('--staff') ? 'staff' : undefined;
  const name = flag('--name');
  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  const [user] = existing
    ? await db.update(schema.users).set({ ...(role && { role }), ...(name && { name }) }).where(eq(schema.users.id, existing.id)).returning()
    : await db.insert(schema.users).values({ email, role: role ?? 'client', name }).returning();

  const slug = flag('--site');
  if (slug) {
    const [site] = await db.select().from(schema.sites).where(eq(schema.sites.slug, slug));
    if (!site) throw new Error(`No site "${slug}"`);
    await db.insert(schema.memberships).values({ userId: user.id, siteId: site.id }).onConflictDoNothing();
  }
  console.log(`convergence: ${existing ? 'updated' : 'invited'} ${email} (${user.role})${slug ? `, site ${slug}` : ''}`);
}

main().then(() => process.exit(0), e => { console.error(e.message); process.exit(1); });
