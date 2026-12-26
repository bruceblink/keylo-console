# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo mark" width="48" height="48">

[简体中文](README.md) · [Unified implementation plan](docs/01-keylo-console-plan.md) · [Product and interaction design](docs/02-keylo-console-product-design.md) · [Brand guidelines](docs/brand-spec.md) · [Development conventions](AGENTS.md) · [Testing](docs/testing.md)

Keylo Console is the modern React administration interface for [Keylo](https://github.com/bruceblink/Keylo). Keylo provides Rust business services, authentication and authorization, PostgreSQL access, and background jobs. The repositories are maintained independently and delivered as a versioned pair.

## Features and current status

The legacy reference console includes users, roles, departments, dictionaries, settings, announcements, notifications, audit, files, import and export, approvals, operations, workspaces, and an AI assistant. The product console uses React, TanStack, and Base UI with themes, localization, and keyboard navigation.

The product entry uses Keylo's `/api/v1` directly. Installation, sessions, members and roles, personal permissions, invitations, and audit pages are implemented. Stage 03 passed local integration tests with one Console instance and one Keylo server. Stage 04E adds the workbench, platform and current-organization management for dictionaries, parameters, and announcements, and a reader for published announcements. These features passed local paired acceptance. Actions are shown according to the current permissions. See the [Stage 04E record](docs/01-keylo-console-plan.md#阶段-04e-本机配对验收) for the tested versions, commands, and limits. The legacy TypeScript environment remains available for explicit reference. Combined delivery is still in development. Frontend builds use Node.js and pnpm.

## Quick start

Use Node.js 26 and pnpm 12.30.1 from the repository root.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:5173. First start the separate Rust service using the [Keylo deployment guide](https://github.com/bruceblink/Keylo/blob/main/docs/operations/DEPLOYMENT.md). The development proxy defaults to `http://127.0.0.1:2345`. Set `KEYLO_API_ORIGIN` to an HTTP or HTTPS origin without a path or credentials to change it. Development and preview both use port 5173. Run only one at a time. Startup fails if the port is occupied. The browser uses `/api/v1/bootstrap` to determine installation status. `/readyz` may remain pending before installation.

### Local PostgreSQL connection

Prepare an independent Keylo development environment using the deployment guide. Configure the keys and settings required by PostgreSQL, Redis, migrations, and the service. From the Keylo repository, start the Compose services with

```bash
docker compose up -d --build keylo
docker compose ps
```

Compose starts persistent PostgreSQL and Redis services, runs migrations, and starts the Rust service. Check service health, the migration exit code, and the Keylo listening port. The default host port is 2345. For a first installation, configure `KEYLO_INSTALLATION_CREDENTIAL` or `KEYLO_INSTALLATION_CREDENTIAL_FILE` for the Keylo runtime service and disable `ENABLE_SUPER_ADMIN_BOOTSTRAP`. The base Compose template does not pass the installation credential through. Set it explicitly in a local Compose override using a protected environment or file, and keep credentials out of the repository. Keep `http://localhost:5173` in `CORS_ALLOWED_ORIGINS`, or add the origin you actually use. Check migrations and runtime roles before using an existing database. Do not connect to a production database for local acceptance.

The workbench is at `/setup/admin`. Platform management uses `/platform/dictionaries`, `/platform/parameters`, and `/platform/announcements`. The current organization uses the corresponding `/organization/` routes. Readers can open authorized published announcements at `/announcements`. Switching organizations causes the pages to reload data and permissions for the selected organization.

Use `pnpm dev up` to run the product console in the background. Use `pnpm dev status` to inspect it and `pnpm dev attach` to connect to its terminal.

Use `pnpm dev:lite` for the legacy PGlite and in-memory environment. For the full legacy environment, start Docker, run `pnpm run setup --workflows`, then `pnpm dev:all`. These commands start the TypeScript service and reference console. `pnpm dev:reference` starts only the reference console. Current product acceptance uses the existing service on port 5173.

## Development and deployment

- The [unified plan](docs/01-keylo-console-plan.md) covers navigation, API integration, authorization, data switching, and release.
- The [developer workflow](docs/ai-workflow.md), [version baseline](docs/versions.md), and [testing guide](docs/testing.md) describe existing tools and validation.
- Build product assets with `pnpm build`. Output is in `apps/admin/dist`. Production must serve static assets and `/api/v1` from the same HTTPS origin, preserving request origins, cookies, and response headers. See the [security boundary](docs/security.md#keylo-产品入口).
- Paired delivery records both commits, API version, migration version, and static asset digest. The combined deployment package remains to be implemented and verified.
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
