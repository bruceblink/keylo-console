# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo mark" width="48" height="48">

[简体中文](README.md)

Keylo Console is a modern web administration platform for [Keylo](https://github.com/bruceblink/Keylo). It provides a unified interface, localization, and themes, connecting directly to Keylo business services. The projects are maintained independently and delivered as a versioned pair.

## Screenshots

Actual product UI rendered in a browser with synthetic demonstration data.

![Sign-in](docs/assets/screenshots/sign-in.png)

![Management overview](docs/assets/screenshots/overview.png)

![Organization members](docs/assets/screenshots/organization-members.png)

## Features

- Installation and sessions, organizations and members, roles and permissions, invitations, and audit.
- Workbench, dictionaries, settings, announcements, files, import/export jobs, and approvals.
- Interfaces and actions based on the current organization and user permissions.

See the [project documentation](docs/01-keylo-console-plan.md) for the available scope. The legacy TypeScript service and remaining reference features are outside the current product delivery scope.

## Technology stack

- Frontend: TypeScript, React, TanStack, Base UI.
- Tooling: Node.js, pnpm, Vite.
- Backend: Keylo (Rust, PostgreSQL).

## Deployment

Use Node.js 26 and pnpm 12.30.1. Start the separate Keylo service using the [local development guide](docs/local-development.md):

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://localhost:5173`. Run `pnpm build` to build static assets in `apps/admin/dist`. Production must serve the assets and `/api/v1` from the same HTTPS origin. Combined deployment packaging remains in development.

## Documentation

[Project documentation](docs/01-keylo-console-plan.md) · [Product design](docs/02-keylo-console-product-design.md) · [Testing](docs/testing.md) · [Keylo OpenAPI](https://github.com/bruceblink/Keylo/blob/main/docs/design/keylo.openapi.json)

## License

[AGPL-3.0-only](LICENSE). Derived from [Verluma](https://github.com/zhe-qi/verluma), retaining upstream MIT and [third-party notices](docs/third-party-notices.md). Network deployments must provide the corresponding source and license information.
