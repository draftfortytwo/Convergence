'use client';

import { useActionState, useState } from 'react';
import { EnvelopeSimple, WarningCircle } from '@phosphor-icons/react';
import { passwordSignIn, requestLink, type LoginState } from './actions';

export default function LoginForm({ password, email }: { password: boolean; email: boolean }) {
  const [mode, setMode] = useState<'password' | 'link'>(password ? 'password' : 'link');
  return mode === 'password'
    ? <PasswordForm onLink={email ? () => setMode('link') : undefined} />
    : <LinkForm onPassword={password ? () => setMode('password') : undefined} />;
}

function PasswordForm({ onLink }: { onLink?: () => void }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(passwordSignIn, { status: 'idle' });
  return (
    <form action={action}>
      <div className="field">
        <label htmlFor="email">Work email</label>
        <input id="email" name="email" type="email" className="input" autoComplete="username" required autoFocus defaultValue={state.email} />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
      </div>
      {state.status === 'error' && (
        <div className="notice notice--error" role="alert" style={{ marginBottom: 16 }}>
          <WarningCircle size={18} weight="bold" /><div>{state.message}</div>
        </div>
      )}
      <button className="btn btn--solid" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
      {onLink && <button type="button" className="link-btn" onClick={onLink}>Email me a sign-in link instead</button>}
    </form>
  );
}

function LinkForm({ onPassword }: { onPassword?: () => void }) {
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
      {onPassword && <button type="button" className="link-btn" onClick={onPassword}>Sign in with a password instead</button>}
    </form>
  );
}
