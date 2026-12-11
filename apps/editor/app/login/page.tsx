import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser, emailSignInEnabled, passwordSignInEnabled } from '@/lib/auth';
import Mark from '@/components/Mark';
import LoginForm from './LoginForm';
import ValleyBackdrop from '@/components/ValleyBackdrop';

export const metadata: Metadata = { title: 'Sign in' };

export const dynamic = 'force-dynamic';

export default async function Login() {
  if (await currentUser()) redirect('/sites');
  return (
    <main className="auth">
      <ValleyBackdrop />
      <div className="auth-card">
        <Mark dark large />
        <h1>Sign in</h1>
        <p>Edit your website by chatting. Access is by invitation from draft42.</p>
        <LoginForm password={passwordSignInEnabled()} email={emailSignInEnabled()} />
      </div>
    </main>
  );
}
