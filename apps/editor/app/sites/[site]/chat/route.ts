import { currentUser } from '@/lib/auth';
import { siteFor } from '@/lib/sites';
import { readSite, SiteReadError } from '@/lib/github';
import { loadDraft, saveDraft } from '@/lib/publish';
import { converse, AssistantUnavailable } from '@/lib/assistant/run';
import { viewOf } from '@/lib/view/state';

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
        send({ type: 'error', message: known ? (e as Error).message : 'Something went wrong talking to the assistant. Try again.' });
      } finally {
        busy.delete(key);
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}
