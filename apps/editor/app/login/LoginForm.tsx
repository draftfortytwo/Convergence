'use client';

import { useActionState } from 'react';
import { EnvelopeSimple, WarningCircle } from '@phosphor-icons/react';
import { requestLink, type LoginState } from './actions';

export default function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestLink, { status: 'idle' });

  if (state.status === 'sent') {
    return (
      <div className="notice" role="status">
        <EnvelopeSimple size={18} weight="bold" />
        <div>If <strong>{state.email}</strong> has access, a sign-in link is on its way. It works once and expires in 15 minutes.</div>
      </div>
    );
  }

  return (
    <form action={action}>
      <div className="field">
        <label htmlFor="email">Work email</label>
        <input id="email" name="email" type="email" className="input" autoComplete="email" required autoFocus defaultValue={state.email} placeholder="you@organisation.com" />
      </div>
      {state.status === 'error' && (
        <div className="notice notice--error" role="alert" style={{ marginBottom: 16 }}>
          <WarningCircle size={18} weight="bold" /><div>{state.message}</div>
        </div>
      )}
      <button className="btn btn--solid" disabled={pending}>{pending ? 'Sending…' : 'Email me a sign-in link'}</button>
    </form>
  );
}
