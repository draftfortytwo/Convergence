import type { Site } from './define.js';
/** Version of the contract between a site and the editor. Bump on breaking changes. */
export declare const CONTRACT_VERSION = 1;
/**
 * The machine-readable description of a site that the editor reads from the
 * repo (convergence.schema.json). Everything the editor knows about a site
 * comes from here; it never reads the site's code.
 */
export type SiteManifest = {
    convergence: number;
    site: string;
    contentDir: string;
    pagesDir: string;
    globalsDir: string;
    uploadsDir: string;
    preview: {
        path: string;
    };
    fixedPages: string[];
    reservedSlugs: string[];
    /** The page served at /, if the site has one as content. */
    homePage?: string;
    blocks: Record<string, {
        label: string;
        description?: string;
        uses: string[];
        reusable: boolean;
        props: unknown;
    }>;
    globals: Record<string, {
        label: string;
        description?: string;
        file: string;
        schema: unknown;
    }>;
    page: unknown;
};
export declare function buildManifest(site: Site): SiteManifest;
