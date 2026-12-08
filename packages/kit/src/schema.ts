import { z } from 'zod';
import type { Site } from './define.js';

/** Version of the contract between a site and the editor. Bump on breaking changes. */
export const CONTRACT_VERSION = 1;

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
  preview: { path: string };
  fixedPages: string[];
  reservedSlugs: string[];
  /** The page served at /, if the site has one as content. */
  homePage?: string;
  blocks: Record<string, { label: string; description?: string; uses: string[]; reusable: boolean; props: unknown }>;
  globals: Record<string, { label: string; description?: string; file: string; schema: unknown }>;
  page: unknown;
};

const json = (s: z.ZodType) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' });

export function buildManifest(site: Site): SiteManifest {
  const { contentDir } = site;
  return {
    convergence: CONTRACT_VERSION,
    site: site.name,
    contentDir,
    pagesDir: `${contentDir}/pages`,
    globalsDir: `${contentDir}/globals`,
    uploadsDir: site.uploadsDir,
    preview: { path: '/preview/{page}/{block}' },
    fixedPages: site.fixedPages,
    reservedSlugs: site.reservedSlugs,
    ...(site.homePage && { homePage: site.homePage }),
    blocks: Object.fromEntries(site.blocks.map(b => [b.type, {
      label: b.label,
      ...(b.description && { description: b.description }),
      uses: b.uses ?? [],
      reusable: b.reusable ?? true,
      props: json(b.props),
    }])),
    globals: Object.fromEntries(Object.entries(site.globals).map(([name, g]) => [name, {
      label: g.label,
      ...(g.description && { description: g.description }),
      file: `${contentDir}/globals/${name}.json`,
      schema: json(g.schema),
    }])),
    page: json(site.pageSchema),
  };
}
