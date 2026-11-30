import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { f, defineBlock, defineGlobal, defineSite, buildManifest, matchOrigin } from '../dist/index.js';
import { Rich } from '../dist/react/index.js';

const people = defineBlock({
  type: 'people-grid', label: 'People grid',
  props: f.group({
    heading: f.text({ label: 'Heading' }).optional(),
    people: f.list(f.group({ name: f.text(), photo: f.image().optional() }), { itemLabel: 'name' }),
  }),
});
const chairs = defineBlock({ type: 'track-chairs', label: 'Track chairs', uses: ['tracks'], props: f.group({ title: f.richText() }) });
const site = defineSite({
  name: 'demo', blocks: [people, chairs],
  globals: { tracks: defineGlobal({ label: 'Tracks', schema: f.list(f.group({ id: f.text(), name: f.text() })) }) },
});

test('origin matching: exact, wildcard subdomain, and lookalikes rejected', () => {
  const allowed = ['https://convergence.vercel.app', 'https://*.preview.example.com'];
  assert.ok(matchOrigin('https://convergence.vercel.app', allowed));
  assert.ok(matchOrigin('https://pr-12.preview.example.com', allowed));
  assert.ok(!matchOrigin('http://convergence.vercel.app', allowed));
  assert.ok(!matchOrigin('https://convergence.vercel.app.evil.com', allowed));
  assert.ok(!matchOrigin('https://evilpreview.example.com', allowed));
  assert.ok(!matchOrigin('https://a.b.preview.example.com', allowed));
  assert.ok(!matchOrigin('https://anything.com', []));
});

test('page schema validates block props and unique ids', () => {
  const ok = { title: 'T', blocks: [{ id: 'patrons', type: 'people-grid', props: { people: [{ name: 'A' }] } }] };
  assert.ok(site.pageSchema.safeParse(ok).success);
  const blank = { title: 'T', blocks: [{ id: 'patrons', type: 'people-grid', props: { people: [{ name: ' ' }] } }] };
  assert.ok(!site.pageSchema.safeParse(blank).success);
  const dup = { title: 'T', blocks: [ok.blocks[0], ok.blocks[0]] };
  const r = site.pageSchema.safeParse(dup);
  assert.ok(!r.success && r.error.issues.some(i => /used twice/.test(i.message)));
  const unknownType = { title: 'T', blocks: [{ id: 'x', type: 'nope', props: {} }] };
  assert.ok(!site.pageSchema.safeParse(unknownType).success);
});

test('unknown global in uses is rejected at definition time', () => {
  assert.throws(() => defineSite({ name: 'x', blocks: [chairs], globals: {} }), /unknown global/);
});

test('manifest carries editor hints through to JSON Schema', () => {
  const m = buildManifest(site);
  assert.equal(m.convergence, 1);
  const list = m.blocks['people-grid'].props.properties.people;
  assert.equal(list['x-kind'], 'list');
  assert.equal(list['x-item-label'], 'name');
  assert.equal(list.items.properties.photo['x-kind'], 'image');
  assert.deepEqual(m.blocks['track-chairs'].uses, ['tracks']);
  assert.equal(m.globals.tracks.file, 'content/globals/tracks.json');
});

test('Rich renders bold, italic and safe links only', () => {
  const html = renderToStaticMarkup(createElement(Rich, { text: 'The people behind **TRIDENT.** See [CFP](/call-for-papers) and [x](javascript:alert(1)) <b>raw</b>' }));
  assert.match(html, /<strong>TRIDENT\.<\/strong>/);
  assert.match(html, /<a href="\/call-for-papers">CFP<\/a>/);
  assert.doesNotMatch(html, /href="javascript/);
  assert.match(html, /&lt;b&gt;raw&lt;\/b&gt;/);
});
