# HUSTory 部署指南

## 环境要求

| 依赖 | 版本 | 说明 |
|------|------|------|
| Node.js | ≥ 22.5 | `node:sqlite` 需要 22.5+，本项目在 Node 24.22 上验证 |
| pnpm | 9 / 10 | 包管理器 |

**不需要**数据库服务、Docker、地图瓦片服务。数据层用 Node 内置 `node:sqlite`，无原生编译步骤。

---

## 一、本地运行（开发模式）

```bash
# 1. 克隆仓库
git clone https://github.com/xiaoaojianghu6/HUSTory.git
cd HUSTory

# 2. 安装依赖
pnpm install

# 3. 初始化数据库
pnpm db:reset

# 4. 启动开发服务器
pnpm dev --port 3100
```

打开浏览器访问 **http://localhost:3100/game**。

开发模式支持热更新，修改代码后自动刷新。首次编译需要几秒。

---

## 二、生产模式（推荐演示用）

```bash
# 构建 + 启动（一步完成）
pnpm preview
```

等价于：

```bash
pnpm build              # Next.js 生产构建
pnpm start --port 3100  # 生产模式启动
```

生产模式首屏不闪白，性能更稳定。打开 **http://localhost:3100/game**。

---

## 三、局域网访问（手机演示）

```bash
pnpm start --port 3100 -H 0.0.0.0
```

服务会监听所有网络接口。查看本机局域网 IP：

```bash
# macOS
ipconfig getifaddr en0

# Linux
hostname -I | awk '{print $1}'
```

手机连接同一 WiFi，浏览器访问 `http://<电脑IP>:3100/game`。

---

## 四、冰岩数据接入（可选）

### 获取 Key

在冰岩开放平台（https://open.bingyan.net）注册账号并获取 API Key。

### 配置

```bash
cp .env.example .env.local
```

编辑 `.env.local`，填入：

```
BINGYAN_API_KEY=你的冰岩key
```

### 课表同步

课表数据需要先在 **Hustoday App** 中开启云同步：

1. 打开 Hustoday App
2. 进入「设置 → 课表云同步」
3. 上传本学期课表

没有 key 也能完整游玩，课表/球局/热点卡片会显示「还没配冰岩 key」。
key 与冰岩账号一一对应，切换身份需更换 key 并重启服务。

---

## 五、地图重新生成

修改 `campus/` 目录下的数据文件后，需要重新生成地图资源：

```bash
pnpm game:map
```

生成产物：

- `public/game/assets/map/terrain.png` — 地形（草地、水体、林地、道路、边界雾）
- `public/game/assets/map/bd-b0..3.png` — 楼栋四批次位图
- `public/game/assets/map/veg-back/front.png` — 植被楼前楼后两层
- `public/game/assets/map/buildings.svg` — 瘦矢量层（标签、地标、点击热区）
- `public/game/data/places.json` — 地点数据
- `public/game/data/map-meta.json` — 投影参数

**注意**：重新生成地图后，需要执行 `pnpm db:reset` 并重启服务，确保数据库与地图数据同步。

---

## 六、验证

```bash
pnpm typecheck    # TypeScript 类型检查
pnpm test         # 单元测试（249 项）
pnpm build        # 生产构建
```

---

## 七、常见问题

### 改完环境变量不生效

重启 `pnpm dev` 或 `pnpm start`。环境变量在启动时读取。

### 开发模式路由 500，日志 `MODULE_NOT_FOUND .next/...`

dev 和 build 共用 `.next` 目录被覆盖。解决方法：

```bash
# 停止 dev 服务器
rm -rf .next
pnpm dev --port 3100
```

### 课表返回 404

需要先在 Hustoday App 的「设置 → 课表云同步」上传本学期课表。

### 球局接口返回 503

冰岩上游服务暂时不可用，界面会如实提示。过一会儿再试。

### 点「定位」提示拿不到权限

浏览器只在**安全来源**下提供设备定位：`http://localhost`、`http://127.0.0.1` 或任意 `https://` 地址。
用局域网 IP（`http://192.168.x.x:3100`）打开时，浏览器不提供定位，按钮会提示拿不到权限；
这时其余功能照常可用，导航会改为预览整条路线。想在手机上使用定位，可以通过 https 访问，
或先在浏览器地址栏的权限设置里把「位置」改成允许（之前拒绝过的话）。

### 端口被占用

```bash
pnpm dev --port 3101
```

### 重新生成地图后地点卡没有插画

需要执行 `pnpm db:reset` 并重启服务（服务端按文件 mtime 缓存地点数据，热改不生效）。
