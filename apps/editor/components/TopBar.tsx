import Link from 'next/link';
import { SignOut } from '@phosphor-icons/react/dist/ssr';
import type { User } from '@/lib/db/schema';
import Mark from './Mark';

export default function TopBar({ user, site }: { user: User; site?: { name: string } }) {
  return (
    <header className="top">
      <Link href="/sites" style={{ textDecoration: 'none' }}><Mark /></Link>
      {site && (<><span className="top-sep">/</span><Link className="top-site" href="/sites">{site.name}</Link></>)}
      <div className="top-right">
        {user.role === 'staff' && <span className="role">draft42</span>}
        <span>{user.name ?? user.email}</span>
        <form action="/logout" method="post"><button><SignOut size={16} /> Sign out</button></form>
      </div>
    </header>
  );
}
