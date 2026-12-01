# Publishing to GitHub

(Maintainer notes.)

There is one branch, **master** (GitLab), and it is trunk-based: a git tag is a commit marker
only and runs no pipeline. Pushing master builds the images into the private GitLab registry
(`:<commit>` and `:latest`) — it does **not** publish the images nor the code.

## Releasing the images on ghcr.io

The version is `backend/package.json`'s (`frontend/package.json` must carry the same one): bump
both, push master, then open its pipeline in GitLab and start the manual job **`publish-ghcr`**
(`GHCR_TOKEN`: a GitHub PAT with `write:packages`, masked and protected). It takes the `api` and
`ui` images that pipeline built — re-tagged, not rebuilt; `cd-certs` and `vpn-enroll` run the
`api` image — and pushes them to `ghcr.io/harumper/centraldispatch/{api,ui}` as:

- **`:<version>`** — **immutable**: pushed only when absent. Starting the job again without a
  version bump never overwrites it; it moves `:latest` only. A registry answer other than a clear
  « not found » (unauthorized, denied, network) fails the job without pushing anything.
- **`:latest`** — the latest release.

**After the first release**, make the `api` and `ui` packages **public** in their GitHub package
settings: until then `docker compose pull` fails for every user.

For users: `:latest` follows the releases; pin `:<version>` in production (`IMAGE_TAG` in `.env`).

## Publishing the code

**To publish on GitHub**, open the master pipeline in GitLab and start the manual job
**`publish-github`**: it pushes master to GitHub as `main` (`GITHUB_PUSH_TOKEN`, a GitHub PAT
with the `repo` scope, masked CI variable). The published code carries the core (AGPL) and the
Pro modules in the `ee` directories (source-available under `ee/LICENSE`).

## Before starting the job

Everything in master's history becomes public. Check that nothing secret or personal entered it:

```bash
docker run --rm -v "$PWD:/repo:ro" zricethezav/gitleaks:latest git /repo --no-banner --redact
git ls-files | grep -E '(^|/)\.env$|(^|/)certs/|(^|/)dist/|node_modules|\.vite/' # → nothing
```

gitleaks reports a handful of known false positives (test fixtures, the weak-password deny
list); anything else must be removed from the history before publishing.
