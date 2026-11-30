import 'server-only';
import type { SiteManifest } from '@draft42/convergence-kit';
import type { SiteRow } from './db/schema';

export type PageBlock = { id: string; type: string; props: Record<string, unknown> };
export type PageFile = { title: string; description?: string; blocks: PageBlock[] };

export type SiteContent = {
  manifest: SiteManifest;
  /** The commit the content was read at. */
  sha: string;
  pages: { slug: string; page: PageFile }[];
  globals: Record<string, unknown>;
};

export class SiteReadError extends Error {}

const API = 'https://api.github.com';

async function gh(url: string, accept = 'application/vnd.github+json') {
  const headers: Record<string, string> = { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`${API}${url}`, { headers, cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) {
    const limited = res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0';
    throw new SiteReadError(limited ? 'GitHub rate limit reached. Set GITHUB_TOKEN.' : `GitHub ${res.status} for ${url}`);
  }
  return res;
}

/**
 * Reads everything the editor needs about a site from its repo, at one
 * commit: the manifest (convergence.schema.json), every page and every global.
 */
export async function readSite(site: SiteRow): Promise<SiteContent> {
  if (process.env.LOCAL_REPOS_DIR && !process.env.VERCEL) return readLocal(site, process.env.LOCAL_REPOS_DIR);
  const repo = `/repos/${site.repoOwner}/${site.repoName}`;
  const commit = await gh(`${repo}/commits/${encodeURIComponent(site.branch)}`);
  if (!commit) throw new SiteReadError(`Can't find ${site.repoOwner}/${site.repoName} (branch ${site.branch}). Check the repo name and that GITHUB_TOKEN can read it.`);
  const sha = ((await commit.json()) as { sha: string }).sha;

  const file = async (path: string) => {
    const res = await gh(`${repo}/contents/${path}?ref=${sha}`, 'application/vnd.github.raw+json');
    if (!res) return null;
    const text = await res.text();
    try { return JSON.parse(text); } catch { throw new SiteReadError(`${path} isn't valid JSON`); }
  };

  const listJson = async (path: string) => {
    const dir = await gh(`${repo}/contents/${path}?ref=${sha}`);
    const entries = dir ? ((await dir.json()) as { name: string; type: string }[]) : [];
    return entries.filter(e => e.type === 'file' && e.name.endsWith('.json')).map(e => e.name);
  };
  return assemble(sha, file, listJson);
}

/** Dev only: reads <LOCAL_REPOS_DIR>/<repo name> from disk, for working on a site and the editor together. */
async function readLocal(site: SiteRow, dir: string): Promise<SiteContent> {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const root = path.join(dir, site.repoName);
  const file = async (p: string) => {
    try { return JSON.parse(await fs.readFile(path.join(root, p), 'utf8')); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw new SiteReadError(`${p}: ${(e as Error).message}`); }
  };
  const listJson = async (p: string) => (await fs.readdir(path.join(root, p)).catch(() => [] as string[])).filter(n => n.endsWith('.json'));
  return assemble('local', file, listJson);
}

async function assemble(
  sha: string,
  file: (path: string) => Promise<unknown>,
  listJson: (dir: string) => Promise<string[]>,
): Promise<SiteContent> {
  const manifest = (await file('convergence.schema.json')) as SiteManifest | null;
  if (!manifest) throw new SiteReadError('This repo has no convergence.schema.json yet, so it isn’t set up for convergence.');
  if (manifest.convergence !== 1) throw new SiteReadError(`This site uses contract version ${manifest.convergence}; this editor understands version 1.`);

  const slugs = (await listJson(manifest.pagesDir)).map(n => n.slice(0, -5)).sort();

  const [pages, globals] = await Promise.all([
    Promise.all(slugs.map(async slug => ({ slug, page: (await file(`${manifest.pagesDir}/${slug}.json`)) as PageFile }))),
    Promise.all(Object.entries(manifest.globals).map(async ([name, g]) => [name, await file(g.file)] as const)),
  ]);

  return { manifest, sha, pages, globals: Object.fromEntries(globals) };
}
