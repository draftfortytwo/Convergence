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
export function defineRenderers<B extends readonly BlockDef[], G extends Record<string, GlobalDef>>(
  _site: Site<B, G>,
  renderers: Renderers<B, G>,
): Renderers<B, G> {
  return renderers;
}

/** Renders a page's blocks in order. */
export function RenderBlocks<B extends readonly BlockDef[], G extends Record<string, GlobalDef>>({
  blocks, renderers, globals,
}: {
  blocks: BlockEntry<B>[];
  renderers: Renderers<B, G>;
  globals: Partial<GlobalsOf<G>>;
}) {
  return (
    <>
      {blocks.map(b => {
        const C = (renderers as Record<string, ComponentType<BlockComponentProps>>)[b.type];
        if (!C) throw new Error(`convergence: no component for block type "${b.type}"`);
        return <C key={b.id} id={b.id} props={b.props} globals={globals} />;
      })}
    </>
  );
}

/**
 * Renders an f.richText() value: **bold**, *italic* and [text](href). Anything
 * else shows as plain text, so content can't inject markup.
 * Pass `link` to render links with next/link.
 */
export function Rich({ text, link }: { text: string; link?: (href: string, children: ReactNode, key: number) => ReactNode }) {
  return <>{parseInline(text, link ?? ((href, c, k) => <a key={k} href={href}>{c}</a>))}</>;
}

const TOKEN_SRC = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(((?:https?:\/\/|\/|#|mailto:|tel:)[^)\s]*)\)/.source;

function parseInline(text: string, link: (href: string, children: ReactNode, key: number) => ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  // a fresh regex per call: nested calls would otherwise reset a shared lastIndex
  const TOKEN = new RegExp(TOKEN_SRC, 'g');
  let last = 0, k = 0, m: RegExpExecArray | null;
  while ((m = TOKEN.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={k++}>{parseInline(m[1], link)}</strong>);
    else if (m[2] !== undefined) out.push(<em key={k++}>{parseInline(m[2], link)}</em>);
    else out.push(link(m[4], parseInline(m[3], link), k++));
    last = TOKEN.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
