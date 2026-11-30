import 'server-only';
import { asc, eq, and } from 'drizzle-orm';
import { db, schema } from './db';
import type { SiteRow, User } from './db/schema';

/** Sites this user may open: every site for staff, their memberships for clients. */
export async function sitesFor(user: User): Promise<SiteRow[]> {
  if (user.role === 'staff') return db.select().from(schema.sites).orderBy(asc(schema.sites.name));
  const rows = await db.select({ site: schema.sites }).from(schema.memberships)
    .innerJoin(schema.sites, eq(schema.memberships.siteId, schema.sites.id))
    .where(eq(schema.memberships.userId, user.id))
    .orderBy(asc(schema.sites.name));
  return rows.map(r => r.site);
}

/** One site by slug, or null if it doesn't exist or this user may not open it. */
export async function siteFor(user: User, slug: string): Promise<SiteRow | null> {
  const [site] = await db.select().from(schema.sites).where(eq(schema.sites.slug, slug));
  if (!site) return null;
  if (user.role === 'staff') return site;
  const [m] = await db.select().from(schema.memberships)
    .where(and(eq(schema.memberships.userId, user.id), eq(schema.memberships.siteId, site.id)));
  return m ? site : null;
}
