/**
 * 地点的称号和纪念章图样。
 *
 * 原型里每个地点自带 achievement 和印章图样；真实地点表会变，所以这里按地点名称映射，
 * 映射不到的地点给一个兜底称号和通用丝带章。
 */

/** 原型 PLACE_SEEDS 里的成就称号，按地点名称索引 */
export const PLACE_TITLES: Readonly<Record<string, string>> = {
  主校区图书馆: "无敌卷王锦旗",
  校史馆: "校史考古学家",
  青年园: "校园漫游家",
  西十二楼: "早八续命王",
  东九楼: "学海探险家",
  中心操场: "夜跑幽灵勋章",
  光谷体育馆: "运动能量王",
  梧桐语: "脑洞大开勋章",
  喻家湖: "湖畔发呆大师",
  喻家山: "森林探索家",
  南大门: "校园开荒者",
  南一楼: "南一楼元老",
  逸夫科技楼: "逸夫实验家",
  东九湖: "湖心桥守夜人",
  荷塘: "荷塘月色收藏家",
  源湖: "源湖泛舟人",
  游泳馆: "泳池飞鱼",
  沁苑: "沁苑晨读人",
  韵苑: "韵苑街坊",
  集锦园: "集锦园园丁",
  百景园餐厅: "百景园干饭王",
  毛泽东像: "像前合影人",
  建校纪念碑: "校史见证人",
  爱因斯坦广场: "广场思想家",
  醉晚亭: "醉晚亭听雨人",
};

/** profile-stamps.js 里有的印章图样 */
export const STAMP_ART_KEYS = [
  "library",
  "museum",
  "park",
  "west12",
  "east9",
  "field",
  "gym",
  "wutong",
  "lake",
  "mountain",
  "southgate",
  "ribbon",
] as const;

export type StampArt = (typeof STAMP_ART_KEYS)[number];

export const DEFAULT_STAMP_ART: StampArt = "ribbon";

const STAMP_ARTS_BY_NAME: Readonly<Record<string, StampArt>> = {
  主校区图书馆: "library",
  校史馆: "museum",
  青年园: "park",
  西十二楼: "west12",
  东九楼: "east9",
  中心操场: "field",
  光谷体育馆: "gym",
  梧桐语: "wutong",
  喻家湖: "lake",
  喻家山: "mountain",
  南大门: "southgate",
};

/** 占领这个地点能拿到的称号 */
export function placeTitle(place: { name: string }): string {
  return PLACE_TITLES[place.name] ?? `${place.name}占领者`;
}

/** 这个地点对应的纪念章图样 */
export function stampArtFor(place: { name: string }): StampArt {
  return STAMP_ARTS_BY_NAME[place.name] ?? DEFAULT_STAMP_ART;
}
