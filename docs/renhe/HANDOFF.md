# Renhe V0.2 交接

日期：2026-12-09。

## 当前交付位置

- 分支：`feat/renhe-matching-v02`
- 起点：`edee1fb4fe11ad4d7f814d1d9fcee8601f1c6848`
- 工作目录：`C:/Users/Caesa/.codex/worktrees/renhe-v02/wait_for_initialize_and_rename`
- 本次仅在独立工作目录开发，不提交、合并或推送；原 3000 服务不切换到此版本。
- 远程 fetch 曾因连接重置失败；不声称本次基准是远端最新提交。

## 新增能力

- 集中场景映射与三种策略：供需、共同意愿、组织与角色适配。
- 组织策略的兴趣、角色、能力互补三个子模式，必要条件先过滤。
- 集中稳定标签、别名、自定义兴趣/技能与可选自报能力证据。
- 原四步发布中的场景化字段；结果展示真实理由、角色、标签和待确认条件，不展示内部总分。
- 同机会同人去重、原子接受、资源数量/角色占位、撤回、退出、取消与释放。
- 快捷推荐只发申请，仍需对方人工接受。
- 原子单 JSON 快照及旧三文件读取迁移。
- 五子场景隔离演示及演示数据不覆盖回归。

## 主要改动路径

| 范围 | 路径 |
|---|---|
| 模型、标签、适配 | src/matching/strategy-types.ts、taxonomy.ts、spec.ts、item.ts、profile.ts、interest.ts、views.ts |
| 策略 | src/matching/scenes/templates.ts、scenes/index.ts、engine.ts、strategies/* |
| 业务与存储 | src/matching/service.ts、store.ts |
| API | src/app/api/profiles、items、interests，新增 interests/[id]/withdraw |
| 页面 | src/app/match/edit.tsx、publish.tsx、results.tsx、page.tsx、home.tsx、structured-fields.tsx、matching-summary.tsx |
| 测试 | engine、golden、loop 回归及 strategies、taxonomy、service-v02、demo-isolation、review-v02 新增测试 |
| 演示 | scripts/renhe/demo.ts 修隔离；scripts/renhe/v02-demo.ts 新增 |
| 说明 | 本目录技术、测试和代码审查报告 |

最终完整清单以 `git status --short` 与 `git diff --stat` 为准，新增未跟踪文件也要纳入评审。地图、导航、地图数据和全局样式不在本次修改范围。

## 运行与演示

在上述独立工作目录中：

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm exec tsx scripts/renhe/v02-demo.ts
pnpm dev --port 3102
```

打开 `http://localhost:3102/match`。3102 是本次独立联调端口，不覆盖原地图和匹配的 3000 服务。若端口已经占用，先核对进程，不能直接终止别人的服务。

V0.2 命令行演示使用自己的临时目录，依次走借物、羽毛球、摄影社普通成员、宣传设计、ROS2 项目，全部经过 pending 和人工接受；不会给网页留下演示数据。不要为了演示运行会覆盖已有 data 的 seed。网页可创建虚构个人卡和条目，或由负责人明确选择独立演示数据目录。

## 验证状态

已实际运行：基线109项通过；最终全量158项通过（包含9项独立审查回归），失败0、跳过0；类型检查和生产构建退出0；真实HTTP五子场景、退出和非法字段边界通过；浏览器发布/推荐/申请/撤回及最终页面复验通过，未捕获error日志。构建保留原有语义动态依赖警告。详见 [测试报告](MATCHING_TEST_REPORT.md)。

## 需要负责人决定

1. 真实账号如何认证，旧演示 ID 如何迁移；当前 x-profile-id 仍可伪造。
2. 新请求不传 matching 的兼容窗口保留多久。
3. 意愿/投入未知的候选是否继续允许人工对接，何时要求补齐。
4. 招募名额不含发布人的现有语义是否符合各场景。
5. 资源类别、完整时间、归还/履约和长期组织成员退出的产品规则。
6. 哪些场景优先收集质量反馈；是否有证据值得启用 BGE。
7. 何时需要独立团队管理或多主机事务存储。

能力、经历与资源均为自报，推荐不是核验。当前没有全局团队组合、自动补位、真实预约接入和匹配质量提升的效果证据。

## 当前预览

最终生产构建正在 `http://127.0.0.1:3102/match` 预览，数据目录为 `C:/Users/Caesa/AppData/Local/Temp/renhe-v02-verification/preview-final-data`。只有虚构的“V0.2 发起人/参与者”，可切换身份查看五种匹配场景与关系。该服务没有替换原3000服务，临时目录不是部署依赖。

若重新启动预览，请在工作目录先设置自己的空或备份后的 `RENHE_DATA_DIR`，再执行 `pnpm start --hostname 127.0.0.1 --port 3102`。此目录在模块加载时绑定，修改环境后应重启服务。日常开发可使用前述 `pnpm dev --port 3102`。

协作决策记于 `pheromone/packets/gdc-20261209-001.yaml`，仅在本工作分支更新ACTIVE；未改William租约。集成前需协调路径占用；未获得提交/合并/推送授权，因此全部修改保持未提交状态。

## 最终文件清单

共 45 个新增或修改文件，全部未提交：

```text
pheromone/ACTIVE.yaml
scripts/renhe/demo.ts
src/app/api/interests/random/route.ts
src/app/api/items/[id]/state/route.ts
src/app/api/items/route.ts
src/app/api/profiles/route.ts
src/app/match/edit.tsx
src/app/match/home.tsx
src/app/match/page.tsx
src/app/match/publish.tsx
src/app/match/results.tsx
src/matching/engine.test.ts
src/matching/engine.ts
src/matching/golden.test.ts
src/matching/interest.ts
src/matching/item.ts
src/matching/loop.test.ts
src/matching/profile.ts
src/matching/scenes/index.ts
src/matching/service.ts
src/matching/store.ts
src/matching/views.ts
docs/renhe/HANDOFF.md
docs/renhe/MATCHING_CODE_REVIEW.md
docs/renhe/MATCHING_ENGINE_V0.2.md
docs/renhe/MATCHING_TEST_REPORT.md
pheromone/packets/gdc-20261209-001.yaml
scripts/renhe/v02-demo.ts
src/app/api/interests/[id]/withdraw/route.ts
src/app/match/matching-summary.tsx
src/app/match/structured-fields.tsx
src/matching/demo-isolation.test.ts
src/matching/review-v02.test.ts
src/matching/scenes/templates.ts
src/matching/service-v02.test.ts
src/matching/spec.ts
src/matching/strategies.test.ts
src/matching/strategies/common.ts
src/matching/strategies/organization-role.ts
src/matching/strategies/shared-intent.ts
src/matching/strategies/supply-demand.ts
src/matching/strategies/types.ts
src/matching/strategy-types.ts
src/matching/taxonomy.test.ts
src/matching/taxonomy.ts
```

