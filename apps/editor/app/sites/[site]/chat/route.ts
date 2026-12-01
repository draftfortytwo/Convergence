import { currentUser } from '@/lib/auth';
import { siteFor } from '@/lib/sites';
import { readSite, SiteReadError } from '@/lib/github';
import { loadDraft, saveDraft } from '@/lib/publish';
import { converse, AssistantUnavailable } from '@/lib/assistant/run';
import { viewOf } from '@/lib/view/state';
import Anthropic from '@anthropic-ai/sdk';

export const maxDuration = 120;

/** One person can run one conversation turn per site at a time (per server instance). */
const busy = new Set<string>();

/**
 * Streams one conversation turn as server-sent events: text deltas, activity
 * lines, draft snapshots (after each edit) and done or error.
 */
export async function POST(req: Request, { params }: { params: Promise<{ site: string }> }) {
  const user = await currentUser();
  if (!user) return new Response('Sign in again', { status: 401 });
  const site = await siteFor(user, (await params).site);
  if (!site) return new Response('Not found', { status: 404 });

  const body = await req.json().catch(() => null) as { message?: unknown } | null;
  const text = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!text || text.length > 4000) return new Response('Message must be 1–4000 characters', { status: 400 });

  const key = `${site.id}:${user.id}`;
  if (busy.has(key)) return new Response('Still working on your last message', { status: 409 });
  busy.add(key);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (ev: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
      try {
        const content = await readSite(site);
        const { draft, chat } = await loadDraft(site, user, content);
        const persist = () => saveDraft(site, user, draft.files, chat);
        for await (const ev of converse({ site, user, draft, chat, text, persist })) {
          send(ev.type === 'draft' ? { ...ev, view: viewOf(draft) } : ev);
        }
      } catch (e) {
        const known = e instanceof AssistantUnavailable || e instanceof SiteReadError;
        if (!known) console.error('[convergence] chat failed', e);
        send({ type: 'error', message: known ? (e as Error).message : explain(e, user.role === 'staff') });
      } finally {
        busy.delete(key);
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}

/**
 * A failure in plain words. Anthropic API errors say what to fix (key,
 * credit, model, rate limit); staff also see the underlying message, so a
 * setup problem can be diagnosed without opening Vercel's logs.
 */
function explain(e: unknown, staff: boolean): string {
  const generic = 'Something went wrong talking to the assistant. Try again.';
  if (e instanceof Anthropic.APIError) {
    const detail = staff ? ` (Anthropic ${e.status ?? ''}: ${e.message})` : '';
    if (e.status === 401) return `The assistant’s API key isn’t valid. draft42 needs to check ANTHROPIC_API_KEY.${detail}`;
    if (e.status === 403) return `The assistant’s API key isn’t allowed to do this. draft42 needs to check the Anthropic account.${detail}`;
    if (e.status === 404) return `The assistant’s model isn’t available on this account. draft42 needs to check ANTHROPIC_MODEL.${detail}`;
    if (e.status === 429) return `The assistant is busy (rate limit). Wait a minute and try again.${detail}`;
    if (e.status === 400 && /credit|billing|balance/i.test(e.message)) return `The Anthropic account is out of credit. draft42 needs to top it up.${detail}`;
    if (e.status === 529 || (e.status ?? 0) >= 500) return `Anthropic’s service is having trouble right now. Try again shortly.${detail}`;
    return `${generic}${detail}`;
  }
  return staff && e instanceof Error ? `${generic} (${e.name}: ${e.message.slice(0, 200)})` : generic;
}
