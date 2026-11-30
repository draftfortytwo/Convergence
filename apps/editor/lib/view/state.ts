import type { Draft } from '../draft/draft';
import type { Change } from '../draft/diff';

/** What the workspace shows: the content as it stands in the draft, and the pending changes. */
export type DraftView = {
  pages: { slug: string; status: 'published' | 'changed' | 'new'; page: { title: string; description?: string; blocks: { id: string; type: string; props: Record<string, unknown> }[] } }[];
  globals: Record<string, unknown>;
  changes: Change[];
};

export const viewOf = (draft: Draft): DraftView => ({ pages: draft.pages(), globals: draft.globals(), changes: draft.changes() });
