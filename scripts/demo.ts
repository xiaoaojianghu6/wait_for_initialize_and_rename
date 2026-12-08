/**
 * pnpm demo —— 起开发服务器，给出可直接演示的深链。
 *
 * 前置：pnpm seed（数据已构建）。本脚本只负责起服务、等就绪、打印演示步骤。
 * 深链 ?from=&to= 由 MapView 解析，打开就预设好起终点并算路线。
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT ?? 3000);
const BASE = `http://localhost:${PORT}`;

if (!existsSync(join(root, "campus/places.json"))) {
  console.error("demo: 还没有校园数据，先跑 pnpm seed");
  process.exit(1);
}

async function probe(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/api/places?q=南大门`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

// 端口上已经有一个开发服务器就不重复起（演示时常常先 pnpm dev 了）
let child: ReturnType<typeof spawn> | null = null;
let ready = await probe();
if (ready) {
  console.log(`demo: ${BASE} 已有服务在跑，直接用它`);
} else {
  child = spawn("pnpm", ["dev", "--port", String(PORT)], { cwd: root, stdio: "inherit" });
  const stop = () => child?.kill("SIGINT");
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  // 等服务器就绪（Next 首次编译可能要几十秒）
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (await probe()) { ready = true; break; }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
if (!ready) {
  console.error("demo: 120 秒内服务器没就绪，看上面的日志");
  child?.kill("SIGINT");
  process.exit(1);
}

const link = (from: string, to: string) =>
  `${BASE}/?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

console.log(`
================ 演示就绪 ================
地图首页        ${BASE}/

三条演示深链（打开就预设起终点、自动算路线）：
1. 找充电桩    ${link("南大门", "南二舍电动车充电棚")}
2. 找教室      ${link("南大门", "东九教学楼")}
3. 找快递      ${link("韵苑学生食堂", "菜鸟驿站（沁苑）")}

演示要点：
- 建筑按类别上色（宿舍/教学/学院/体育/食堂…），右侧图例可点选过滤
- 点建筑弹信息卡：学院归属、别名、来源；点生活点（充电/快递/校车/打印）带来源链接
- 搜「沁苑」能命中东九至东十三舍（别名）；步行/骑车切换，台阶路段骑车会提示下车推
- 右上「标注」可打点补充数据，标注列表可确认/删除

Ctrl+C 退出。
==========================================
`);

// 保持进程活着，让 dev server 继续跑
await new Promise(() => {});
