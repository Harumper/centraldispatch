# Publishing to GitHub

(Maintainer notes.)

There is one branch, **master** (GitLab). Pushing master builds the images (private GitLab
registry, and ghcr.io when `GHCR_TOKEN` is set) and deploys — it does **not** publish the code.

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
