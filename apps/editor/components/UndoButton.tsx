'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import { undoPublish } from '@/app/sites/[site]/actions';

/** Undo for one publish: asks once, then commits the reversal. */
export default function UndoButton({ site, id }: { site: string; id: string }) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  if (confirm) {
    return (
      <span className="undo">
        <span className="confirm">Undo on the live site?</span>
        <button className="btn btn--ghost btn--sm" onClick={() => setConfirm(false)} disabled={pending}>Cancel</button>
        <button className="btn btn--solid btn--sm" disabled={pending} onClick={() => start(async () => {
          const r = await undoPublish(site, id);
          setConfirm(false);
          if (r.ok) router.refresh(); else setError(r.message);
        })}>{pending ? 'Undoing…' : 'Undo'}</button>
      </span>
    );
  }
  return (
    <span className="undo">
      {error && <span className="undo-error">{error}</span>}
      <button className="btn btn--ghost btn--sm" onClick={() => { setError(null); setConfirm(true); }}><ArrowCounterClockwise size={14} /> Undo</button>
    </span>
  );
}
