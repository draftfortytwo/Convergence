import { jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * Maps each block type to the site's component for it. TypeScript fails the
 * build if a declared block has no component, or a component's props don't
 * match its schema.
 */
export function defineRenderers(_site, renderers) {
    return renderers;
}
/** Renders a page's blocks in order. */
export function RenderBlocks({ blocks, renderers, globals, }) {
    return (_jsx(_Fragment, { children: blocks.map(b => {
            const C = renderers[b.type];
            if (!C)
                throw new Error(`convergence: no component for block type "${b.type}"`);
            return _jsx(C, { id: b.id, props: b.props, globals: globals }, b.id);
        }) }));
}
/**
 * Renders an f.richText() value: **bold**, *italic* and [text](href). Anything
 * else shows as plain text, so content can't inject markup.
 * Pass `link` to render links with next/link.
 */
export function Rich({ text, link }) {
    return _jsx(_Fragment, { children: parseInline(text, link ?? ((href, c, k) => _jsx("a", { href: href, children: c }, k))) });
}
const TOKEN_SRC = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(((?:https?:\/\/|\/|#|mailto:|tel:)[^)\s]*)\)/.source;
function parseInline(text, link) {
    const out = [];
    // a fresh regex per call: nested calls would otherwise reset a shared lastIndex
    const TOKEN = new RegExp(TOKEN_SRC, 'g');
    let last = 0, k = 0, m;
    while ((m = TOKEN.exec(text))) {
        if (m.index > last)
            out.push(text.slice(last, m.index));
        if (m[1] !== undefined)
            out.push(_jsx("strong", { children: parseInline(m[1], link) }, k++));
        else if (m[2] !== undefined)
            out.push(_jsx("em", { children: parseInline(m[2], link) }, k++));
        else
            out.push(link(m[4], parseInline(m[3], link), k++));
        last = TOKEN.lastIndex;
    }
    if (last < text.length)
        out.push(text.slice(last));
    return out;
}
