'use server';

import { redirect } from 'next/navigation';
import { redeemLoginToken } from '@/lib/auth';

export async function signIn(form: FormData) {
  const ok = await redeemLoginToken(String(form.get('token') ?? ''));
  redirect(ok ? '/sites' : '/auth/verify?expired=1');
}
