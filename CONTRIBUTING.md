# 贡献方式

1. 阅读 `law/INFOSEMON.md`；让你的 Agent 按 `AGENTS.md` 初始化本仓（见 `docs/SETUP.md`）。**不必**安装本地 Git hooks。
2. **功能分支 + PR；不要直推 `main`。** 日常小任务、复习记录、文档修改也一样：只在 `feat/<短名>` 上提交并推送，再开 PR。
3. PR 必须通过 GitHub Actions `pheromone-check`。决策有变才更新目标决策上下文。只领目录的，改 `pheromone/leases.yaml`。检查里的 WARN 不挡合并。

术语：法则叫**信息素**；包叫**目标决策上下文**。
