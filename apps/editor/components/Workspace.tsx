'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { File, SquaresFour, Stack, Database } from '@phosphor-icons/react';
import type { SiteContent } from '@/lib/github';
import Fields, { type JsonSchema } from './Fields';
import Preview from './Preview';

type Props = {
  site: { name: string; siteUrl: string; repo: string };
  content: SiteContent;
  showRepo: boolean;
};

type Selection = { kind: 'block'; page: string; block: string } | { kind: 'global'; name: string };

/**
 * The editor's main screen: the site's pages and blocks on the left, the
 * selected block's content in the middle, and the block's live preview on the
 * right. The middle column is where the chat goes in the next step.
 */
export default function Workspace({ site, content, showRepo }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const { manifest, pages, globals } = content;

  const sel = resolveSelection(params, content);
  const select = useCallback((s: Selection) => {
    const q = s.kind === 'block' ? `?page=${s.page}&block=${s.block}` : `?global=${s.name}`;
    router.replace(q, { scroll: false });
  }, [router]);

  const page = sel?.kind === 'block' ? pages.find(p => p.slug === sel.page)?.page : undefined;
  const block = sel?.kind === 'block' ? page?.blocks.find(b => b.id === sel.block) : undefined;
  const blockDef = block ? manifest.blocks[block.type] : undefined;
  const globalDef = sel?.kind === 'global' ? manifest.globals[sel.name] : undefined;

  return (
    <div className="ws">
      <nav className="ws-nav" aria-label="Site content">
        <h3>Pages</h3>
        {pages.length === 0 && <p className="muted" style={{ padding: '0 10px' }}>No pages yet.</p>}
        {pages.map(({ slug, page: p }) => (
          <div className="nav-page" key={slug}>
            <button className="nav-item" onClick={() => p.blocks[0] && select({ kind: 'block', page: slug, block: p.blocks[0].id })}>
              <File size={16} /><span className="nav-page-title">{p.title}</span><span className="mono">/{slug}</span>
            </button>
            <ul className="nav-blocks">
              {p.blocks.map(b => {
                const current = sel?.kind === 'block' && sel.page === slug && sel.block === b.id;
                return (
                  <li key={b.id}>
                    <button className="nav-item" aria-current={current} onClick={() => select({ kind: 'block', page: slug, block: b.id })}>
                      <SquaresFour size={14} />
                      <span>{blockTitle(b, manifest.blocks[b.type]?.label)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {Object.keys(manifest.globals).length > 0 && <h3>Site-wide</h3>}
        {Object.entries(manifest.globals).map(([name, g]) => (
          <button key={name} className="nav-item" aria-current={sel?.kind === 'global' && sel.name === name} onClick={() => select({ kind: 'global', name })}>
            <Database size={16} /><span>{g.label}</span>
          </button>
        ))}
      </nav>

      <section className="ws-panel" aria-label="Content">
        {block && blockDef && page ? (
          <>
            <div className="panel-head">
              <div className="eyebrow"><Stack size={14} /> {page.title} <span className="mono">#{block.id}</span> <span className="badge" style={{ marginLeft: 'auto' }}>View only</span></div>
              <h2>{blockDef.label}</h2>
              {blockDef.description && <p>{blockDef.description}</p>}
            </div>
            <div className="panel-body">
              <Fields schema={blockDef.props as JsonSchema} value={block.props} siteUrl={site.siteUrl} />
            </div>
          </>
        ) : globalDef && sel?.kind === 'global' ? (
          <>
            <div className="panel-head">
              <div className="eyebrow"><Database size={14} /> Site-wide content <span className="badge" style={{ marginLeft: 'auto' }}>View only</span></div>
              <h2>{globalDef.label}</h2>
              {globalDef.description && <p>{globalDef.description}</p>}
            </div>
            <div className="panel-body">
              <Fields schema={globalDef.schema as JsonSchema} value={globals[sel.name]} siteUrl={site.siteUrl} />
            </div>
          </>
        ) : (
          <div className="panel-body"><p className="muted" style={{ marginTop: 24 }}>Pick a block on the left.</p></div>
        )}
      </section>

      <section className="ws-preview" aria-label="Preview">
        {block && sel?.kind === 'block' ? (
          <Preview siteUrl={site.siteUrl} page={sel.page} block={block.id} />
        ) : sel?.kind === 'global' ? (
          <div className="pv-global">
            <p>Site-wide content appears in several places. Pick a block that shows it to preview it:</p>
            <ul>
              {usedBy(sel.name, content).map(u => (
                <li key={`${u.page}/${u.block}`}>
                  <button className="icon-link" onClick={() => select({ kind: 'block', page: u.page, block: u.block })}>{u.pageTitle} → {u.label}</button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
      {showRepo && <span hidden data-repo={site.repo} data-sha={content.sha} />}
    </div>
  );
}

function resolveSelection(params: URLSearchParams, { pages, manifest }: SiteContent): Selection | null {
  const g = params.get('global');
  if (g && manifest.globals[g]) return { kind: 'global', name: g };
  const p = pages.find(x => x.slug === params.get('page'));
  const b = p?.page.blocks.find(x => x.id === params.get('block'));
  if (p && b) return { kind: 'block', page: p.slug, block: b.id };
  const first = pages.find(x => x.page.blocks.length);
  return first ? { kind: 'block', page: first.slug, block: first.page.blocks[0].id } : null;
}

/** A block's name in the navigator: its heading if it has one, else its type's label. */
function blockTitle(b: { id: string; props: Record<string, unknown> }, typeLabel?: string) {
  const h = b.props.heading ?? b.props.eyebrow;
  return typeof h === 'string' && h ? h : typeLabel ?? b.id;
}

function usedBy(global: string, { pages, manifest }: SiteContent) {
  return pages.flatMap(({ slug, page }) => page.blocks
    .filter(b => manifest.blocks[b.type]?.uses.includes(global))
    .map(b => ({ page: slug, pageTitle: page.title, block: b.id, label: blockTitle(b, manifest.blocks[b.type]?.label) })));
}
