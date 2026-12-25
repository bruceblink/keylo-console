# CI 耗时审计与并行验收优化

2026-12-25。基准候选 `08ff9e5167eae8c129974eb4af4c812e2b7a3065`，[CI 51804641818](https://github.com/bruceblink/keylo-console/actions/runs/51804641818)。

## 实测瓶颈

- 初始化真实服务：16 秒；冻结 pnpm 安装：9 秒；固定打印资源：2 秒；文件引擎准备：27 秒；静态检查：21 秒。
- 全量单测：361 秒（6 分 01 秒），是明确瓶颈。CI 当时尚未结束，浏览器/E2E 于单测后 15:16:18 UTC 才开始，至 15:22:59 仍在执行。总耗时尚未最终确认，不把估计当测量。
- 大量独立测试串行执行；派生项目缺少上游模板矩阵，原逻辑对纯浏览器测试改动也执行全量后端资源构建和根单测。
- 小于几十秒的冻结安装和静态检查不是当前首要优化对象；不使用不受验证的缓存替代真实测试。

## 实施

1. 根单测按 Vitest `--shard=1/2`、`--shard=2/2` 分为两个独立 GitHub Runner。每个分片保留两个 worker、独立 PostgreSQL 和 Valkey、真实文件引擎与固定打印资源。只在首分片运行唯一的秘密扫描、静态、迁移一致性、Cedar、代理工具、真实 Go/Rust 引擎单测、打印样例、发布镜像以及部署恢复检查；其他分片准备运行时依赖而不重复上述验收。实际 setup 费用增加，目的为缩短关键路径，不关闭隔离或降级测试。
2. Pull Request 的 Browser Mode 与端到端测试独立于后端分片运行，仍调用现有验证规划器。Workflow 或 CI 规划脚本变化强制全量 Browser Mode 和 E2E，以真正验收新执行机制。安装 Chromium 时仅当明确选择完整 chromium channel 才使用 `--no-shell`，避免额外下载无用 headless shell。
3. 模拟后端的 CI E2E 提高到两个独立 Playwright worker；明确配置真实 `E2E_BASE_URL` 时保留单 worker。依赖的登录 setup、重试与所有原测试保持；不打开测试文件内全面并行。
4. 最窄范围快路径仅接受新增或修改浏览器 / E2E 测试源码（可混合 docs 下纯 Markdown）。根 Vitest 配置本来不收集浏览器测试与 E2E。运行静态、浏览器/E2E 影响选测、迁移/DDL/Cedar 静态合同；此类变更不执行无关后端单测、原生引擎或打印资源。未知路径、删除、生产代码、测试基础设施、配置、依赖、CI 规则以及损坏或缺失 diff 均保守走原完整范围。
5. 保留原 `check` 检查名称，作为所有适用并行工作的汇总门禁。任何核心失败、取消或缺失都失败；PR 的 UI 必须成功。主线 push、定期及发布事件遵循原 UI 适用范围，要求 UI 正确跳过而非伪造通过。不要修改分支保护。纯文档路径过滤保持。

依据：[GitHub Jobs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-jobs)、[Vitest performance / sharding](https://vitest.dev/guide/improving-performance.html)、[Playwright parallelism](https://playwright.dev/docs/test-parallel)。

## 本地证据与退出门禁

- 相同 Vitest 配置实际枚举 221 个单测文件，第一分片 111、第二分片 110，两片无交集，合并完全覆盖；无遗漏、无重复。文件枚举不是测试通过。
- 2 worker 模拟 E2E，部门、编辑器、分页、API 恢复四类代表性场景及登录 setup 实际 17/17 通过，共 22.2 秒（macOS ARM64）；不能据此宣称整个 Linux E2E 已通过。
- CI 规划器四项正反例通过（纯测试快路径、未知/基础设施等完整回退、损坏 diff 回退、CI 工作流改变强制完整 UI）；actionlint 1.7.12 检查工作流通过；执行实际汇总 shell 的 64 个事件/状态组合，只有所有适用结果成功才通过。完整静态检查 8/8 成功（原测试文件有一项非阻塞可选链警告）。
- 远端新候选必须完成两个独立单测分片、实际 Browser Mode 与 E2E 和汇总门禁；比对同范围、完整结果及实际 Run 关键路径与 runner 总耗时。不提前宣称具体缩短比例。若内存、隔离、测试覆盖、E2E 并行不稳定，修复或回退并行策略而非删除有效用例。

优化分阶段保留后续研究：使用真实 CI 记录评估 shard 时长分布、构建资源重复成本、公共包分割、E2E 选测与可靠缓存。不引入未经验证的更多并行度。
