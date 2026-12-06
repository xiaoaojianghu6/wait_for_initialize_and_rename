# 路径租约（Path Leases）

## 为什么要有

三人三 Agent 并行时，最常见的机械冲突是**同一路径被两套隐藏上下文同时改写**。租约把「谁正在碰哪些文件」变成仓库里可见的痕迹。

## 规则

1. 开始改某目录前，在目标决策上下文的 `path_leases` 声明路径（可用 `**` 后缀表示树）。
2. 同步写入 `pheromone/ACTIVE.yaml` 的 `leases`。
3. 检查脚本拒绝：**两个 active 租约路径前缀重叠**。
4. `lease_until` 过期后，他人可接管，但必须 **supersede** 旧包或取得原 holder 确认后更新 ACTIVE——禁止静默覆盖叙事。
5. 租约不是权限系统；它是协调信号。真冲突靠沟通 + PR。

## 粒度建议

- 偏好目录级（`src/auth/**`），避免整仓 `**`。
- UI 与 token：`design/tokens/**` 与相关 `src/components/**` 可分租给不同人，但改 token 的人须在包里通知实现方 `must_verify`。
