# convergence-kit

The site kit for **convergence**, draft42's chat-based content editor. A site that follows this kit can be edited by convergence without the editor knowing anything about the site's design: client teams fix text, swap images, add and remove cards, and build new pages from the site's own blocks. They can't touch code or design.

Supported sites: Next.js (App Router) on GitHub, deployed by Vercel from `main`.

```
npm i github:draftfortytwo/convergence#kit zod@4
```

## The contract

A convergence site exposes four things. The editor relies on nothing else.

| | Where | What it is |
|---|---|---|
| **Content** | `content/pages/<slug>.json`, `content/globals/<name>.json` | All editable content, as JSON |
| **Manifest** | `convergence.schema.json` (repo root) | The JSON Schema of every block, global and page, with editor hints. Generated from the site's Zod definitions |
| **Blocks** | `blocks/<type>/` | The site's section designs. A page is a list of blocks |
| **Preview** | `/preview/<page>/<block>` | One block on its own, re-rendered with drafts the editor sends |

The editor reads and writes the content files and reads the manifest, all through the GitHub API. A commit to `main` redeploys the site.

### Content files

**A page** is a title, an optional search description, and its blocks in order:

```json
{
  "title": "Committee",
  "description": "The patrons, advisors, organising committee and track chairs of PESU TRIDENT 2027.",
  "blocks": [
    { "id": "intro",   "type": "page-hero",   "props": { "eyebrow": "Committee", "statement": "The people behind **TRIDENT.**" } },
    { "id": "patrons", "type": "people-grid", "props": { "heading": "Patrons", "background": "white", "groups": [ … ] } }
  ]
}
```

- `id` is kebab-case, unique on the page, stable, and doubles as the section's `#anchor` and the preview URL.
- `type` must be a block the site declares. `props` must match that block's schema.
- Any file in `content/pages/` is a live page at `/<slug>`, so pages the editor creates need no code. Slugs listed in `fixedPages` can't be deleted or renamed, and no page can be created at a slug in `reservedSlugs` (addresses the site's own code uses).

**A global** is content used in several places (tracks, key dates, nav, contacts) and lives in one file. Blocks declare which globals they read (`uses`).

### Fields

Schemas are written with Zod 4 using the kit's field helpers, which tag each field with an `x-kind` the editor uses to pick its widget and describe changes:

| Helper | Value | Notes |
|---|---|---|
| `f.text()` / `f.longText()` | string | Trimmed, can't be blank. `max` optional |
| `f.richText()` | string | Inline only: `**bold**`, `*italic*`, `[text](/path)`. Render with `<Rich/>`; anything else shows as plain text |
| `f.date()` | `"2027-02-15"` | ISO date |
| `f.url({ allowEmpty })` | string | `https://`, `/`, `#`, `mailto:`, `tel:`. `allowEmpty` for links that aren't ready yet |
| `f.email()`, `f.number()`, `f.toggle()` | | |
| `f.select([...])` | one of the values | |
| `f.image({ aspect, maxWidth })` | `{ src, alt, width?, height? }` | `aspect` and `maxWidth` guide the editor's resize and crop |
| `f.list(item, { itemLabel, min, max })` | array | `itemLabel` names the field that identifies an item ("Dr. Sapna VM", not "item 5") |
| `f.group({...})` | object | |

Every helper takes `{ label, help }`. Both reach the editor's UI and Claude's instructions, so write `help` for a client: *"Square headshot. Without one, the card shows their initials."* Make a field optional with `.optional()`.

### Blocks

```ts
// blocks/people-grid/schema.ts: imports only the kit, so the CLI can load it
export default defineBlock({
  type: 'people-grid',
  label: 'People grid',
  description: 'A band of person cards… For committees, speakers, contacts.',  // tells Claude when to use it
  props: f.group({ heading: f.text().optional(), groups: f.list(…) }),
  uses: [],            // globals it reads
  reusable: true,      // false: can't be added to new pages
});
```

```tsx
// blocks/people-grid/PeopleGrid.tsx
export default function PeopleGrid({ id, props, globals }: BlockComponentProps<z.infer<typeof block.props>>) { … }
```

Block components must be **pure**: no data fetching, no `fs`, no async. They render on the server for the real page and in the browser for the preview. Use the `id` prop as the section's `id`.

### The site config

```ts
// convergence.config.ts
export default defineSite({
  name: 'pesu-trident',              // repo name
  blocks: [pageHero, peopleGrid, trackChairs, cta],
  globals: { tracks: defineGlobal({ label: 'Tracks', schema: f.list(…) }) },
  uploadsDir: 'public/img/uploads',  // where the editor commits images
  fixedPages: ['committee'],
  reservedSlugs: ['schedule', 'submission'],  // routes the site's code owns: no editor pages there
  homePage: 'home',                           // content/pages/home.json is served at /
});
```

```ts
// blocks/renderers.ts: TypeScript fails if a block has no component or the props don't match
export default defineRenderers(site, { 'page-hero': PageHero, 'people-grid': PeopleGrid, … });
```

### Preview route

`/preview/<page>/<block>` renders that block alone, with no header or footer, using the committed content. `/preview/_new/<type>` renders nothing until the editor sends a draft, for blocks and pages that exist only in a draft. The editor frames it and sends drafts with `postMessage`. All messages carry `{ source: 'convergence', v: 1 }`.

| Direction | `type` | Payload |
|---|---|---|
| editor → preview | `draft` | `props`, optionally `globals` (only ones the block `uses`) |
| editor → preview | `reset` | Back to the committed content |
| preview → editor | `ready` | `page`, `block`, `blockType`. Sent once on load |
| preview → editor | `rendered` | The draft is valid and on screen |
| preview → editor | `invalid` | `issues: string[]`, e.g. `props.groups[0].people[1].name: Too small…`. The last good render stays |
| preview → editor | `error` | `message`: the component threw |
| preview → editor | `height` | px, for sizing the iframe |

Security:
- Allowed editor origins come from `CONVERGENCE_EDITOR_ORIGINS` (comma-separated; one leading wildcard label is allowed, e.g. `https://*.convergence.vercel.app`). Set it in the site's Vercel project.
- Messages from any other origin, or from anything but the parent window, are ignored. Every draft is schema-validated before rendering.
- `previewHeaders()` sets `frame-ancestors` to the same origins (other sites can't frame the preview), `X-Robots-Tag: noindex`, and `no-store`. The page also sets `robots: noindex`.

### Images

The editor resizes and compresses uploads (WebP, within the field's `maxWidth`), commits them to `uploadsDir`, and writes `{ src, alt, width, height }`. `src` is the public path, e.g. `/img/uploads/…`.

## CLI

```
convergence schema   # write convergence.schema.json from convergence.config.ts
convergence check    # validate all content, and that the manifest is current
```

Add `"prebuild": "convergence check"` so a bad edit fails the Vercel build and the live site stays as it was. The editor also validates before it commits, so this is the second line of defence.

## Adopting the kit in a site

1. `npm i github:draftfortytwo/convergence#kit zod@4`
2. Move the site chrome into a route group, e.g. `app/(site)/layout.tsx`, so the preview renders without it.
3. Write block schemas and components in `blocks/`, plus `convergence.config.ts` and `blocks/renderers.ts`.
4. Move content into `content/pages/*.json` and `content/globals/*.json`. Load it on the server with `createContent(site)` from `@draft42/convergence-kit/server`. Client components can import global JSON directly; `convergence check` validates it.
5. Add a `[slug]` route that renders content pages with `<RenderBlocks/>`, and the preview route (see `pesu-trident` for both).
6. Add `previewHeaders()` to `next.config`, the scripts above, and `[data-convergence-preview]{--header-h:0px}` (or equivalent) to the CSS.
7. Run `convergence schema` and commit `convergence.schema.json`.

## Package entry points

| Import | Use in |
|---|---|
| `@draft42/convergence-kit` | Anywhere: `f`, `defineBlock`, `defineGlobal`, `defineSite`, `buildManifest`, protocol types |
| `@draft42/convergence-kit/server` | Server only: `createContent`, `editorOrigins`, `previewHeaders` |
| `@draft42/convergence-kit/react` | `RenderBlocks`, `Rich`, `defineRenderers` |
| `@draft42/convergence-kit/react/client` | `PreviewFrame` (client component) |
