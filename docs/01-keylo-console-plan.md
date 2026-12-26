# Keylo Console 统一开发计划

## 1. 产品与职责

Keylo 是主品牌。Keylo Console 是面向管理员和成员的 React 管理台。两个仓库共同设计和交付产品。Keylo 维护 Rust 服务、业务规则、认证授权、PostgreSQL 数据、后台任务和唯一的 API 定义。Console 维护页面、交互、文案和浏览器客户端。

统一接口使用 `/api/v1`。Keylo 的 [OpenAPI](https://github.com/bruceblink/Keylo/blob/main/docs/design/keylo.openapi.json) 是接口定义来源。[API 设计](https://github.com/bruceblink/Keylo/blob/main/docs/design/01-keylo-console-api.md)、[产品域设计](https://github.com/bruceblink/Keylo/blob/main/docs/design/02-keylo-product-domains.md)和[后端开发计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/08-keylo-console-integration.md)定义服务职责与验收。页面设计见[产品与交互设计](02-keylo-console-product-design.md)和[品牌规范](brand-spec.md)。

产品入口直接访问 Keylo Rust API。前台运行 `pnpm dev` 或后台运行 `pnpm dev up` 时，默认使用 5173。开发代理将同源 `/api/v1` 按原路径转发至 `127.0.0.1:2345`。端口被占用时启动失败。旧 Node 服务仅供显式参考。生产目标由 Rust 服务和静态资源组成，前端构建使用 Node.js 和 pnpm。


产品化视觉、交互和功能对齐以 Verluma 演示站为基线，分切片实施见[产品对齐与实施计划](03-verluma-product-parity.md)。保持 Keylo 唯一业务后端及已通过的配对验收边界。

## 2. 统一接口与用户任务

首次访问通过 `GET /bootstrap` 获取初始化状态、运行模式、模块、登录方式和 API 版本。未初始化时，部署者使用一次性安装凭据，通过 `POST /installation` 建立首个组织和管理员。请求超时后重新读取启动状态，核对是否已完成，再决定恢复方式。浏览器使用 `GET /session` 读取当前会话，`POST /session` 登录，`DELETE /session` 退出。登录验证和敏感操作复验分别使用 `POST /session/verification` 与 `POST /session/step-up`。选择组织使用 `PUT /session/organization`。以上路径均以 `/api/v1` 为前缀。

管理员进入组织后，通过 `GET /organizations/{organization_id}/members` 和 `GET /organizations/{organization_id}/roles` 查看成员与角色。通过 `GET /organizations/{organization_id}/members/{member_id}/roles` 读取绑定和 ETag。修改绑定使用相同路径的 PUT，携带 `If-Match` 和 `Idempotency-Key`。服务核验当前组织、主体、授予权限和记录版本，并保存审计。

客户端在要求幂等键的业务写入前生成 `Idempotency-Key`，作为本次业务操作 ID。同一次操作重试时保留该键。服务按本人、组织、操作和当前权限检查回执。结果未知时通过 `GET /operations/{operation_id}` 查询。每次请求的 `request_id` 用于追踪。审计员通过 `GET /organizations/{organization_id}/audit-events` 按操作 ID 查询授权范围内的事件。

新接口使用 `snake_case`、UTC RFC 3339 时间和稳定的资源 ID。列表使用 `page`、`page_size`、`items` 和 `pagination`。错误使用 `code`、`message`、`request_id`，字段错误可附 `issues`。服务端逐请求检查身份、组织和权限。界面显示状态不能替代服务端授权。

## 3. 阶段和验收

| 阶段 | 工作               | 完成条件                                                         |
| ---- | ------------------ | ---------------------------------------------------------------- |
| 01   | 统一设计和品牌     | 两仓职责、唯一接口定义、导航、品牌与配对版本规则清晰可查         |
| 02   | 安装与会话         | 首次初始化、登录、验证、退出和组织切换通过真实浏览器及数据库测试 |
| 03   | 组织成员角色与审计 | 邀请、成员授权、本人权限、ETag 冲突、幂等回执和审计通过正反例    |
| 04   | 平台配置与业务     | 字典、参数、公告和工作台按产品域实现，验证平台与组织权限         |
| 05   | 文件任务审批       | 文件授权、导入导出、任务领取、取消、审批和失败恢复通过验收       |
| 06   | 信任和扩展         | 身份源、证书、通知、AI 和扩展功能按模块与权限验收                |
| 07   | 联合交付验收       | 四种模式、独立后端包、联合包、升级及恢复通过实际运行验证         |

阶段 02 的本机单实例范围已通过。配对版本和详细证据见 [Keylo 阶段 02 配对验收记录](https://github.com/bruceblink/Keylo/blob/main/docs/plans/08-keylo-console-integration.md#阶段-02-配对验收记录)。

| 阶段                       | 本机结果                                                  |
| -------------------------- | --------------------------------------------------------- |
| 02A Rust 启动检查与安装    | 通过隔离数据库和 HTTP 测试                                |
| 02B Rust 登录与会话        | 通过隔离数据库和 HTTP 测试                                |
| 02C Console 直连及联合验收 | 模拟测试、真实浏览器与 Rust 和 PostgreSQL 19 联合验证通过 |

阶段 02 配对版本为 Keylo `c1ad9c3` 和 Console `bcd108c`。该记录保留为阶段 02 的历史结果。CI、线上部署和发布尚未验收。本轮未进行压测。

阶段 03 的本机单实例配对验收已通过。Keylo 提交为 `4007002cd5562cefb1037de3dcd9803461707502`，Console 提交为 `6b379d8ce4e4bf5cf13d26114e7eb6d41cf729c6`。组织客户端、页面和主题分别由 `253209a`、`e806e6c` 和 `b4d4c6a` 实现。Console 直接访问 `/api/v1`。本轮使用本机 Docker PostgreSQL 和回环 Mailpit。检查命令、静态包摘要和真实场景见 [Keylo 阶段 03 记录](https://github.com/bruceblink/Keylo/blob/main/docs/plans/08-keylo-console-integration.md#阶段-03-配对验收记录)。CI、上线和联合包尚未验收。

阶段 03 使用 `POST /organizations/{organization_id}/invitations` 创建邀请。收件人通过 `POST /invitations/accept` 接受邀请后登录。路径以 `/api/v1` 为前缀。验收邀请到期、发送失败和已有账号的反馈，以及加入后的权限范围。

### 阶段 04E 本机配对验收

工作台位于 `/setup/admin`，显示服务返回的欢迎语、数量、已发布公告和允许查看的近期活动。阅读公告使用 `/announcements`。平台和当前组织分别使用 `/platform/`、`/organization/` 下的 `dictionaries`、`parameters`、`announcements` 页面。页面直接调用 `/api/v1` 下的平台接口或组织接口，按范围检查读取、写入和公告发布权限。

字典支持创建、替换、启用、公开和调整字典项顺序。参数支持平台默认值与覆盖设置。组织可在允许时保存自定义值或恢复继承。平台禁用覆盖时，已有组织值保留，当前使用平台默认值。公告支持草稿编辑、发布、撤回、转回草稿和归档，时间使用 UTC，最多保留六位小数秒。

创建时携带 `Idempotency-Key`。替换记录或变更公告状态时，先读取强 ETag，再携带 `If-Match` 和操作 ID。版本冲突时保留草稿，重新读取记录并由用户核对。需要复验时使用原操作 ID 和请求内容。网络错误或服务返回 503 时查询原回执。结果仍未知时显示操作 ID，供用户查询或核查审计。

本机接入使用独立 Keylo Rust 服务和持久化 Docker PostgreSQL。按 [本机接入说明](local-development.md#本机-postgresql-接入)准备迁移、服务来源和安装凭据。本轮产品管理台通过 5173 访问代理，代理连接 2345。Docker PostgreSQL 17.12 监听 `127.0.0.1:55432`，Mailpit 的 SMTP 和 HTTP 端口为 11026 和 18026。

Console 代码提交为 `e47bd65ece1edb9507952d2bcc2fc5fff3df149d`。Keylo 后端实现为 `992f021`，配对测试提交为 `04024d2450db3abb6068e13edc85c828b2d02bfb`。OpenAPI 版本为 `1.1.0`，共 47 个操作，其中阶段 04 新增 31 个。后端检查见 [Keylo 阶段 04 记录](https://github.com/bruceblink/Keylo/blob/main/docs/plans/08-keylo-console-integration.md#阶段-04-执行顺序)。

Console 的 `pnpm check:static`、`pnpm run agent:check` 和 `pnpm build` 通过。1,952 项单元测试、63 项接口约定端到端测试和 68 项浏览器组件测试通过。静态检查报告 `apps/admin/src/components/admin-components.browser.test.tsx:262` 的一条现存警告。

真实浏览器使用 Playwright 1.66.1 和可见窗口 Chromium 161.0.8219.4。安装与登录用例 1 项通过。最终实现下的平台、组织、成员和多因素验证业务用例共 4 项通过。检查覆盖平台与组织的创建、读取、更新及权限，包含预期的 412 版本冲突、ETag 核对、响应丢失后查询原操作回执，以及真实二次验证、窄屏和中英文页面。

复现时按[测试指南](testing.md#browser-mode-行为与布局回归)准备隔离数据库。真实测试只连接已运行的产品实例。设置 `KEYLO_E2E_REAL=1` 和 `PLAYWRIGHT_CHANNEL=chromium`。安装测试使用 `KEYLO_E2E_INSTALLATION_CREDENTIAL`、`KEYLO_E2E_ORGANIZATION`、`KEYLO_E2E_USERNAME` 和 `KEYLO_E2E_PASSWORD`。在当前进程安全提供这些值。Console 仓库中的检查命令如下

```bash
pnpm test --maxWorkers=4
pnpm --filter @likanug-console/admin test:browser
pnpm --filter @likanug-console/admin test:e2e:keylo
pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real installation and session' --headed --workers=1 --retries=0 --trace=off
```

测试指南中的真实测试章节可用于核对公共配置。阶段 04E 使用独立的 `keylo04_` 加 32 位小写十六进制字符的库名。业务准备程序只接受 `127.0.0.1:55432` 上的该隔离库，拒绝 URL 查询参数和片段。无需运行测试指南中的阶段 03 多组织准备程序。安装完成后，在配对 Keylo 仓库中使用同一隔离数据库准备平台、组织、成员和多因素合成账号。安全提供 `TEST_DATABASE_URL`、`MFA_SECRET_KEY`、`KEYLO_E2E_TOTP_SEED` 和各合成账号的用户名与密码。在配对 Keylo 仓库中运行

```bash
cargo test --test real_keylo_console_business_fixture prepare_keylo_console_business_fixture -- --ignored --exact
```

返回 Console 仓库，安全提供业务账号和同一 `KEYLO_E2E_TOTP_SEED` 后运行。浏览器测试根据种子自动生成登录和复验所需的验证码。

```bash
pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real business' --headed --workers=1 --retries=0 --trace=off
```

具体输入见 `apps/admin/keylo-e2e/real-org-browser.ts` 和 `apps/admin/keylo-e2e/real-business-browser.ts`。不要将凭据、验证码或数据库连接信息写入仓库。人工系统桌面操作和生产环境未执行。本轮未验证完整 Compose 部署、CI、发布或联合交付包，也未进行性能压测。

### 阶段 05D 文件、任务和审批配对

Keylo 配对提交为 [`eade83f196ac6958aaa34768eba4bbab13a61381`](https://github.com/bruceblink/Keylo/commit/eade83f196ac6958aaa34768eba4bbab13a61381)。OpenAPI 版本为 `1.5.0`，文件 SHA-256 为 `fb318f8ee506463158afc63f6b7a24b92d95502850218105e8607f960f58c42c`。最新迁移版本为 `20261227170000`。Console 配对代码提交为 [`4ef6a4b8325e328defff93b80579800ec8877a39`](https://github.com/bruceblink/keylo-console/commit/4ef6a4b8325e328defff93b80579800ec8877a39)。

Console 通过 `/api/v1` 直接接入组织文件、字典导入导出任务和公告审批。文件页面支持上传和下载。字典页面先预检 CSV，再由用户确认创建导入任务。任务页面显示处理状态、失败原因和结果，并按权限提供取消或下载。审批流程支持保存指定审批人、发布版本和停用。公告需要审批时，申请人确认后提交当前草稿的强 ETag。指定审批人处理待办，申请人执行已批准的发布。写入沿用会话权限、二次验证、操作 ID 和回执查询。

本机测试使用 Docker `postgres:17-alpine` 17.12，监听 `127.0.0.1:55432`。使用独立 `keylo04_` 隔离库、合成账号和受限数据库运行角色。单一 Console 实例通过 5173 连接 2345 的 Keylo 服务。真实浏览器测试只访问本机同源地址。安装和业务测试的凭据及 TOTP 种子仅在当前进程安全提供。

先按上文的安装与业务准备步骤创建隔离环境和合成账号。设置 `KEYLO_E2E_REAL=1`、`PLAYWRIGHT_CHANNEL=chromium` 后，在 Console 仓库运行

```bash
pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real installation and session' --workers=1 --retries=0 --trace=off
pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real business approvals' --workers=1 --retries=0 --trace=off
pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real business files and jobs' --workers=1 --retries=0 --trace=off
```

安装与会话、审批、文件与任务测试在无界面 Chromium 中各通过 1 项。审批测试覆盖指定成员、流程发布、公告提交、审批人二次验证、申请人执行和已发布公告。文件与任务测试覆盖 CSV 上传、预检、导入、导出、下载及普通成员访问限制。此前文件任务测试的问题已修复，最终无界面复验通过。有界面测试此前未通过，尚无该模式的通过证据。

05D 本机单实例配对浏览器验收通过。CI、生产部署、联合交付包和性能压测均未验证。

### 2026-12-26：阶段 05D 最新版本有界面浏览器复验

本次复验独立于先前无界面浏览器记录。实际被测 Keylo 提交为 [`8fd2ee418f3b1b395feb1dc4011f6df0e3d109ea`](https://github.com/bruceblink/Keylo/commit/8fd2ee418f3b1b395feb1dc4011f6df0e3d109ea)，Keylo Console 提交为 [`43352fa7f1225579b82b85afe6c9956de5df61e0`](https://github.com/bruceblink/keylo-console/commit/43352fa7f1225579b82b85afe6c9956de5df61e0)。OpenAPI 1.5.0，文件 SHA-256 为 `fb318f8ee506463158afc63f6b7a24b92d95502850218105e8607f960f58c42c`，67 个操作、103 个数据结构。实际解析产品路由注册表与 OpenAPI 的操作 ID、方法和路径，67/67 完全一致。

前端使用 macOS ARM64、Node.js 26.15.1、pnpm 12.30.1、Playwright 1.66.1 和**真实有界面 Chromium 161.0.8219.4**。独立工作副本执行 `pnpm install --frozen-lockfile` 通过。后端在 Linux ARM64 隔离构建容器中使用 Rust 1.100.1 执行 release 构建，通过仓库固定 Cargo.lock，不复用旧目标二进制。实际后端二进制 SHA-256 为 `00b64f72c9086bc0015d90f99e809847fbae092e022ad01aea213a51312fe49a`；业务准备测试二进制 SHA-256 为 `f697805ca85771c83e69ea2a288f104131ea1fffb0ff3a03fe1ae235bed79d7f`。

数据库使用独立 Docker `postgres:17-alpine` 17.12 新实例，随机合成库名遵循 `keylo04_` 加 32 位十六进制规则。PostgreSQL、后端及业务准备程序共享专用 Docker 网络命名空间，数据库只监听该命名空间内的 `127.0.0.1:55432`，原测试地址和库名校验未修改。宿主只映射一个新分配的回环端口供独立 Vite 代理使用；Vite 使用另一新回环端口，通过 `KEYLO_API_ORIGIN` 和 `KEYLO_E2E_BASE_URL` 固定配对地址。没有使用已有宿主服务、数据库或真实账号。

迁移身份按仓库 Compose 的初始化定义使用专用数据库超级用户，仅执行迁移；运行身份不使用该权限。实际 SQLx 连接和迁移记录核对通过，113 项成功，最高版本 `20261227170000`。运行角色为非数据库属主、`NOSUPERUSER`、`NOBYPASSRLS`。安装前使用健康与初始化接口检查，安装完成后真实 readiness 返回成功。全部凭据与多因素种子仅为专用合成数据，在测试进程内提供。

Keylo 构建及业务准备命令如下。业务准备必须在真实浏览器安装成功后执行，不复用失败数据库。

```bash
cargo build --release --locked --bin keylo
cargo test --release --locked --test real_keylo_console_business_fixture --no-run
cargo test --release --locked --test real_keylo_console_business_fixture \
  prepare_keylo_console_business_fixture -- --ignored --exact
```

本次第三条命令由已编译的对应测试二进制直接执行，结果 1 项通过（0.54 秒）。Console 在 `apps/admin` 下使用 `KEYLO_E2E_REAL=1`、`PLAYWRIGHT_CHANNEL=chromium` 和对应合成账号，按顺序运行以下三项，均退出 0，无重试或跳过：

```bash
pnpm exec playwright test -c playwright.keylo.config.ts --project=real \
  --grep 'real installation and session' --headed --workers=1 --retries=0 --trace=off
pnpm exec playwright test -c playwright.keylo.config.ts --project=real \
  --grep 'real business approvals' --headed --workers=1 --retries=0 --trace=off
pnpm exec playwright test -c playwright.keylo.config.ts --project=real \
  --grep 'real business files and jobs' --headed --workers=1 --retries=0 --trace=off
```

- 安装与会话 1/1 通过，测试耗时 1.4 秒；覆盖安装、登录、会话刷新、个人账户、窄屏导航及退出。
- 审批 1/1 通过，测试耗时约 1.1 分钟；覆盖指定审批人、草稿保存、流程发布、直接发布拒绝、提交、真实多因素验证、审批人批准、申请人执行以及流程停用。
- 文件与任务 1/1 通过，测试耗时 10.2 秒；覆盖 CSV 文件上传、字典导入预检、确认、结果核对、导出下载和普通成员访问拒绝。

最终单次配对中三项真实有界面测试全部通过。早期准备尝试分别因容器临时目录不可执行、迁移身份误用、安装前 readiness 尚未完成及组织名称未满足原测试程序的固定前置条件而停止；均未通过修改业务测试或放宽断言处理，失败库全部弃用。本次最终测试结束后专用容器和网络清理核查均为零残留。此次只覆盖上述本机隔离配对范围，不等同完整 Compose 部署、生产、发布、全量 CI 或性能压测，不包括阶段 06 功能实现。

每阶段先定义用户任务、输入输出、错误和权限，再编写可复现测试。使用合成账号和组织验证权限撤销、跨组织拒绝、重复写入、版本冲突和服务中断。涉及页面时在真实浏览器验证桌面、移动端、键盘和中英文。记录两仓提交、接口摘要、迁移版本、命令、结果和未验证项。

## 4. 版本与交付

Keylo 更新业务定义、权限、迁移和测试。Console 使用配对提交中的 OpenAPI 校验客户端并更新页面。两仓按配对版本交付。接口或权限发生变化时，同步更新规格、客户端和测试，记录新的配对版本。版本不匹配时停止业务写入，显示升级提示。

联合交付记录 Keylo 提交、Console 提交、OpenAPI 摘要、迁移版本和静态资源摘要。Keylo 后端包支持独立运行。前端静态资源可由同源网关或 Keylo 的联合包提供。发布前检查探针、登录、权限、业务操作和恢复。

切换前备份数据库与配置，核对在途任务并停止相关写入。回退时先核对版本与数据可读性，保留已执行操作的回执和审计。需要恢复备份时先在独立环境验证数据与恢复范围。正式部署和发布按各仓库要求执行。
