import type { SiteManifest } from '@draft42/convergence-kit';
import { kindOf, type JsonSchema } from './schema';

/** One change in plain language: where it is, what happened, and the before/after values as short text. */
export type Change = {
  /** Path a person can read, e.g. ["Committee", "Advisors", "People", "Dr. Vir Phoha", "Organisation"]. */
  where: string[];
  what: 'changed' | 'added' | 'removed' | 'reordered';
  before?: string;
  after?: string;
  /** The block this change is in, for selecting its preview. */
  target?: { page: string; block: string } | { global: string };
};

type PageFile = { title: string; description?: string; blocks: { id: string; type: string; props: unknown }[] };

/** Changes between the published and draft version of a page (either may be null: created / deleted). */
export function diffPage(manifest: SiteManifest, slug: string, before: PageFile | null, after: PageFile | null): Change[] {
  const name = after?.title ?? before?.title ?? slug;
  if (!before && after) return [{ where: [name], what: 'added', after: `New page at /${slug} with ${after.blocks.length} block(s)`, target: after.blocks[0] ? { page: slug, block: after.blocks[0].id } : undefined }];
  if (before && !after) return [{ where: [name], what: 'removed', before: `Page /${slug}` }];
  if (!before || !after) return [];

  const out: Change[] = [];
  if (before.title !== after.title) out.push({ where: [name, 'Page title'], what: 'changed', before: before.title, after: after.title });
  if (before.description !== after.description) out.push(scalar([name, 'Search description'], before.description, after.description));

  const bBefore = new Map(before.blocks.map(b => [b.id, b]));
  const bAfter = new Map(after.blocks.map(b => [b.id, b]));
  for (const b of before.blocks) if (!bAfter.has(b.id)) out.push({ where: [name, blockLabel(manifest, b)], what: 'removed', before: manifest.blocks[b.type]?.label ?? b.type });
  for (const b of after.blocks) {
    const target = { page: slug, block: b.id };
    const old = bBefore.get(b.id);
    if (!old) { out.push({ where: [name, blockLabel(manifest, b)], what: 'added', after: manifest.blocks[b.type]?.label ?? b.type, target }); continue; }
    if (old.type !== b.type) { out.push({ where: [name, blockLabel(manifest, b)], what: 'changed', before: old.type, after: b.type, target }); continue; }
    const schema = manifest.blocks[b.type]?.props as JsonSchema | undefined;
    for (const c of diffValue(schema, old.props, b.props, [name, blockLabel(manifest, b)])) out.push({ ...c, target });
  }
  const kept = after.blocks.filter(b => bBefore.has(b.id)).map(b => b.id);
  const keptBefore = before.blocks.filter(b => bAfter.has(b.id)).map(b => b.id);
  if (kept.join() !== keptBefore.join()) out.push({ where: [name], what: 'reordered', after: 'Blocks reordered', target: { page: slug, block: after.blocks[0].id } });
  return out;
}

export function diffGlobal(manifest: SiteManifest, name: string, before: unknown, after: unknown): Change[] {
  const g = manifest.globals[name];
  return diffValue(g?.schema as JsonSchema, before, after, [g?.label ?? name]).map(c => ({ ...c, target: { global: name } }));
}

function blockLabel(manifest: SiteManifest, b: { id: string; type: string; props: unknown }) {
  const p = b.props as Record<string, unknown> | null;
  const h = p?.heading ?? p?.eyebrow;
  return typeof h === 'string' && h ? h : manifest.blocks[b.type]?.label ?? b.id;
}

/** Recursive, schema-aware diff. Lists are matched item by item so an insert shows as one addition, not a cascade of changes. */
export function diffValue(schema: JsonSchema | undefined, a: unknown, b: unknown, where: string[]): Omit<Change, 'target'>[] {
  if (equal(a, b)) return [];
  const kind = kindOf(schema);

  if (kind === 'group' && isObj(a) && isObj(b)) {
    const keys = Object.keys(schema?.properties ?? {});
    for (const k of [...Object.keys(a), ...Object.keys(b)]) if (!keys.includes(k)) keys.push(k);
    return keys.flatMap(k => {
      const s = schema?.properties?.[k];
      return diffValue(s, a[k], b[k], [...where, s?.title ?? humanise(k)]);
    });
  }

  if (kind === 'list' && Array.isArray(a) && Array.isArray(b)) return diffList(schema ?? {}, a, b, where);

  return [scalar(where, a, b, schema)];
}

function diffList(schema: JsonSchema, a: unknown[], b: unknown[], where: string[]): Omit<Change, 'target'>[] {
  const item = schema.items;
  const labelKey = schema['x-item-label'];
  const label = (v: unknown, i: number) => {
    const l = labelKey && isObj(v) ? v[labelKey] : undefined;
    return typeof l === 'string' && l ? l : isObj(v) || Array.isArray(v) ? `${singular(schema.title) ?? 'Item'} ${i + 1}` : short(v, item);
  };

  // 1. identical items, in order (longest common subsequence)
  const pairs: [number, number][] = lcs(a, b);
  const usedA = new Set(pairs.map(p => p[0]));
  const usedB = new Set(pairs.map(p => p[1]));
  // 2. the same item, edited: matched by its label field, else by position among what's left
  const restA = a.map((_, i) => i).filter(i => !usedA.has(i));
  const restB = b.map((_, i) => i).filter(i => !usedB.has(i));
  const edited: [number, number][] = [];
  if (labelKey) {
    for (const i of restA) {
      const j = restB.find(j => !usedB.has(j) && isObj(a[i]) && isObj(b[j]) && a[i][labelKey] !== undefined && a[i][labelKey] === b[j][labelKey]);
      if (j !== undefined) { edited.push([i, j]); usedA.add(i); usedB.add(j); }
    }
  }
  // an item whose name changed but nothing else did is the same item, renamed
  if (labelKey) {
    const rest = (v: unknown) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== labelKey)) : v);
    for (const i of restA.filter(i => !usedA.has(i))) {
      const j = restB.find(j => !usedB.has(j) && isObj(a[i]) && isObj(b[j]) && Object.keys(rest(a[i]) as object).length > 0 && equal(rest(a[i]), rest(b[j])));
      if (j !== undefined) { edited.push([i, j]); usedA.add(i); usedB.add(j); }
    }
  }
  // items with names that didn't match are different items (one removed, one added), never paired by position
  const named = (v: unknown) => !!labelKey && isObj(v) && typeof v[labelKey] === 'string' && v[labelKey] !== '';
  const leftA = restA.filter(i => !usedA.has(i) && !named(a[i]));
  const leftB = restB.filter(j => !usedB.has(j) && !named(b[j]));
  if (isObjSchema(item) && leftA.length === leftB.length) leftA.forEach((i, k) => { edited.push([i, leftB[k]]); usedA.add(i); usedB.add(leftB[k]); });

  // "Advisors › Dr. Ada Lovelace" rather than "Advisors › Groups › Group 1 › People › Dr. Ada Lovelace":
  // an item's name stands in for its list's label (except at the top of site-wide content), and the only
  // unnamed item of a list adds nothing
  const at = (v: unknown, i: number, len: number) => {
    const base = where.length > 2 ? where.slice(0, -1) : where;
    const named = labelKey && isObj(v) && typeof v[labelKey] === 'string' && v[labelKey];
    return !named && len === 1 && where.length > 2 ? base : [...base, label(v, i)];
  };
  const out: Omit<Change, 'target'>[] = [];
  for (const i of a.map((_, i) => i).filter(i => !usedA.has(i))) out.push({ where: at(a[i], i, a.length), what: 'removed', before: detail(a[i], item, labelKey) });
  for (const [i, j] of edited.sort((x, y) => x[1] - y[1])) out.push(...diffValue(item, a[i], b[j], at(b[j], j, b.length)));
  for (const j of b.map((_, j) => j).filter(j => !usedB.has(j))) out.push({ where: at(b[j], j, b.length), what: 'added', after: detail(b[j], item, labelKey) });

  const order = [...pairs, ...edited].sort((x, y) => x[0] - y[0]).map(p => p[1]);
  if (order.some((v, k) => k > 0 && v < order[k - 1])) out.push({ where, what: 'reordered', after: 'New order' });
  return out;
}

function lcs(a: unknown[], b: unknown[]): [number, number][] {
  const n = a.length, m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = equal(a[i], b[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (equal(a[i], b[j])) { out.push([i, j]); i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++;
  }
  return out;
}

function scalar(where: string[], a: unknown, b: unknown, schema?: JsonSchema): Omit<Change, 'target'> {
  if (a === undefined || a === null || a === '') return { where, what: 'added', after: short(b, schema) };
  if (b === undefined || b === null || b === '') return { where, what: 'removed', before: short(a, schema) };
  return { where, what: 'changed', before: short(a, schema), after: short(b, schema) };
}

/** An added or removed item described by its other fields ("Advisor · Analytical Engines Ltd · UK"), since its name is already in the path. */
function detail(v: unknown, schema?: JsonSchema, labelKey?: string): string {
  if (!isObj(v) || kindOf(schema) === 'image') return short(v, schema);
  const parts = Object.entries(v).filter(([k, x]) => k !== labelKey && typeof x === 'string' && x).map(([, x]) => x as string).slice(0, 3);
  return parts.length ? short(parts.join(' · ')) : short(v, schema);
}

/** A value as one short line of text. */
export function short(v: unknown, schema?: JsonSchema): string {
  if (v === undefined || v === null) return '';
  if (kindOf(schema) === 'image' && isObj(v)) return `Image ${String(v.src).split('/').pop()}${v.alt ? ` (“${v.alt}”)` : ''}`;
  if (typeof v === 'string') return v.length > 140 ? v.slice(0, 137) + '…' : v;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v !== 'object') return String(v);
  if (Array.isArray(v)) return `${v.length} item${v.length === 1 ? '' : 's'}`;
  const labelKey = schema?.['x-item-label'];
  const first = (labelKey && v[labelKey as keyof typeof v]) ?? Object.values(v).find(x => typeof x === 'string');
  return typeof first === 'string' ? short(first) : 'Details';
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isObjSchema = (s?: JsonSchema) => kindOf(s) === 'group' || kindOf(s) === 'image';
const humanise = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
const singular = (t?: string) => (t ? t.replace(/ies$/, 'y').replace(/s$/, '') : undefined);

export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || !a || !b || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => equal(x, (b as unknown[])[i]));
  const ka = Object.keys(a as object).filter(k => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b as object).filter(k => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && ka.every(k => equal((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
