import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { createServer } from "node:net";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SELF = root.split("/").pop() ?? "";

if (!existsSync(join(root, "campus/places.json"))) {
  console.error("demo: 还没有校园数据，先跑 pnpm seed");
  process.exit(1);
}

/** 端口上是不是「本仓库的地利应用」——两个窗口共用代码，只看 200 会认错人 */
async function isOurs(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://localhost:${port}/api/health`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { app?: string; root?: string };
    return body.app === "dili" && body.root === SELF;
  } catch {
    return false;
  }
}

function isFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

const candidates = process.env.PORT
  ? [Number(process.env.PORT)]
  : [3000, 3100, 3101];

let PORT = candidates[0];
let child: ReturnType<typeof spawn> | null = null;
let ready = false;

// 先在候选端口里找一个「已经是本项目在跑」的，直接复用
for (const port of candidates) {
  if (await isOurs(port)) {
    PORT = port;
    ready = true;
    console.log(`demo: ${`http://localhost:${port}`} 已经是本仓库在跑，直接用它`);
    break;
  }
}
if (!ready) {
  // 否则找一个空闲端口起服务
  for (const port of candidates) {
    if (await isFree(port)) {
      PORT = port;
      break;
    }
  }
  child = spawn("pnpm", ["dev", "--port", String(PORT)], { cwd: root, stdio: "inherit" });
  const stop = () => child?.kill("SIGINT");
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (await isOurs(PORT)) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
if (!ready) {
  console.error("demo: 120 秒内服务器没就绪，看上面的日志");
  child?.kill("SIGINT");
  process.exit(1);
}

const BASE = `http://localhost:${PORT}`;

const link = (from: string, to: string) =>
  `${BASE}/?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

console.log(`
================ 演示就绪 ================
地图首页        ${BASE}/
活动与热帖      ${BASE}/?events=1

四条演示深链（打开就预设起终点、自动算路线）：
1. 找充电桩    ${link("南大门", "南二舍电动车充电棚")}
2. 找教室      ${link("南大门", "东九教学楼")}
3. 找快递      ${link("韵苑学生食堂", "菜鸟驿站（沁苑）")}
4. 找我的车    ${link("南大门", "我的车")}   ← 先在地图右侧「我的车」里记一次车位

演示要点：
- 建筑按类别上色（宿舍/教学/学院/体育/食堂…），右侧图例可点选过滤；
  楼名分四档出现（13 级教学楼学院 → 15 级食堂宿舍体育 → 17 级教职工楼 → 19 级其余），同档按重要度排序
- 点建筑弹信息卡：学院归属、别名、来源；点生活点（充电/快递/校车/打印）带来源链接
- 搜「沁苑」能命中东九至东十三舍（别名）；步行/骑车切换，台阶路段骑车会提示下车推
- 点建筑右侧「我的车」记下停车位置（只存本机），之后搜「我的车」直接导航回去
- 搜索按距离排序：搜「充电桩」先给最近的，结果右边带「距 xxx 米」
- 活动：右栏「活动」按 正在发生/三天内/以后/没写时间 分组；点活动弹卡，时间标了「正文写的时间 / 按发布日推算 / 只有发布时间」
- 地点留言：点热度圈弹留言卡，能直接贴一句；三个人说过才算热门（一个人刷不算）
- 「标注」可打点补充数据，标注列表可确认/删除
- 右侧扳手是开发者模式：裁剪、地点/建筑改名归类隐藏、楼名层级与占位序、建筑表单模式（生产环境关闭）

Ctrl+C 退出。
==========================================
`);

// 保持进程活着，让 dev server 继续跑
await new Promise(() => {});
