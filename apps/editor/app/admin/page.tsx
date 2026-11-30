import type { Metadata } from 'next';
import { asc, eq } from 'drizzle-orm';
import { X } from '@phosphor-icons/react/dist/ssr';
import { requireStaff, adminEmails } from '@/lib/auth';
import { db, schema } from '@/lib/db';
import TopBar from '@/components/TopBar';
import { InviteForm, Panel, SiteForm } from './Forms';
import { removeAccess } from './actions';

export const metadata: Metadata = { title: 'Admin' };

/** draft42 staff only: the sites the editor knows, and who can open them. */
export default async function Admin() {
  const me = await requireStaff();
  const sites = await db.select().from(schema.sites).orderBy(asc(schema.sites.name));
  const people = await db.select().from(schema.users).orderBy(asc(schema.users.email));
  const members = await db.select({ userId: schema.memberships.userId, siteId: schema.memberships.siteId, name: schema.sites.name })
    .from(schema.memberships).innerJoin(schema.sites, eq(schema.memberships.siteId, schema.sites.id));
  const admins = adminEmails();

  return (
    <>
      <TopBar user={me} />
      <main className="admin">
        <h1>Admin</h1>
        <p className="muted">Sites the editor can work on, and who can open them. Only draft42 staff see this page.</p>

        <section>
          <h2>Sites</h2>
          {sites.length > 0 && (
            <table className="admin-table">
              <thead><tr><th>Site</th><th>Repo</th><th>Live address</th></tr></thead>
              <tbody>{sites.map(s => (
                <tr key={s.id}><td><strong>{s.name}</strong> <span className="mono muted">{s.slug}</span></td><td className="mono">{s.repoOwner}/{s.repoName}@{s.branch}</td><td><a href={s.siteUrl} target="_blank" rel="noreferrer">{new URL(s.siteUrl).host}</a></td></tr>
              ))}</tbody>
            </table>
          )}
          <Panel title="Add or update a site" defaultOpen={sites.length === 0}><SiteForm /></Panel>
        </section>

        <section>
          <h2>People</h2>
          <table className="admin-table">
            <thead><tr><th>Person</th><th>Role</th><th>Sites</th><th /></tr></thead>
            <tbody>{people.map(p => (
              <tr key={p.id}>
                <td><strong>{p.name ?? p.email}</strong>{p.name && <div className="muted">{p.email}</div>}</td>
                <td>{p.role === 'staff' ? 'draft42 staff' : 'Client'}{admins.includes(p.email) && <div className="muted">from CONVERGENCE_ADMINS</div>}</td>
                <td>{p.role === 'staff' ? <span className="muted">All sites</span> : (
                  <div className="tags">{members.filter(m => m.userId === p.id).map(m => (
                    <form key={m.siteId} action={removeAccess} className="tag">
                      {m.name}<input type="hidden" name="userId" value={p.id} /><input type="hidden" name="siteId" value={m.siteId} />
                      <button title={`Remove ${m.name}`} aria-label={`Remove access to ${m.name}`}><X size={11} weight="bold" /></button>
                    </form>
                  ))}</div>
                )}</td>
                <td>{p.id !== me.id && !admins.includes(p.email) && (
                  <form action={removeAccess}><input type="hidden" name="userId" value={p.id} /><button className="btn btn--ghost btn--sm">Remove</button></form>
                )}</td>
              </tr>
            ))}</tbody>
          </table>
          <Panel title="Invite someone"><InviteForm sites={sites.map(s => ({ id: s.id, name: s.name }))} /></Panel>
        </section>
      </main>
    </>
  );
}
