import fs from 'node:fs';
import path from 'node:path';
import type { BlockEntry, GlobalsOf, PageFile, Site, BlockDef, GlobalDef } from './define.js';
import { formatIssues } from './define.js';
import { parseOrigins } from './protocol.js';

/**
 * Reads and validates a site's content files at build time. Pages and the
 * preview route use this instead of importing content directly, so a bad
 * edit fails the build with a clear message instead of shipping.
 *
 *   content/pages/<slug>.json      a page: title, description, blocks[]
 *   content/globals/<name>.json    site-wide content (tracks, dates, nav…)
 */
export function createContent<B extends readonly BlockDef[], G extends Record<string, GlobalDef>>(
  site: Site<B, G>,
  opts: { root?: string } = {},
) {
  const root = path.resolve(opts.root ?? process.cwd(), site.contentDir);
  const pagesDir = path.join(root, 'pages');
  const globalsDir = path.join(root, 'globals');
  const cache = new Map<string, unknown>();

  function read(file: string): unknown {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      throw new Error(`convergence: couldn't read ${path.relative(process.cwd(), file)}: ${(e as Error).message}`);
    }
  }

  function pageSlugs(): string[] {
    if (!fs.existsSync(pagesDir)) return [];
    return fs.readdirSync(pagesDir).filter(n => n.endsWith('.json')).map(n => n.slice(0, -5)).sort();
  }

  function page(slug: string): PageFile<B> {
    const key = `page:${slug}`;
    if (!cache.has(key)) {
      const file = path.join(pagesDir, `${slug}.json`);
      if (!fs.existsSync(file)) throw new Error(`convergence: no page "${slug}" (expected ${path.relative(process.cwd(), file)})`);
      const r = site.pageSchema.safeParse(read(file));
      if (!r.success) throw new Error(`convergence: ${path.relative(process.cwd(), file)} is invalid:\n  ${formatIssues(r.error).join('\n  ')}`);
      cache.set(key, r.data);
    }
    return cache.get(key) as PageFile<B>;
  }

  function global<K extends keyof G & string>(name: K): GlobalsOf<G>[K] {
    const key = `global:${name}`;
    if (!cache.has(key)) {
      const def = site.globals[name];
      if (!def) throw new Error(`convergence: unknown global "${name}"`);
      const file = path.join(globalsDir, `${name}.json`);
      const r = def.schema.safeParse(read(file));
      if (!r.success) throw new Error(`convergence: ${path.relative(process.cwd(), file)} is invalid:\n  ${formatIssues(r.error).join('\n  ')}`);
      cache.set(key, r.data);
    }
    return cache.get(key) as GlobalsOf<G>[K];
  }

  /** The globals a block type declares in `uses`, by name. */
  function globalsFor(type: string): Partial<GlobalsOf<G>> {
    const uses = site.blockMap[type]?.uses ?? [];
    return Object.fromEntries(uses.map(n => [n, global(n as keyof G & string)])) as Partial<GlobalsOf<G>>;
  }

  function block(slug: string, id: string): BlockEntry<B> {
    const b = page(slug).blocks.find(x => x.id === id);
    if (!b) throw new Error(`convergence: page "${slug}" has no block "${id}"`);
    return b;
  }

  /** Every page/block pair, for the preview route's generateStaticParams. */
  function previewParams(): { page: string; block: string }[] {
    return pageSlugs().flatMap(slug => page(slug).blocks.map(b => ({ page: slug, block: b.id })));
  }

  /** Validates every content file. Returns problems; empty means all good. */
  function check(): string[] {
    const problems: string[] = [];
    for (const slug of pageSlugs()) {
      try { page(slug); } catch (e) { problems.push((e as Error).message); }
    }
    for (const name of Object.keys(site.globals)) {
      try { global(name as keyof G & string); } catch (e) { problems.push((e as Error).message); }
    }
    return problems;
  }

  return { page, pageSlugs, global, globalsFor, block, previewParams, check };
}

/** Editor origins allowed to send drafts, from CONVERGENCE_EDITOR_ORIGINS (comma-separated). */
export function editorOrigins(): string[] {
  return parseOrigins(process.env.CONVERGENCE_EDITOR_ORIGINS);
}

/**
 * Headers for next.config's headers(): the preview route is noindexed, can
 * only be framed by the editor, and isn't cached by browsers.
 */
export function previewHeaders(origins: string[] = editorOrigins()) {
  const ancestors = origins.length ? origins.join(' ') : "'none'";
  return [{
    source: '/preview/:path*',
    headers: [
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      { key: 'Content-Security-Policy', value: `frame-ancestors ${ancestors}` },
      { key: 'Cache-Control', value: 'no-store' },
    ],
  }];
}
