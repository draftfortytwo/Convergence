/**
 * A stand-in for the Claude Messages API, for end-to-end tests without an API
 * key. Speaks the real streaming (SSE) format, so the official SDK and the
 * editor's loop run unchanged. Replies follow a script keyed on the person's
 * latest message; each request is logged to FAKE_CLAUDE_LOG for assertions.
 *
 *   node test/fake-claude.mjs            # listens on :4300
 *   ANTHROPIC_BASE_URL=http://localhost:4300 ANTHROPIC_API_KEY=test npm start
 */
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT ?? 4300);
const LOG = process.env.FAKE_CLAUDE_LOG ?? '/tmp/fake-claude.jsonl';

const ada = { name: 'Dr. Ada Lovelace', label: 'Advisor', org: 'Analytical Engines Ltd', tag: 'UK' };

/** step → reply, per scripted request. A reply is { text } or { tool, input } (with optional text first). */
const SCRIPTS = [
  {
    match: /advisor/i,
    steps: [
      { text: 'Let me look at the committee page.', tool: 'read_page', input: { slug: 'committee' } },
      // a deliberately invalid edit, to check refused edits come back and get retried
      { tool: 'edit_page', input: { slug: 'committee', operations: [{ op: 'add', path: '/blocks/advisors/props/groups/0/people/-', value: { ...ada, name: '' } }] } },
      { tool: 'edit_page', input: { slug: 'committee', operations: [{ op: 'add', path: '/blocks/advisors/props/groups/0/people/-', value: ada }] } },
      { text: 'I’ve added **Dr. Ada Lovelace** (Analytical Engines Ltd, UK) to the advisors. Check the preview, then publish when you’re happy.' },
    ],
  },
  {
    match: /co-?chair/i,
    steps: [
      { tool: 'read_site_wide', input: { name: 'tracks' } },
      { tool: 'edit_site_wide', input: { name: 'tracks', operations: [{ op: 'replace', path: '/0/coChair', value: 'Dr. Sapna V M' }] } },
      { text: 'Done: Track 01’s co-chair is now Dr. Sapna V M. It updates everywhere the tracks appear.' },
    ],
  },
  {
    match: /speakers page/i,
    steps: [
      { tool: 'block_schema', input: { type: 'people-grid' } },
      { tool: 'create_page', input: { slug: 'key-speakers', title: 'Key Speakers', description: 'Keynote speakers at PESU TRIDENT 2027.', blocks: [
        { id: 'intro', type: 'page-hero', props: { eyebrow: 'Key speakers', statement: 'Voices from **industry and academia.**', intro: 'Our keynote speakers will be announced here.' } },
        { id: 'speakers', type: 'people-grid', props: { heading: 'Keynotes', background: 'ivory', groups: [{ people: [{ name: 'Dr. Grace Hopper', label: 'Keynote', org: 'US Navy' }] }] } },
      ] } },
      { text: 'I’ve made a Key Speakers page with an introduction and a keynote list. It’ll be at /key-speakers once published.' },
    ],
  },
];

const fresh = m => m.role === 'user' && (typeof m.content === 'string' || !m.content.some(b => b.type === 'tool_result'));
const textOf = m => (typeof m.content === 'string' ? m.content : m.content.filter(b => b.type === 'text').map(b => b.text).join('\n'));

/**
 * The real API's rules for thinking blocks: a block's signature is bound to the
 * system prompt it was written under, and in a tool-use turn the latest
 * assistant message must come back with its thinking.
 */
function check(body) {
  const sig = 'sig:' + crypto.createHash('sha256').update(JSON.stringify(body.system ?? '')).digest('hex').slice(0, 16);
  for (const [i, m] of body.messages.entries()) {
    if (m.role !== 'assistant' || typeof m.content === 'string') continue;
    for (const [j, b] of m.content.entries()) {
      if (b.type === 'thinking' && b.signature !== sig) return `messages.${i}.content.${j}: Invalid \`signature\` in \`thinking\` block. The \`system\` prompt differs from the one this block was created with.`;
    }
  }
  const last = body.messages[body.messages.length - 1];
  if (last && !fresh(last)) {
    const prev = body.messages[body.messages.length - 2];
    if (!prev?.content?.some?.(b => b.type === 'thinking')) return 'The latest assistant message in a tool-use turn must include its thinking block.';
  }
  return { sig };
}

function reply(body) {
  const msgs = body.messages;
  let lastUser = msgs.length - 1;
  while (lastUser >= 0 && !fresh(msgs[lastUser])) lastUser--;
  const said = msgs[lastUser] ? textOf(msgs[lastUser]).replace(/<site_state>[\s\S]*?<\/site_state>/, '') : '';
  const step = msgs.slice(lastUser + 1).filter(m => m.role === 'assistant').length;
  const script = SCRIPTS.find(s => s.match.test(said));
  if (!script) return { text: 'I can help with that. What exactly would you like to change?' };
  return script.steps[Math.min(step, script.steps.length - 1)];
}

let n = 0;
http.createServer((req, res) => {
  if (req.method !== 'POST' || !req.url.startsWith('/v1/messages')) { res.writeHead(404).end(); return; }
  let raw = '';
  req.on('data', c => (raw += c));
  req.on('end', () => {
    const body = JSON.parse(raw);
    const checked = check(body);
    if (typeof checked === 'string') {
      fs.appendFileSync(LOG, JSON.stringify({ at: Date.now(), rejected: checked }) + '\n');
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: checked } }));
      return;
    }
    const r = reply(body);
    fs.appendFileSync(LOG, JSON.stringify({ at: Date.now(), reply: r, request: body }) + '\n');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`);
    const id = `msg_fake_${++n}`;
    send('message_start', { message: { id, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 1, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 } } });
    let i = 0;
    // every reply starts with thinking, signed for this system prompt
    send('content_block_start', { index: i, content_block: { type: 'thinking', thinking: '', signature: '' } });
    send('content_block_delta', { index: i, delta: { type: 'thinking_delta', thinking: 'Working out what to change.' } });
    send('content_block_delta', { index: i, delta: { type: 'signature_delta', signature: checked.sig } });
    send('content_block_stop', { index: i });
    i++;
    if (r.text) {
      send('content_block_start', { index: i, content_block: { type: 'text', text: '' } });
      for (const piece of r.text.match(/.{1,12}/gs)) send('content_block_delta', { index: i, delta: { type: 'text_delta', text: piece } });
      send('content_block_stop', { index: i });
      i++;
    }
    if (r.tool) {
      send('content_block_start', { index: i, content_block: { type: 'tool_use', id: `toolu_${n}`, name: r.tool, input: {} } });
      send('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(r.input) } });
      send('content_block_stop', { index: i });
    }
    send('message_delta', { delta: { stop_reason: r.tool ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 40 } });
    send('message_stop', {});
    res.end();
  });
}).listen(PORT, () => console.log(`fake Claude on :${PORT}`));
