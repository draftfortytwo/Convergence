import type { ComponentType, ReactNode } from 'react';
import type { z } from 'zod';
import type { BlockDef, BlockEntry, GlobalDef, GlobalsOf, Site } from '../define.js';
/** What every block component receives: its id (use it as the section's id), its content, and the globals it declared. */
export type BlockComponentProps<P = unknown, G = Record<string, unknown>> = {
    id: string;
    props: P;
    globals: G;
};
export type Renderers<B extends readonly BlockDef[], G extends Record<string, GlobalDef>> = {
    [K in B[number] as K['type']]: ComponentType<BlockComponentProps<z.infer<K['props']>, Partial<GlobalsOf<G>>>>;
};
/**
 * Maps each block type to the site's component for it. TypeScript fails the
 * build if a declared block has no component, or a component's props don't
 * match its schema.
 */
export declare function defineRenderers<B extends readonly BlockDef[], G extends Record<string, GlobalDef>>(_site: Site<B, G>, renderers: Renderers<B, G>): Renderers<B, G>;
/** Renders a page's blocks in order. */
export declare function RenderBlocks<B extends readonly BlockDef[], G extends Record<string, GlobalDef>>({ blocks, renderers, globals, }: {
    blocks: BlockEntry<B>[];
    renderers: Renderers<B, G>;
    globals: Partial<GlobalsOf<G>>;
}): import("react").JSX.Element;
/**
 * Renders an f.richText() value: **bold**, *italic* and [text](href). Anything
 * else shows as plain text, so content can't inject markup.
 * Pass `link` to render links with next/link.
 */
export declare function Rich({ text, link }: {
    text: string;
    link?: (href: string, children: ReactNode, key: number) => ReactNode;
}): import("react").JSX.Element;
