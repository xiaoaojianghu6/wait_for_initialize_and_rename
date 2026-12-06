# 路径租约

目录占用只写 `pheromone/leases.yaml`（结构见 `schema/leases.schema.json`）。决策包里没有租约字段，`ACTIVE.yaml` 里也没有。共享缝见 `pheromone/contracts.yaml` 与 `schema/contracts.schema.json`。

## 什么时候写

要改一棵别人也可能改的目录，就加一条。看一眼、改自己的包、改 open 里的交班文件，都不用租。

```yaml
leases:
  - id: tokens
    holder: william
    paths: ["design/tokens/**"]
    until: "2026-12-20T20:00:00+08:00"
    packet_id: "gdc-20261206-003"   # 可省略
```

- `until` 必须带时区。过了这个时间，检查不再把它算作占用，别人可以直接写。删掉过期行即可，不用 supersede 决策。
- 同一人的路径重叠没关系。不同人的未过期路径重叠，检查失败。
- 盖住 `contracts.yaml` 里 open 的路径会失败。那些文件三人都会改，独占就是把路堵上。
- 盖住 watch 路径可以，检查提醒你在 PR 里说一声。
- `id` 用小写短名。合并冲突时两行都留。

## 它不是权限

租约是信号。真要一起改一个文件，先说话，再把租约改短或删掉。
