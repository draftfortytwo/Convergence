import { z } from 'zod';

/** Block types and globals are named in kebab-case: "people-grid", "tracks". */
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * A block is one of the site's own section designs (a "strip"). Its props are
 * the editable content; the component that draws it lives in the site and is
 * mapped to the type with defineRenderers().
 */
export type BlockDef<T extends string = string, P extends z.ZodObject = z.ZodObject> = {
  type: T;
  label: string;
  /** When to use this block. Shown in the editor and given to Claude when it builds pages. */
  description?: string;
  props: P;
  /** Globals this block reads (e.g. ['tracks']). Previews of the block get them too. */
  uses?: string[];
  /** false: the block can't be added to new pages (e.g. a one-off home hero). Default true. */
  reusable?: boolean;
};

export function defineBlock<const T extends string, P extends z.ZodObject>(def: BlockDef<T, P>): BlockDef<T, P> {
  if (!NAME.test(def.type)) throw new Error(`Block type "${def.type}" must be kebab-case`);
  return def;
}

/** A global is site-wide content kept in one file: tracks, dates, nav, contacts. */
export type GlobalDef<S extends z.ZodType = z.ZodType> = {
  label: string;
  description?: string;
  schema: S;
};

export function defineGlobal<S extends z.ZodType>(def: GlobalDef<S>): GlobalDef<S> {
  return def;
}

export type SiteConfig<
  B extends readonly BlockDef[] = readonly BlockDef[],
  G extends Record<string, GlobalDef> = Record<string, GlobalDef>,
> = {
  /** Site id, matching its repo name, e.g. "pesu-trident". */
  name: string;
  blocks: B;
  globals: G;
  /** Where content files live, relative to the repo root. Default "content". */
  contentDir?: string;
  /** Where uploaded images are committed, relative to the repo root. Default "public/uploads". */
  uploadsDir?: string;
  /** Pages the editor may not delete or rename (they have their own routes or are linked from code). */
  fixedPages?: string[];
  /** Addresses the site's own code already uses (e.g. "schedule"), where the editor mustn't create pages. */
  reservedSlugs?: string[];
  /** The page served at / (e.g. "home"). The editor shows it as / rather than /home. */
  homePage?: string;
};

export type Site<B extends readonly BlockDef[] = readonly BlockDef[], G extends Record<string, GlobalDef> = Record<string, GlobalDef>> =
  Required<Omit<SiteConfig<B, G>, 'fixedPages' | 'reservedSlugs' | 'homePage'>> & {
    fixedPages: string[];
    reservedSlugs: string[];
    homePage?: string;
    blockMap: Record<string, BlockDef>;
    /** Schema for one entry in a page's `blocks` list. */
    blockSchema: z.ZodType<BlockEntry<B>>;
    /** Schema for a whole page file. */
    pageSchema: z.ZodType<PageFile<B>>;
  };

/** One block on a page: which design, a stable id (also its #anchor) and its content. */
export type BlockEntry<B extends readonly BlockDef[] = readonly BlockDef[]> = {
  [K in keyof B]: B[K] extends BlockDef<infer T, infer P> ? { id: string; type: T; props: z.infer<P> } : never;
}[number];

export type PageFile<B extends readonly BlockDef[] = readonly BlockDef[]> = {
  title: string;
  description?: string;
  blocks: BlockEntry<B>[];
};

export type GlobalsOf<G extends Record<string, GlobalDef>> = { [K in keyof G]: z.infer<G[K]['schema']> };

export function defineSite<const B extends readonly BlockDef[], G extends Record<string, GlobalDef>>(cfg: SiteConfig<B, G>): Site<B, G> {
  const blockMap: Record<string, BlockDef> = {};
  for (const b of cfg.blocks) {
    if (blockMap[b.type]) throw new Error(`Block type "${b.type}" is declared twice`);
    for (const g of b.uses ?? []) if (!cfg.globals[g]) throw new Error(`Block "${b.type}" uses unknown global "${g}"`);
    blockMap[b.type] = b;
  }
  for (const g of Object.keys(cfg.globals)) if (!NAME.test(g)) throw new Error(`Global "${g}" must be kebab-case`);

  const entries = cfg.blocks.map(b =>
    z.object({
      id: z.string().regex(NAME, 'Block ids are kebab-case, e.g. "patrons"'),
      type: z.literal(b.type),
      props: b.props,
    }).meta({ title: b.label, ...(b.description && { description: b.description }) }),
  );
  if (!entries.length) throw new Error('A site needs at least one block');
  const blockSchema = (entries.length === 1 ? entries[0] : z.discriminatedUnion('type', entries as never)) as z.ZodType;

  const pageSchema = z.object({
    title: z.string().trim().min(1).meta({ title: 'Page title', 'x-kind': 'text' }),
    description: z.string().trim().min(1).optional().meta({ title: 'Search description', 'x-kind': 'longText' }),
    blocks: z.array(blockSchema).meta({ title: 'Blocks', 'x-kind': 'blocks' }),
  }).superRefine((page, ctx) => {
    const seen = new Set<string>();
    (page.blocks as { id: string }[]).forEach((b, i) => {
      if (seen.has(b.id)) ctx.addIssue({ code: 'custom', path: ['blocks', i, 'id'], message: `Block id "${b.id}" is used twice on this page` });
      seen.add(b.id);
    });
  });

  return {
    name: cfg.name,
    blocks: cfg.blocks,
    globals: cfg.globals,
    contentDir: cfg.contentDir ?? 'content',
    uploadsDir: cfg.uploadsDir ?? 'public/uploads',
    fixedPages: cfg.fixedPages ?? [],
    reservedSlugs: cfg.reservedSlugs ?? [],
    ...(cfg.homePage && { homePage: cfg.homePage }),
    blockMap,
    blockSchema: blockSchema as never,
    pageSchema: pageSchema as never,
  };
}

/** Readable one-line-per-problem summary of a Zod error, with paths like blocks[2].props.people[0].name. */
export function formatIssues(err: z.ZodError, prefix = ''): string[] {
  return err.issues.map(i => {
    const path = i.path.reduce<string>((s, p) => (typeof p === 'number' ? `${s}[${p}]` : s ? `${s}.${String(p)}` : String(p)), prefix);
    return `${path || '(root)'}: ${i.message}`;
  });
}
