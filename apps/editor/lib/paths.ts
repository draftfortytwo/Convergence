/** A page's address on the live site: the site's home page is "/", every other page "/<slug>". */
export function pagePath(manifest: { homePage?: string }, slug: string): string {
  return manifest.homePage === slug ? '/' : `/${slug}`;
}
