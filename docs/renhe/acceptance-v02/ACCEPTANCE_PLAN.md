# Renhe V0.2 独立产品验收计划

## 范围与结论约束

- 验收对象：`feat/renhe-matching-v02` 的未提交工作区，HEAD `edee1fb4fe11ad4d7f814d1d9fcee8601f1c6848`。
- 本轮只增加本目录的独立验收文档和数据初始化脚本，不修改匹配、地图、导航、地图数据或已有演示脚本。
- 不提交、合并、推送，不运行 seed，不切换其他 Agent 的分支，不覆盖仓库 `data`。
- 浏览器操作与 API 只读核验分别记录；单元测试不能替代产品验收；建立对接关系不等于现实履约。
- 全部身份、联系方式、地点后缀、项目经历均为虚构。不得换成真实联系方式。

## 实际前置审计

| 项目 | 实际结果 |
|---|---|
| 会话起始目录 | `C:\ws\wait_for_initialize_and_rename`，不是 V0.2 分支 |
| V0.2 Worktree | `C:\Users\Caesa\.codex\worktrees\renhe-v02\wait_for_initialize_and_rename` |
| 分支 / HEAD | `feat/renhe-matching-v02` / `edee1fb4fe11ad4d7f814d1d9fcee8601f1c6848` |
| 已有实现 | 工作区有大量未提交 V0.2 修改和未跟踪文件；均保留，不回退、不重置 |
| 原预览 | `127.0.0.1:3102` 可访问；使用另一临时目录，未停止、未复用 |
| 独立验收预览 | `127.0.0.1:3103`，先设置 `RENHE_DATA_DIR` 后启动 |
| 隔离数据 | `%TEMP%\renhe-acceptance-v02`；仓库 `data` 在验收前后均不存在 |
| 原始数据哨兵 | 原 `3102` 快照验收后 SHA-256 `E3FE1BDA945AFFA6C8C79AA783B08A2BAF8A6E74A0BC9C8A4D15DB531BA205EB`，最后修改时间仍为 `2026-12-09T09:52:17.7612291+08:00` |
| 协作边界 | `scripts/renhe/**` 和匹配代码已有租约；新增内容仅位于未被该租约覆盖的 `docs/renhe/acceptance-v02/` |

## 方法

1. 初始化 22 个虚构人物及 17 条候选条目，五组互不混用。
2. 五个发起者均通过真实页面四步发布，而非把已成立的推荐结果当作证据。
3. 候选人资料由隔离脚本预先建立，模拟已经提交参与意愿、兴趣、角色和能力的候选人；候选侧也实际进入页面确认收到的申请。
4. 在推荐页检查可见候选、排序、真实理由、待确认条件和联系方式。
5. 用同一渲染页面的隔离只读 API 检查被隐藏候选的 `blockedBy`；不把这一步称为浏览器显示过滤原因。
6. 完成申请、对方人工确认、人数/资源状态、联系方式、退出、撤回和再申请。
7. 检查长表单、空状态、错误反馈、刷新、场景切换和窄屏模拟。

## 时间

本轮首次运行使用 Asia/Shanghai：

- 周六：`2026-12-12 14:00–16:00`。
- 周日：`2026-12-13 14:00–16:00`。
- 周三：`2026-12-16 16:00–18:00`。

初始化脚本会自动选未来一周内的周六、周日和周三，过期后可重新运行；请从 `acceptance-ids.json` 读取新时间，不要照抄本轮旧日期。

## 可重复环境

在 V0.2 Worktree 根目录执行。此环境没有全局 `pnpm`，使用 Corepack；已有全局 pnpm 时可省略 `corepack`。

```powershell
Set-Location 'C:\Users\Caesa\.codex\worktrees\renhe-v02\wait_for_initialize_and_rename'
corepack pnpm exec tsx docs/renhe/acceptance-v02/initialize-data.ts "$env:TEMP\renhe-acceptance-v02"
```

```powershell
$env:RENHE_DATA_DIR = "$env:TEMP\renhe-acceptance-v02"
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3103
```

生产模式启动要求已有匹配的 `pnpm build` 产物。需要重建时，先在**另一个 PowerShell 进程**执行 `corepack pnpm build`；服务进程仍在使用初始化时设置的数据目录。不要把带有另一数据目录的环境变量复用到新终端。

浏览器打开 `http://127.0.0.1:3103/match`。若 3103 被占用，先核对进程，不能直接终止别人的服务；可选择新端口并同步修改文档中的访问地址。

### 重置

1. 只停止本次 3103 验收服务，确认不是别人的进程。
2. 再运行初始化命令。脚本只接受末级目录名严格为 `renhe-acceptance-v02` 的显式路径。
3. 空目录或有 `.acceptance-v02` 标识的目录才可写；无标识的非空目录会被拒绝。
4. 初始化会重置**该专用目录**的快照，不能把它指向仓库 `data` 或原预览目录。

### 身份切换

首页右上“切换身份” → 选择完整显示名称。身份 ID 保存在浏览器 `renhe-profile-id`；它是可伪造的演示机制，不是登录。避免在同一浏览器并发扮演多人，按顺序切换。

## 证据分级

- **观察事实**：实际页面文本、按钮、截图、状态变化和隔离 API 返回。
- **代码推断**：仅在报告明确指出时用于解释原因，不替代操作证据。
- **未验证**：真实校园用户、可信账号、履约、长期成员管理、实际可达、真实手机设备、外部模型与大规模并发。
