import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Draft, EditError } from '../lib/draft/draft';
import { applyPatch } from '../lib/draft/patch';

// TRIDENT's real manifest and content (a checkout next to this repo, or TRIDENT_DIR)
const dir = process.env.TRIDENT_DIR ?? path.resolve(__dirname, '../../../../pesu-trident');
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(dir, p), 'utf8'));
const published = () => ({
  manifest: read('convergence.schema.json'),
  pages: [{ slug: 'committee', page: read('content/pages/committee.json') }],
  globals: { tracks: read('content/globals/tracks.json') },
});
const fmt = (cs: { where: string[]; what: string; before?: string; after?: string }[]) =>
  cs.map(c => `${c.where.join(' › ')}: ${c.what}${c.before ? ` "${c.before}"` : ''}${c.after ? ` → "${c.after}"` : ''}`);

test('patch: block ids in paths, append, move, and bad paths', () => {
  const doc = { blocks: [{ id: 'a', props: { x: [1, 2] } }, { id: 'b', props: {} }] };
  const out = applyPatch(doc, [{ op: 'add', path: '/blocks/a/props/x/-', value: 3 }, { op: 'move', from: '/blocks/1', path: '/blocks/0' }]);
  assert.deepEqual(out.blocks.map(b => b.id), ['b', 'a']);
  assert.deepEqual(out.blocks[1].props.x, [1, 2, 3]);
  assert.deepEqual(doc.blocks[0].props.x, [1, 2], 'original untouched');
  assert.throws(() => applyPatch(doc, [{ op: 'replace', path: '/blocks/zzz/props', value: 1 }]), /No block with id "zzz"/);
  assert.throws(() => applyPatch(doc, [{ op: 'add', path: '/__proto__/x', value: 1 }]), /Bad path/);
  assert.throws(() => applyPatch(doc, [{ op: 'remove', path: '/blocks/5' }]), /past the end/);
});

test('editing a person shows one readable change', () => {
  const d = new Draft(published());
  const changes = d.editPage('committee', [{ op: 'replace', path: '/blocks/advisors/props/groups/0/people/1/org', value: 'Syracuse University, NY' }]);
  assert.deepEqual(fmt(changes), ['Committee › Advisors › Dr. Vir Phoha › Organisation: changed "Syracuse University" → "Syracuse University, NY"']);
});

test('adding and removing people: one change each, no cascade', () => {
  const d = new Draft(published());
  d.editPage('committee', [
    { op: 'add', path: '/blocks/advisors/props/groups/0/people/0', value: { name: 'Dr. Ada Lovelace', label: 'Advisor', org: 'Analytical Engines' } },
    { op: 'remove', path: '/blocks/advisors/props/groups/0/people/3' },
  ]);
  assert.deepEqual(fmt(d.changes()), [
    'Committee › Advisors › Dr. Nippun Kumaar: removed "Advisor · IEEE RAS · IEEE"',
    'Committee › Advisors › Dr. Ada Lovelace: added → "Advisor · Analytical Engines"',
  ]);
});

test('invalid edits are refused and leave the draft as it was', () => {
  const d = new Draft(published());
  assert.throws(() => d.editPage('committee', [{ op: 'replace', path: '/blocks/advisors/props/groups/0/people/0/name', value: '' }]), (e: Error) => e instanceof EditError && /people\[0\]\.name: can’t be empty/.test(e.message));
  assert.throws(() => d.editPage('committee', [{ op: 'replace', path: '/blocks/advisors/props/background', value: 'pink' }]), /must be one of "white", "ivory"/);
  assert.throws(() => d.editPage('committee', [{ op: 'add', path: '/blocks/advisors/props/script', value: '<script>' }]), /unknown field "script"/);
  assert.throws(() => d.editPage('committee', [{ op: 'add', path: '/blocks/-', value: { id: 'patrons', type: 'cta', props: {} } }]), /used twice/);
  assert.ok(d.isEmpty);
});

test('reverting an edit by hand removes it from the draft', () => {
  const d = new Draft(published());
  d.editPage('committee', [{ op: 'replace', path: '/title', value: 'People' }]);
  assert.equal(d.changes().length, 1);
  d.editPage('committee', [{ op: 'replace', path: '/title', value: 'Committee' }]);
  assert.ok(d.isEmpty);
});

test('new page, reordering, globals, and the fixed-page rule', () => {
  const d = new Draft(published());
  d.createPage('key-speakers', { title: 'Key Speakers', blocks: [
    { id: 'intro', type: 'page-hero', props: { eyebrow: 'Key speakers', statement: 'Voices from **industry.**' } },
    { id: 'speakers', type: 'people-grid', props: { background: 'white', groups: [{ people: [{ name: 'Dr. Grace Hopper', org: 'US Navy' }] }] } },
  ] });
  assert.deepEqual(d.pages().map(p => `${p.slug}:${p.status}`), ['committee:published', 'key-speakers:new']);
  assert.throws(() => d.createPage('preview', { title: 'x', blocks: [] }), /already used/);
  assert.throws(() => d.deletePage('committee'), /fixed page/);
  d.editPage('committee', [{ op: 'move', from: '/blocks/advisors', path: '/blocks/1' }]);
  d.editGlobal('tracks', [{ op: 'replace', path: '/0/coChair', value: 'Dr. Sapna V M' }]);
  const all = fmt(d.changes());
  assert.ok(all.includes('Key Speakers: added → "New page at /key-speakers with 2 block(s)"'), all.join('\n'));
  assert.ok(all.includes('Committee: reordered → "Blocks reordered"'), all.join('\n'));
  assert.ok(all.includes('Tracks › Trustworthy Systems › Co-Chair: changed "Dr. Sapna VM" → "Dr. Sapna V M"'), all.join('\n'));
  assert.deepEqual(d.problems(), []);
});

test('a name change reads as a change, not a removal and an addition', () => {
  const d = new Draft(published());
  d.editPage('committee', [{ op: 'replace', path: '/blocks/patrons/props/groups/0/people/1/name', value: 'Dr. Jawahar D.' }]);
  const c = fmt(d.changes());
  assert.equal(c.length, 1, c.join('\n'));
  assert.match(c[0], /› Name: changed ".+" → "Dr\. Jawahar D\."$/);
});
