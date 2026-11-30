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
export type FieldKind = 'text' | 'longText' | 'richText' | 'date' | 'url' | 'email' | 'image' | 'select' | 'toggle' | 'number' | 'list' | 'group';
export type FieldOpts = {
    /** What the editor and Claude call this field, e.g. "Photo". */
    label?: string;
    /** One line of guidance shown to the editor and given to Claude. */
    help?: string;
};
export declare const f: {
    /** One line of plain text. Required fields can't be blank. */
    text: (o?: FieldOpts & {
        max?: number;
    }) => z.ZodString;
    /** A paragraph of plain text. */
    longText: (o?: FieldOpts & {
        max?: number;
    }) => z.ZodString;
    /**
     * Inline rich text: **bold**, *italic* and [links](/path) only. Sites render
     * it with <Rich/>, so editors can't introduce headings, HTML or layout.
     */
    richText: (o?: FieldOpts) => z.ZodString;
    /** A calendar date, YYYY-MM-DD. */
    date: (o?: FieldOpts) => z.ZodISODate;
    /** A link. `allowEmpty` keeps a placeholder ('') valid, for links that aren't ready yet. */
    url: (o?: FieldOpts & {
        allowEmpty?: boolean;
    }) => z.ZodString | z.ZodUnion<readonly [z.ZodLiteral<"">, z.ZodString]>;
    email: (o?: FieldOpts) => z.ZodEmail;
    number: (o?: FieldOpts & {
        int?: boolean;
        min?: number;
        max?: number;
    }) => z.ZodNumber;
    toggle: (o?: FieldOpts) => z.ZodBoolean;
    /** One of a fixed set of values. */
    select: <const V extends readonly [string, ...string[]]>(values: V, o?: FieldOpts) => z.ZodEnum<{ [k_1 in V[number]]: k_1; } extends infer T ? { [k in keyof T]: T[k]; } : never>;
    /**
     * An image. `src` is a site path (/img/...) or a full URL; images uploaded
     * through the editor are resized, compressed and committed under the
     * site's upload folder, and `width`/`height` are filled in for them.
     */
    image: (o?: FieldOpts & {
        aspect?: string;
        maxWidth?: number;
    }) => z.ZodObject<{
        src: z.ZodString;
        alt: z.ZodString;
        width: z.ZodOptional<z.ZodNumber>;
        height: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>;
    /**
     * A list the editor can add to, remove from and reorder. `itemLabel` names
     * the field that identifies an item in the editor and in change lists
     * (e.g. 'name' shows "Dr. Sapna VM" rather than "item 5").
     */
    list: <T extends z.ZodType>(item: T, o?: FieldOpts & {
        itemLabel?: string;
        min?: number;
        max?: number;
    }) => z.ZodArray<T>;
    /** A named group of fields, e.g. a person or a venue. */
    group: <S extends z.ZodRawShape>(shape: S, o?: FieldOpts) => z.ZodObject<{ -readonly [P in keyof S]: S[P]; }, z.core.$strip>;
};
