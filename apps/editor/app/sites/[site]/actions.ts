'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { siteFor } from '@/lib/sites';
import { readSite } from '@/lib/github';
import { clearDraft, loadDraft, publish, PublishError, saveDraft, undo } from '@/lib/publish';

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

async function context(slug: string) {
  const user = await requireUser();
  const site = await siteFor(user, slug);
  if (!site) throw new PublishError('Site not found');
  return { user, site };
}

async function guard(fn: () => Promise<string>): Promise<ActionResult> {
  try {
    return { ok: true, message: await fn() };
  } catch (e) {
    if (e instanceof PublishError) return { ok: false, message: e.message };
    console.error('[convergence] action failed', e);
    return { ok: false, message: 'Something went wrong. Nothing was changed. Try again.' };
  }
}

export async function publishDraft(slug: string): Promise<ActionResult> {
  return guard(async () => {
    const { user, site } = await context(slug);
    const { draft, chat } = await loadDraft(site, user, await readSite(site));
    const row = await publish(site, user, draft);
    // keep the conversation, so the person can carry on from where they were
    await saveDraft(site, user, {}, chat);
    revalidatePath(`/sites/${slug}`);
    return `Published: ${row.summary}. The live site updates in about a minute.`;
  });
}

/** Throws away the draft's changes. `startOver` also clears the conversation. */
export async function discardDraft(slug: string, startOver = false): Promise<ActionResult> {
  return guard(async () => {
    const { user, site } = await context(slug);
    if (startOver) await clearDraft(site, user);
    else {
      const { chat } = await loadDraft(site, user, await readSite(site));
      chat.transcript.push({ kind: 'activity', text: 'Changes discarded' });
      chat.api.push({ role: 'user', content: '(The person discarded all pending changes; the draft now matches the published site.)' }, { role: 'assistant', content: 'Understood.' });
      await saveDraft(site, user, {}, chat);
    }
    revalidatePath(`/sites/${slug}`);
    return startOver ? 'Started over.' : 'Changes discarded.';
  });
}

export async function undoPublish(slug: string, publishId: string): Promise<ActionResult> {
  return guard(async () => {
    const { user, site } = await context(slug);
    const row = await undo(site, user, publishId);
    revalidatePath(`/sites/${slug}`);
    revalidatePath(`/sites/${slug}/history`);
    return `${row.summary}. The live site updates in about a minute.`;
  });
}
