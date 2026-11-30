'use client';

import { useActionState, useState } from 'react';
import { CheckCircle, WarningCircle } from '@phosphor-icons/react';
import { invitePerson, saveSite, type FormState } from './actions';

function Result({ state }: { state: FormState }) {
  if (state.ok) return <div className="notice" role="status"><CheckCircle size={16} weight="bold" /><div>{state.ok}</div></div>;
  if (state.error) return <div className="notice notice--error" role="alert"><WarningCircle size={16} weight="bold" /><div>{state.error}</div></div>;
  return null;
}

export function SiteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSite, {});
  return (
    <form action={action} className="admin-form">
      <div className="field"><label htmlFor="s-name">Name</label><input id="s-name" name="name" className="input" placeholder="PESU TRIDENT 2027" required /></div>
      <div className="field"><label htmlFor="s-slug">Short id</label><input id="s-slug" name="slug" className="input mono" placeholder="pesu-trident" required pattern="[a-z0-9]+(-[a-z0-9]+)*" /></div>
      <div className="field"><label htmlFor="s-repo">GitHub repo</label><input id="s-repo" name="repo" className="input mono" placeholder="draftfortytwo/pesu-trident" required /></div>
      <div className="field"><label htmlFor="s-branch">Branch</label><input id="s-branch" name="branch" className="input mono" placeholder="main" /></div>
      <div className="field field--wide"><label htmlFor="s-url">Live site address</label><input id="s-url" name="siteUrl" className="input" placeholder="https://pesu-trident.vercel.app" required /></div>
      <div className="field--wide"><Result state={state} /></div>
      <div className="field--wide"><button className="btn btn--solid" disabled={pending}>{pending ? 'Checking the repo…' : 'Save site'}</button></div>
    </form>
  );
}

export function InviteForm({ sites }: { sites: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(invitePerson, {});
  return (
    <form action={action} className="admin-form">
      <div className="field"><label htmlFor="p-email">Email</label><input id="p-email" name="email" type="email" className="input" required /></div>
      <div className="field"><label htmlFor="p-name">Name</label><input id="p-name" name="name" className="input" /></div>
      <div className="field field--wide">
        <label>Role</label>
        <div className="radios">
          <label><input type="radio" name="role" value="client" defaultChecked /> Client: edits the sites below</label>
          <label><input type="radio" name="role" value="staff" /> draft42 staff: every site, plus this page</label>
        </div>
      </div>
      <div className="field field--wide">
        <label>Sites</label>
        <div className="radios">
          {sites.length ? sites.map(s => <label key={s.id}><input type="checkbox" name="sites" value={s.id} /> {s.name}</label>) : <span className="muted">Add a site first.</span>}
        </div>
      </div>
      <div className="field--wide"><Result state={state} /></div>
      <div className="field--wide"><button className="btn btn--solid" disabled={pending}>{pending ? 'Saving…' : 'Invite'}</button></div>
    </form>
  );
}

/** A collapsible panel that stays as the person left it when the page refreshes after a save. */
export function Panel({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details className="admin-add" open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}
