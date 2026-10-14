# Contributing to CentralDispatch

Thank you for your interest in contributing! This guide will help you get started.

> **Workflow note.** GitHub is the public home of CentralDispatch; development and CI run
> on an upstream GitLab. Your pull request is reviewed and integrated there, then mirrored
> back to GitHub — so a merged contribution may land as a commit rather than a merged
> GitHub PR. Your authorship is preserved.

## Opening a PR means accepting the CLA

Every pull request implies acceptance of the **Contributor License Agreement**
([`CLA.md`](CLA.md)). In short: you keep ownership of your contributions, but you grant a
broad license (including a relicensing right) that lets the project evolve, possibly toward
a future dual license. Read [`CLA.md`](CLA.md) before your first contribution.

## Before touching security: read SECURITY.md

If your change touches authentication (Keycloak, the emergency account), secrets and their
encryption, the Docker socket proxy, ACME credential injection into Traefik containers, or
RBAC, read [`SECURITY.md`](SECURITY.md) first — it states the single-tenant model, what is
protected and the invariants you must not break (for example: a decrypted DNS credential
only ever reaches an ACME emitter, never an internal dispatcher).

**Security vulnerabilities: never open a public issue.** See the reporting section of
[`SECURITY.md`](SECURITY.md).

## Development Setup

```bash
# Fork and clone the repository
git clone https://github.com/your-username/centraldispatch.git
cd centraldispatch

# Run the setup script
./setup.sh

# Start the development stack
docker compose up -d

# Frontend: http://localhost:23001 (Vite hot reload)
# Backend: http://localhost:23000 (tsx watch mode)
# Database: localhost:23002 (PostgreSQL)
```

## Code Standards

### General Rules

| Rule | Limit |
|------|-------|
| Max file length | 300 lines (ESLint enforced) |
| Max function length | 50 lines (soft), 80 lines (hard) |
| Max function parameters | 4 (use object destructuring beyond) |
| Max nesting depth | 3 levels |

### TypeScript

- Strict mode enabled (`strict: true` in both projects)
- No `.js` or `.jsx` files -- everything is TypeScript
- `const` by default, `let` only when reassignment is needed
- Async/await everywhere, no raw Promises

### Frontend (React)

- Functional components only, no class components
- TailwindCSS utility classes only, no custom CSS (except `index.css`)
- Colours are theme tokens only (`index.css` — the dark, dim and light themes each define them): `bg-surface-*`, `text-content-*`, `border-border*` for surfaces and text; status badges `badge-success` / `badge-warning` / `badge-danger` / `badge-info` / `badge-neutral` (outline: `border border-<status>-border`), status text `text-<status>`, links `text-link hover:text-link-hover`. **Never** `text-white` / `*-gray-*` on a themed surface, nor `bg-<color>-500/20 text-<color>-300` (unreadable in the light theme); `text-white` only on a solid colour fill (`bg-primary-600`). Check new UI in the three themes.
- API calls via `services/api.ts`, never call `fetch` or `axios` directly
- State: `useState` for local, React Query for server, Zustand for global UI
- List pages must use the `<DataView>` component for consistent layout
- i18n: all user-facing text via `useTranslation`, keys in `i18n/{en,fr}/`

### Backend (Express)

- Route files: HTTP handling only (parse request, call service, send response)
- Service files: business logic as singleton classes
- Prisma: use the shared instance from `config/database.ts`
- Never create `new PrismaClient()` in route or service files

### Database (Prisma)

- UUIDs as primary keys
- Indexes on foreign keys and commonly filtered fields
- Schema in `backend/src/prisma/schema.prisma`
- Use `db push` for development, migrations for production

## Making Changes

### Before You Start

1. Check existing issues and PRs to avoid duplicate work
2. For non-trivial changes, open an issue first to discuss the approach

### Workflow

```bash
# Create a feature branch
git checkout -b feature/my-feature

# Make your changes...

# Type check
cd frontend && npm run typecheck
cd ../backend && npm run typecheck

# Run tests
cd frontend && npm test

# Lint
cd frontend && npm run lint
cd ../backend && npm run lint

# Commit with a descriptive message
git commit -m "feat(scope): brief description of what and why"

# Push and open a PR
git push origin feature/my-feature
```

### Commit Messages

- Conventional Commits (`feat(scope):`, `fix(...)`, `docs:`, `chore:`), imperative mood
- First line: concise description of the "why" (under 72 characters)
- Body (optional): details, context, breaking changes

### Pull Request Guidelines

- Keep PRs focused -- one feature or fix per PR
- Include a description of what changed and why
- Update translations (both `en` and `fr`) if adding user-facing text
- Ensure `tsc --noEmit` passes with zero errors in both projects
- Ensure ESLint passes with zero errors

## Database schema changes

Every change to `backend/src/prisma/schema.prisma` — however small, a single added column counts — ships with a **versioned migration**:
run `npx prisma migrate dev --name <what_changed>` in `backend/` and commit the generated
folder under `src/prisma/migrations/` together with the schema edit. Production applies
migrations at startup (`prisma migrate deploy`) and never alters the schema implicitly.
See [docs/database-migrations.md](docs/database-migrations.md).

## Project Architecture

### Frontend Component Patterns

**List pages** use `<DataView>` with two render props:
```tsx
<DataView
  data={items}
  renderListItem={(item) => <MyListItem item={item} />}
  renderGridItem={(item) => <MyGridItem item={item} />}
  // ... search, filters, etc.
/>
```

**List items** use `<DataViewListItem>` for uniform CSS:
```tsx
<DataViewListItem
  onClick={() => navigate(`/things/${item.id}`)}
  icon={MyIcon}
  title={item.name}
  badges={[{ label: 'Active', className: 'badge-success' }]}
  meta={['detail 1', 'detail 2']}
  detailTo={`/things/${item.id}`}
/>
```

**Creation pages** use `/xxx/new` routes with `<NewPageHeader>`, `useFormDraft`, and `useUnsavedChanges`.

**Detail pages** use tabs with inline editing.

### Backend Route Patterns

```typescript
// routes/things/things.ts
router.get('/', async (req, res) => {
  const items = await prisma.thing.findMany();
  res.json(items);
});

router.post('/', requirePermission('things:write'), async (req, res) => {
  const data = req.body;
  const item = await prisma.thing.create({ data });
  res.status(201).json(item);
});
```

## Adding a New Entity

If you're adding a new entity (e.g., "Widgets"):

### Backend
1. Add model to `schema.prisma`
2. Create `routes/widgets/widgets.ts` (CRUD)
3. Mount in `routes/widgets.ts` aggregator
4. Mount in `index.ts`
5. Add permissions to `middleware/roleAuth.ts`

### Frontend
1. Create `pages/Widgets.tsx` using `<DataView>`
2. Create `pages/widgets/WidgetListItem.tsx` using `<DataViewListItem>`
3. Create `pages/widgets/WidgetGridItem.tsx` using `<DataViewGridItem>`
4. Create `pages/widgets/WidgetNew.tsx` for creation
5. Create `pages/widgets/WidgetDetail.tsx` for detail/edit
6. Add API client in `services/api.ts`
7. Add routes in `App.tsx`
8. Add sidebar entry in `components/Layout.tsx`
9. Add i18n keys in `i18n/{en,fr}/widgets.json`

## Reporting Issues

- Use the issue tracker with a clear title
- Include: steps to reproduce, expected behavior, actual behavior
- Include browser/OS version for frontend issues
- Include Docker/Node version for backend issues

## License

The CentralDispatch core is licensed under the AGPL-3.0-or-later ([LICENSE](LICENSE)); the Pro modules in the `ee` directories are source-available under the CentralDispatch Commercial License ([ee/LICENSE](ee/LICENSE)) — see [Editions](README.md#editions). By contributing you accept the [CLA](CLA.md) and you keep the copyright of your contribution; a contribution to the core stays available under the AGPL, a contribution to an `ee` directory falls under the commercial license.
