# 本地搭建

## 需要什么

- Node.js 22 或 24（`node:sqlite` 需要 22.5+，仓库在 24.22 上验证）
- pnpm 9 / 10
- 不需要数据库服务、不需要 Docker、不需要地图瓦片服务

## 跑起来

```bash
pnpm i
cp .env.example .env.local   # 可选：填 BINGYAN_API_KEY
pnpm db:reset                # 建 SQLite、灌地点/故事/小队种子
pnpm dev --port 3100         # 打开 http://localhost:3100/game
```

`pnpm game:map` 会重新生成地图（只有改了 `campus/` 或 `scripts/game/` 才需要）：

```bash
pnpm game:map
# → public/game/assets/map/terrain.png
# → public/game/assets/map/buildings.svg
# → public/game/data/places.json
# → public/game/data/props.json
```

生产模式：

```bash
pnpm build
pnpm start --port 3100
```

## 环境变量

| 变量 | 作用 | 不填会怎样 |
|------|------|-----------|
| `BINGYAN_API_KEY` | 读冰岩账号、课表、球局、热点 | 冰岩卡片显示「还没配冰岩 key」，其余玩法照常 |

一个 key 只能读一个冰岩账号，演示时绑一个真实账号即可；换身份要换 key。

## 常见问题

- **改完 env 不生效**：重启 `pnpm dev`。
- **dev 路由 500，日志 `MODULE_NOT_FOUND .next/...`**：dev 和 build 共用 `.next` 被踩了。停 dev、`rm -rf .next`、重启。
- **课表 404**：先去 Hustoday App 的「设置 → 课表云同步」上传本学期课表。
- **球局 503**：冰岩上游不可用，界面会如实提示，过一会儿再试。
- **端口占用**：`pnpm dev --port 3101`。
