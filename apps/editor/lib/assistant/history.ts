import type Anthropic from '@anthropic-ai/sdk';

/** Helpers for the stored Claude conversation. No server-only imports, so they can be unit-tested. */

/** A message the person typed (as opposed to tool results sent back to Claude). */
export function isFreshUserMessage(m: Anthropic.MessageParam): boolean {
  return m.role === 'user' && (typeof m.content === 'string' || !m.content.some(b => b.type === 'tool_result'));
}

/**
 * The conversation as sent: Claude's thinking is kept only for the current
 * turn, where the API needs it alongside tool use. Earlier turns' thinking
 * is dropped: the API doesn't need it, and it would be rejected if the
 * instructions it was written under have changed since.
 */
export function forRequest(api: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  let current = api.length - 1;
  while (current > 0 && !isFreshUserMessage(api[current])) current--;
  return api.map((m, i) => {
    if (i >= current || m.role !== 'assistant' || typeof m.content === 'string') return m;
    const content = m.content.filter(b => b.type !== 'thinking' && b.type !== 'redacted_thinking');
    return { ...m, content: content.length ? content : [{ type: 'text', text: '(no reply)' }] };
  });
}

/**
 * If the last turn stopped part-way (an error after Claude used a tool, or
 * before it replied at all), the stored conversation ends on a user message.
 * Close that turn with a short assistant note, so the next message starts a
 * clean turn and the unfinished step's tool results aren't mistaken for it.
 */
export function closeOpenTurn(api: Anthropic.MessageParam[]) {
  const last = api[api.length - 1];
  if (last?.role === 'user') api.push({ role: 'assistant', content: [{ type: 'text', text: '(That step was interrupted before it finished.)' }] });
}
