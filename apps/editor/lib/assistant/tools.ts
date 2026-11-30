import type Anthropic from '@anthropic-ai/sdk';
import { Draft, EditError, type PageFile } from '../draft/draft';
import type { Change } from '../draft/diff';
import type { PatchOp } from '../draft/patch';

/**
 * The only things Claude can do: read content, read schemas, and change
 * content files through the draft (which validates every edit). There is no
 * tool that touches code, design, publishing or anything outside the content.
 */

const ops = {
  type: 'array',
  description: 'JSON Patch operations (RFC 6902): add, remove, replace, move. Paths are JSON Pointers into the file. In pages, a block can be addressed by its id: /blocks/advisors/props/heading. Use "-" to append to a list: /blocks/advisors/props/groups/0/people/-. All operations in one call apply together or not at all.',
  items: {
    type: 'object',
    properties: {
      op: { type: 'string', enum: ['add', 'remove', 'replace', 'move'] },
      path: { type: 'string' },
      from: { type: 'string', description: 'For move: where the value comes from' },
      value: { description: 'For add and replace' },
    },
    required: ['op', 'path'],
  },
} as const;

export const TOOLS: Anthropic.Tool[] = [
  {
    name: 'read_page',
    description: 'Read a page as it stands in the current draft: its title, description and blocks (id, type, props). Read before editing so paths and values are right.',
    input_schema: { type: 'object', properties: { slug: { type: 'string', description: 'The page address without the slash, e.g. "committee"' } }, required: ['slug'] },
  },
  {
    name: 'read_site_wide',
    description: 'Read site-wide content (used on several pages, e.g. tracks) as it stands in the current draft.',
    input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
  },
  {
    name: 'block_schema',
    description: 'The rules for a block type’s content (JSON Schema with titles and help text): which fields exist, which are required, allowed values, lists. Check it before adding a block or adding fields.',
    input_schema: { type: 'object', properties: { type: { type: 'string' } }, required: ['type'] },
  },
  {
    name: 'edit_page',
    description: 'Change a page: its title, description, blocks (add, remove, reorder) or any block’s content. The result is validated; if anything is invalid nothing is applied and you get the problems back. Returns the page’s pending changes.',
    input_schema: { type: 'object', properties: { slug: { type: 'string' }, operations: ops }, required: ['slug', 'operations'] },
  },
  {
    name: 'edit_site_wide',
    description: 'Change site-wide content with JSON Patch operations (paths are into the content as read_site_wide returns it). Validated like edit_page.',
    input_schema: { type: 'object', properties: { name: { type: 'string' }, operations: ops }, required: ['name', 'operations'] },
  },
  {
    name: 'create_page',
    description: 'Create a new page from the site’s blocks. Usually start with a page-hero style block. Pages are reachable at /<slug>; adding them to the site’s menu is done by draft42.',
    input_schema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Lowercase words joined by hyphens, e.g. "key-speakers"' },
        title: { type: 'string' },
        description: { type: 'string', description: 'One or two sentences for search results' },
        blocks: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, type: { type: 'string' }, props: { type: 'object' } }, required: ['id', 'type', 'props'] } },
      },
      required: ['slug', 'title', 'blocks'],
    },
  },
  {
    name: 'delete_page',
    description: 'Delete a page. Only when the person clearly asks for it.',
    input_schema: { type: 'object', properties: { slug: { type: 'string' } }, required: ['slug'] },
  },
];

export type ToolOutcome = {
  content: string;
  isError: boolean;
  /** Short description of what happened, for the chat's activity line. */
  activity: string;
  /** Set when the draft changed. */
  changed?: boolean;
  /** The block to show in the preview after this tool, if any. */
  focus?: { page: string; block: string } | { global: string };
};

const json = (v: unknown) => JSON.stringify(v, null, 1);

function changesText(changes: Change[]) {
  if (!changes.length) return 'No pending changes on this now (it matches the published version).';
  return 'Pending changes on this:\n' + changes.map(c => `- ${c.where.join(' › ')}: ${c.what}${c.before ? ` "${c.before}"` : ''}${c.after ? ` → "${c.after}"` : ''}`).join('\n');
}

/** Which block an edit touched, for the preview: the first block path in the operations. */
function focusFrom(draft: Draft, slug: string, operations: PatchOp[]): ToolOutcome['focus'] {
  const page = draft.page(slug);
  if (!page) return undefined;
  for (const op of operations ?? []) {
    const m = /^\/blocks\/([^/]+)/.exec(op?.path ?? '');
    if (!m) continue;
    const seg = m[1];
    const block = /^\d+$/.test(seg) ? page.blocks[Number(seg)] : page.blocks.find(b => b.id === seg);
    if (block) return { page: slug, block: block.id };
    if (seg === '-' && page.blocks.length) return { page: slug, block: page.blocks[page.blocks.length - 1].id };
  }
  return page.blocks[0] ? { page: slug, block: page.blocks[0].id } : undefined;
}

export function runTool(draft: Draft, name: string, input: Record<string, unknown>): ToolOutcome {
  const m = draft.manifest;
  try {
    switch (name) {
      case 'read_page': {
        const slug = String(input.slug);
        const page = draft.page(slug);
        if (!page) return { isError: true, content: `No page "${slug}". Pages: ${draft.pages().map(p => p.slug).join(', ')}`, activity: `Looked for /${slug}` };
        return { isError: false, content: json(page), activity: `Read ${page.title}` };
      }
      case 'read_site_wide': {
        const n = String(input.name);
        return { isError: false, content: json(draft.global(n)), activity: `Read ${m.globals[n]?.label ?? n}` };
      }
      case 'block_schema': {
        const t = String(input.type);
        const b = m.blocks[t];
        if (!b) return { isError: true, content: `No block type "${t}". Types: ${Object.keys(m.blocks).join(', ')}`, activity: 'Checked block types' };
        return { isError: false, content: json({ label: b.label, description: b.description, reusable: b.reusable, usesSiteWide: b.uses, props: b.props }), activity: `Checked the ${b.label} block` };
      }
      case 'edit_page': {
        const slug = String(input.slug);
        const operations = input.operations as PatchOp[];
        const changes = draft.editPage(slug, operations);
        return { isError: false, changed: true, content: `Applied.\n${changesText(changes)}`, activity: `Edited ${draft.page(slug)?.title ?? slug}`, focus: focusFrom(draft, slug, operations) };
      }
      case 'edit_site_wide': {
        const n = String(input.name);
        const changes = draft.editGlobal(n, input.operations as PatchOp[]);
        return { isError: false, changed: true, content: `Applied.\n${changesText(changes)}`, activity: `Edited ${m.globals[n]?.label ?? n}`, focus: { global: n } };
      }
      case 'create_page': {
        const slug = String(input.slug);
        const page: PageFile = { title: String(input.title ?? ''), blocks: (input.blocks as PageFile['blocks']) ?? [] };
        if (input.description) page.description = String(input.description);
        draft.createPage(slug, page);
        return { isError: false, changed: true, content: `Created /${slug} in the draft.`, activity: `Created ${page.title}`, focus: page.blocks[0] ? { page: slug, block: page.blocks[0].id } : undefined };
      }
      case 'delete_page': {
        const slug = String(input.slug);
        const title = draft.page(slug)?.title ?? slug;
        draft.deletePage(slug);
        return { isError: false, changed: true, content: `Deleted /${slug} in the draft.`, activity: `Deleted ${title}` };
      }
      default:
        return { isError: true, content: `Unknown tool ${name}`, activity: 'Tried an unknown action' };
    }
  } catch (e) {
    if (e instanceof EditError) return { isError: true, content: e.message, activity: 'An edit was refused' };
    throw e;
  }
}
