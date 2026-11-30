import fs from 'node:fs';
import path from 'node:path';
import { formatIssues } from './define.js';
import { parseOrigins, NEW_PAGE } from './protocol.js';
/**
 * Reads and validates a site's content files at build time. Pages and the
 * preview route use this instead of importing content directly, so a bad
 * edit fails the build with a clear message instead of shipping.
 *
 *   content/pages/<slug>.json      a page: title, description, blocks[]
 *   content/globals/<name>.json    site-wide content (tracks, dates, nav…)
 */
export function createContent(site, opts = {}) {
    const root = path.resolve(opts.root ?? process.cwd(), site.contentDir);
    const pagesDir = path.join(root, 'pages');
    const globalsDir = path.join(root, 'globals');
    const cache = new Map();
    function read(file) {
        try {
            return JSON.parse(fs.readFileSync(file, 'utf8'));
        }
        catch (e) {
            throw new Error(`convergence: couldn't read ${path.relative(process.cwd(), file)}: ${e.message}`);
        }
    }
    function pageSlugs() {
        if (!fs.existsSync(pagesDir))
            return [];
        return fs.readdirSync(pagesDir).filter(n => n.endsWith('.json')).map(n => n.slice(0, -5)).sort();
    }
    function page(slug) {
        const key = `page:${slug}`;
        if (!cache.has(key)) {
            const file = path.join(pagesDir, `${slug}.json`);
            if (!fs.existsSync(file))
                throw new Error(`convergence: no page "${slug}" (expected ${path.relative(process.cwd(), file)})`);
            const r = site.pageSchema.safeParse(read(file));
            if (!r.success)
                throw new Error(`convergence: ${path.relative(process.cwd(), file)} is invalid:\n  ${formatIssues(r.error).join('\n  ')}`);
            cache.set(key, r.data);
        }
        return cache.get(key);
    }
    function global(name) {
        const key = `global:${name}`;
        if (!cache.has(key)) {
            const def = site.globals[name];
            if (!def)
                throw new Error(`convergence: unknown global "${name}"`);
            const file = path.join(globalsDir, `${name}.json`);
            const r = def.schema.safeParse(read(file));
            if (!r.success)
                throw new Error(`convergence: ${path.relative(process.cwd(), file)} is invalid:\n  ${formatIssues(r.error).join('\n  ')}`);
            cache.set(key, r.data);
        }
        return cache.get(key);
    }
    /** The globals a block type declares in `uses`, by name. */
    function globalsFor(type) {
        const uses = site.blockMap[type]?.uses ?? [];
        return Object.fromEntries(uses.map(n => [n, global(n)]));
    }
    function block(slug, id) {
        const b = page(slug).blocks.find(x => x.id === id);
        if (!b)
            throw new Error(`convergence: page "${slug}" has no block "${id}"`);
        return b;
    }
    /**
     * Every page/block pair for the preview route's generateStaticParams, plus
     * /preview/_new/<type> for each reusable block type, which the editor uses
     * to preview blocks and pages that exist only in a draft.
     */
    function previewParams() {
        const existing = pageSlugs().flatMap(slug => page(slug).blocks.map(b => ({ page: slug, block: b.id })));
        const fresh = site.blocks.filter(b => b.reusable !== false).map(b => ({ page: NEW_PAGE, block: b.type }));
        return [...existing, ...fresh];
    }
    /**
     * What the preview route renders for /preview/<page>/<block>: the committed
     * block and the globals it uses. For /preview/_new/<type> the block has no
     * content (props: null) until the editor sends a draft.
     */
    function previewBlock(slug, id) {
        if (slug === NEW_PAGE) {
            if (!site.blockMap[id])
                throw new Error(`convergence: unknown block type "${id}"`);
            return { block: { id: 'new', type: id, props: null }, globals: globalsFor(id) };
        }
        const b = block(slug, id);
        return { block: b, globals: globalsFor(b.type) };
    }
    /** Validates every content file. Returns problems; empty means all good. */
    function check() {
        const problems = [];
        for (const slug of pageSlugs()) {
            try {
                page(slug);
            }
            catch (e) {
                problems.push(e.message);
            }
        }
        for (const name of Object.keys(site.globals)) {
            try {
                global(name);
            }
            catch (e) {
                problems.push(e.message);
            }
        }
        return problems;
    }
    return { page, pageSlugs, global, globalsFor, block, previewParams, previewBlock, check };
}
/** Editor origins allowed to send drafts, from CONVERGENCE_EDITOR_ORIGINS (comma-separated). */
export function editorOrigins() {
    return parseOrigins(process.env.CONVERGENCE_EDITOR_ORIGINS);
}
/**
 * Headers for next.config's headers(): the preview route is noindexed, can
 * only be framed by the editor, and isn't cached by browsers.
 */
export function previewHeaders(origins = editorOrigins()) {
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
