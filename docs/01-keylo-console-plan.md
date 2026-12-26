# Keylo Console 统一开发计划

## 1. 产品与职责

Keylo 是主品牌。Keylo Console 是面向管理员和成员的 React 管理台。两个仓库共同设计和交付产品。Keylo 维护 Rust 服务、业务规则、认证授权、PostgreSQL 数据、后台任务和唯一的 API 定义。Console 维护页面、交互、文案和浏览器客户端。

统一接口使用 `/api/v1`。Keylo 的 [OpenAPI](https://github.com/bruceblink/Keylo/blob/main/docs/design/keylo.openapi.json) 是接口定义来源。[API 设计](https://github.com/bruceblink/Keylo/blob/main/docs/design/01-keylo-console-api.md)、[产品域设计](https://github.com/bruceblink/Keylo/blob/main/docs/design/02-keylo-product-domains.md)和[后端开发计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/08-keylo-console-integration.md)定义服务职责与验收。页面设计见[产品与交互设计](02-keylo-console-product-design.md)和[品牌规范](brand-spec.md)。

阶段 02 的产品入口直接访问 Keylo Rust API。前台运行 `pnpm dev` 或后台运行 `pnpm dev up` 时，默认使用 5173。开发代理将同源 `/api/v1` 按原路径转发至 `127.0.0.1:2345`。端口被占用时启动失败。旧 Node 服务仅供显式参考。生产目标由 Rust 服务和静态资源组成，前端构建使用 Node.js 和 pnpm。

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

每阶段先定义用户任务、输入输出、错误和权限，再编写可复现测试。使用合成账号和组织验证权限撤销、跨组织拒绝、重复写入、版本冲突和服务中断。涉及页面时在真实浏览器验证桌面、移动端、键盘和中英文。记录两仓提交、接口摘要、迁移版本、命令、结果和未验证项。

## 4. 版本与交付

Keylo 更新业务定义、权限、迁移和测试。Console 使用配对提交中的 OpenAPI 校验客户端并更新页面。两仓按配对版本交付。接口或权限发生变化时，同步更新规格、客户端和测试，记录新的配对版本。版本不匹配时停止业务写入，显示升级提示。

联合交付记录 Keylo 提交、Console 提交、OpenAPI 摘要、迁移版本和静态资源摘要。Keylo 后端包支持独立运行。前端静态资源可由同源网关或 Keylo 的联合包提供。发布前检查探针、登录、权限、业务操作和恢复。

切换前备份数据库与配置，核对在途任务并停止相关写入。回退时先核对版本与数据可读性，保留已执行操作的回执和审计。需要恢复备份时先在独立环境验证数据与恢复范围。正式部署和发布按各仓库要求执行。
