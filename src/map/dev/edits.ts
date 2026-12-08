/**
 * 一条修订到底是动「点」还是动「楼」。
 *
 * 这个判断错了会出真事故：点删掉了、同名的楼（比如西二食堂那栋轮廓）也跟着消失，
 * 地图上直接少一栋楼。所以规则写成一个纯函数，配测试，构建器只调它。
 */
export type EditScope = "point" | "building" | "both";

/**
 * 隐藏/删除的作用范围：
 * - 界面明确给了 kind 就用它（点页面板里的选择来自哪个图层，是准的）
 * - 没给就看 id 长什么样：`way/123`、`relation/45` 是楼；纯数字是点
 * - 只给了名字，才回到「点与楼一起」的老行为，并在日志里说清楚
 */
export function deleteScope(target: {
  id?: number | string;
  kind?: "point" | "building";
}): EditScope {
  if (target.kind === "point" || target.kind === "building") return target.kind;
  const id = target.id;
  if (id === undefined || id === null || id === "") return "both";
  return String(id).includes("/") ? "building" : "point";
}
