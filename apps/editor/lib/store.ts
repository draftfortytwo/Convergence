import 'server-only';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { SiteRow } from './db/schema';

/**
 * Where a site's content lives and how changes are committed: its GitHub
 * repo, or (dev only, LOCAL_REPOS_DIR) a local checkout committed with git.
 * Content files are always JSON, written with 2-space indents and a final
 * newline, matching how the kit and sites write them.
 */
export interface SiteStore {
  /** The latest commit on the site's branch. */
  head(): Promise<string>;
  /** A JSON file at a commit, or null if it doesn't exist there. */
  read(path: string, ref: string): Promise<unknown | null>;
  /** One commit on top of `parent` writing these files (null deletes). Fails with ConflictError if the branch moved. */
  commit(input: { parent: string; files: Record<string, unknown | null>; message: string; author: { name: string; email: string } }): Promise<string>;
}

export class ConflictError extends Error {}
export class StoreError extends Error {}

export const serialise = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

export function storeFor(site: SiteRow): SiteStore {
  if (process.env.LOCAL_REPOS_DIR && !process.env.VERCEL) return new LocalStore(path.join(process.env.LOCAL_REPOS_DIR, site.repoName), site.branch);
  return new GitHubStore(site.repoOwner, site.repoName, site.branch);
}

class GitHubStore implements SiteStore {
  constructor(private owner: string, private repo: string, private branch: string) {}

  private async api<T>(url: string, init: RequestInit & { accept?: string } = {}): Promise<{ status: number; body: T | null }> {
    const token = process.env.GITHUB_TOKEN;
    if (!token && init.method && init.method !== 'GET') throw new StoreError('GITHUB_TOKEN is needed to publish.');
    const res = await fetch(`https://api.github.com/repos/${this.owner}/${this.repo}${url}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: init.accept ?? 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(init.body && { 'Content-Type': 'application/json' }),
      },
    });
    if (res.status === 404) return { status: 404, body: null };
    if (res.status === 409 || res.status === 422) return { status: res.status, body: null };
    if (!res.ok) throw new StoreError(`GitHub ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const text = await res.text();
    return { status: res.status, body: (text ? (init.accept?.includes('raw') ? text : JSON.parse(text)) : null) as T };
  }

  async head() {
    const r = await this.api<{ object: { sha: string } }>(`/git/ref/heads/${encodeURIComponent(this.branch)}`);
    if (!r.body) throw new StoreError(`Branch ${this.branch} not found in ${this.owner}/${this.repo}`);
    return r.body.object.sha;
  }

  async read(p: string, ref: string) {
    const r = await this.api<string>(`/contents/${p.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`, { accept: 'application/vnd.github.raw+json' });
    return r.body === null ? null : JSON.parse(r.body);
  }

  async commit({ parent, files, message, author }: Parameters<SiteStore['commit']>[0]) {
    const base = await this.api<{ tree: { sha: string } }>(`/git/commits/${parent}`);
    if (!base.body) throw new StoreError(`Commit ${parent} not found`);
    const tree = await this.api<{ sha: string }>('/git/trees', {
      method: 'POST',
      body: JSON.stringify({
        base_tree: base.body.tree.sha,
        tree: Object.entries(files).map(([p, v]) => (v === null
          ? { path: p, mode: '100644', type: 'blob', sha: null }
          : { path: p, mode: '100644', type: 'blob', content: serialise(v) })),
      }),
    });
    if (!tree.body) throw new StoreError('GitHub refused the file changes');
    const commit = await this.api<{ sha: string }>('/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message, tree: tree.body.sha, parents: [parent], author: { ...author, date: new Date().toISOString() } }),
    });
    if (!commit.body) throw new StoreError('GitHub refused the commit');
    // force:false makes this a fast-forward only: if someone else committed meanwhile, it fails instead of overwriting
    const ref = await this.api(`/git/refs/heads/${encodeURIComponent(this.branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.body.sha, force: false }) });
    if (ref.status === 422 || ref.status === 409) throw new ConflictError('The site changed while publishing. Try again.');
    return commit.body.sha;
  }
}

/** Dev only: a local checkout, committed with the git CLI. */
class LocalStore implements SiteStore {
  constructor(private dir: string, private branch: string) {
    if (!fs.existsSync(path.join(dir, '.git'))) throw new StoreError(`${dir} isn't a git checkout`);
  }
  private git(...args: string[]) { return execFileSync('git', ['-C', this.dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }

  async head() { return this.git('rev-parse', `refs/heads/${this.branch}`); }

  async read(p: string, ref: string) {
    try { return JSON.parse(this.git('show', `${ref}:${p}`)); } catch { return null; }
  }

  async commit({ parent, files, message, author }: Parameters<SiteStore['commit']>[0]) {
    if (this.git('rev-parse', 'HEAD') !== parent || this.git('rev-parse', '--abbrev-ref', 'HEAD') !== this.branch) {
      throw new ConflictError('The site changed while publishing. Try again.');
    }
    for (const [p, v] of Object.entries(files)) {
      const abs = path.join(this.dir, p);
      if (!abs.startsWith(this.dir + path.sep)) throw new StoreError(`Bad path ${p}`);
      if (v === null) { if (fs.existsSync(abs)) this.git('rm', '-q', p); continue; }
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, serialise(v));
      this.git('add', p);
    }
    this.git('-c', `user.name=${author.name}`, '-c', `user.email=${author.email}`, 'commit', '-q', '-m', message);
    return this.git('rev-parse', 'HEAD');
  }
}
