# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo 标志" width="48" height="48">

[English](README.en.md)

Keylo Console 是 [Keylo](https://github.com/bruceblink/Keylo) 的现代化 Web 管理平台。提供统一管理界面、多语言和主题支持，直接连接 Keylo 的业务服务。两个项目独立维护、按版本配对交付。

## 界面截图

当前产品前端实际浏览器渲染（合成演示数据）。

![登录界面](docs/assets/screenshots/sign-in.png)

![管理概览](docs/assets/screenshots/overview.png)

![组织成员](docs/assets/screenshots/organization-members.png)

## 功能特性

- 安装与会话管理、组织与成员、角色与权限、邀请和审计。
- 工作台、字典、参数、公告、文件、导入导出任务及审批。
- 按当前组织及用户权限呈现界面和操作。

具体可用范围见[项目文档](docs/01-keylo-console-plan.md)。旧 TypeScript 服务与其余参考管理功能不属于当前产品交付范围。

## 技术栈

- 前端：TypeScript、React、TanStack、Base UI。
- 工具链：Node.js、pnpm、Vite。
- 后端：Keylo（Rust、PostgreSQL）。

## 部署方式

使用 Node.js 26 和 pnpm 12.30.1。先按[本机开发指南](docs/local-development.md)启动独立 Keylo 服务：

```bash
pnpm install --frozen-lockfile
pnpm dev
```

访问 `http://localhost:5173`。使用 `pnpm build` 构建静态资源至 `apps/admin/dist`。正式部署须由同一 HTTPS 来源提供静态资源和 `/api/v1`；联合部署包仍在开发中。

## 文档

[项目文档](docs/01-keylo-console-plan.md) · [产品设计](docs/02-keylo-console-product-design.md) · [测试指南](docs/testing.md) · [Keylo OpenAPI](https://github.com/bruceblink/Keylo/blob/main/docs/design/keylo.openapi.json)

## 开源协议

[AGPL-3.0-only](LICENSE)。项目源自 [Verluma](https://github.com/zhe-qi/verluma)，保留上游 MIT 和[第三方声明](docs/third-party-notices.md)。网络部署须提供对应版本源码及许可入口。
