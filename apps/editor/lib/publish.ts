import 'server-only';
import { and, desc, eq } from 'drizzle-orm';
import { db, schema } from './db';
import type { SiteRow, User } from './db/schema';
import { Draft, type DraftFiles, type Published } from './draft/draft';
import { equal, type Change } from './draft/diff';
import { ConflictError, StoreError, storeFor } from './store';
import type { SiteContent } from './github';
import type { Chat } from './assistant/run';

export class PublishError extends Error {}

/** The signed-in person's draft for a site: content files and chat so far. */
export async function loadDraft(site: SiteRow, user: User, content: SiteContent) {
  const [row] = await db.select().from(schema.drafts).where(and(eq(schema.drafts.siteId, site.id), eq(schema.drafts.userId, user.id)));
  const stored = row?.messages as Partial<Chat> | undefined;
  return {
    draft: new Draft(asPublished(content), (row?.files as DraftFiles) ?? {}),
    chat: { api: stored?.api ?? [], transcript: stored?.transcript ?? [] } as Chat,
  };
}

export async function saveDraft(site: SiteRow, user: User, files: DraftFiles, chat: Chat) {
  const values = { siteId: site.id, userId: user.id, files, messages: chat, updatedAt: new Date() };
  await db.insert(schema.drafts).values(values)
    .onConflictDoUpdate({ target: [schema.drafts.siteId, schema.drafts.userId], set: { files, messages: chat, updatedAt: values.updatedAt } });
}

export async function clearDraft(site: SiteRow, user: User) {
  await db.delete(schema.drafts).where(and(eq(schema.drafts.siteId, site.id), eq(schema.drafts.userId, user.id)));
}

export const asPublished = (c: SiteContent): Published => ({ manifest: c.manifest, pages: c.pages as Published['pages'], globals: c.globals });

/** "Committee › Advisors (2 changes), Tracks (1 change)": a one-line summary for history and commit messages. */
export function summarise(changes: Change[]): string {
  const groups = new Map<string, number>();
  for (const c of changes) {
    const key = c.where.slice(0, 2).join(' › ');
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const parts = [...groups].map(([k, n]) => `${k} (${n} change${n === 1 ? '' : 's'})`);
  return parts.length > 3 ? `${parts.slice(0, 3).join(', ')} and ${parts.length - 3} more` : parts.join(', ');
}

function describe(c: Change) {
  const where = c.where.join(' › ');
  if (c.what === 'changed') return `${where}: “${c.before}” → “${c.after}”`;
  if (c.what === 'added') return `${where}: added${c.after ? ` “${c.after}”` : ''}`;
  if (c.what === 'removed') return `${where}: removed${c.before ? ` “${c.before}”` : ''}`;
  return `${where}: reordered`;
}

function message(title: string, changes: Change[], user: User) {
  const lines = changes.slice(0, 40).map(c => `- ${describe(c)}`);
  if (changes.length > 40) lines.push(`- …and ${changes.length - 40} more`);
  return `${title}\n\n${lines.join('\n')}\n\nPublished by ${user.name ?? user.email} <${user.email}> with convergence`;
}

/**
 * Publishes a draft as one commit on the site's branch, which redeploys the
 * site. Refuses if the draft is invalid, or if any file it changes was
 * changed by someone else since the draft started from it.
 */
export async function publish(site: SiteRow, user: User, draft: Draft) {
  if (draft.isEmpty) throw new PublishError('There are no changes to publish.');
  const problems = draft.problems();
  if (problems.length) throw new PublishError(`Some content isn't valid:\n${problems.join('\n')}`);

  const store = storeFor(site);
  const head = await store.head();
  const conflicts: string[] = [];
  for (const [path, f] of Object.entries(draft.files)) {
    if (!equal(await store.read(path, head), f.base)) conflicts.push(path);
  }
  if (conflicts.length) {
    throw new PublishError(`Someone else changed ${conflicts.map(p => p.split('/').pop()).join(', ')} since you started. Discard your draft and make the change again, so theirs isn't overwritten.`);
  }

  const changes = draft.changes();
  const summary = summarise(changes);
  const files = Object.fromEntries(Object.entries(draft.files).map(([p, f]) => [p, f.draft]));
  const author = { name: user.name ?? user.email, email: user.email };
  let sha: string;
  try {
    sha = await store.commit({ parent: head, files, message: message(summary, changes, user), author });
  } catch (e) {
    if (e instanceof ConflictError || e instanceof StoreError) throw new PublishError(e.message);
    throw e;
  }

  const [row] = await db.insert(schema.publishes).values({
    siteId: site.id, userId: user.id, kind: 'publish', commitSha: sha, parentSha: head, summary, changes, files: Object.keys(files),
  }).returning();
  await clearDraft(site, user);
  return row;
}

/**
 * Undoes a publish with a new commit that puts its files back as they were
 * before it. Refuses if any of those files has changed since, because undoing
 * then would also throw away the later change.
 */
export async function undo(site: SiteRow, user: User, publishId: string) {
  const [row] = await db.select().from(schema.publishes).where(and(eq(schema.publishes.id, publishId), eq(schema.publishes.siteId, site.id)));
  if (!row) throw new PublishError('That change isn’t in this site’s history.');
  if (row.undoneBy) throw new PublishError('That change has already been undone.');

  const store = storeFor(site);
  const head = await store.head();
  const restore: Record<string, unknown | null> = {};
  for (const path of row.files) {
    const [now, after, before] = await Promise.all([store.read(path, head), store.read(path, row.commitSha), store.read(path, row.parentSha)]);
    if (!equal(now, after)) throw new PublishError('This content has been changed again since, so undoing would also undo the later change. Undo the later change first.');
    restore[path] = before;
  }

  const changes = (row.changes as Change[]).map(reverse);
  const title = `Undo: ${row.summary}`;
  let sha: string;
  try {
    sha = await store.commit({ parent: head, files: restore, message: message(title, changes, user), author: { name: user.name ?? user.email, email: user.email } });
  } catch (e) {
    if (e instanceof ConflictError || e instanceof StoreError) throw new PublishError(e.message);
    throw e;
  }
  const [undoRow] = await db.insert(schema.publishes).values({
    siteId: site.id, userId: user.id, kind: 'undo', commitSha: sha, parentSha: head, summary: title, changes, files: row.files, undoes: row.id,
  }).returning();
  await db.update(schema.publishes).set({ undoneBy: undoRow.id }).where(eq(schema.publishes.id, row.id));
  return undoRow;
}

const reverse = (c: Change): Change => ({
  ...c,
  what: c.what === 'added' ? 'removed' : c.what === 'removed' ? 'added' : c.what,
  before: c.after,
  after: c.before,
});

export async function history(site: SiteRow, limit = 50) {
  return db.select({ p: schema.publishes, name: schema.users.name, email: schema.users.email })
    .from(schema.publishes)
    .leftJoin(schema.users, eq(schema.publishes.userId, schema.users.id))
    .where(eq(schema.publishes.siteId, site.id))
    .orderBy(desc(schema.publishes.createdAt))
    .limit(limit);
}
