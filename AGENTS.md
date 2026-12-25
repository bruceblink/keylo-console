# LikanugConsole 开发约定

仓库使用 TypeScript、pnpm、PostgreSQL 18。预发布 API 见[版本基线](docs/versions.md)。

## 核心工程约定

- 保持最小 Diff，优先复用相邻实现。同类用例达到三处再提炼。
- 新增 npm 依赖先确认。修改 TS、lint、format、knip 配置、静态 Cedar 策略及迁移门禁须明确授权。
- 涉及疑似手机号、身份证或真实姓名的字段，先与用户确认加密或脱敏需求。
- 标识符、路径、环境变量和提交前缀用英文。注释、文档、错误提示、Scalar 说明、PG 注释和默认文案用简体中文。
- 编写 Effect 前先安装依赖并完整阅读 `apps/api/node_modules/effect/AGENTS.md`。事务、补偿和并发见[后端写入与中断](docs/ai-workflow.md#后端写入与中断)。
- 遵循 `.oxlintrc.json` 中的 `likanug-console/*` 架构规则：后端禁止裸 `new Date()` / `Temporal.Now`、`Effect.gen` 内 `try/catch`。保持 `logic.ts` / `service.ts` / `repo.ts` 分层边界。完整映射联合类型时用穷举 `switch` 或 `match(...).exhaustive()`。
- 高精度计算统一直接使用 `effect/BigDecimal`，不做二次封装。优先从十进制字符串或 `bigint` 构造，避免用 `number` 做中间运算。除法和舍入须明确业务精度与舍入规则。
- 符号引用和重命名用本地 TypeScript MCP，批量语法迁移用 `pnpm run codemod`。

## 模块边界

- 用 `pnpm run context` 列出领域，`pnpm run context users --json` 查看切片、页面、权限、测试和相关 Skill。
  新增、扩展或排障见[开发流程](docs/ai-workflow.md#按任务选择入口)，业务概念见[领域词汇](docs/glossary.md)。
- 契约用相对路径，输出纯 JSON，日期传 ISO 字符串。`libs/*` 和 API 的相对导入带 `.ts` 后缀。
- 默认单租户。改动认证、数据范围、AI 工具、上传或迁移前查阅[安全不变量](docs/security.md)。
  列表用 `resolveDataScope(actor, action)` 和 `toScopeSql`，单行用 `assertDataScopeAccess(actor, action, target)`。多项必要权限取交集，转授权逐项检查，管理态包含未软删的停用角色。
- 核心通过生成的注册表使用可选模块。增删模块须同步管理台入口，检查未安装场景。
  运行 `pnpm run gen` 更新注册表，`pnpm run gen:check` 校验。权限在各域 `libs/contract/src/domains/<domain>/permissions.ts` 维护，变更后运行 `pnpm run gen` 与 `pnpm --filter @likanug-console/authz authz:sync`；管理台路由和文案变更分别用 `pnpm --filter @likanug-console/admin routes:generate` 和 `pnpm --filter @likanug-console/admin i18n:compile`。
- 派生工程（根目录含 `verluma.lock`）用 `pnpm run verluma updates --json` 查看[上游修复和采纳步骤](README.md#选择性采纳上游修复)。

## 验证

- 可复现缺陷用同一行为断言验证修复前后。连续修复仍失败时保留证据，定位调用链首次偏离点。
- 测试以独立可证伪的用户任务、数据与权限合同、失败恢复及部署验收为目标。移除已证实无独立价值且与真实功能无关的重复像素断言；保留行为、可访问性与可操作布局检查。确有视觉设计要求时单独记录真实截图证据。不得为通过 CI 随意删除有效断言。
- 按实际差异选最小有效验证。仅调整局部间距、颜色、字号、静态文案或注释时，复核差异和编辑器诊断即可。涉及遮挡、响应式、可访问性或交互时验证对应场景。
- 普通改动优先定向测试或文件级 lint。普通管理台源码需要综合检查时用 `pnpm run verify --changed --quick`。浏览器和 E2E 按需选具体用例。已验证且代码未变，收尾、提交时不重复跑。
- 跨模块、认证、权限、数据写入、关键交互、删除或影响不明时，用 `pnpm run verify --changed --plan` 预览，再运行 `pnpm run verify --changed`。有无关改动时显式传入本任务全部文件（含生成物），涉及删除时使用 `--changed`。用 `--explain --json` 查选测原因。
- 指引变更由 verify 检查引用，开发工具变更运行 `pnpm run agent:check`。脚本类型可合并传入 `--scripts`。
- 真实服务、模块组合与定向测试见[测试指南](docs/testing.md)。仅在明确要求、复现 CI 或完整交付验收时运行 `pnpm run check:ci`。

## Likanug Console 项目约束

- 唯一目标：一套维护源，多产品管理端与独立产品 profile；禁止为每一个产品长期维护派生模板分叉。
- 现有模板功能为初始候选；产品集成和裁剪必须绑定实际接口、版本、权限、迁移、依赖闭包和运行证据。
- 平台只拥有自身的管理元数据、会话、授权投影和适配器；各产品的领域数据、最终授权、执行和独立部署归各自服务。不得直接操作其他产品数据库、签名器或私密凭据。
- Keylo OIDC 登录成功不等于原生管理 API 授权；禁止用共享高权限令牌为具名人类代理动作。未确认接口只读或暂缓。
- 遵守 AVDSE：先冻结规格、契约、负例与验收条件，再实现；普通合并审查、确切提交 CI、真实原生/运行验证、权限与数据隔离的证据独立。跳过、模拟、旧提交、未执行不等于通过。不得修复失败门禁而降低验收要求。
- 纯 Markdown/MDX 文档修改不触发无关产品 CI；可执行脚本、Schema、配置、依赖、锁文件和其他实际行为变更仍运行适用 CI。
- 不擅自发布、部署、退役产品功能或扩大权限；不提交真实账户、Token、SSH 私钥、数据库密码或内部研究内容。
- 项目整体采用 AGPL-3.0-only，上游 MIT 与第三方声明必须保留。网络部署必须提供对应版本源码和许可入口。版本基线中的预发布依赖是继承的评估候选，进入生产前须冻结稳定方案或有明确批准的例外。
