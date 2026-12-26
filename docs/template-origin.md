# 模板初始化来源

- Upstream: https://github.com/zhe-qi/verluma
- Baseline commit: 6637debbac8b41b511524a43cfc7e9abe1b9975b
- Baseline tree: 8bc0f1c05c3ec2bb46c0981b4cec75de2302fec3
- Clean source: yes (verluma.lock sourceDirty=false).
- Official generator: pnpm template create --out ../keylo-console --preset full
- Official rename: pnpm rename keylo-console and lock refresh, followed by frozen-lockfile install.
- Full initial module set preserved: AI, approvals, departments, exports, external, imports, ops, printing.
- Upstream Node engine >=26; initialization used Node 26.15.1 and pnpm 12.30.1.
- Upstream MIT and third-party notices unchanged. No production credentials, private repository code or internal research material copied.

The initial template deployment preset is redis + external object storage, not an approved final production topology. The generated initial SQL is appropriate to new installations; it is not an upgrade plan for existing databases. No actual external product integration has been verified in this initialization.

## 维护派生工程

项目源自 [Verluma 固定提交](https://github.com/zhe-qi/verluma/commit/6637debbac8b41b511524a43cfc7e9abe1b9975b)。保留 `verluma.lock`，按需检查和采纳上游修复。

### 选择性采纳上游修复

```bash
pnpm verluma updates --json
FIX_ID=rename-upstream-links
pnpm verluma patch "$FIX_ID" --json
```

将示例 `FIX_ID` 换成查询结果中可用的修复 ID。按输出的 `next` 应用补丁。解决冲突并完成重建后运行 `pnpm verluma patch "$FIX_ID" --verify`。通过后运行 `pnpm verluma patch "$FIX_ID" --accept` 更新锁文件。

### 比对单个文件的上游修复

```bash
export VERLUMA_UPSTREAM=../verluma
git -C "$VERLUMA_UPSTREAM" fetch --tags origin
pnpm verluma diff apps/api/src/shared/scope-sql.ts
```

比较起点来自 `verluma.lock`。可用 `--base` 和 `--to` 指定比较版本。工具保留工作树和暂存区内容。
