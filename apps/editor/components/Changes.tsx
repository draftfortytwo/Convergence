'use client';

import { useState, useTransition } from 'react';
import { ArrowRight, Plus, Minus, ArrowsDownUp, WarningCircle, CheckCircle } from '@phosphor-icons/react';
import type { Change } from '@/lib/draft/diff';
import { discardDraft, publishDraft, type ActionResult } from '@/app/sites/[site]/actions';

/**
 * The draft's pending changes as old → new, with Publish (which asks once to
 * confirm, then goes straight live) and Discard.
 */
export default function Changes({ site, changes, onSelect, onDone }: {
  site: string;
  changes: Change[];
  onSelect: (c: Change) => void;
  onDone: (r: ActionResult) => void;
}) {
  const [confirming, setConfirming] = useState<'publish' | 'discard' | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<ActionResult>) => start(async () => {
    const r = await fn();
    setConfirming(null);
    setResult(r);
    onDone(r);
  });

  if (!changes.length) {
    return result ? (
      <div className={`changes changes--empty`}>
        <div className={`notice${result.ok ? '' : ' notice--error'}`} role="status">
          {result.ok ? <CheckCircle size={16} weight="bold" /> : <WarningCircle size={16} weight="bold" />}<div>{result.message}</div>
        </div>
      </div>
    ) : null;
  }

  return (
    <div className="changes" aria-label="Pending changes">
      <div className="changes-head">
        <strong>{changes.length} change{changes.length === 1 ? '' : 's'}</strong><span className="muted">not published yet</span>
        <div className="changes-actions">
          {confirming === 'publish' ? (
            <>
              <span className="confirm">Publish to the live site?</span>
              <button className="btn btn--ghost btn--sm" onClick={() => setConfirming(null)} disabled={pending}>Cancel</button>
              <button className="btn btn--solid btn--sm" onClick={() => run(() => publishDraft(site))} disabled={pending}>{pending ? 'Publishing…' : 'Publish'}</button>
            </>
          ) : confirming === 'discard' ? (
            <>
              <span className="confirm">Discard all {changes.length}?</span>
              <button className="btn btn--ghost btn--sm" onClick={() => setConfirming(null)} disabled={pending}>Keep</button>
              <button className="btn btn--danger btn--sm" onClick={() => run(() => discardDraft(site))} disabled={pending}>Discard</button>
            </>
          ) : (
            <>
              <button className="btn btn--ghost btn--sm" onClick={() => setConfirming('discard')}>Discard</button>
              <button className="btn btn--amber btn--sm" onClick={() => setConfirming('publish')}>Publish</button>
            </>
          )}
        </div>
      </div>
      {result && !result.ok && <div className="notice notice--error" style={{ margin: '0 16px 10px' }}><WarningCircle size={16} weight="bold" /><div style={{ whiteSpace: 'pre-wrap' }}>{result.message}</div></div>}
      <ul className="changes-list">
        {changes.map((c, i) => (
          <li key={i}>
            <button className="change" onClick={() => onSelect(c)} disabled={!c.target}>
              <span className={`change-icon change-icon--${c.what}`}>{icon(c.what)}</span>
              <span className="change-body">
                <span className="change-where">{c.where.slice(0, -1).join(' › ')}{c.where.length > 1 && ' › '}<strong>{c.where[c.where.length - 1]}</strong></span>
                <span className="change-values">
                  {c.what === 'changed' && <><del>{c.before}</del><ArrowRight size={12} /><ins>{c.after}</ins></>}
                  {c.what === 'added' && <ins>{c.after}</ins>}
                  {c.what === 'removed' && <del>{c.before}</del>}
                  {c.what === 'reordered' && <span className="muted">{c.after ?? 'Reordered'}</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function icon(what: Change['what']) {
  if (what === 'added') return <Plus size={12} weight="bold" />;
  if (what === 'removed') return <Minus size={12} weight="bold" />;
  if (what === 'reordered') return <ArrowsDownUp size={12} weight="bold" />;
  return <ArrowRight size={12} weight="bold" />;
}
