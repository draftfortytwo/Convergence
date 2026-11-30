#!/usr/bin/env bash
# Publishes the built kit (packages/kit) to the `kit` branch, so sites can
#   npm i github:draftfortytwo/convergence#kit
# (npm can't install a package from a subfolder of a git repo). The branch
# holds only package.json, dist/ and README.md, so installs need no build.
# Also tags kit-v<version> the first time a version is published.
# Run from the repo root after `npm run build -w packages/kit`.
set -euo pipefail

VERSION=$(node -p "require('./packages/kit/package.json').version")
SRC_SHA=$(git rev-parse --short HEAD)
OUT=$(mktemp -d)

git fetch --depth=1 origin kit 2>/dev/null && git worktree add -q "$OUT/wt" FETCH_HEAD || {
  git worktree add -q --detach "$OUT/wt" && git -C "$OUT/wt" checkout -q --orphan kit-new && git -C "$OUT/wt" rm -rqf . || true
}

cd "$OUT/wt"
find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r "$OLDPWD/packages/kit/dist" "$OLDPWD/packages/kit/README.md" .
# the published package.json: no build scripts, no dev dependencies
node -e '
const p = require(process.argv[1]);
delete p.scripts; delete p.devDependencies; delete p.repository.directory;
require("fs").writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");
' "$OLDPWD/packages/kit/package.json"

git add -A
if git diff --cached --quiet; then
  echo "kit branch already up to date"
else
  git -c user.name="${GIT_AUTHOR_NAME:-convergence-bot}" -c user.email="${GIT_AUTHOR_EMAIL:-convergence-bot@users.noreply.github.com}" \
    commit -qm "kit $VERSION (from $SRC_SHA)"
  git push -q origin HEAD:refs/heads/kit
  echo "published kit $VERSION from $SRC_SHA"
fi
if ! git ls-remote --exit-code --tags origin "kit-v$VERSION" >/dev/null 2>&1; then
  git tag "kit-v$VERSION" && git push -q origin "kit-v$VERSION" && echo "tagged kit-v$VERSION"
fi
cd "$OLDPWD" && git worktree remove --force "$OUT/wt"
