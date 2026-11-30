'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowSquareOut, Desktop, DeviceMobile, WarningCircle } from '@phosphor-icons/react';
import type { PreviewMessage } from '@draft42/convergence-kit';

const WIDTHS = { desktop: 1280, mobile: 390 } as const;
const READY_TIMEOUT = 8000;

/**
 * One block of the live site, framed from {siteUrl}/preview/{page}/{block}
 * and scaled to fit. Listens for the preview protocol's ready and height
 * messages; drafts will be sent from here in the editing step.
 */
export default function Preview({ siteUrl, page, block }: { siteUrl: string; page: string; block: string }) {
  const src = `${siteUrl}/preview/${page}/${block}`;
  const siteOrigin = new URL(siteUrl).origin;
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [device, setDevice] = useState<keyof typeof WIDTHS>('desktop');
  const [status, setStatus] = useState<'loading' | 'ready' | 'blocked'>('loading');
  const [height, setHeight] = useState(480);
  const [stageWidth, setStageWidth] = useState(0);

  // a new block or device starts a fresh frame
  useEffect(() => { setStatus('loading'); }, [src, device]);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== siteOrigin || e.source !== frame.current?.contentWindow) return;
      const msg = e.data as PreviewMessage;
      if (msg?.source !== 'convergence') return;
      if (msg.type === 'ready') setStatus('ready');
      if (msg.type === 'height') setHeight(msg.height);
    }
    window.addEventListener('message', onMessage);
    const t = setTimeout(() => setStatus(s => (s === 'loading' ? 'blocked' : s)), READY_TIMEOUT);
    return () => { window.removeEventListener('message', onMessage); clearTimeout(t); };
  }, [siteOrigin, src, device]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStageWidth(el.clientWidth - 48));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const w = WIDTHS[device];
  const scale = stageWidth > 0 ? Math.min(1, stageWidth / w) : 1;

  return (
    <>
      <div className="pv-bar">
        <span className="pv-status">
          <span className={`pv-dot${status === 'ready' ? ' pv-dot--ready' : status === 'blocked' ? ' pv-dot--blocked' : ''}`} />
          {status === 'ready' ? 'Live preview' : status === 'blocked' ? 'Preview unavailable' : 'Loading'}
        </span>
        <span className="pv-path">/{page}#{block}</span>
        <div className="pv-tools">
          <div className="seg" role="group" aria-label="Preview width">
            <button aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')} title="Desktop"><Desktop size={16} /></button>
            <button aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')} title="Mobile"><DeviceMobile size={16} /></button>
          </div>
          <a className="icon-link" href={`${siteUrl}/${page}#${block}`} target="_blank" rel="noreferrer">Live page <ArrowSquareOut size={14} /></a>
        </div>
      </div>
      <div className="pv-stage" ref={stage}>
        {status === 'blocked' ? (
          <div className="notice notice--error pv-note" role="alert">
            <WarningCircle size={18} weight="bold" />
            <div>
              <strong>The site isn’t letting this editor show its preview.</strong><br />
              Add <code>{typeof window === 'undefined' ? '' : window.location.origin}</code> to <code>CONVERGENCE_EDITOR_ORIGINS</code> in the site’s Vercel project, then redeploy the site.
            </div>
          </div>
        ) : (
          <div className="pv-frame" style={{ width: w * scale, height: height * scale }}>
            <iframe
              key={`${src}:${device}`}
              ref={frame}
              src={src}
              title={`Preview of ${block}`}
              style={{ width: w, height, transform: `scale(${scale})` }}
              sandbox="allow-scripts allow-same-origin"
            />
            {status === 'loading' && <div className="pv-loading">Loading preview…</div>}
          </div>
        )}
      </div>
    </>
  );
}
