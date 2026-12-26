# 本机开发与配对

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
