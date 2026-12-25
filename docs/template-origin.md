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
