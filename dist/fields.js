import { z } from 'zod';
function tag(schema, kind, o = {}, extra = {}) {
    const meta = { 'x-kind': kind, ...extra };
    if (o.label)
        meta.title = o.label;
    if (o.help)
        meta.description = o.help;
    return schema.meta(meta);
}
/** Links may be absolute (https://), site-relative (/committee), in-page (#id) or mailto:/tel:. */
const LINK = /^(https?:\/\/|\/|#|mailto:|tel:)/;
export const f = {
    /** One line of plain text. Required fields can't be blank. */
    text: (o = {}) => tag(o.max ? z.string().trim().min(1).max(o.max) : z.string().trim().min(1), 'text', o),
    /** A paragraph of plain text. */
    longText: (o = {}) => tag(o.max ? z.string().trim().min(1).max(o.max) : z.string().trim().min(1), 'longText', o),
    /**
     * Inline rich text: **bold**, *italic* and [links](/path) only. Sites render
     * it with <Rich/>, so editors can't introduce headings, HTML or layout.
     */
    richText: (o = {}) => tag(z.string().trim().min(1), 'richText', o, { format: 'markdown-inline' }),
    /** A calendar date, YYYY-MM-DD. */
    date: (o = {}) => tag(z.iso.date(), 'date', o),
    /** A link. `allowEmpty` keeps a placeholder ('') valid, for links that aren't ready yet. */
    url: (o = {}) => {
        const s = z.string().trim().regex(LINK, 'Must start with https://, /, #, mailto: or tel:');
        return tag(o.allowEmpty ? z.union([z.literal(''), s]) : s, 'url', o);
    },
    email: (o = {}) => tag(z.email(), 'email', o),
    number: (o = {}) => {
        let s = o.int ? z.number().int() : z.number();
        if (o.min !== undefined)
            s = s.min(o.min);
        if (o.max !== undefined)
            s = s.max(o.max);
        return tag(s, 'number', o);
    },
    toggle: (o = {}) => tag(z.boolean(), 'toggle', o),
    /** One of a fixed set of values. */
    select: (values, o = {}) => tag(z.enum(values), 'select', o),
    /**
     * An image. `src` is a site path (/img/...) or a full URL; images uploaded
     * through the editor are resized, compressed and committed under the
     * site's upload folder, and `width`/`height` are filled in for them.
     */
    image: (o = {}) => tag(z.object({
        src: z.string().trim().min(1),
        alt: z.string(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
    }), 'image', o, { ...(o.aspect && { 'x-aspect': o.aspect }), ...(o.maxWidth && { 'x-max-width': o.maxWidth }) }),
    /**
     * A list the editor can add to, remove from and reorder. `itemLabel` names
     * the field that identifies an item in the editor and in change lists
     * (e.g. 'name' shows "Dr. Sapna VM" rather than "item 5").
     */
    list: (item, o = {}) => {
        let s = z.array(item);
        if (o.min !== undefined)
            s = s.min(o.min);
        if (o.max !== undefined)
            s = s.max(o.max);
        return tag(s, 'list', o, o.itemLabel ? { 'x-item-label': o.itemLabel } : {});
    },
    /** A named group of fields, e.g. a person or a venue. */
    group: (shape, o = {}) => tag(z.object(shape), 'group', o),
};
