/**
 * postMessage protocol between the editor (parent window) and a site's
 * preview route (iframe). Every message carries `source: 'convergence'` and
 * the protocol version `v`.
 *
 * editor → preview
 *   draft   Replace the block's props (and optionally the globals it uses) with a draft.
 *           On /preview/_new/<type> nothing renders until the first draft.
 *   reset   Go back to the committed content.
 *
 * preview → editor
 *   ready     The preview has loaded and is listening. Sent once on load.
 *   rendered  A draft passed validation and is on screen.
 *   invalid   A draft failed the schema; `issues` lists what's wrong. The last good render stays.
 *   error     The block's component threw while rendering the draft.
 *   height    The strip's rendered height in px, so the editor can size the iframe.
 */

export const PROTOCOL_VERSION = 1;

/** The preview route's page segment for blocks that exist only in a draft: /preview/_new/<type>. */
export const NEW_PAGE = '_new';

type Base = { source: 'convergence'; v: number };

export type EditorMessage = Base & (
  | { type: 'draft'; props: unknown; globals?: Record<string, unknown> }
  | { type: 'reset' }
);

export type PreviewMessage = Base & (
  | { type: 'ready'; page: string; block: string; blockType: string }
  | { type: 'rendered' }
  | { type: 'invalid'; issues: string[] }
  | { type: 'error'; message: string }
  | { type: 'height'; height: number }
);

/**
 * True if `origin` is allowed by `allowed`. Entries are exact origins
 * ("https://convergence.vercel.app") or a single leading wildcard label
 * ("https://*.convergence.vercel.app", for the editor's own preview deploys).
 */
export function matchOrigin(origin: string, allowed: readonly string[]): boolean {
  return allowed.some(a => {
    if (a === origin) return true;
    const m = /^(https?:\/\/)\*\.(.+)$/.exec(a);
    if (!m) return false;
    const [, scheme, rest] = m;
    if (!origin.startsWith(scheme)) return false;
    const host = origin.slice(scheme.length);
    return host.endsWith('.' + rest) && /^[a-z0-9-]+$/i.test(host.slice(0, -rest.length - 1));
  });
}

/** Parses the CONVERGENCE_EDITOR_ORIGINS env value (comma-separated). */
export function parseOrigins(value: string | undefined): string[] {
  return (value ?? '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
}
