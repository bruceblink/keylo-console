# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo 标志" width="48" height="48">

[English](README.en.md) · [统一产品实施计划](docs/01-keylo-console-plan.md) · [产品与交互设计](docs/02-keylo-console-product-design.md) · [品牌规范](docs/brand-spec.md) · [开发约定](AGENTS.md) · [测试指南](docs/testing.md)

Keylo Console 是 [Keylo](https://github.com/bruceblink/Keylo) 的现代化 React 管理台。Keylo 提供 Rust 业务服务、认证授权、PostgreSQL 数据访问和后台任务。两个仓库分别维护，按版本配对交付。

## 功能与当前状态

旧参考管理台包含用户、角色、部门、字典、参数、公告、通知、审计、文件、导入导出、审批、运维、工作台和 AI 助手。产品管理台采用 React、TanStack 和 Base UI，支持主题、多语言和键盘操作。

产品入口直接访问 Keylo 的 `/api/v1`。安装、会话、成员与角色、本人权限、邀请和审计页面已实现。阶段 03 已通过本机单实例配对验收。阶段 04E 的工作台、平台和当前组织的字典、参数与公告管理，以及已发布公告阅读已完成本机配对验收。页面按当前权限显示操作。版本、命令和验证边界见[统一计划的阶段 04E 记录](docs/01-keylo-console-plan.md#阶段-04e-本机配对验收)。旧 TypeScript 环境仅供显式参考。联合交付尚未完成。前端构建使用 Node.js 和 pnpm。

## 快速开始

使用 Node.js 26 和 pnpm 12.30.1，在仓库根目录运行

```bash
pnpm install --frozen-lockfile
pnpm dev
```

打开 http://localhost:5173。请先按 [Keylo 部署手册](https://github.com/bruceblink/Keylo/blob/main/docs/operations/DEPLOYMENT.md)启动独立 Rust 服务。开发代理默认连接 `http://127.0.0.1:2345`。可用 `KEYLO_API_ORIGIN` 指定无路径和凭据的 HTTP 或 HTTPS 来源。开发和预览都使用 5173，只能择一运行。端口被占用时启动会失败。首次访问通过 `/api/v1/bootstrap` 判断是否可以安装。首次安装前 `/readyz` 可能仍显示未就绪。

### 本机 PostgreSQL 接入

在独立的 Keylo 开发环境中，按部署手册准备 PostgreSQL、Redis、迁移和服务所需的密钥与配置。使用 Keylo 仓库的 Compose 模板时，在该仓库目录运行

```bash
docker compose up -d --build keylo
docker compose ps
```

Compose 会启动持久化 PostgreSQL、Redis，执行迁移后启动 Rust 服务。检查 PostgreSQL 和 Redis 健康状态、迁移退出码及 Keylo 监听端口。默认宿主机端口为 2345。首次安装时，为 Keylo 运行服务配置 `KEYLO_INSTALLATION_CREDENTIAL` 或 `KEYLO_INSTALLATION_CREDENTIAL_FILE`，并关闭 `ENABLE_SUPER_ADMIN_BOOTSTRAP`。基础 Compose 模板未传入安装凭据，须在本机 Compose 覆盖配置中显式传递。通过受保护的环境或文件提供凭据，不提交凭据。保留默认允许来源 `http://localhost:5173`，或将实际访问来源加入 `CORS_ALLOWED_ORIGINS`。已有数据库须先核对迁移和运行角色，避免连接生产库。

工作台位于 `/setup/admin`。平台管理入口使用 `/platform/dictionaries`、`/platform/parameters` 和 `/platform/announcements`。当前组织入口使用对应的 `/organization/` 路径。用户可在 `/announcements` 阅读获准的已发布公告。切换组织后，页面重新读取该组织的数据和权限。

需要后台运行产品管理台时，使用 `pnpm dev up`。用 `pnpm dev status` 查看状态，用 `pnpm dev attach` 连接终端。

旧环境保留 `pnpm dev:lite` 和 `pnpm dev:all`。前者使用本机 PGlite 和内存状态。完整旧环境需要 Docker，并须先运行 `pnpm run setup --workflows`。这两个命令启动旧 TypeScript 服务和参考管理台。`pnpm dev:reference` 只启动参考管理台。当前产品验收复用 5173，不启动旧环境。

## 开发与部署

- [统一设计与阶段验收](docs/01-keylo-console-plan.md)说明导航、接口接入、权限、数据切换和发布。
- [开发流程](docs/ai-workflow.md)、[版本基线](docs/versions.md)和[测试指南](docs/testing.md)说明现有工程工具及验证。
- 用 `pnpm build` 构建产品静态资源，输出到 `apps/admin/dist`。正式部署应通过同一 HTTPS 来源提供静态资源和 `/api/v1`，保留请求来源、Cookie 和响应头。详见[安全边界](docs/security.md#keylo-产品入口)。
- 联合交付须记录 Keylo 和 Console 提交、API 版本、迁移版本及静态资源摘要。联合部署包仍需按计划实现和验证。
- [旧部署手册](scripts/deploy/README.md)适用于 TypeScript 服务。故障排查可运行 `pnpm run doctor`，设置 `TRACE_ID` 为请求标识后运行 `pnpm logs --trace "$TRACE_ID" --verbose`。

Keylo 接口定义见 [OpenAPI](https://github.com/bruceblink/Keylo/blob/main/docs/design/keylo.openapi.json)、[API 设计](https://github.com/bruceblink/Keylo/blob/main/docs/design/01-keylo-console-api.md)和[产品域设计](https://github.com/bruceblink/Keylo/blob/main/docs/design/02-keylo-product-domains.md)。后端实现顺序见[Keylo 计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/08-keylo-console-integration.md)。

<details>
<summary>旧服务部署与排障</summary>

完整环境启动失败时，先运行 `pnpm run doctor` 检查服务和配置。需要检查数据库时运行 `pnpm run doctor --db --json`。

在独立目录准备旧服务部署配置，并先检查计划

```bash
pnpm deployment init ../erp-config --state postgres --storage versitygw
pnpm deployment plan ../erp-config
```

按[部署手册](scripts/deploy/README.md)配置证书、密钥和镜像。存量部署先在数据库副本上演练升级和恢复。联合交付包的切换流程见统一计划。

</details>

## 维护派生工程

项目源自 [Verluma 固定提交](https://github.com/zhe-qi/verluma/commit/6637debbac8b41b511524a43cfc7e9abe1b9975b)。保留 `verluma.lock`，按需检查和采纳上游修复。

### 选择性采纳上游修复

```bash
pnpm verluma updates --json
FIX_ID=rename-upstream-links
pnpm verluma patch "$FIX_ID" --json
```

将示例 `FIX_ID` 换成查询结果中可用的修复 ID。按输出的 `next` 应用补丁。解决冲突并完成重建后运行 `pnpm verluma patch "$FIX_ID" --verify`。通过后运行 `pnpm verluma patch "$FIX_ID" --accept` 更新锁文件。

### 比对单个文件的上游修复

```bash
export VERLUMA_UPSTREAM=../verluma
git -C "$VERLUMA_UPSTREAM" fetch --tags origin
pnpm verluma diff apps/api/src/shared/scope-sql.ts
```

比较起点来自 `verluma.lock`。可用 `--base` 和 `--to` 指定比较版本。工具保留工作树和暂存区内容。

## 开源协议

项目整体及自主改动采用 [AGPL-3.0-only](LICENSE)。上游 Verluma 和 shadcn 的 MIT 声明保留，详见[第三方声明](docs/third-party-notices.md)。网络部署须提供对应版本源码与许可入口。
