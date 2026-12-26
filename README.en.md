# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo mark" width="48" height="48">

[简体中文](README.md) · [Unified implementation plan](docs/01-keylo-console-plan.md) · [Product and interaction design](docs/02-keylo-console-product-design.md) · [Brand guidelines](docs/brand-spec.md) · [Development conventions](AGENTS.md) · [Testing](docs/testing.md)

Keylo Console is the modern React administration interface for [Keylo](https://github.com/bruceblink/Keylo). Keylo provides Rust business services, authentication and authorization, PostgreSQL access, and background jobs. The repositories are maintained independently and delivered as a versioned pair.

## Features and current status

The existing console includes users, roles, departments, dictionaries, settings, announcements, notifications, audit, files, import and export, approvals, operations, workspaces, and an AI assistant. React, TanStack, and Base UI support themes, localization, and keyboard navigation.

The console currently runs locally with the TypeScript service. The unified design uses Keylo's `/api/v1` API. Initialization, sessions, organization authorization, and business features require implementation and acceptance under the [plan](docs/01-keylo-console-plan.md). The unified API and combined delivery remain in development. The production target uses a Rust service and static web assets. Frontend builds use Node.js and pnpm.

## Quick start

Use Node.js 26 and pnpm 12.30.1 from the repository root.

```bash
pnpm install --frozen-lockfile
pnpm dev:lite
```

Open http://localhost:5173. Lite mode uses local PGlite, in-memory state, and demo accounts. Background jobs, import, export, and printing are disabled. For the full legacy environment, start Docker, run `pnpm run setup --workflows`, then `pnpm dev:all`. These commands start the existing TypeScript service.

## Development and deployment

- The [unified plan](docs/01-keylo-console-plan.md) covers navigation, API integration, authorization, data switching, and release.
- The [developer workflow](docs/ai-workflow.md), [version baseline](docs/versions.md), and [testing guide](docs/testing.md) describe existing tools and validation.
- Build static assets with `pnpm --filter @likanug-console/admin build`. Paired delivery records both commits, API version, migration version, and static asset digest. The combined deployment package remains to be implemented and verified.
- The [legacy deployment guide](scripts/deploy/README.md) covers the TypeScript service. Use `pnpm run doctor` for diagnostics. Set `TRACE_ID` to the request trace identifier and run `pnpm logs --trace "$TRACE_ID" --verbose`.

See the [Keylo OpenAPI](https://github.com/bruceblink/Keylo/blob/main/docs/design/keylo.openapi.json), [API design](https://github.com/bruceblink/Keylo/blob/main/docs/design/01-keylo-console-api.md), [product domains](https://github.com/bruceblink/Keylo/blob/main/docs/design/02-keylo-product-domains.md), and [backend implementation plan](https://github.com/bruceblink/Keylo/blob/main/docs/plans/08-keylo-console-integration.md).

<details>
<summary>Legacy deployment and troubleshooting</summary>

Run `pnpm run doctor` to check services and configuration. Use `pnpm run doctor --db --json` for database diagnostics.

Prepare a separate configuration directory and inspect the deployment plan

```bash
pnpm deployment init ../erp-config --state postgres --storage versitygw
pnpm deployment plan ../erp-config
```

Configure certificates, secrets, and images using the [deployment guide](scripts/deploy/README.md). Rehearse upgrades and recovery against a database copy. The unified plan covers the future paired deployment.

</details>

## Maintaining upstream changes

The project originates from the [pinned Verluma commit](https://github.com/zhe-qi/verluma/commit/6637debbac8b41b511524a43cfc7e9abe1b9975b). Keep `verluma.lock` and inspect upstream fixes before adoption.

### Selectively adopt upstream fixes

```bash
pnpm verluma updates --json
FIX_ID=rename-upstream-links
pnpm verluma patch "$FIX_ID" --json
```

Replace the example `FIX_ID` with an available fix from the query. Follow the reported `next` command. Resolve conflicts and complete the required rebuilds. Run `pnpm verluma patch "$FIX_ID" --verify`, then `pnpm verluma patch "$FIX_ID" --accept` after validation.

### Compare one file with upstream

```bash
export VERLUMA_UPSTREAM=../verluma
git -C "$VERLUMA_UPSTREAM" fetch --tags origin
pnpm verluma diff apps/api/src/shared/scope-sql.ts
```

The comparison starts at the revision recorded in `verluma.lock`. Use `--base` and `--to` to select revisions. The tool preserves working tree and index changes.

## License

The combined project and its own changes use [AGPL-3.0-only](LICENSE). Upstream Verluma and shadcn MIT notices are retained in [third-party notices](docs/third-party-notices.md). Network deployments must provide corresponding source and license information.
