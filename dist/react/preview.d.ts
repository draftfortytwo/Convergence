import { type ComponentType, type ReactNode } from 'react';
import type { BlockDef, GlobalDef, Site } from '../define.js';
import type { Renderers } from './blocks.js';
type Props<B extends readonly BlockDef[], G extends Record<string, GlobalDef>> = {
    site: Site<B, G>;
    renderers: Renderers<B, G>;
    page: string;
    /** props is null for /preview/_new/<type>: nothing renders until a draft arrives. */
    block: {
        id: string;
        type: string;
        props: unknown;
    };
    globals: Record<string, unknown>;
    allowedOrigins: string[];
    /** Optional wrapper, e.g. to give the strip the page's background or run reveal animations. */
    wrapper?: ComponentType<{
        children: ReactNode;
    }>;
};
/**
 * The client side of the preview route. Renders one block with its committed
 * content, then swaps in drafts sent by the editor over postMessage. Drafts
 * from any origin not in `allowedOrigins` are ignored, and every draft is
 * validated against the block's schema before it's rendered.
 */
export declare function PreviewFrame<B extends readonly BlockDef[], G extends Record<string, GlobalDef>>({ site, renderers, page, block, globals: initialGlobals, allowedOrigins, wrapper: Wrapper, }: Props<B, G>): import("react").JSX.Element;
export {};
