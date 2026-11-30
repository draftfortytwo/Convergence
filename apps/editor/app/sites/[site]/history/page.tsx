import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowRight, Plus, Minus, ArrowsDownUp, ArrowCounterClockwise } from '@phosphor-icons/react/dist/ssr';
import { requireUser } from '@/lib/auth';
import { siteFor } from '@/lib/sites';
import { history } from '@/lib/publish';
import type { Change } from '@/lib/draft/diff';
import TopBar from '@/components/TopBar';
import UndoButton from '@/components/UndoButton';

export const metadata: Metadata = { title: 'History' };

/** Every publish and undo on the site, newest first: who, when, what changed, with one-click undo. */
export default async function History({ params }: { params: Promise<{ site: string }> }) {
  const user = await requireUser();
  const site = await siteFor(user, (await params).site);
  if (!site) notFound();
  const rows = await history(site);
  const when = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

  return (
    <>
      <TopBar user={user} site={site} />
      <main className="history">
        <h1>History</h1>
        <p className="muted">Everything published to {site.name}, newest first. Undo puts the content back as it was before that change. Times are IST.</p>
        {rows.length === 0 && <div className="empty">Nothing published yet.</div>}
        <ol className="hist-list">
          {rows.map(({ p, name, email }) => (
            <li key={p.id} className={`hist${p.undoneBy ? ' hist--undone' : ''}`}>
              <div className="hist-head">
                <span className={`hist-kind hist-kind--${p.kind}`}>{p.kind === 'undo' ? <ArrowCounterClockwise size={14} /> : <ArrowRight size={14} />}</span>
                <div className="hist-title">
                  <strong>{p.summary}</strong>
                  <span className="muted">{name ?? email ?? 'Someone'} · {when.format(p.createdAt)}{user.role === 'staff' && <> · <span className="mono">{p.commitSha.slice(0, 7)}</span></>}{p.undoneBy && ' · undone'}</span>
                </div>
                {p.kind === 'publish' && !p.undoneBy && <UndoButton site={site.slug} id={p.id} />}
              </div>
              <ul className="hist-changes">
                {(p.changes as Change[]).slice(0, 12).map((c, i) => (
                  <li key={i}>
                    {c.what === 'added' ? <Plus size={12} /> : c.what === 'removed' ? <Minus size={12} /> : c.what === 'reordered' ? <ArrowsDownUp size={12} /> : <ArrowRight size={12} />}
                    <span>{c.where.join(' › ')}</span>
                    {c.what === 'changed' && <span className="hist-values"><del>{c.before}</del> → <ins>{c.after}</ins></span>}
                    {c.what === 'added' && c.after && <span className="hist-values"><ins>{c.after}</ins></span>}
                    {c.what === 'removed' && c.before && <span className="hist-values"><del>{c.before}</del></span>}
                  </li>
                ))}
                {(p.changes as Change[]).length > 12 && <li className="muted">…and {(p.changes as Change[]).length - 12} more</li>}
              </ul>
            </li>
          ))}
        </ol>
      </main>
    </>
  );
}
