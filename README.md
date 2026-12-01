# Loop

draft42's chat-based content editor for client websites. (The repo, the site kit and its settings keep the working name *convergence*.) Client teams fix typos, swap images, add and remove cards, update dates and build new pages from the site's own blocks by chatting. They never touch code or design.

| | |
|---|---|
| `packages/kit` | **convergence-kit**: the contract every Loop site follows (content as JSON, a Zod schema, a block library and a preview route). See its [README](packages/kit/README.md). |
| `apps/editor` | **The editor**: invite-only sign-in; chat with Claude to change content, a live draft preview with old → new changes, publish straight to `main`, and history with one-click undo. See its [README](apps/editor/README.md) to run or deploy it. |

## Using the kit in a site

```
npm i github:draftfortytwo/convergence#kit zod@4
```

The `kit` branch holds the built package and is updated by CI on every push to `main` that changes `packages/kit`. Each version is also tagged, so a site can pin one: `github:draftfortytwo/convergence#kit-v0.1.0`.

First site: [PESU TRIDENT 2027](https://github.com/draftfortytwo/pesu-trident).

## Working on the kit

```
npm install
npm run build -w packages/kit
npm test -w packages/kit
```

Bump `packages/kit/package.json`'s version for a release that sites should be able to pin.
