import type { Metadata } from 'next';
import Link from 'next/link';
import Mark from '@/components/Mark';
import { signIn } from './actions';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * The link from the email lands here and the person presses a button to sign
 * in. Signing in on a plain GET would let email security scanners, which open
 * links to check them, use up the one-time link first.
 */
export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string; expired?: string }> }) {
  const { token, expired } = await searchParams;
  return (
    <main className="auth">
      <div className="auth-card">
        <Mark dark />
        {token && !expired ? (
          <>
            <h1>Continue to convergence</h1>
            <p>You’re signing in on this device.</p>
            <form action={signIn}>
              <input type="hidden" name="token" value={token} />
              <button className="btn btn--solid">Sign in</button>
            </form>
          </>
        ) : (
          <>
            <h1>That link has expired</h1>
            <p>Sign-in links work once and last 15 minutes. Ask for a new one.</p>
            <Link className="btn btn--solid" href="/login">Get a new link</Link>
          </>
        )}
      </div>
    </main>
  );
}
