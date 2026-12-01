'use server';

import { redirect } from 'next/navigation';
import { createLoginToken, signInWithPassword } from '@/lib/auth';
import { sendSignInLink } from '@/lib/mail';

export type LoginState = { status: 'idle' | 'sent' | 'error'; email?: string; message?: string };

/** Emails a sign-in link if the address is invited. Says the same thing either way. */
export async function requestLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 'error', email, message: 'Enter a valid email address.' };
  try {
    const result = await createLoginToken(email);
    if (result) {
      const base = (process.env.APP_URL ?? 'http://localhost:4100').replace(/\/$/, '');
      await sendSignInLink(result.user.email, `${base}/auth/verify?token=${encodeURIComponent(result.token)}`);
    }
  } catch (e) {
    console.error('[convergence] sign-in link failed', e);
    return { status: 'error', email, message: 'We couldn’t send the email just now. Try again in a minute.' };
  }
  return { status: 'sent', email };
}

/** Email and password sign-in (CONVERGENCE_LOGINS). */
export async function passwordSignIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!email || !password) return { status: 'error', email, message: 'Enter your email and password.' };
  const result = await signInWithPassword(email, password);
  if (result === 'ok') redirect('/sites');
  return {
    status: 'error', email,
    message: result === 'locked' ? 'Too many attempts. Try again in 15 minutes.' : 'That email and password don’t match.',
  };
}
