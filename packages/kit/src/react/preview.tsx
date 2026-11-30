'use client';

import { Component, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { BlockDef, GlobalDef, Site } from '../define.js';
import { formatIssues } from '../define.js';
import { matchOrigin, PROTOCOL_VERSION, type EditorMessage, type PreviewMessage } from '../protocol.js';
import type { BlockComponentProps, Renderers } from './blocks.js';

type Props<B extends readonly BlockDef[], G extends Record<string, GlobalDef>> = {
  site: Site<B, G>;
  renderers: Renderers<B, G>;
  page: string;
  /** props is null for /preview/_new/<type>: nothing renders until a draft arrives. */
  block: { id: string; type: string; props: unknown };
  globals: Record<string, unknown>;
  allowedOrigins: string[];
  /** Optional wrapper, e.g. to give the strip the page's background or run reveal animations. */
  wrapper?: ComponentType<{ children: ReactNode }>;
};

/**
 * The client side of the preview route. Renders one block with its committed
 * content, then swaps in drafts sent by the editor over postMessage. Drafts
 * from any origin not in `allowedOrigins` are ignored, and every draft is
 * validated against the block's schema before it's rendered.
 */
export function PreviewFrame<B extends readonly BlockDef[], G extends Record<string, GlobalDef>>({
  site, renderers, page, block, globals: initialGlobals, allowedOrigins, wrapper: Wrapper,
}: Props<B, G>) {
  const [props, setProps] = useState(block.props);
  const [globals, setGlobals] = useState(initialGlobals);
  const [renderKey, setRenderKey] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const editorOrigin = useRef<string | null>(null);
  const def = site.blockMap[block.type];

  const post = (msg: PreviewMessage extends infer M ? (M extends unknown ? Omit<M, 'source' | 'v'> : never) : never) => {
    if (window.parent === window) return;
    const full = { source: 'convergence', v: PROTOCOL_VERSION, ...msg };
    // before the editor has spoken we don't know which allowed origin it's on; the browser drops mismatches
    const targets = editorOrigin.current ? [editorOrigin.current] : allowedOrigins.filter(o => !o.includes('*'));
    for (const t of targets) window.parent.postMessage(full, t);
  };

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== window.parent || !matchOrigin(e.origin, allowedOrigins)) return;
      const msg = e.data as EditorMessage;
      if (msg?.source !== 'convergence' || msg.v !== PROTOCOL_VERSION) return;
      editorOrigin.current = e.origin;

      if (msg.type === 'reset') {
        setProps(block.props); setGlobals(initialGlobals); setRenderKey(k => k + 1);
        post({ type: 'rendered' });
        return;
      }
      if (msg.type === 'draft') {
        const issues: string[] = [];
        const r = def.props.safeParse(msg.props);
        if (!r.success) issues.push(...formatIssues(r.error, 'props'));
        const nextGlobals = { ...initialGlobals };
        for (const [name, value] of Object.entries(msg.globals ?? {})) {
          const g = site.globals[name];
          if (!g || !(def.uses ?? []).includes(name)) { issues.push(`globals.${name}: this block doesn't use it`); continue; }
          const gr = g.schema.safeParse(value);
          if (!gr.success) issues.push(...formatIssues(gr.error, `globals.${name}`));
          else nextGlobals[name] = gr.data;
        }
        if (issues.length) { post({ type: 'invalid', issues }); return; }
        setProps(r.data); setGlobals(nextGlobals); setRenderKey(k => k + 1);
        post({ type: 'rendered' });
      }
    }
    window.addEventListener('message', onMessage);
    post({ type: 'ready', page, block: block.id, blockType: block.type });
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let last = -1;
    const ro = new ResizeObserver(() => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h !== last) { last = h; post({ type: 'height', height: h }); }
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const C = (renderers as Record<string, ComponentType<BlockComponentProps>>)[block.type];
  const strip = props === null ? null : (
    <ErrorCatcher key={renderKey} onError={m => post({ type: 'error', message: m })}>
      <C id={block.id} props={props} globals={globals} />
    </ErrorCatcher>
  );
  return <div ref={root} data-convergence-preview="">{Wrapper ? <Wrapper key={renderKey}>{strip}</Wrapper> : strip}</div>;
}

class ErrorCatcher extends Component<{ children: ReactNode; onError: (m: string) => void }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) { return { error: e.message }; }
  componentDidCatch(e: Error) { this.props.onError(e.message); }
  render() {
    return this.state.error
      ? <div role="alert" style={{ padding: 24, font: '14px system-ui', color: '#a00' }}>This block couldn’t render: {this.state.error}</div>
      : this.props.children;
  }
}
