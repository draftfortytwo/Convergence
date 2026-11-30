import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { siteFor } from '@/lib/sites';
import { readSite, SiteReadError } from '@/lib/github';
import { loadDraft } from '@/lib/publish';
import { viewOf } from '@/lib/view/state';
import TopBar from '@/components/TopBar';
import Workspace from '@/components/Workspace';

type Params = { site: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  return { title: (await params).site };
}

export default async function SitePage({ params }: { params: Promise<Params> }) {
  const user = await requireUser();
  const site = await siteFor(user, (await params).site);
  if (!site) notFound(); // also for sites this person can't open, so their existence isn't revealed

  let content;
  try {
    content = await readSite(site);
  } catch (e) {
    if (!(e instanceof SiteReadError)) throw e;
    return (
      <>
        <TopBar user={user} site={site} />
        <div className="error-page"><h1>We couldn’t load {site.name}</h1><p className="muted">{e.message}</p></div>
      </>
    );
  }

  const { draft, chat } = await loadDraft(site, user, content);
  return (
    <>
      <TopBar user={user} site={site} />
      <Workspace
        site={{ slug: site.slug, name: site.name, siteUrl: site.siteUrl }}
        manifest={content.manifest}
        publishedBlocks={Object.fromEntries(content.pages.map(p => [p.slug, p.page.blocks.map(b => b.id)]))}
        view={viewOf(draft)}
        transcript={chat.transcript}
        assistantReady={!!process.env.ANTHROPIC_API_KEY}
      />
    </>
  );
}
