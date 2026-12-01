import { test } from 'node:test';
import assert from 'node:assert/strict';
import type Anthropic from '@anthropic-ai/sdk';
import { closeOpenTurn, forRequest } from '../lib/assistant/history';

const thinking = (sig: string) => ({ type: 'thinking', thinking: '…', signature: sig }) as Anthropic.ThinkingBlockParam;
const toolUse = (id: string) => ({ type: 'tool_use', id, name: 'read_page', input: { slug: 'committee' } }) as Anthropic.ToolUseBlockParam;
const toolResult = (id: string) => ({ role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: '{}' }] }) as Anthropic.MessageParam;
const said = (t: string) => ({ role: 'user', content: [{ type: 'text', text: t }] }) as Anthropic.MessageParam;

test('thinking is kept for the current turn only', () => {
  const api: Anthropic.MessageParam[] = [
    said('first'), { role: 'assistant', content: [thinking('old'), toolUse('a')] }, toolResult('a'),
    { role: 'assistant', content: [thinking('old2'), { type: 'text', text: 'done' }] },
    said('second'), { role: 'assistant', content: [thinking('new'), toolUse('b')] }, toolResult('b'),
  ];
  const out = forRequest(api);
  const kinds = out.map(m => (typeof m.content === 'string' ? 'str' : m.content.map(b => b.type).join('+')));
  assert.deepEqual(kinds, ['text', 'tool_use', 'tool_result', 'text', 'text', 'thinking+tool_use', 'tool_result']);
  assert.equal((api[1].content as unknown[]).length, 2, 'stored history unchanged');
});

test('a turn that broke after a tool result is closed before the next message', () => {
  // what the failed chat looked like: Claude read a page, then the next call failed
  const api: Anthropic.MessageParam[] = [said('make the card green'), { role: 'assistant', content: [thinking('stale'), toolUse('a')] }, toolResult('a')];
  closeOpenTurn(api);
  api.push(said('change a role'));
  const out = forRequest(api);
  assert.deepEqual(out.map(m => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
  assert.ok(out.every(m => typeof m.content === 'string' || !m.content.some(b => b.type === 'thinking')), 'no stale thinking sent');
});

test('a turn that broke before any reply is closed too, and a finished turn is left alone', () => {
  const broken: Anthropic.MessageParam[] = [said('hello')];
  closeOpenTurn(broken);
  assert.equal(broken.at(-1)!.role, 'assistant');
  const fine: Anthropic.MessageParam[] = [said('hi'), { role: 'assistant', content: [{ type: 'text', text: 'hello' }] }];
  closeOpenTurn(fine);
  assert.equal(fine.length, 2);
});
