import type { SiteManifest } from '@draft42/convergence-kit';
import { applyPatch, PatchError, type PatchOp } from './patch';
import { Validator } from './schema';
import { diffGlobal, diffPage, equal, type Change } from './diff';

export type PageFile = { title: string; description?: string; blocks: { id: string; type: string; props: Record<string, unknown> }[] };

/**
 * A draft: the content files it changes. For each file it keeps the version
 * it started from (`base`, null if the file is new) and the draft version
 * (`draft`, null to delete it). Publishing refuses a file whose published
 * version no longer matches `base`, so nobody's newer change is overwritten.
 */
export type DraftFiles = Record<string, { base: unknown | null; draft: unknown | null }>;

/** The published content a draft sits on top of. */
export type Published = {
  manifest: SiteManifest;
  pages: { slug: string; page: PageFile }[];
  globals: Record<string, unknown>;
};

export class EditError extends Error {}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ALWAYS_RESERVED = ['preview', '_new', 'api', '_next'];

export class Draft {
  private validator: Validator;

  constructor(private published: Published, public files: DraftFiles = {}) {
    this.validator = new Validator(published.manifest);
  }

  get manifest() { return this.published.manifest; }

  pagePath(slug: string) { return `${this.manifest.pagesDir}/${slug}.json`; }
  globalPath(name: string) { return this.manifest.globals[name].file; }

  private publishedPage(slug: string): PageFile | null {
    return this.published.pages.find(p => p.slug === slug)?.page ?? null;
  }

  /** A page as it stands in the draft (null if it doesn't exist or is deleted). */
  page(slug: string): PageFile | null {
    const f = this.files[this.pagePath(slug)];
    return f ? (f.draft as PageFile | null) : this.publishedPage(slug);
  }

  /** All pages in the draft, published order first, new pages after. */
  pages(): { slug: string; page: PageFile; status: 'published' | 'changed' | 'new' }[] {
    const out: { slug: string; page: PageFile; status: 'published' | 'changed' | 'new' }[] = [];
    for (const { slug } of this.published.pages) {
      const p = this.page(slug);
      if (p) out.push({ slug, page: p, status: this.files[this.pagePath(slug)] ? 'changed' : 'published' });
    }
    const prefix = `${this.manifest.pagesDir}/`;
    for (const [path, f] of Object.entries(this.files)) {
      const slug = path.slice(prefix.length, -5);
      if (path.startsWith(prefix) && f.base === null && f.draft) out.push({ slug, page: f.draft as PageFile, status: 'new' });
    }
    return out;
  }

  global(name: string): unknown {
    if (!this.manifest.globals[name]) throw new EditError(`No site-wide content called "${name}". There is: ${Object.keys(this.manifest.globals).join(', ') || 'none'}.`);
    const f = this.files[this.globalPath(name)];
    return f ? f.draft : this.published.globals[name];
  }

  globals(): Record<string, unknown> {
    return Object.fromEntries(Object.keys(this.manifest.globals).map(n => [n, this.global(n)]));
  }

  // ── edits ─────────────────────────────────────────────────────────────

  editPage(slug: string, ops: PatchOp[]): Change[] {
    const current = this.page(slug);
    if (!current) throw new EditError(`No page "${slug}". Pages: ${this.pages().map(p => p.slug).join(', ')}.`);
    const next = this.patch(current, ops);
    this.checkPage(slug, next);
    return this.set(this.pagePath(slug), this.publishedPage(slug), next, () => this.pageChanges(slug));
  }

  editGlobal(name: string, ops: PatchOp[]): Change[] {
    const current = this.global(name);
    const next = this.patch(current, ops);
    const problems = this.validator.global(name, next);
    if (problems.length) throw new EditError(`Not applied, the result isn't valid:\n- ${problems.join('\n- ')}`);
    return this.set(this.globalPath(name), this.published.globals[name] ?? null, next, () => this.globalChanges(name));
  }

  createPage(slug: string, page: PageFile): Change[] {
    if (!SLUG.test(slug)) throw new EditError('Page addresses are lowercase words joined by hyphens, e.g. "key-speakers".');
    const reserved = [...ALWAYS_RESERVED, ...(this.manifest.reservedSlugs ?? [])];
    if (reserved.includes(slug)) throw new EditError(`/${slug} is already used by the site, so a page can't be made there.`);
    if (this.page(slug)) throw new EditError(`A page /${slug} already exists. Edit it instead.`);
    this.checkPage(slug, page);
    return this.set(this.pagePath(slug), this.publishedPage(slug), structuredClone(page), () => this.pageChanges(slug));
  }

  deletePage(slug: string): Change[] {
    if (!this.page(slug)) throw new EditError(`No page "${slug}".`);
    if (this.manifest.fixedPages.includes(slug)) throw new EditError(`/${slug} is a fixed page (the site links to it from its code), so it can't be deleted. You can change its content.`);
    return this.set(this.pagePath(slug), this.publishedPage(slug), null, () => this.pageChanges(slug));
  }

  /** Drops the draft for one file, or all of them. */
  discard(path?: string) {
    if (path) delete this.files[path]; else this.files = {};
  }

  // ── changes ───────────────────────────────────────────────────────────

  changes(): Change[] {
    const out: Change[] = [];
    for (const path of Object.keys(this.files)) {
      const g = Object.entries(this.manifest.globals).find(([, def]) => def.file === path);
      if (g) out.push(...this.globalChanges(g[0]));
      else out.push(...this.pageChanges(path.slice(this.manifest.pagesDir.length + 1, -5)));
    }
    return out;
  }

  /** Every draft file revalidated, for the final check before publishing. */
  problems(): string[] {
    const out: string[] = [];
    for (const [path, f] of Object.entries(this.files)) {
      if (f.draft === null) continue;
      const g = Object.entries(this.manifest.globals).find(([, def]) => def.file === path);
      const found = g ? this.validator.global(g[0], f.draft) : this.validator.page(f.draft, f.base ?? undefined);
      out.push(...found.map(p => `${path}: ${p}`));
    }
    return out;
  }

  get isEmpty() { return Object.keys(this.files).length === 0; }

  private pageChanges(slug: string) {
    const f = this.files[this.pagePath(slug)];
    return f ? diffPage(this.manifest, slug, f.base as PageFile | null, f.draft as PageFile | null) : [];
  }

  private globalChanges(name: string) {
    const f = this.files[this.globalPath(name)];
    return f ? diffGlobal(this.manifest, name, f.base, f.draft) : [];
  }

  private patch<T>(doc: T, ops: PatchOp[]): T {
    try { return applyPatch(doc, ops); } catch (e) {
      if (e instanceof PatchError) throw new EditError(`Not applied: ${e.message}`);
      throw e;
    }
  }

  private checkPage(slug: string, page: unknown) {
    const problems = this.validator.page(page, this.publishedPage(slug) ?? undefined);
    if (problems.length) throw new EditError(`Not applied, the result isn't valid:\n- ${problems.join('\n- ')}`);
  }

  /** Records a file's draft version; if it's back to the published version, it's no longer part of the draft. */
  private set(path: string, published: unknown | null, next: unknown | null, changes: () => Change[]): Change[] {
    const base = this.files[path]?.base !== undefined ? this.files[path].base : published;
    if (equal(base, next)) { delete this.files[path]; return []; }
    this.files[path] = { base, draft: next };
    return changes();
  }
}
