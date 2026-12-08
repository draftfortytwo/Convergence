'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { File, SquaresFour, Stack, Database, ChatCircleText, ListBullets } from '@phosphor-icons/react';
import type { SiteManifest } from '@draft42/convergence-kit';
import type { DraftView } from '@/lib/view/state';
import type { TranscriptItem } from '@/lib/assistant/run';
import type { Change } from '@/lib/draft/diff';
import Fields, { type JsonSchema } from './Fields';
import Preview from './Preview';
import Chat from './Chat';
import Changes from './Changes';
import { pagePath } from '@/lib/paths';

type Props = {
  site: { slug: string; name: string; siteUrl: string };
  manifest: SiteManifest;
  /** Block ids per page as published, to tell draft-only blocks apart. */
  publishedBlocks: Record<string, string[]>;
  view: DraftView;
  transcript: TranscriptItem[];
  assistantReady: boolean;
};

type Selection = { kind: 'block'; page: string; block: string } | { kind: 'global'; name: string };

/**
 * The editor: pages and blocks on the left, the chat (or the selected
 * block's content) in the middle, and the block's preview on the right with
 * the draft's changes underneath.
 */
export default function Workspace({ site, manifest, publishedBlocks, view: initialView, transcript, assistantReady }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const [view, setView] = useState(initialView);
  const [tab, setTab] = useState<'chat' | 'content'>('chat');
  useEffect(() => { setView(initialView); }, [initialView]);

  const { globals, changes } = view;
  // the home page first, then the rest in their usual order
  const pages = [...view.pages].sort((x, y) => Number(y.slug === manifest.homePage) - Number(x.slug === manifest.homePage));
  const sel = resolveSelection(params, { ...view, pages }, manifest);
  const select = useCallback((s: Selection) => {
    router.replace(s.kind === 'block' ? `?page=${s.page}&block=${s.block}` : `?global=${s.name}`, { scroll: false });
  }, [router]);

  const focus = (f: Change['target']) => {
    if (!f) return;
    if ('global' in f) {
      const u = usedBy(f.global, view, manifest)[0];
      select(u ? { kind: 'block', page: u.page, block: u.block } : { kind: 'global', name: f.global });
    } else select({ kind: 'block', ...f });
  };

  const page = sel?.kind === 'block' ? pages.find(p => p.slug === sel.page) : undefined;
  const block = sel?.kind === 'block' ? page?.page.blocks.find(b => b.id === sel.block) : undefined;
  const blockDef = block ? manifest.blocks[block.type] : undefined;
  const globalDef = sel?.kind === 'global' ? manifest.globals[sel.name] : undefined;
  const blockGlobals = block ? Object.fromEntries((blockDef?.uses ?? []).map(n => [n, globals[n]])) : {};
  const selPage = sel?.kind === 'block' ? sel.page : '';
  const drafted = !!block && changes.some(c => c.target && (('block' in c.target && c.target.page === selPage && c.target.block === block.id) || ('global' in c.target && blockDef?.uses.includes(c.target.global))));

  return (
    <div className="ws">
      <nav className="ws-nav" aria-label="Site content">
        <h3>Pages</h3>
        {pages.map(({ slug, page: p, status }) => (
          <div className="nav-page" key={slug}>
            <button className="nav-item" onClick={() => p.blocks[0] && select({ kind: 'block', page: slug, block: p.blocks[0].id })}>
              <File size={16} /><span className="nav-page-title">{p.title}</span>
              {status !== 'published' && <span className={`dot dot--${status}`} title={status === 'new' ? 'New page' : 'Has changes'} />}
              <span className="mono">{pagePath(manifest, slug)}</span>
            </button>
            <ul className="nav-blocks">
              {p.blocks.map(b => {
                const current = sel?.kind === 'block' && sel.page === slug && sel.block === b.id;
                const changed = changes.some(c => c.target && 'block' in c.target && c.target.page === slug && c.target.block === b.id);
                return (
                  <li key={b.id}>
                    <button className="nav-item" aria-current={current} onClick={() => select({ kind: 'block', page: slug, block: b.id })}>
                      <SquaresFour size={14} /><span>{blockTitle(b, manifest.blocks[b.type]?.label)}</span>
                      {changed && <span className="dot dot--changed" title="Has changes" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {Object.keys(manifest.globals).length > 0 && <h3>Site-wide</h3>}
        {Object.entries(manifest.globals).map(([name, g]) => (
          <button key={name} className="nav-item" aria-current={sel?.kind === 'global' && sel.name === name} onClick={() => { select({ kind: 'global', name }); setTab('content'); }}>
            <Database size={16} /><span>{g.label}</span>
            {changes.some(c => c.target && 'global' in c.target && c.target.global === name) && <span className="dot dot--changed" title="Has changes" />}
          </button>
        ))}
      </nav>

      <section className="ws-panel" aria-label="Assistant and content">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}><ChatCircleText size={16} /> Chat</button>
          <button role="tab" aria-selected={tab === 'content'} onClick={() => setTab('content')}><ListBullets size={16} /> Content</button>
        </div>
        <div hidden={tab !== 'chat'} className="tab-body tab-body--chat">
          <Chat site={site.slug} initial={transcript} ready={assistantReady} onDraft={(v, f) => { setView(v); focus(f); }} />
        </div>
        <div hidden={tab !== 'content'} className="tab-body">
          {block && blockDef && page ? (
            <>
              <div className="panel-head">
                <div className="eyebrow"><Stack size={14} /> {page.page.title} <span className="mono">#{block.id}</span></div>
                <h2>{blockDef.label}</h2>
                {blockDef.description && <p>{blockDef.description}</p>}
              </div>
              <div className="panel-body"><Fields schema={blockDef.props as JsonSchema} value={block.props} siteUrl={site.siteUrl} /></div>
            </>
          ) : globalDef && sel?.kind === 'global' ? (
            <>
              <div className="panel-head">
                <div className="eyebrow"><Database size={14} /> Site-wide content</div>
                <h2>{globalDef.label}</h2>
                {globalDef.description && <p>{globalDef.description}</p>}
              </div>
              <div className="panel-body"><Fields schema={globalDef.schema as JsonSchema} value={globals[sel.name]} siteUrl={site.siteUrl} /></div>
            </>
          ) : <div className="panel-body"><p className="muted">Pick a block on the left.</p></div>}
        </div>
      </section>

      <section className="ws-preview" aria-label="Preview">
        <div className="ws-preview-main">
          {block && sel?.kind === 'block' ? (
            <Preview
              siteUrl={site.siteUrl}
              page={sel.page}
              path={pagePath(manifest, sel.page)}
              block={block}
              globals={blockGlobals}
              published={(publishedBlocks[sel.page] ?? []).includes(block.id)}
              drafted={drafted}
            />
          ) : sel?.kind === 'global' ? (
            <div className="pv-global">
              <p>Site-wide content appears in several places. Pick a block that shows it to preview it:</p>
              <ul>
                {usedBy(sel.name, view, manifest).map(u => (
                  <li key={`${u.page}/${u.block}`}><button className="icon-link" onClick={() => select({ kind: 'block', page: u.page, block: u.block })}>{u.pageTitle} → {u.label}</button></li>
                ))}
              </ul>
            </div>
          ) : <div className="pv-global"><p>No pages yet. Ask the assistant to make one.</p></div>}
        </div>
        <Changes site={site.slug} changes={changes} onSelect={c => focus(c.target)} onDone={() => router.refresh()} />
      </section>
    </div>
  );
}

function resolveSelection(params: URLSearchParams, { pages }: DraftView, manifest: SiteManifest): Selection | null {
  const g = params.get('global');
  if (g && manifest.globals[g]) return { kind: 'global', name: g };
  const p = pages.find(x => x.slug === params.get('page'));
  const b = p?.page.blocks.find(x => x.id === params.get('block'));
  if (p && b) return { kind: 'block', page: p.slug, block: b.id };
  if (p?.page.blocks[0]) return { kind: 'block', page: p.slug, block: p.page.blocks[0].id };
  const first = pages.find(x => x.page.blocks.length);
  return first ? { kind: 'block', page: first.slug, block: first.page.blocks[0].id } : null;
}

function blockTitle(b: { id: string; props: Record<string, unknown> }, typeLabel?: string) {
  const h = b.props?.heading ?? b.props?.eyebrow;
  return typeof h === 'string' && h ? h : typeLabel ?? b.id;
}

function usedBy(global: string, { pages }: DraftView, manifest: SiteManifest) {
  return pages.flatMap(({ slug, page }) => page.blocks
    .filter(b => manifest.blocks[b.type]?.uses.includes(global))
    .map(b => ({ page: slug, pageTitle: page.title, block: b.id, label: blockTitle(b, manifest.blocks[b.type]?.label) })));
}
