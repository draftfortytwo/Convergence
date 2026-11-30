import type { BlockEntry, GlobalsOf, PageFile, Site, BlockDef, GlobalDef } from './define.js';
/**
 * Reads and validates a site's content files at build time. Pages and the
 * preview route use this instead of importing content directly, so a bad
 * edit fails the build with a clear message instead of shipping.
 *
 *   content/pages/<slug>.json      a page: title, description, blocks[]
 *   content/globals/<name>.json    site-wide content (tracks, dates, nav…)
 */
export declare function createContent<B extends readonly BlockDef[], G extends Record<string, GlobalDef>>(site: Site<B, G>, opts?: {
    root?: string;
}): {
    page: (slug: string) => PageFile<B>;
    pageSlugs: () => string[];
    global: <K extends keyof G & string>(name: K) => GlobalsOf<G>[K];
    globalsFor: (type: string) => Partial<GlobalsOf<G>>;
    block: (slug: string, id: string) => BlockEntry<B>;
    previewParams: () => {
        page: string;
        block: string;
    }[];
    previewBlock: (slug: string, id: string) => {
        block: {
            id: string;
            type: string;
            props: unknown;
        };
        globals: Record<string, unknown>;
    };
    check: () => string[];
};
/** Editor origins allowed to send drafts, from CONVERGENCE_EDITOR_ORIGINS (comma-separated). */
export declare function editorOrigins(): string[];
/**
 * Headers for next.config's headers(): the preview route is noindexed, can
 * only be framed by the editor, and isn't cached by browsers.
 */
export declare function previewHeaders(origins?: string[]): {
    source: string;
    headers: {
        key: string;
        value: string;
    }[];
}[];
