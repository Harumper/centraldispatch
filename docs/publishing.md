# Publishing to GitHub

(Maintainer notes.)

**master** is the private working branch (GitLab, full history). **public** is an orphan branch —
its own history, none of master's — and the only thing published: pushing `public` to GitLab
runs the `mirror-github` CI job, which pushes it to GitHub as `main` (`GITHUB_PUSH_TOKEN`, a
GitHub PAT with the `repo` scope, masked CI variable). It carries the core (AGPL) and the Pro
modules in the `ee` directories (source-available under `ee/LICENSE`).

## Publish a new version

From an up-to-date master, record master's tree as one new commit on `public`:

```bash
git checkout public && git read-tree -u --reset master && git commit -m "Sync with master $(git rev-parse --short master)" && git checkout master
git push origin public   # → mirror-github → GitHub main
```

`read-tree -u --reset master` makes the `public` tree identical to master's (files removed on
master are removed too) without bringing master's history. Before pushing, check what leaves:
`git diff --stat HEAD~1 HEAD` on `public`, and no secret or personal data (gitleaks, see below).

The Docker images are not built from `public`: they come from master pipelines (private GitLab
registry, and ghcr.io when `GHCR_TOKEN` is set).

## Checks before the first push (and at each sync)

```bash
docker run --rm -v "$PWD:/repo:ro" zricethezav/gitleaks:latest dir /repo --no-banner --redact
git ls-files | grep -E '(^|/)\.env$|(^|/)certs/|(^|/)dist/|node_modules|\.vite/' # → nothing
```
