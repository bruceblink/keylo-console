# apps/admin/AGENTS.md — 管理后台前端规范

> 本文件遵循全仓简体中文约定，面向管理端页面与公共组件的开发与 AI 协作。

## 技术栈与核心约束

- **框架**：React 19 + Vite 8 + TanStack Router / Query / Table + Tailwind CSS v4 + **Base UI（`@base-ui/react`）**。
- **React Compiler 已全局启用**（[vite.config.ts](vite.config.ts) 中经 `babel({ presets: [reactCompilerPreset()] })` 挂载）：
  - 性能优化交给编译器：**不要再为性能手写** `useMemo` / `useCallback`；仅在确有跨组件引用稳定性需求（如传给编译范围外的第三方库、或作为外部订阅的依赖项）时才保留，并写明中文原因。
  - 需要让编译器跳过某个函数时，在该函数体首行加 `'use no memo'` 指令并写明中文原因，不要靠改构建配置绕过。
  - 组件必须保持纯函数语义：render 期禁止改 ref / 改 props / 写外部可变状态，否则编译器会静默 bail out（该组件退出优化，但不会报错）。
- **严禁引入 Effect / Axios / Radix UI**。按[统一产品实施计划](../../docs/01-keylo-console-plan.md)通过统一 Keylo HTTP 客户端和会话入口访问 `/api/v1`。页面和组件禁止手写 `fetch`。S3 预签名上传保留直传方式。
- **强类型权限**：写操作按钮和敏感区域使用 `<Can permission="..." />`。入参必须符合按 Keylo 统一接口定义维护的权限类型，禁止传入任意字符串。服务端必须检查每次请求的主体、组织和权限。
- **错误与表单回填**：表单提交与异步操作失败统一处理。将后端 `issues` 回填到 `TanStack Form` 字段。按 `code` 展示可执行的处理方式，在提示中提供复制 `request_id` 的入口。
- **界面与美学骨架**：
  - 按场景在[管理台组件清单](component-manifest.json)查找导出名、`@/` 导入路径和实际调用。示例路径相对 `apps/admin`，用 `anchor` 定位调用。带筛选、响应式工具栏和详情抽屉的列表参考[用户管理页](src/features/system/users/index.tsx)与[用户会话抽屉](src/features/system/users/user-sessions-drawer.tsx)。
  - 优先复用 3 套透明骨架：`ListPageShell`、`DetailDrawerShell`、`DashboardShell`。列表查询状态用 `getListQueryState(query, itemCount)`；关键词筛选与分页联动时用 `useKeywordPagination()`，跨页勾选用 `updateSelectedIds`。
  - 新增页面按 [管理台 CRUD Skill](../../.agents/skills/admin-crud-page/SKILL.md) 接入路由与加载骨架。列表用 `useListTable` 提供显示设置，路由加载时统一显示通用占位，业务控件和列只在真实列表定义。
  - 严禁硬编码 `#hex` 颜色，统一使用 [theme.css](src/styles/theme.css) 的 OKLCH 语义令牌。
  - 数字、金额、ID 与时间统一使用 `tabular-nums` 与 [formatDateTime](src/lib/format-date.ts)。
  - 管理台通过 Paraglide JS v3 输出静态界面文案。在 `messages/zh-CN.json` 维护简体中文原文，在 `messages/en.json` 同步英文与同名参数。预置名称和默认错误按稳定键翻译。编辑表单、用户自定义内容和原始诊断保留原值。
  - 浮层（Dialog / Sheet / AlertDialog）使用 `initialFocus={false}`。`likanug-console/no-default-focus` 拦截浮层内开启自动聚焦的写法，普通页面可按需聚焦。
- **黄金样板**：新增业务模块优先参考 [src/features/_example/index.tsx](src/features/_example/index.tsx) 与 [src/features/system/audit-logs/index.tsx](src/features/system/audit-logs/index.tsx)。
