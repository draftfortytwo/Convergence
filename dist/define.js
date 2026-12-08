import { z } from 'zod';
/** Block types and globals are named in kebab-case: "people-grid", "tracks". */
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
export function defineBlock(def) {
    if (!NAME.test(def.type))
        throw new Error(`Block type "${def.type}" must be kebab-case`);
    return def;
}
export function defineGlobal(def) {
    return def;
}
export function defineSite(cfg) {
    const blockMap = {};
    for (const b of cfg.blocks) {
        if (blockMap[b.type])
            throw new Error(`Block type "${b.type}" is declared twice`);
        for (const g of b.uses ?? [])
            if (!cfg.globals[g])
                throw new Error(`Block "${b.type}" uses unknown global "${g}"`);
        blockMap[b.type] = b;
    }
    for (const g of Object.keys(cfg.globals))
        if (!NAME.test(g))
            throw new Error(`Global "${g}" must be kebab-case`);
    const entries = cfg.blocks.map(b => z.object({
        id: z.string().regex(NAME, 'Block ids are kebab-case, e.g. "patrons"'),
        type: z.literal(b.type),
        props: b.props,
    }).meta({ title: b.label, ...(b.description && { description: b.description }) }));
    if (!entries.length)
        throw new Error('A site needs at least one block');
    const blockSchema = (entries.length === 1 ? entries[0] : z.discriminatedUnion('type', entries));
    const pageSchema = z.object({
        title: z.string().trim().min(1).meta({ title: 'Page title', 'x-kind': 'text' }),
        description: z.string().trim().min(1).optional().meta({ title: 'Search description', 'x-kind': 'longText' }),
        blocks: z.array(blockSchema).meta({ title: 'Blocks', 'x-kind': 'blocks' }),
    }).superRefine((page, ctx) => {
        const seen = new Set();
        page.blocks.forEach((b, i) => {
            if (seen.has(b.id))
                ctx.addIssue({ code: 'custom', path: ['blocks', i, 'id'], message: `Block id "${b.id}" is used twice on this page` });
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
        blockSchema: blockSchema,
        pageSchema: pageSchema,
    };
}
/** Readable one-line-per-problem summary of a Zod error, with paths like blocks[2].props.people[0].name. */
export function formatIssues(err, prefix = '') {
    return err.issues.map(i => {
        const path = i.path.reduce((s, p) => (typeof p === 'number' ? `${s}[${p}]` : s ? `${s}.${String(p)}` : String(p)), prefix);
        return `${path || '(root)'}: ${i.message}`;
    });
}
