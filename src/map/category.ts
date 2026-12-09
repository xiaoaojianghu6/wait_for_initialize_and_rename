/**
 * 建筑与地点的功能分类。
 *
 * 构建器（scripts/build-campus.ts）和地图图层共用这一份规则，
 * 不在两处各写一套正则。分类只依据 OSM 的 name/kind/area 和人工标注 tags，
 * 判断不了的归 other——164 栋无名 apartments 分不清是学生宿舍还是教职工住宅，
 * 宁可不猜。
 */

/**
 * 建筑类别，**按「对学生有多重要」排**（数组顺序就是图例、筛选按钮、配色显眼的顺序）：
 * 教学楼、学院与科研、公共服务（图书馆医院）是最常找的；
 * 宿舍、食堂商业是每天用的；体育场馆按需；教职工住宅与学生无关，排到最后面、
 * 用中性灰，不抢眼；其他只靠描边定型。
 */
export const CATEGORIES = [
  "teaching", // 公共教学楼（东九楼、西十二楼这类）
  "college", // 学院楼、实验楼、科研大楼
  "public", // 图书馆、医院、行政与后勤
  "dorm", // 学生宿舍
  "canteen", // 食堂、超市、商业服务
  "sports", // 体育馆、球场、操场
  "staff", // 教职工住宅（喻园、高层小区）
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  dorm: "学生宿舍",
  teaching: "教学楼",
  college: "学院与科研",
  sports: "体育场馆",
  canteen: "食堂与商业",
  public: "公共服务",
  staff: "教职工住宅",
  other: "其他",
};

/** POI 类别（地点库用，与建筑分类是两套）。 */
export const POI_CATEGORIES = [
  "parking", // 车棚 / 电动车停车点 / 停车场
  "charging", // 充电桩
  "parcel", // 快递点
  "canteen", // 食堂窗口 / 餐厅
  "entrance", // 楼栋入口
  "gate", // 校门
  "shop", // 超市 / 打印店等商业
  "print", // 打印店
  "other",
] as const;

export type PoiCategory = (typeof POI_CATEGORIES)[number];

export const POI_LABELS: Record<PoiCategory, string> = {
  parking: "停车点",
  charging: "充电桩",
  parcel: "快递点",
  canteen: "食堂",
  entrance: "楼栋入口",
  gate: "校门",
  shop: "商店",
  print: "打印店",
  other: "其他",
};

const CN = "一二三四五六七八九十百";

/**
 * 给一栋建筑分类。tags 是人工标注（campus/annotations.yaml）里的 tags，
 * 显式写了 category 或 use 就直接采信，其余按名字与 OSM 标签推断。
 * 顺序有讲究：先食堂商业再宿舍，否则「韵苑学生食堂」会被宿舍规则抢走。
 */
export function categorize(
  name: string | null | undefined,
  kind: string,
  area: string,
  tags?: Record<string, string>,
): Category {
  const explicit = tags?.category ?? tags?.use;
  if (explicit && (CATEGORIES as readonly string[]).includes(explicit)) {
    return explicit as Category;
  }
  const n = name ?? "";
  if (area === "ground") return "sports";
  if (
    ["sports_centre", "swimming_pool", "fitness_centre", "stadium", "track", "pitch"].includes(kind) ||
    /体育|操场|球场|游泳|健身|球类馆|网球|篮球|排球|羽毛球|乒乓|荡桨/.test(n)
  ) {
    return "sports";
  }
  if (
    /食堂|餐厅|饭堂|超市|咖啡|营业厅|邮局|银行|集贸市场|百景园|百惠园|集锦园|教育超市|商业/.test(n) ||
    kind === "commercial" || kind === "supermarket"
  ) {
    return "canteen";
  }
  if (
    new RegExp(`韵苑|紫菘|沁苑|欣苑|[东西南北][${CN}]+舍|教[${CN}]+舍|公寓|宿舍|留学生`).test(n) ||
    kind === "dormitory"
  ) {
    return "dorm";
  }
  if (/喻园|高层小区|东华园|喻家山庄/.test(n)) return "staff";
  if (
    /图书馆|医院|幼儿园|附小|附中|警务|保卫|财务|师生服务|校史|档案|报告厅|活动中心|老年|工会|出版社|消防|配电|变电|锅炉|水厂|泵房|花房|车棚|停车|澡堂|浴池|接待/.test(n) ||
    kind === "hospital" || kind === "library"
  ) {
    return "public";
  }
  if (new RegExp(`^[东西南北][${CN}]+(楼|教学楼)$|教学楼|附楼`).test(n)) return "teaching";
  if (
    /学院|实验室|研究中心|大楼|科技楼|楼$|馆$|中心$|车间|实训|工程|系用房/.test(n) ||
    ["university", "college", "school"].includes(kind)
  ) {
    return "college";
  }
  return "other";
}

/** OSM 标签 → POI 类别与默认名。构建器据此收录无名 POI。 */
export function poiFromTags(
  tags: Record<string, string>,
): { category: PoiCategory; kind: string; defaultName: string } | null {
  const amenity = tags.amenity;
  const shop = tags.shop;
  const barrier = tags.barrier;
  const highway = tags.highway;
  if (amenity === "bicycle_parking") return { category: "parking", kind: "bicycle_parking", defaultName: "电动车停车点" };
  if (amenity === "parking") return { category: "parking", kind: "parking", defaultName: "停车场" };
  if (amenity === "charging_station") return { category: "charging", kind: "charging_station", defaultName: "充电桩" };
  if (amenity === "parcel_locker" || amenity === "post_box") return { category: "parcel", kind: amenity, defaultName: "快递点" };
  if (amenity === "restaurant" || amenity === "fast_food" || amenity === "canteen") return { category: "canteen", kind: amenity, defaultName: "食堂" };
  if (amenity === "cafe") return { category: "canteen", kind: "cafe", defaultName: "咖啡厅" };
  if (tags.entrance) return { category: "entrance", kind: "entrance", defaultName: "楼栋入口" };
  // 校车以后单独画三条线路（第三种交通方式），现在不收站点：站名与实地对不上，画点反而误导
  if (barrier === "gate" || barrier === "lift_gate") return { category: "gate", kind: "gate", defaultName: "校门" };
  if (shop === "supermarket" || shop === "convenience") return { category: "shop", kind: shop, defaultName: "超市" };
  if (shop === "copyshop") return { category: "print", kind: "copyshop", defaultName: "打印店" };
  if (shop === "bicycle") return { category: "shop", kind: "bicycle", defaultName: "自行车店" };
  return null;
}
