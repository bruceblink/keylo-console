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

## 视口边界与详情焦点复验

- [#2 串行 CI 51810076693](https://github.com/bruceblink/keylo-console/actions/runs/51810076693/job/160172796002)：E2E 244 passed、1 failed；[并行 #3 的浏览器 job](https://github.com/bruceblink/keylo-console/actions/runs/51810115865/job/160172919263)：243 passed、1 failed、1 flaky。两次 CI、共四次失败均在 1024px viewport 观察到 `documentElement.scrollWidth=1014`，此前断言错误地要求精确等于 1024。根样式使用 `scrollbar-gutter: stable`，保留的布局宽度与名义视口宽度不一定相等。
- 修正为同一次浏览器求值的严格收敛谓词：根 scrollWidth 不超过实际 clientWidth，面板宽度等于 512px，内容右边缘与面板左边缘严格相邻，面板右边缘不超过根布局右边缘；不增加像素容差、固定等待或默认超时。其他既有拖拽、边界、宽高与草稿断言不变。一个 Mac 并行压力回合在 resize 后、原一次性测量中读到瞬时 scrollWidth=1397、clientWidth=1024；仅观测 DOM 数值，未测得呈现帧，不将布局收敛认作视觉无闪动证据。
- 同一 #3 job 中审计详情 Escape 首次未关闭但重试通过。现有 Base UI Sheet 设置 `initialFocus={false}`，真实 Mac 用新增焦点契约复验旧代码，在详情已显示后 5 秒仍无法观察焦点进入抽屉；没有将 Mac 原始旧 smoke 的 10 次通过误记为 Linux flake 复现。详情抽屉在 Base UI 实际打开完成回调中，经当前 open、已连接、可见、DOM `data-open`、无已开启嵌套抽屉和焦点尚未进入的检查后，将焦点交给抽屉本身；保持 default focus lint、`initialFocus={false}`、禁止自动聚焦输入及既有关闭后焦点归还，不使用任意 sleep 或全局 Escape 拦截。
- 真实 Chrome macOS ARM64：全部浏览器测试 60/60（包括新增内部控件焦点保留、Escape、焦点归还以及原表单错误和几何断言）；最终三类定向用例覆盖 AI 面板拖拽/固定、审计详情 Smoke、审计连续导航与焦点；使用 Node 26.15.1、pnpm 12.30.1，两个 worker、每类 10 次、无自动重试，共 31/31（含登录 setup）通过，55.7 秒。TypeScript 检查、针对性 lint（保留一个原已存在的无关可选链 warning）、格式和 Git diff 检查通过。Linux 完整 CI 仍待候选精确提交验收。
