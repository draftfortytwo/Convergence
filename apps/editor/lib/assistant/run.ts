import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { db, schema } from '../db';
import type { SiteRow, User } from '../db/schema';
import type { Draft } from '../draft/draft';
import { stablePrompt, statePrompt } from './prompt';
import { runTool, TOOLS, type ToolOutcome } from './tools';
import { closeOpenTurn, forRequest, isFreshUserMessage } from './history';

/** What the chat panel shows: people's messages, Claude's replies, and a short line for each action. */
export type TranscriptItem =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string }
  | { kind: 'activity'; text: string; error?: boolean };

/** The chat as stored with the draft: the API conversation, and the transcript shown to the person. */
export type Chat = { api: Anthropic.MessageParam[]; transcript: TranscriptItem[] };

export type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'activity'; text: string; error?: boolean }
  | { type: 'draft'; focus?: ToolOutcome['focus'] }
  | { type: 'error'; message: string }
  | { type: 'done' };

const MODEL = () => process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5';
const MAX_ROUNDS = 12;
const MAX_API_MESSAGES = 60;

export class AssistantUnavailable extends Error {}

/**
 * One turn of the conversation: sends the person's message, then lets Claude
 * read and edit through its tools until it replies. Yields events for the
 * chat panel as it goes; the draft and chat are updated in place, and
 * `persist` is called whenever the draft changes and at the end.
 */
export async function* converse(opts: {
  site: SiteRow;
  user: User;
  draft: Draft;
  chat: Chat;
  text: string;
  persist: () => Promise<void>;
}): AsyncGenerator<ChatEvent> {
  const { site, user, draft, chat, text, persist } = opts;
  if (!process.env.ANTHROPIC_API_KEY) throw new AssistantUnavailable('The assistant isn’t set up yet (ANTHROPIC_API_KEY is missing).');
  const client = new Anthropic();

  closeOpenTurn(chat.api);
  // the draft's current state travels with the message, not in the system prompt: Claude's thinking is
  // bound to the system prompt it was written under, so the system prompt must not change between steps
  chat.api.push({ role: 'user', content: [{ type: 'text', text: `<site_state>\n${statePrompt(draft)}\n</site_state>` }, { type: 'text', text }] });
  chat.transcript.push({ kind: 'user', text });
  trim(chat);
  const system = [{ type: 'text' as const, text: stablePrompt(site.name, site.siteUrl, draft), cache_control: { type: 'ephemeral' as const } }];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const stream = client.messages.stream({
      model: MODEL(),
      max_tokens: 4096,
      system,
      tools: TOOLS,
      messages: forRequest(chat.api),
    });

    let replyText = '';
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
        replyText += ev.delta.text;
        yield { type: 'text', delta: ev.delta.text };
      }
    }
    const msg = await stream.finalMessage();
    await logUsage(site, user, msg);
    chat.api.push({ role: 'assistant', content: msg.content });
    if (replyText.trim()) chat.transcript.push({ kind: 'assistant', text: replyText.trim() });

    const uses = msg.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    if (msg.stop_reason !== 'tool_use' || uses.length === 0) break;

    const results: Anthropic.ToolResultBlockParam[] = [];
    let changed = false;
    let focus: ToolOutcome['focus'];
    for (const use of uses) {
      const out = runTool(draft, use.name, (use.input ?? {}) as Record<string, unknown>);
      results.push({ type: 'tool_result', tool_use_id: use.id, content: out.content, is_error: out.isError });
      // refused attempts are retried by Claude; only show them if they're the last word
      if (!out.isError) {
        chat.transcript.push({ kind: 'activity', text: out.activity });
        yield { type: 'activity', text: out.activity };
      }
      if (out.changed) { changed = true; focus = out.focus ?? focus; }
    }
    chat.api.push({ role: 'user', content: results });
    if (changed) {
      await persist();
      yield { type: 'draft', focus };
    }
    if (round === MAX_ROUNDS - 1) {
      chat.transcript.push({ kind: 'activity', text: 'Stopped: this took too many steps. Try a smaller request.', error: true });
      yield { type: 'activity', text: 'Stopped: this took too many steps. Try a smaller request.', error: true };
    }
  }
  await persist();
  yield { type: 'done' };
}

/** Keeps the API conversation bounded, cutting only where a fresh user message starts. */
function trim(chat: Chat) {
  if (chat.api.length <= MAX_API_MESSAGES) return;
  let start = chat.api.length - MAX_API_MESSAGES;
  while (start < chat.api.length && !isFreshUserMessage(chat.api[start])) start++;
  chat.api = chat.api.slice(start);
  chat.transcript = chat.transcript.slice(-80);
}

async function logUsage(site: SiteRow, user: User, msg: Anthropic.Message) {
  try {
    await db.insert(schema.usage).values({
      siteId: site.id, userId: user.id, model: msg.model,
      inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens,
      cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0, cacheWriteTokens: msg.usage.cache_creation_input_tokens ?? 0,
    });
  } catch (e) {
    console.error('[convergence] usage log failed', e);
  }
}
