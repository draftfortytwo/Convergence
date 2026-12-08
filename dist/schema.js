import { z } from 'zod';
/** Version of the contract between a site and the editor. Bump on breaking changes. */
export const CONTRACT_VERSION = 1;
const json = (s) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' });
export function buildManifest(site) {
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
