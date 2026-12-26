# Likanug Console：统一账号、设备与跨产品数据同步

> 历史路线参考。当前开发顺序、接口和交付范围见[统一产品实施计划](01-keylo-console-plan.md)。以下记录保留供核对原方案和历史证据。

状态：v0.7 独立研究候选（2026-12-25）。本文件定义下一阶段的范围和验收条件，不宣称已上线统一登录、设备管理、同步服务或任何生产接入。

## 1. 产品定位

Likanug Console 的默认产品是基于 Verluma 的功能完整、现代化 Web 管理平台。本文仅探索可选的跨产品账号、数据同步和设备连接方向，不改变整体产品主线、完整后台或现有界面。面向独立开发者、小型团队和多设备用户，提供统一账号入口、应用目录、授权设备、可选同步、跨产品管理与研发证据。

如实际业务需要跨产品账号模块，优先验证 Verluma / Better Auth 作为候选账号体验，优先验证实际端到端协议。Keylo 现阶段是独立高级 IAM、PKI/CA、机器身份与信任产品，仅在业务确实需要时选择；长期按[身份产品化路线](identity-product-roadmap.md)评估普通应用身份的替代与高级能力的选择性迁移，不作为默认身份服务、启动依赖或普通产品必装组件。现有产品保持自己的业务数据库、授权策略、原生界面和独立部署能力。不存在强制登录功能、强制云同步或自动汇聚一切数据。

## 2. 代码事实与待验证能力

- Verluma 已由官方模板生成，来源固定提交 [6637debbac8b41b511524a43cfc7e9abe1b9975b](https://github.com/zhe-qi/verluma/commit/6637debbac8b41b511524a43cfc7e9abe1b9975b)。当前命名迁移候选的 `apps/api/src/infra/auth.layer.ts` 已包含 Better Auth Cookie/Bearer 会话、账号、TOTP、Passkey、审计、可信 Origin 与默认关闭公开注册。
- `apps/api/src/infra/external-oauth.ts` 与 `docs/security.md` 的 OAuth 主要用于受控外部 MCP 助手。当前仅授权码、固定 MCP resource/scope，明确拒绝 refresh grant 和 client secret。目前的授权码、PKCE、资源和 audience 约束不是通用跨产品 OpenID Connect (OIDC) 服务的验收证据。不得直接开放原有管理员 OAuth 路由、把其既有 Bearer 会话当作跨产品 token 或给普通应用管理员权限。
- [Better Auth v1.7.31 固定源码](https://github.com/better-auth/better-auth/tree/4428f08025f4183537a6c29fc924d994a9f974a1) 的 OAuth Provider 具备拟验证的 OIDC discovery、ID Token、nonce、PKCE 及原子 refresh rotation 机制。当前 Console 未验收这些通用产品能力。同一 auth 实例不挂两套冲突的 OAuth Provider 路由；第一实验独立 product-identity profile、外部 MCP 关闭，后续共存需要单一 provider 内按 client、resource、scope、grant 显式隔离。优先采用固定版本的官方插件及独立 product-identity profile，避免自建协议栈；独立 client registry、授权资源与 scope，不移用 MCP 权限。固定插件的退出路径不会自动撤销有 offline_access 的 refresh token，且无状态 JWT access token 不能直接单次撤销；设备退出、应用授权撤销、全局退出的语义必须分别设计和验证。
- 当前 [SyncHub](https://github.com/bruceblink/SyncHub/tree/c6f33f2bc7803e78011a5b9f3051f498e15bdf05) 实际提供独立账号、JWT access/refresh、应用绑定 API key 与应用元数据接口。其现有 JSON collection 替换与版本返回尚不能证明并发条件写或跨账户共享身份。优先评估复用其真实同步数据面，不复制文件服务。
- [LatestNews](https://github.com/bruceblink/LatestNews/tree/de296df70c427be159539793e03f533a9208a96a) 使用独立账号/服务认证与 SyncHub 同步阅读历史、收藏及偏好。现有 SyncHub API key 并不等于 Console 单点登录。
- [KVideo](https://github.com/bruceblink/KVideo/tree/18d3193b991a262bf7afb2612ba2b98941593b75) 有独立账号/会话权限及 SyncHub 元数据代理。现有全服务级同步密钥与真正按当前用户授权的资源语义须独立核查，不能直接通过 Console 扩展到多用户写入。
- 所有项目真实生产身份、同步协议、跨实例、数据恢复、独立部署和原生平台验收仍是后续证据门禁。源码事实不替代实验结果。

## 3. 总体架构与职责

- Control Plane：Project Registry、Application Registry（产品/实例/client ID/协议版本/能力）、授权与设备导航、同步状态、适配器控制及研发证据。其数据归平台。
- Account and Identity：默认以 Verluma / Better Auth 用户体验为核心。一个部署 profile 选定一个权威 issuer；稳定主体使用 `(issuer, subject)`，而不是可变 email/username。已有本地账号只有证明双方控制权后才允许显式链接。不同 issuer 或不同账户不得自动合并。优先隔离验证 Better Auth 官方 OAuth Provider 插件及独立 product-identity profile；不得临时复制认证逻辑或以 Keylo 为强制回退。模板现有注册默认关闭，首阶段使用邀请/合成账号，普通产品注册、验证、找回与账号删除为独立受控功能，绝不自动授予后台角色。
- Sync Control：Dataset Registry、能力声明、版本化契约、用户和设备范围、同步状态与审计；数据面可由经验证的 SyncHub adapter 或独立可裁剪的小型同步模块提供。一个 dataset 在一个部署中只有一个权威写入者，不能同时由 Console 和 SyncHub 写入同一真实数据。
- 产品 API：资源服务自行验证访问 token、当前账户与应用领域权限，保有本地授权、业务模型和存储。Console 不直接读取业务数据库或代理任意操作。Web 和桌面端通过版本化协议接入，不依赖管理台内部 oRPC 对象或其数据库 Schema。
- Standalone：支持本地独立认证/可选连接、关闭同步仍可按产品设计使用；组合部署启用账号联邦和显式 dataset 配置。不要求所有应用都注册或联网、也不要求安装 Keylo、SyncHub 或 AI Runtime。

## 4. 统一登录和设备信任契约

### Web

采用 OIDC Authorization Code + PKCE S256 候选，服务端 BFF 保持会话 cookie HttpOnly、Secure 及合适的 SameSite/CSRF 防护；根据实际 provider 的 discovery、签名与 JWKS 验证 issuer、audience、有效期、nonce、state。前端不保存长期刷新凭据。ID Token 用于用户身份，Access Token 用于资源授权，不相互替代。

### 桌面、移动端与设备

遵循 [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html) 与 [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html)。通过系统浏览器登录，采用 PKCE S256；桌面回环地址需精确匹配 loopback 主机、原始路径与查询，只有端口可按规范动态选择。移动端使用经验证的平台回调机制。禁止内嵌 WebView 采集密码、客户端内置 secret、关闭 TLS 校验或把管理员 cookie 泄漏给任何应用。

设备身份是独立可撤销的安装实例标识，不是硬件指纹或用户身份本身。登录、账户切换、设备解绑、刷新/轮换并发及失效均有明确契约。原生端在目标系统支持的安全存储保存凭据，不能明文降级。退出只影响相应会话和设备；全设备撤销必须显式授权。访问令牌校验、短期过期、撤销传播时限及离线许可需实测，高风险请求还须核实权威会话/设备/授权活动状态，不承诺即时全网退出。

默认采用发行者和客户端的显式注册、最小资源 audience 与 scope、严格回调、token 失效与授权拒绝。普通客户端不能访问后台管理 token、PKI 私钥、CA signer 或全局同步密钥。需要较高保证的服务间调用可选 mTLS/高级身份独立服务，但不阻塞普通产品登录。

## 5. 数据同步契约与安全

允许产品逐个声明可同步的数据集，例如设置、偏好、书签、阅读/观看进度和明确选择的文件元数据。个人文件内容、屏幕截图、系统扫描、进程数据、密钥、真实传输队列、Agent 执行或审批状态不默认上传或跨产品复制。实际文件同步由经授权的独立数据服务完成；继续保留本地或 P2P 工作流。

候选协议（不是已存在的 API）：

- Pull：以账号、应用、dataset、cursor 和协议版本隔离变更流，返回有界分页、下一 cursor 及明确快照身份。失效 cursor 明确要求重新建立快照，不能静默丢记录。
- Push：mutation_id、device_id、dataset、schema_version、operation、base_revision、payload_hash 与 body 绑定。资源服务器从经过验证的 subject 导出 owner，不接受客户端任意 user_id。重复 mutation 与相同内容返回同一收据；同 ID 不同内容拒绝。成功收据和事务写入原子绑定。
- 冲突：条件版本（参考 [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) 的 If-Match 语义），先保证不会丢更新，再按领域决定显式冲突、字段合并、集合合并或经测试的 CRDT。不使用一条通用 last-writer-wins 覆盖所有业务数据。墓碑保留与离线设备重放须具备明确版本与保留期限。
- 客户端：持久 Outbox、原子写入、幂等重放、有界退避、权限撤销停止、断线恢复和账户隔离。只有本地持久写或服务端真实确认才显示对应成功；退出期间未同步状态不应被静默删除。
- 数据归属：用户可选择启用 dataset、查询同步状态、退出连接及本地导出。跨应用共享必须维护独立 schema、许可和 scope，而非因为共享登录就共享业务数据。同步审计不记录原始敏感内容；未验收加密和保留策略前不得上传真实敏感数据。

现有 SyncHub 适合作为优先验证的数据面，其元数据 GET/PUT 以用户、应用、collection 作为主键，整份 JSON 替换。当前 repository UPSERT 无条件覆盖并递增版本。优先继承 [LatestNews 已有删除协议及 v2 参考模型](https://github.com/bruceblink/LatestNews/blob/de296df70c427be159539793e03f533a9208a96a/docs/performance/synchub-deletion-protocol.md) 的 expectedVersion、epoch、operation ID、显式 put/remove/clear 与事务回执约束，补齐独立 SyncHub v2 接口与真实持久层、双设备验收；禁止 v1/v2 混写，绝不以同一个全局 API key 模拟多用户。

## 6. 独立候选试验与验收（非主线先决条件）

1. G0：命名和工程基线，README 明确本定位；远端门禁全部通过前不更名或开始生产接入。
2. G1：项目与应用/实例目录，两种 profile；冻结账号主体、应用身份、设备、dataset 权威、拒绝默认授权与可裁剪边界。
3. 候选 I（身份实验）：实际 provider 能力实验，两个合成客户端（一项 Web BFF、一项 Rust 本机客户端）；测试回调、PKCE、issuer/audience、token、账号链接、重启恢复、撤销、重复刷新、跨账户与未授权拒绝。不得接真实用户或生产。
4. 候选 S（同步实验）：两合成账户、双设备、同一非敏感合成偏好数据集；对照已有 SyncHub 接口做独立 adapter 实验。验证断网、失败、重启、乱序、重复、冲突、墓碑、过期 cursor、越权与数据库事务回执；选择单一数据权威后才能集成真实产品。
5. G2-E：原 GitHub 研发证据连接；不阻断产品连接，也不复制第三方权威状态。
6. G3：按真实契约接入最小 Web 与桌面双端，例如 LatestNews 现有 SyncHub 偏好/收藏的独立合成账户只读影子切片，再考虑 SyncHub Desktop 的独立测试账户，最后在 Siftivra 当前本地主线验收并获得相应阶段授权后考虑 reading state。先只读/影子投影，再逐步允许明确可恢复的同步写入。真实用户存储迁移需另行评估并批准。各产品的原生平台与独立部署保持原有验收门禁。
7. G4–G7：研究和 AVDSE 证据、受控管理、可选 AI 协作与逐产品独立发行。扩展设备审计、版本发现、通知或账号导出需有真实需求与独立契约，不能把平台变成另一套通用 PaaS 或强制执行中枢。

每一阶段必须提供固定源码、可复跑输入、精确提交 CI、真实运行收据、权限负例和故障恢复证据，明确模型、合成/真实与原生平台边界。登录、同步、管理三个域必须分别裁剪和验收。

本方案不要求完整后台先实施统一身份或同步。实际研发顺序以 [完整平台演进路线](platform-evolution.md) 与所有者批准为准。
