import { z } from 'zod';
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
export declare function defineBlock<const T extends string, P extends z.ZodObject>(def: BlockDef<T, P>): BlockDef<T, P>;
/** A global is site-wide content kept in one file: tracks, dates, nav, contacts. */
export type GlobalDef<S extends z.ZodType = z.ZodType> = {
    label: string;
    description?: string;
    schema: S;
};
export declare function defineGlobal<S extends z.ZodType>(def: GlobalDef<S>): GlobalDef<S>;
export type SiteConfig<B extends readonly BlockDef[] = readonly BlockDef[], G extends Record<string, GlobalDef> = Record<string, GlobalDef>> = {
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
export type Site<B extends readonly BlockDef[] = readonly BlockDef[], G extends Record<string, GlobalDef> = Record<string, GlobalDef>> = Required<Omit<SiteConfig<B, G>, 'fixedPages' | 'reservedSlugs' | 'homePage'>> & {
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
    [K in keyof B]: B[K] extends BlockDef<infer T, infer P> ? {
        id: string;
        type: T;
        props: z.infer<P>;
    } : never;
}[number];
export type PageFile<B extends readonly BlockDef[] = readonly BlockDef[]> = {
    title: string;
    description?: string;
    blocks: BlockEntry<B>[];
};
export type GlobalsOf<G extends Record<string, GlobalDef>> = {
    [K in keyof G]: z.infer<G[K]['schema']>;
};
export declare function defineSite<const B extends readonly BlockDef[], G extends Record<string, GlobalDef>>(cfg: SiteConfig<B, G>): Site<B, G>;
/** Readable one-line-per-problem summary of a Zod error, with paths like blocks[2].props.people[0].name. */
export declare function formatIssues(err: z.ZodError, prefix?: string): string[];
