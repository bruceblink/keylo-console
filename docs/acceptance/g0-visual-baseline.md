# G0 Linux 部门表格视觉基线修复记录

日期：2026-12-25。历史诊断与候选修复记录。所有者随后要求审查并剔除无独立价值的像素测试；新的验收策略见 [测试价值审查](g0-test-value-review.md)。此处保留原始失败及诊断证据，不再使用候选 PNG 作为当前 CI 门禁。

## 真实失败及对照

- [候选 CI 51802474437](https://github.com/bruceblink/keylo-console/actions/runs/51802474437/job/160148638956) 精确 head `79536fad2750b4cb486575744f31914fc6179806`，浏览器测试 58/59 成功，唯一失败为 `admin-components.browser.test.tsx` 的“数据表格按成员数排序并呈现排序后的布局”。实际顺序和三个单元格断言全部通过；仅截图断言报告 401 pixels (ratio 0.01)。
- 同一 Runner 对照原 PR base `bd83872ca27b2873d4fcdcc16aa32756907baee7`，使用其自己的冻结锁文件、Node.js 26.15.0、pnpm 12.30.1、Playwright 1.66.1，独立重跑同一测试；同样排序断言正确，截图报告完全相同的 401 像素差异。
- 当前候选与 base 的 PNG 均为 512×177。逐通道解码比较：仅底部边框 19 像素有差异，最大通道差值 2；表头无差异。两幅截图针对旧 reference 产生完全相同的 diff PNG。更早 [CI 51796960589](https://github.com/bruceblink/keylo-console/actions/runs/51796960589) 的实际 PNG 与本次候选 PNG 字节完全相同。
- 当前实际表头背景/字体栅格化与旧参考存在差异，排序、文本、行和布局不变。视觉失败可在未更名主线上重现，因此根因是当前冻结工具链下已存在的 Linux reference 失配，而非命名、许可或产品规划变更。此证据不单独证明某个浏览器依赖是差异的唯一成因。

## 精确证据摘要

以下为原始 PNG 文件 SHA-256：

- 旧 Linux reference：`3a8262132172d5d8f56ea8bcd7b6ab71d1268c5e6cc4b3232048c1783c4d010d`（历史 Git 可回读）。
- 候选实际：`5c948bfe7540eaccd9f424057a879b74a35e962215100c36fc760a82da10f514`（CI artifact 17855596107）。
- 原 base 实际：`94765a7df6d10f120b4031780d15cddb5835a94994e8ee197acf433e8b8601b2`（CI artifact 17854898679）。
- 两者一致的 diff：`5d4f7bc959d8a654aa3246695983ba0e43620c88474d1156f00fe371f01b873b`。
- 对照 artifact 的准确 base 日志 SHA-256：`de538138df3aef940cf591e26aca8927d605295c5bf7eeb1a30418a96964207a`。

## 修复与退出标准

只以两次真实 CI 候选已经字节一致的 actual 刷新 Linux Chromium 的 `department-table-sorted-chromium-linux.png`。Windows、macOS 和其他截图保持，测试源码、排序断言、截图阈值、依赖、产品样式及 CI 门禁均不修改。保留失败时的截图 artifact；完成后移除一次性的同 Runner base 诊断步骤，不删除实际 UI gate。重新运行完整适用 CI；在验收通过之前，不能声称 G0 或产品发布已经完成。
