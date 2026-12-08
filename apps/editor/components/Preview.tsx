'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowSquareOut, Desktop, DeviceMobile, WarningCircle } from '@phosphor-icons/react';
import { NEW_PAGE, PROTOCOL_VERSION, type PreviewMessage } from '@draft42/convergence-kit';

const WIDTHS = { desktop: 1280, mobile: 390 } as const;
const READY_TIMEOUT = 8000;

type Props = {
  siteUrl: string;
  page: string;
  /** The page's address on the live site, e.g. / or /committee. */
  path: string;
  block: { id: string; type: string; props: unknown };
  /** Site-wide content this block shows, as it stands in the draft. */
  globals: Record<string, unknown>;
  /** False for blocks that exist only in the draft: they preview on /preview/_new/<type>. */
  published: boolean;
  /** True when the draft changes this block or what it shows. */
  drafted: boolean;
};

/**
 * One block of the live site, framed from its preview route and scaled to
 * fit, with the draft's content sent in over postMessage. If a published
 * block's own preview route doesn't answer (e.g. a page published moments
 * ago, before the site has redeployed), it falls back to the draft-only route.
 */
export default function Preview({ siteUrl, page, path, block, globals, published, drafted }: Props) {
  const siteOrigin = new URL(siteUrl).origin;
  const ownSrc = `${siteUrl}/preview/${page}/${block.id}`;
  const newSrc = `${siteUrl}/preview/${NEW_PAGE}/${block.type}`;
  const [src, setSrc] = useState(published ? ownSrc : newSrc);
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [device, setDevice] = useState<keyof typeof WIDTHS>('desktop');
  const [status, setStatus] = useState<'loading' | 'ready' | 'blocked'>('loading');
  const [problem, setProblem] = useState<string | null>(null);
  const [height, setHeight] = useState(480);
  const [stageWidth, setStageWidth] = useState(0);

  const draftMsg = JSON.stringify({ props: block.props, globals });
  const latest = useRef(draftMsg);
  latest.current = draftMsg;

  const sendDraft = () => {
    frame.current?.contentWindow?.postMessage({ source: 'convergence', v: PROTOCOL_VERSION, type: 'draft', ...JSON.parse(latest.current) }, siteOrigin);
  };

  // a different block starts from its own route again
  useEffect(() => { setSrc(published ? ownSrc : newSrc); }, [ownSrc, newSrc, published]);
  useEffect(() => { setStatus('loading'); setProblem(null); }, [src, device]);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== siteOrigin || e.source !== frame.current?.contentWindow) return;
      const msg = e.data as PreviewMessage;
      if (msg?.source !== 'convergence') return;
      if (msg.type === 'ready') { setStatus('ready'); sendDraft(); }
      if (msg.type === 'height') setHeight(Math.max(msg.height, 40));
      if (msg.type === 'rendered') setProblem(null);
      if (msg.type === 'invalid') setProblem(msg.issues.join('; '));
      if (msg.type === 'error') setProblem(msg.message);
    }
    window.addEventListener('message', onMessage);
    const t = setTimeout(() => {
      setStatus(s => {
        if (s !== 'loading') return s;
        if (src === ownSrc && published) { setSrc(newSrc); return 'loading'; }
        return 'blocked';
      });
    }, READY_TIMEOUT);
    return () => { window.removeEventListener('message', onMessage); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteOrigin, src, device]);

  // send each new draft to a preview that's already loaded
  useEffect(() => { if (status === 'ready') sendDraft(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [draftMsg, status]);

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
          <span className={`pv-dot${status === 'ready' ? (drafted ? ' pv-dot--draft' : ' pv-dot--ready') : status === 'blocked' ? ' pv-dot--blocked' : ''}`} />
          {status === 'ready' ? (drafted ? 'Draft preview' : 'Live preview') : status === 'blocked' ? 'Preview unavailable' : 'Loading'}
        </span>
        <span className="pv-path">{path}#{block.id}</span>
        <div className="pv-tools">
          <div className="seg" role="group" aria-label="Preview width">
            <button aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')} title="Desktop"><Desktop size={16} /></button>
            <button aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')} title="Mobile"><DeviceMobile size={16} /></button>
          </div>
          {published && <a className="icon-link" href={`${siteUrl}${path}#${block.id}`} target="_blank" rel="noreferrer">Live page <ArrowSquareOut size={14} /></a>}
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
          <>
            {problem && <div className="notice notice--error pv-problem" role="alert"><WarningCircle size={16} weight="bold" /><div>The preview couldn’t show this draft: {problem}</div></div>}
            <div className="pv-frame" style={{ width: w * scale, height: height * scale }}>
              <iframe
                key={`${src}:${device}`}
                ref={frame}
                src={src}
                title={`Preview of ${block.id}`}
                style={{ width: w, height, transform: `scale(${scale})` }}
                sandbox="allow-scripts allow-same-origin"
              />
              {status === 'loading' && <div className="pv-loading">Loading preview…</div>}
            </div>
          </>
        )}
      </div>
    </>
  );
}
