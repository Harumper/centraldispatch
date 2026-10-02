<!--
Thanks for contributing! Keep PRs focused (one topic). Explain the *why*, not just
the *what*. See CONTRIBUTING.md.
-->

## What & why

What this changes, and the reasoning behind it.

## Related issue

Closes #

## Checklist

- [ ] Focused on a single topic
- [ ] Tests added/updated where relevant (Jest backend, Vitest frontend)
- [ ] `backend`: `npm run typecheck`, `npm run lint` and `npm test` pass
- [ ] `frontend`: `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` pass (if frontend changed)
- [ ] i18n: `en` and `fr` keys both updated (if user-facing text changed)
- [ ] If it touches authentication, secrets, the Docker socket proxy, ACME credential
      injection or RBAC: I read [`SECURITY.md`](SECURITY.md) and kept its invariants
- [ ] I understand that opening this PR implies acceptance of the [`CLA.md`](CLA.md)

<!--
Note: CentralDispatch develops on an upstream GitLab (CI + review). Your PR is integrated
there and mirrored back to GitHub, so it may land as a commit rather than a merged
GitHub PR. Your authorship is preserved.
-->
