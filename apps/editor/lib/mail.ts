import 'server-only';

/** Sends the sign-in email through Resend. Without RESEND_API_KEY, off Vercel (local dev), prints the link instead. */
export async function sendSignInLink(to: string, link: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.VERCEL) throw new Error('RESEND_API_KEY is not set');
    console.log(`\n[convergence] sign-in link for ${to}:\n${link}\n`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.MAIL_FROM ?? 'convergence <convergence@draft42.in>',
      to,
      subject: 'Sign in to convergence',
      text: `Sign in to convergence:\n\n${link}\n\nThe link works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email.`,
      html: `<div style="font-family:Roboto,Arial,sans-serif;color:#0B1F3A;max-width:480px">
<p style="font-size:18px;font-weight:700;margin:0 0 16px">Sign in to convergence</p>
<p><a href="${link}" style="display:inline-block;background:#0B1F3A;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:500">Sign in</a></p>
<p style="color:#5A6678;font-size:13px">The link works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email.</p></div>`,
    }),
  });
  if (!res.ok) throw new Error(`Resend: ${res.status} ${await res.text()}`);
}
