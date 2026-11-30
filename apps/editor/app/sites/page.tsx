import type { Metadata } from 'next';
import Link from 'next/link';
import { GithubLogo, Globe } from '@phosphor-icons/react/dist/ssr';
import { requireUser } from '@/lib/auth';
import { sitesFor } from '@/lib/sites';
import TopBar from '@/components/TopBar';

export const metadata: Metadata = { title: 'Your sites' };

export default async function Sites() {
  const user = await requireUser();
  const sites = await sitesFor(user);
  return (
    <>
      <TopBar user={user} />
      <main className="sites">
        <h1>Your sites</h1>
        <p>Pick a website to work on.</p>
        {sites.length ? (
          <div className="site-grid">
            {sites.map(s => (
              <Link key={s.id} href={`/sites/${s.slug}`} className="site-card">
                <h2>{s.name}</h2>
                <div className="meta">
                  <span><Globe size={14} /> {new URL(s.siteUrl).host}</span>
                  {user.role === 'staff' && <span className="mono"><GithubLogo size={14} /> {s.repoOwner}/{s.repoName}</span>}
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty">You don’t have access to any sites yet. Ask your draft42 contact to add you.</div>
        )}
      </main>
    </>
  );
}
