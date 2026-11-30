'use client';
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Component, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatIssues } from '../define.js';
import { matchOrigin, PROTOCOL_VERSION } from '../protocol.js';
/**
 * The client side of the preview route. Renders one block with its committed
 * content, then swaps in drafts sent by the editor over postMessage. Drafts
 * from any origin not in `allowedOrigins` are ignored, and every draft is
 * validated against the block's schema before it's rendered.
 */
export function PreviewFrame({ site, renderers, page, block, globals: initialGlobals, allowedOrigins, wrapper: Wrapper, }) {
    const [props, setProps] = useState(block.props);
    const [globals, setGlobals] = useState(initialGlobals);
    const [renderKey, setRenderKey] = useState(0);
    const root = useRef(null);
    const editorOrigin = useRef(null);
    const def = site.blockMap[block.type];
    const post = (msg) => {
        if (window.parent === window)
            return;
        const full = { source: 'convergence', v: PROTOCOL_VERSION, ...msg };
        // before the editor has spoken we don't know which allowed origin it's on; the browser drops mismatches
        const targets = editorOrigin.current ? [editorOrigin.current] : allowedOrigins.filter(o => !o.includes('*'));
        for (const t of targets)
            window.parent.postMessage(full, t);
    };
    useEffect(() => {
        function onMessage(e) {
            if (e.source !== window.parent || !matchOrigin(e.origin, allowedOrigins))
                return;
            const msg = e.data;
            if (msg?.source !== 'convergence' || msg.v !== PROTOCOL_VERSION)
                return;
            editorOrigin.current = e.origin;
            if (msg.type === 'reset') {
                setProps(block.props);
                setGlobals(initialGlobals);
                setRenderKey(k => k + 1);
                post({ type: 'rendered' });
                return;
            }
            if (msg.type === 'draft') {
                const issues = [];
                const r = def.props.safeParse(msg.props);
                if (!r.success)
                    issues.push(...formatIssues(r.error, 'props'));
                const nextGlobals = { ...initialGlobals };
                for (const [name, value] of Object.entries(msg.globals ?? {})) {
                    const g = site.globals[name];
                    if (!g || !(def.uses ?? []).includes(name)) {
                        issues.push(`globals.${name}: this block doesn't use it`);
                        continue;
                    }
                    const gr = g.schema.safeParse(value);
                    if (!gr.success)
                        issues.push(...formatIssues(gr.error, `globals.${name}`));
                    else
                        nextGlobals[name] = gr.data;
                }
                if (issues.length) {
                    post({ type: 'invalid', issues });
                    return;
                }
                setProps(r.data);
                setGlobals(nextGlobals);
                setRenderKey(k => k + 1);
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
        if (!el)
            return;
        let last = -1;
        const ro = new ResizeObserver(() => {
            const h = Math.ceil(el.getBoundingClientRect().height);
            if (h !== last) {
                last = h;
                post({ type: 'height', height: h });
            }
        });
        ro.observe(el);
        return () => ro.disconnect();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const C = renderers[block.type];
    const strip = props === null ? null : (_jsx(ErrorCatcher, { onError: m => post({ type: 'error', message: m }), children: _jsx(C, { id: block.id, props: props, globals: globals }) }, renderKey));
    return _jsx("div", { ref: root, "data-convergence-preview": "", children: Wrapper ? _jsx(Wrapper, { children: strip }, renderKey) : strip });
}
class ErrorCatcher extends Component {
    state = { error: null };
    static getDerivedStateFromError(e) { return { error: e.message }; }
    componentDidCatch(e) { this.props.onError(e.message); }
    render() {
        return this.state.error
            ? _jsxs("div", { role: "alert", style: { padding: 24, font: '14px system-ui', color: '#a00' }, children: ["This block couldn\u2019t render: ", this.state.error] })
            : this.props.children;
    }
}
