# convergence editor

The web app client teams use to edit their sites. This first version is **view only**: sign in, pick a site, browse its pages, blocks and site-wide content, and see each block's live preview. Editing by chat comes next.

## How it works

- **Sign-in:** invite-only email links. A link works once, lasts 15 minutes, and has to be confirmed with a button press, so email scanners that open links can't use it up. Sessions last 30 days. The sign-in form never reveals whether an email has access.
- **Who sees what:** `staff` (draft42) see every site and its repo; `client` users see only the sites they've been added to. A site you can't open returns "not found".
- **Site content** is read from GitHub at the latest commit of the site's branch: `convergence.schema.json`, `content/pages/*.json` and `content/globals/*.json`. The editor never reads a site's code.
- **Previews** frame `{site url}/preview/{page}/{block}` and listen for the kit's `ready` and `height` messages. A site only allows this if the editor's address is in its `CONVERGENCE_EDITOR_ORIGINS`.
- **Database:** Postgres (Neon on Vercel). Locally, an embedded Postgres (PGlite) in `.data/` with no setup.

## Run it locally

```
npm install                       # at the repo root
cp apps/editor/.env.example apps/editor/.env.local
cd apps/editor
npm run seed -- pesu-trident "PESU TRIDENT 2027" draftfortytwo/pesu-trident https://pesu-trident.vercel.app
npm run invite -- you@draft42.in --staff --name "Your name"
npm run dev                       # http://localhost:4100
```

Without `RESEND_API_KEY`, sign-in links are printed in the terminal. Set `GITHUB_TOKEN` (unauthenticated GitHub allows only 60 requests an hour), or `LOCAL_REPOS_DIR` to read sites from local checkouts. For previews from a site running locally, seed it with its local URL and start it with `CONVERGENCE_EDITOR_ORIGINS=http://localhost:4100`.

Only one process can open the local database at a time: stop `npm run dev` before running `seed` or `invite`.

## Deploy on Vercel

1. **New project** from `draftfortytwo/Convergence`, with **Root Directory** `apps/editor`. Vercel detects Next.js; the build compiles the kit first.
2. **Storage → Neon Postgres**, connected to the project. This sets `DATABASE_URL`.
3. **Environment variables:**
   - `APP_URL`: the editor's address, e.g. `https://convergence-draft42.vercel.app`
   - `GITHUB_TOKEN`: a fine-grained token on the draftfortytwo org with *Contents: read and write* on the site repos (write is for the editing step)
   - `RESEND_API_KEY` and `MAIL_FROM`: a Resend key, and a sender on a domain verified in Resend
4. **Deploy**, then set up the database from your machine with the production `DATABASE_URL`:
   ```
   cd apps/editor
   DATABASE_URL=... npm run seed -- pesu-trident "PESU TRIDENT 2027" draftfortytwo/pesu-trident https://pesu-trident.vercel.app
   DATABASE_URL=... npm run invite -- you@draft42.in --staff
   ```
5. In **TRIDENT's** Vercel project, set `CONVERGENCE_EDITOR_ORIGINS` to the editor's address and redeploy TRIDENT, so its previews show in the editor.

## Managing people

```
npm run invite -- person@client.org --site pesu-trident --name "Name"   # client, one site
npm run invite -- person@client.org --site another-site                  # add another site
npm run invite -- colleague@draft42.in --staff                           # draft42, all sites
```
