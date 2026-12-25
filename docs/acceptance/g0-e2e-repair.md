# G0 端到端失败定位与修复

日期：2026-12-25。当前候选尚待远端 Linux 完整 CI。

## 同范围真实失败

- [串行 G0 CI 51804641818](https://github.com/bruceblink/keylo-console/actions/runs/51804641818/job/160155550083)：浏览器套件之后完整 E2E 242 passed、3 failed，16.2 分钟。失败为 AI 悬浮移动、八方向尺寸调整、站内消息三页错误后的显式重试，均在自动重跑后仍失败。
- [并行候选 CI 51806716884](https://github.com/bruceblink/keylo-console/actions/runs/51806716884/job/160162111220)：两核心分片均成功，浏览器 59 项及 E2E 240 passed、3 failed、2 flaky。相同三项错误在两个 worker 下仍存在；字典恢复游标和审计动画截图观测另有不稳定。汇总 check 正确失败，不是分片漏测或门禁失效。
- 两次浮动面板实测均横向偏移 10 像素，纯高度调整亦漂移。源代码设置根滚动条 gutter 稳定，但计算浮动 fixed right 时混用 documentElement.clientWidth 与实际定位包含块。修复按实际边缘与已解析 CSS right 恢复同一坐标系，原拖拽/八向调整/对边固定断言不降低。10 像素根因仍需 Linux 实际回归证明。
- 通知列表继承全局 503 自动重试，覆盖了既有“失败后显式重试”的业务契约，导致原来测试等不到重试按钮。消息与公告分页明确使用 manual retry，保留全局其他查询的自动重试。
- 字典助手测试先前只等 Mock 收到请求便 reload，仍可能未收到并持久化新游标；现在等待实际 sessionStorage 回执版本，再验证刷新只恢复状态且不覆盖手工草稿。未改变运行时权限、状态协议。
- 审计详情 smoke 原来依赖浏览器可跳过的动画 pseudo-element 快照；改为断言用户可见同一 TraceId、同一行记录、详情开关及焦点归还。真实详情导航用例仍核查重复 ViewTransition 名称。专门视觉验收另行进行。

## 实测和边界

在精确 G0 源码上修复候选，Node 26.15.1 / pnpm 12.30.1：

- Linux Dot 环境：TypeScript typecheck、针对性 lint、纯几何测试 2/2 通过；实际 Chrome 161.0.8219.4 已安装但平台禁止 browser singleton Unix socket，原生 Linux 浏览器未运行，不声称真实 Linux 已通过。
- macOS ARM64：两 worker 模拟端到端 7/7 通过（包括登录 setup；两项 AI 面板、站内消息及公告、字典恢复、审计详情），13.6 秒；纯几何 2/2、针对性 lint 通过。
- 未删除有效业务用例、未放宽几何误差、未跳过完整 CI。运行环境对应结果分开，远端新的精确提交再验证真实 Linux 完整 suite。

## 独立 Excelize 协议竞争修复

- [并行候选 51810115865 核心分片二](https://github.com/bruceblink/keylo-console/actions/runs/51810115865/job/160172919410) 的「缺少终帧」用例报告 `PROCESS_CRASHED`，期望 `PROTOCOL_ERROR`。源代码在 stdin 写入回调报错时直接分类为进程崩溃，未等待真实退出码。
- 写失败时等待 child close，根据退出码区分干净结束但协议不完整与异常退出；已有 deadline、取消和 kill 回收保持生效。新增关闭 stdin 后以 0、3 退出的 1 MiB 大帧负例，不放宽错误码断言。
- macOS ARM64：在旧 process.ts 上运行新增大帧负例，真实复现失败；修复后同组 20 次重复执行全部成功。Go 1.27.5 构建并通过 Excelize helper 测试，完整 TypeScript 协议套件 34/34 通过。仍需远端 Linux 精确提交复核。
