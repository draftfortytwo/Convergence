import { z } from 'zod';

/**
 * Field helpers. Each returns a plain Zod schema tagged with editor metadata
 * (`x-kind` plus label/help), which survives the export to JSON Schema. The
 * editor reads `x-kind` to choose its widget and to describe changes; the
 * site's components get ordinary typed values.
 *
 * Make a field optional with Zod's own `.optional()`:
 *   role: f.text({ label: 'Role' }).optional()
 */

export type FieldKind =
  | 'text' | 'longText' | 'richText' | 'date' | 'url' | 'email'
  | 'image' | 'select' | 'toggle' | 'number' | 'list' | 'group';

export type FieldOpts = {
  /** What the editor and Claude call this field, e.g. "Photo". */
  label?: string;
  /** One line of guidance shown to the editor and given to Claude. */
  help?: string;
};

function tag<T extends z.ZodType>(schema: T, kind: FieldKind, o: FieldOpts = {}, extra: Record<string, unknown> = {}): T {
  const meta: Record<string, unknown> = { 'x-kind': kind, ...extra };
  if (o.label) meta.title = o.label;
  if (o.help) meta.description = o.help;
  return schema.meta(meta) as T;
}

/** Links may be absolute (https://), site-relative (/committee), in-page (#id) or mailto:/tel:. */
const LINK = /^(https?:\/\/|\/|#|mailto:|tel:)/;

export const f = {
  /** One line of plain text. Required fields can't be blank. */
  text: (o: FieldOpts & { max?: number } = {}) =>
    tag(o.max ? z.string().trim().min(1).max(o.max) : z.string().trim().min(1), 'text', o),

  /** A paragraph of plain text. */
  longText: (o: FieldOpts & { max?: number } = {}) =>
    tag(o.max ? z.string().trim().min(1).max(o.max) : z.string().trim().min(1), 'longText', o),

  /**
   * Inline rich text: **bold**, *italic* and [links](/path) only. Sites render
   * it with <Rich/>, so editors can't introduce headings, HTML or layout.
   */
  richText: (o: FieldOpts = {}) => tag(z.string().trim().min(1), 'richText', o, { format: 'markdown-inline' }),

  /** A calendar date, YYYY-MM-DD. */
  date: (o: FieldOpts = {}) => tag(z.iso.date(), 'date', o),

  /** A link. `allowEmpty` keeps a placeholder ('') valid, for links that aren't ready yet. */
  url: (o: FieldOpts & { allowEmpty?: boolean } = {}) => {
    const s = z.string().trim().regex(LINK, 'Must start with https://, /, #, mailto: or tel:');
    return tag(o.allowEmpty ? z.union([z.literal(''), s]) : s, 'url', o);
  },

  email: (o: FieldOpts = {}) => tag(z.email(), 'email', o),

  number: (o: FieldOpts & { int?: boolean; min?: number; max?: number } = {}) => {
    let s = o.int ? z.number().int() : z.number();
    if (o.min !== undefined) s = s.min(o.min);
    if (o.max !== undefined) s = s.max(o.max);
    return tag(s, 'number', o);
  },

  toggle: (o: FieldOpts = {}) => tag(z.boolean(), 'toggle', o),

  /** One of a fixed set of values. */
  select: <const V extends readonly [string, ...string[]]>(values: V, o: FieldOpts = {}) =>
    tag(z.enum(values), 'select', o),

  /**
   * An image. `src` is a site path (/img/...) or a full URL; images uploaded
   * through the editor are resized, compressed and committed under the
   * site's upload folder, and `width`/`height` are filled in for them.
   */
  image: (o: FieldOpts & { aspect?: string; maxWidth?: number } = {}) =>
    tag(
      z.object({
        src: z.string().trim().min(1),
        alt: z.string(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
      }),
      'image', o,
      { ...(o.aspect && { 'x-aspect': o.aspect }), ...(o.maxWidth && { 'x-max-width': o.maxWidth }) },
    ),

  /**
   * A list the editor can add to, remove from and reorder. `itemLabel` names
   * the field that identifies an item in the editor and in change lists
   * (e.g. 'name' shows "Dr. Sapna VM" rather than "item 5").
   */
  list: <T extends z.ZodType>(item: T, o: FieldOpts & { itemLabel?: string; min?: number; max?: number } = {}) => {
    let s = z.array(item);
    if (o.min !== undefined) s = s.min(o.min);
    if (o.max !== undefined) s = s.max(o.max);
    return tag(s, 'list', o, o.itemLabel ? { 'x-item-label': o.itemLabel } : {});
  },

  /** A named group of fields, e.g. a person or a venue. */
  group: <S extends z.ZodRawShape>(shape: S, o: FieldOpts = {}) => tag(z.object(shape), 'group', o),
};
