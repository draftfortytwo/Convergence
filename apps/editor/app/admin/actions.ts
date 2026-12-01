'use server';

import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';
import { requireStaff, normaliseEmail } from '@/lib/auth';
import { db, schema } from '@/lib/db';
import { readSite, SiteReadError } from '@/lib/github';

export type FormState = { ok?: string; error?: string };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Adds a site, or updates one with the same slug. Checks the repo is readable and set up for Loop (the convergence kit) first. */
export async function saveSite(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const name = String(form.get('name') ?? '').trim();
  const slug = String(form.get('slug') ?? '').trim();
  const repo = String(form.get('repo') ?? '').trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
  const branch = String(form.get('branch') ?? '').trim() || 'main';
  let siteUrl = String(form.get('siteUrl') ?? '').trim().replace(/\/$/, '');
  if (!name || !SLUG.test(slug)) return { error: 'Give the site a name and a short id like "pesu-trident".' };
  const [repoOwner, repoName, ...rest] = repo.split('/');
  if (!repoOwner || !repoName || rest.length) return { error: 'Repo should look like draftfortytwo/pesu-trident.' };
  try { siteUrl = new URL(siteUrl).origin; } catch { return { error: 'Site address should be a full URL, e.g. https://pesu-trident.vercel.app' }; }

  const values = { name, slug, repoOwner, repoName, branch, siteUrl };
  try {
    await readSite(values as never);
  } catch (e) {
    if (e instanceof SiteReadError) return { error: `Saved nothing: ${e.message}` };
    throw e;
  }
  await db.insert(schema.sites).values(values).onConflictDoUpdate({ target: schema.sites.slug, set: values });
  revalidatePath('/admin');
  revalidatePath('/sites');
  return { ok: `${name} is ready. Add ${process.env.APP_URL ?? 'this editor’s address'} to CONVERGENCE_EDITOR_ORIGINS on the site’s Vercel project so previews work.` };
}

/** Invites someone (or updates them): role, name, and which sites a client can open. */
export async function invitePerson(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const email = normaliseEmail(String(form.get('email') ?? ''));
  const name = String(form.get('name') ?? '').trim() || null;
  const role = form.get('role') === 'staff' ? 'staff' : 'client';
  const siteIds = form.getAll('sites').map(String);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' };
  if (role === 'client' && siteIds.length === 0) return { error: 'Pick at least one site for a client.' };

  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  const [user] = existing
    ? await db.update(schema.users).set({ role, ...(name && { name }) }).where(eq(schema.users.id, existing.id)).returning()
    : await db.insert(schema.users).values({ email, role, name }).returning();
  for (const siteId of siteIds) await db.insert(schema.memberships).values({ userId: user.id, siteId }).onConflictDoNothing();
  revalidatePath('/admin');
  return { ok: `${existing ? 'Updated' : 'Invited'} ${email}. They can sign in at ${process.env.APP_URL ?? 'this address'}/login. No email is sent until they ask for a sign-in link.` };
}

export async function removeAccess(form: FormData) {
  const me = await requireStaff();
  const userId = String(form.get('userId'));
  const siteId = form.get('siteId');
  if (userId === me.id) return; // don't lock yourself out
  if (siteId) await db.delete(schema.memberships).where(and(eq(schema.memberships.userId, userId), eq(schema.memberships.siteId, String(siteId))));
  else await db.delete(schema.users).where(eq(schema.users.id, userId));
  revalidatePath('/admin');
}
