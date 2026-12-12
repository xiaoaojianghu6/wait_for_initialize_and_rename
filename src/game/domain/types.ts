/**
 * 领域层的共享数据类型：全部是纯数据，不依赖数据库、网络或文件。
 */

export type Place = {
  id: string;
  name: string;
  tier: number;
  blurb: string;
  category: string;
  /** 地点种类说明（重新生成的地点表会带上，缺省为空串） */
  kind: string;
  /** 地标精灵文件名，不含扩展名；没有就是 null */
  sprite: string | null;
  /** 地点数据来源说明 */
  source: string;
  x: number;
  y: number;
  lng: number;
  lat: number;
  building: string | null;
};

export type AvatarLook = "ginkgo" | "runner" | "lens" | "maker";
export type AvatarTone = "peach" | "honey" | "umber";
export type AvatarItem = "none" | "book" | "camera" | "leaf";

export type Avatar = { look: AvatarLook; tone: AvatarTone; item: AvatarItem };

export type Player = {
  id: string;
  name: string;
  look: AvatarLook;
  tone: AvatarTone;
  item: AvatarItem;
  squadId: string | null;
  /** 佩戴的称号对应的地点 id，空串表示默认称号 */
  titlePlaceId: string;
  /** 当前所在地点：最近一次到访确认的地点，切换身份后清空 */
  currentPlaceId: string | null;
  /** 种子灌进来的演示玩家，可以在身份切换里选 */
  demo: boolean;
  createdAt: string;
};

export type Story = {
  id: string;
  placeId: string;
  authorId: string;
  author: string;
  title: string;
  body: string;
  image: string;
  likes: number;
  createdAt: string;
};

export type Visit = {
  placeId: string;
  /** 到访时刻，ISO 字符串 */
  at: string;
  /** 到访所属的自然日（Asia/Shanghai），YYYY-MM-DD */
  day: string;
  kind: string;
  /** 到访时设备到地点的距离（米）；没带定位则为空 */
  geoM?: number | null;
  /** 是否核验为人在现场 */
  onsite?: boolean;
};

export type Achievement = {
  placeId: string;
  title: string;
  at: string;
};
