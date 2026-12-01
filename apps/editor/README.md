# convergence editor

The web app client teams use to edit their sites by chatting. Sign in, pick a site, ask for a change in your own words; Claude drafts it, the preview shows the draft, the changes list shows old → new, and Publish puts it live. Every publish is in History with one-click undo.

## How it works

- **Sign-in:** invite-only email links, or, until email is set up, passwords from the `CONVERGENCE_LOGINS` environment variable. A link works once, lasts 15 minutes, and has to be confirmed with a button press, so email scanners that open links can't use it up. Sessions last 30 days. The sign-in form never reveals whether an email has access.
- **Who sees what:** `staff` (draft42) see every site and its repo; `client` users see only the sites they've been added to. A site you can't open returns "not found".
- **Site content** is read from GitHub at the latest commit of the site's branch: `convergence.schema.json`, `content/pages/*.json` and `content/globals/*.json`. The editor never reads a site's code.
- **Chat:** Claude (Anthropic API, `ANTHROPIC_MODEL`, default `claude-sonnet-5-5`) works through tools that can only read content, read the site's block rules, and change content files. Every edit is validated against the site's schema (unknown fields are refused, not dropped); a refused edit comes back to Claude with the problems, and it retries. There is no tool for code, design, menus or publishing.
- **Drafts:** each person has one draft per site (changed files plus the chat), saved after every edit, so a reload or a lost connection loses nothing.
- **Publish:** one commit on the site's branch with a readable message and the person as author. Before committing, each changed file's published version is checked against the version the draft started from; if someone else changed it meanwhile, publishing stops rather than overwriting their change. The ref update is fast-forward only, so a simultaneous publish can't be lost either.
- **Undo:** a new commit putting that publish's files back as they were. If any of them changed again since, undo refuses (it would also throw away the later change).
- **Usage:** every Claude call's tokens are logged per site and person (`usage` table), for cost tracking on the shared key.
- **Previews** frame `{site url}/preview/{page}/{block}` and send the draft over the kit's preview protocol. Blocks that exist only in a draft preview on `/preview/_new/<type>`. A site only allows this if the editor's address is in its `CONVERGENCE_EDITOR_ORIGINS`.
- **Database:** Postgres (Neon on Vercel). Locally, an embedded Postgres (PGlite) in `.data/` with no setup.

## Run it locally

```
npm install                       # at the repo root
cp apps/editor/.env.example apps/editor/.env.local
cd apps/editor
npm run seed -- pesu-trident "PESU TRIDENT 2027" draftfortytwo/pesu-trident https://pesu-trident.vercel.app
npm run invite -- you@draft42.in --staff --name "Your name"   # or set CONVERGENCE_ADMINS
npm run dev                       # http://localhost:4100
```

Without `RESEND_API_KEY`, sign-in links are printed in the terminal. Set `ANTHROPIC_API_KEY` for the assistant, or use the stand-in below. Set `GITHUB_TOKEN` (unauthenticated GitHub allows only 60 requests an hour), or `LOCAL_REPOS_DIR` to read sites from local checkouts. For previews from a site running locally, seed it with its local URL and start it with `CONVERGENCE_EDITOR_ORIGINS=http://localhost:4100`.

Only one process can open the local database at a time: stop `npm run dev` before running `seed` or `invite`.

### Testing without an API key

`test/fake-claude.mjs` is a stand-in for the Claude API that speaks its real streaming format and follows a short script (add an advisor, change a co-chair, make a Key Speakers page). Run it, then start the editor with `ANTHROPIC_BASE_URL=http://localhost:4300 ANTHROPIC_API_KEY=test`. With `LOCAL_REPOS_DIR`, publishing commits into the local checkout with git, so the whole flow runs offline.

```
npm test        # draft engine: patching, validation, readable changes
```

## Deploy on Vercel

1. **New project** from `draftfortytwo/Convergence`, with **Root Directory** `apps/editor`. The build compiles the kit and brings the database up to date (migrations run on every deploy).
2. **Storage → Neon Postgres**, connected to the project. This sets `DATABASE_URL`.
3. **Settings → Deployment Protection:** the production address must be public (client teams don't have Vercel accounts). Leave protection on for previews if you like.
4. **Environment variables**, then redeploy:
   - `APP_URL`: the editor's production address, e.g. `https://editor-draft42.vercel.app`
   - `CONVERGENCE_ADMINS`: draft42 staff emails, comma-separated
   - `ANTHROPIC_API_KEY`: draft42's Anthropic key (usage is tracked per site). Optionally `ANTHROPIC_MODEL`.
   - `GITHUB_TOKEN`: a fine-grained token on the draftfortytwo org with *Contents: read and write* on the site repos
   - `RESEND_API_KEY` and `MAIL_FROM`: a Resend key, and a sender on a domain verified in Resend
   - Or, until email is set up: `CONVERGENCE_LOGINS`, `email:password` pairs separated by commas (no commas in passwords). Never put these in the code: the repo is public. A password only works for admins and invited people; five wrong guesses lock that email for 15 minutes.
5. **Sign in** with an admin email, open **Admin**, add the site (the editor checks the repo is set up for convergence) and invite its editors.
6. In the **site's** Vercel project, set `CONVERGENCE_EDITOR_ORIGINS` to the editor's address and **redeploy the site**. Its preview pages are built with this value, so it only takes effect after a deploy.

## Managing people

Staff do this on the **Admin** page: add sites, invite clients to one or more sites, invite staff, remove access. Invited people sign in at `/login`; nothing is emailed until they ask for a link.

The same is possible from a terminal against any database (`DATABASE_URL=… ` for production):

```
npm run seed -- <slug> "<name>" <owner/repo> <site url>
npm run invite -- person@client.org --site pesu-trident --name "Name"
npm run invite -- colleague@draft42.in --staff
```
