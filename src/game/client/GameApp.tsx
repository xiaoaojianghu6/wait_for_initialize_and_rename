"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import GameMap from "./map/GameMap";
import RouteWalker, { type WalkerProgress } from "./map/RouteWalker";
import { locateFailureMessage, useGeolocation } from "./useGeolocation";
import { ARRIVE_RADIUS_M, distanceMeters, isFreshFix, MAX_ACCURACY_M, type GeoFix } from "@/game/domain/geo";
import { Icon, type IconName } from "./icons";
import { avatarSvg, stampSvg, useVendorScripts } from "./vendor";
import { placeTitle } from "../domain/place";
import {
  api,
  type AvatarOptionsView,
  type BingyanView,
  type Bootstrap,
  type PlaceDetail,
  type PlaceView,
  type QuestView,
  type StoryView,
  type WeatherView,
} from "./api";
import type { Place, PlaceCategory } from "./types";
import { IntelPanel, Journal } from "./panels";
import { weatherIconName, weatherLabel } from "@/game/domain/weather";

type Tab = "explore" | "footprints" | "publish" | "profile";

const CATEGORY_LABELS: Record<string, string> = {
  landmark: "地标",
  college: "学院",
  teaching: "教学楼",
  dorm: "宿舍",
  canteen: "食堂",
  sports: "运动场",
  public: "公共设施",
  staff: "教工",
  other: "校园一角",
};

/** pics 分支提供的分类图标，搜索结果与地点卡用它标明地点类型 */
const CATEGORY_ICONS: Record<string, string> = {
  landmark: "atlas",
  college: "study",
  teaching: "study",
  dorm: "bike",
  canteen: "food",
  sports: "sport",
  public: "charging",
  staff: "print",
  other: "atlas",
};

const categoryIcon = (category: string): string | null =>
  CATEGORY_ICONS[category] ? `/game/assets/icons/${CATEGORY_ICONS[category]}.png` : null;

const categoryLabel = (category: string): string => CATEGORY_LABELS[category] ?? "校园一角";

/** 队友照相亭需要的选项文案：id 必须和 domain/avatar.ts 的取值范围一致 */
const AVATAR_OPTIONS = {
  look: { ginkgo: "银杏", runner: "运动", lens: "镜头", maker: "手工" },
  tone: { peach: "蜜桃", honey: "蜂蜜", umber: "赭石" },
  item: { none: "空手", book: "书", camera: "相机", leaf: "叶子" },
};

type BoothState = { html: string; cls: string };

/** 地点类别 → pics 图标（把第二位贡献者的 9 类图标用起来） */
const SHEET_CATEGORY_ICON: Record<string, string> = {
  landmark: "/game/assets/icons/atlas.png",
  teaching: "/game/assets/icons/study.png",
  college: "/game/assets/icons/study.png",
  canteen: "/game/assets/icons/food.png",
  sports: "/game/assets/icons/sport.png",
  dorm: "/game/assets/icons/service.png",
  public: "/game/assets/icons/print.png",
};

const TABS: { id: Tab; label: string }[] = [
  { id: "explore", label: "探索" },
  { id: "footprints", label: "足迹" },
  { id: "publish", label: "发布" },
  { id: "profile", label: "我的" },
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h;
}

function defaultAvatarOptions(name: string): { look: string; tone: string; item: string } {
  const looks = Object.keys(AVATAR_OPTIONS.look);
  const tones = Object.keys(AVATAR_OPTIONS.tone);
  const items = Object.keys(AVATAR_OPTIONS.item);
  const h = hashName(name);
  return { look: looks[h % looks.length], tone: tones[(h >> 3) % tones.length], item: items[(h >> 6) % items.length] };
}

function haversineMeters(a: { lng: number; lat: number }, b: { lng: number; lat: number }): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

type GameMeta = Bootstrap["meta"];

/** 设备定位换算成地图像素（和 build-map 的投影一致） */
function fixToPx(fix: GeoFix, meta: GameMeta) {
  return { x: (fix.lng - meta.origin.lng) * meta.kx, y: (meta.origin.lat - fix.lat) * meta.ky };
}

/** 精度够、没过期、落在校园附近的定位才拿来用；桌面浏览器按 IP 给出的几公里精度直接丢弃 */
function usableFix(fix: GeoFix | null, meta: GameMeta | undefined): GeoFix | null {
  if (!fix || !meta || !isFreshFix(fix) || !(fix.accuracy <= MAX_ACCURACY_M)) return null;
  const { x, y } = fixToPx(fix, meta);
  const slack = 600;
  if (x < -slack || y < -slack || x > meta.width + slack || y > meta.height + slack) return null;
  return fix;
}

function toPlace(p: PlaceView): Place {
  const tier = p.tier === 1 ? 1 : p.tier === 2 ? 2 : 3;
  return {
    id: p.id,
    name: p.name,
    tier: tier as 1 | 2 | 3,
    blurb: p.blurb,
    category: p.category as PlaceCategory,
    kind: p.kind,
    sprite: p.sprite,
    source: p.source,
    x: p.x,
    y: p.y,
    lng: p.lng,
    lat: p.lat,
  };
}

export default function GameApp() {
  const vendor = useVendorScripts();

  useEffect(() => {
    if (vendor) window.installCampusKeys?.();
  }, [vendor]);
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("explore");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PlaceDetail | null>(null);
  const [focus, setFocus] = useState<{ id: string; seq: number } | null>(null);
  const [quest, setQuest] = useState<QuestView | null>(null);
  const [compose, setCompose] = useState(false);
  const [storyImage, setStoryImage] = useState("");
  const [questTab, setQuestTab] = useState<string | null>(null);
  const [questCardOpen, setQuestCardOpen] = useState(true);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [panel, setPanel] = useState<"none" | "quest" | "footprints" | "profile" | "intel">("none");
  const [intel, setIntel] = useState<BingyanView | null>(null);
  const [weather, setWeather] = useState<WeatherView | null>(null);
  const [avatarOptions, setAvatarOptions] = useState<AvatarOptionsView | null>(null);
  const [query, setQuery] = useState("");
  const [booth, setBooth] = useState<BoothState | null>(null);
  const [routeView, setRouteView] = useState<{
    coords: [number, number][];
    meters: number;
    minutes: number;
    toId: string;
    fromName: string;
  } | null>(null);
  const [routeLive, setRouteLive] = useState(false);
  const [walkerProgress, setWalkerProgress] = useState<WalkerProgress | null>(null);
  const geo = useGeolocation();
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number; seq: number } | null>(null);

  const say = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? null : current)), 2600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api.bootstrap();
      setBoot(data);
      return data;
    } catch (error) {
      setFailed(error instanceof Error ? error.message : "加载失败");
      return null;
    }
  }, []);

  useEffect(() => {
    // 先拿到自己的会话（服务端会写 cookie），再读 bootstrap；
    // 否则第一次渲染读到的是默认演示身份，之后的写入却落在自己的游客身份上，进度会对不上
    let cancelled = false;
    void (async () => {
      try {
        const session = await api.session();
        if (!cancelled) setAvatarOptions((current) => current ?? session.avatarOptions);
      } catch {
        // 会话创建失败也让页面继续，bootstrap 会回落到演示身份
      }
      if (cancelled) return;
      await refresh();
      if (cancelled) return;
      void api.bingyan().then(setIntel).catch(() => setIntel(null));
      void api.weather().then(setWeather).catch(() => setWeather(null));
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  useEffect(() => {
    if (panel === "profile" && !avatarOptions) {
      void api.session().then((data) => setAvatarOptions(data.avatarOptions)).catch(() => undefined);
    }
  }, [panel, avatarOptions]);

  const places = useMemo(() => (boot ? boot.places.map(toPlace) : []), [boot]);
  const selected = useMemo(() => boot?.places.find((p) => p.id === selectedId) ?? null, [boot, selectedId]);
  // 开发者模式：顶栏显式开关（也会记住在 localStorage.devPlaces，?dev=1 直接进入）
  // 打开后地点卡里出现“改名”入口，可改地点名与一句话介绍
  const [devMode, setDevMode] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return new URLSearchParams(window.location.search).has("dev") || window.localStorage.getItem("devPlaces") === "1";
    } catch {
      return false;
    }
  });
  const toggleDevMode = () => {
    setDevMode((v) => {
      const next = !v;
      try {
        if (next) window.localStorage.setItem("devPlaces", "1");
        else window.localStorage.removeItem("devPlaces");
      } catch {
        /* ignore */
      }
      say(next ? "开发者模式已开启：打开任意地点可改名" : "开发者模式已关闭");
      return next;
    });
  };
  const [devEditing, setDevEditing] = useState(false);
  const [devName, setDevName] = useState("");

  const loadDetail = useCallback(async (id: string) => {
    try {
      setDetail(await api.place(id));
    } catch (error) {
      say(error instanceof Error ? error.message : "地点加载失败");
    }
  }, [say]);

  const openPlace = useCallback(
    (place: Place) => {
      setSelectedId(place.id);
      setDetail(null);
      setRouteView((prev) => (prev && prev.toId !== place.id ? null : prev));
      // 从搜索或标签进来时把镜头带到那个地点，否则用户看不出点到了哪里
      setFocus({ id: place.id, seq: Date.now() });
      void loadDetail(place.id);
    },
    [loadDetail],
  );

  async function doRenamePlace() {
    if (!selected || !devName.trim()) return;
    const name = devName.trim();
    try {
      await api.patchPlace(selected.id, { name });
      document.querySelectorAll(`#bd-labels text.lbl[data-pid="${CSS.escape(selected.id)}"]`).forEach((node) => {
        node.textContent = name;
      });
      setDevEditing(false);
      say(`已改名为「${name}」`);
      await refresh();
    } catch (error) {
      say(error instanceof Error ? error.message : "改名没有成功");
    }
  }

  // 开发者模式：未命名建筑命名 + 删除地点
  const [devCreate, setDevCreate] = useState<{ bid: string; cat: string } | null>(null);
  const [devCreateName, setDevCreateName] = useState("");

  const injectPlaceLabel = (id: string, name: string, x: number, y: number) => {
    const labels = document.querySelector("#bd-labels");
    if (!labels) return;
    const ns = "http://www.w3.org/2000/svg";
    const t = document.createElementNS(ns, "text");
    // 开发者新建的标签立刻可见可点（zoomLabel effect 会在下次缩放时按 data-lvl 重算）
    t.setAttribute("class", "lbl on");
    t.setAttribute("data-pid", id);
    t.setAttribute("data-lvl", "3");
    t.setAttribute("data-cx", String(Math.round(x)));
    t.setAttribute("data-cy", String(Math.round(y + 2.6)));
    t.setAttribute("x", String(Math.round(x)));
    t.setAttribute("y", String(Math.round(y + 2.6)));
    t.setAttribute("fill", "#3d2f24");
    t.setAttribute("stroke", "#fff6e6");
    t.setAttribute("stroke-width", "2.6");
    t.setAttribute("stroke-opacity", "0.9");
    t.setAttribute("paint-order", "stroke");
    t.textContent = name;
    labels.appendChild(t);
  };

  async function doCreatePlace() {
    if (!devCreate || !devCreateName.trim()) return;
    const name = devCreateName.trim();
    try {
      const created = await api.createPlace(devCreate.bid, name);
      // 命中多边形从「未命名」转为正式地点；标签即时插入，不用重建地图
      document.querySelectorAll(`#bd-hits polygon[data-bid="${CSS.escape(devCreate.bid)}"]`).forEach((node) => {
        node.setAttribute("data-footprint", created.id);
        node.removeAttribute("data-bid");
        node.removeAttribute("class");
      });
      injectPlaceLabel(created.id, created.name, created.x, created.y);
      setDevCreate(null);
      setDevCreateName("");
      say(`已命名「${created.name}」`);
      await refresh();
    } catch (error) {
      say(error instanceof Error ? error.message : "命名没有成功");
    }
  }

  async function doDeletePlace() {
    if (!selected) return;
    if (!window.confirm(`删除「${selected.name}」？它的故事、点赞、到访记录会一起删除。`)) return;
    try {
      await api.deletePlace(selected.id);
      const esc = CSS.escape(selected.id);
      document.querySelectorAll(`#bd-labels text.lbl[data-pid="${esc}"]`).forEach((node) => node.remove());
      document.querySelectorAll(`#bd-hits polygon[data-footprint="${esc}"]`).forEach((node) => node.remove());
      document.querySelectorAll(`#footprints ellipse[data-footprint="${esc}"]`).forEach((node) => node.remove());
      document.querySelectorAll(`.bd-mark[data-id="${esc}"]`).forEach((node) => node.remove());
      setSelectedId(null);
      say(`已删除「${selected.name}」`);
      await refresh();
    } catch (error) {
      say(error instanceof Error ? error.message : "删除没有成功");
    }
  }

  const clearRoute = useCallback(() => {
    setRouteView(null);
    setRouteLive(false);
    setWalkerProgress(null);
  }, []);

  /** 点「定位」：拿一次设备位置，把镜头带过去，并告诉你离哪个地点最近 */
  const onLocate = useCallback(async () => {
    const result = await geo.locate();
    if (!("fix" in result)) {
      say(locateFailureMessage(result.error));
      return;
    }
    if (!boot) return;
    const fix = usableFix(result.fix, boot.meta);
    if (!fix) {
      const km = result.fix.accuracy >= 1000 ? `${(result.fix.accuracy / 1000).toFixed(0)} 公里` : `${Math.round(result.fix.accuracy)} 米`;
      say(`定位精度只有约 ${km}，这次先不采用`);
      return;
    }
    const { x, y } = fixToPx(fix, boot.meta);
    setFocusPoint({ x, y, seq: Date.now() });
    let nearest: { name: string; meters: number } | null = null;
    for (const p of boot.places) {
      const meters = distanceMeters(fix, p);
      if (!nearest || meters < nearest.meters) nearest = { name: p.name, meters };
    }
    if (nearest) {
      say(
        nearest.meters <= 150
          ? `已定位 · 你就在${nearest.name}旁边（约 ${Math.round(nearest.meters)} 米）`
          : `已定位 · 离你最近的是${nearest.name}（约 ${nearest.meters >= 1000 ? `${(nearest.meters / 1000).toFixed(1)} 公里` : `${Math.round(nearest.meters)} 米`}）`,
      );
    }
  }, [boot, geo.locate, say]);

  const navigateTo = useCallback(
    async (place: Place) => {
      openPlace(place);
      if (!boot) return;
      const fromId = boot.me.currentPlaceId ?? "south-gate";
      const toPx = (coords: [number, number][]) =>
        coords.map(([lng, lat]) => {
          const px = fixToPx({ lng, lat, accuracy: 0, at: 0 }, boot.meta);
          return [px.x, px.y] as [number, number];
        });
      const show = (coords: [number, number][], meters: number, minutes: number, fromName: string, live: boolean) => {
        setRouteView({ coords, meters, minutes, toId: place.id, fromName });
        setRouteLive(live);
        setFocus({ id: place.id, seq: Date.now() });
      };
      // 已经有可用的实时定位：直接从真实位置出发，并持续跟随
      const live = usableFix(geo.fix, boot.meta);
      if (live) {
        if (distanceMeters(live, place) <= ARRIVE_RADIUS_M) {
          clearRoute();
          say(`你已经在${place.name}了`);
          return;
        }
        try {
          const result = await api.routeFromPoint(live.lng, live.lat, place.id);
          show(toPx(result.coords), result.meters, result.minutes, "你的位置", true);
          geo.startWatch();
          return;
        } catch {
          // 从真实位置走不通就退回到从所在地点出发
        }
      }
      if (fromId === place.id) {
        clearRoute();
        say(`你已经在${place.name}了`);
        return;
      }
      try {
        const result = await api.route(fromId, place.id);
        show(toPx(result.coords), result.meters, result.minutes, boot.places.find((item) => item.id === fromId)?.name ?? "你所在的位置", false);
      } catch (error) {
        clearRoute();
        say(error instanceof Error ? error.message : "路线暂时算不出来");
        return;
      }
      // 还没定位过：顺手问一次；拿到了就把路线升级成从真实位置出发（不打断当前的预览）
      if (geo.status === "idle" || geo.status === "requesting") {
        void geo.locate().then((asked) => {
          if (!("fix" in asked) || !usableFix(asked.fix, boot.meta)) return;
          void api
            .routeFromPoint(asked.fix.lng, asked.fix.lat, place.id)
            .then((up) => {
              setRouteView((prev) =>
                prev && prev.toId === place.id
                  ? { coords: toPx(up.coords), meters: up.meters, minutes: up.minutes, toId: place.id, fromName: "你的位置" }
                  : prev,
              );
              setRouteLive(true);
              geo.startWatch();
            })
            .catch(() => {});
        });
      }
    },
    [boot, openPlace, say, geo.fix, geo.status, geo.locate, geo.startWatch, clearRoute],
  );

  const openBooth = useCallback(() => {
    if (!boot) return;
    const w = window as unknown as {
      openCampusBooth?: (config: Record<string, unknown>) => void;
      CampusModel?: { avatarOptions: typeof AVATAR_OPTIONS };
    };
    if (!w.openCampusBooth) {
      say("照相亭还没准备好，稍等一下再点");
      return;
    }
    w.CampusModel = w.CampusModel ?? { avatarOptions: AVATAR_OPTIONS };
    w.openCampusBooth({
      current: { look: boot.me.look, tone: boot.me.tone, item: boot.me.item },
      header: "照相亭",
      // 队友的照相亭在 showModal 返回后会立刻 document.querySelector('.booth-card')，
      // 所以这里必须同步把 DOM 挂上去
      showModal: (html: string, _kind: string, cls: string) => flushSync(() => setBooth({ html, cls })),
      save: (draft: { look: string; tone: string; item: string }) => {
        setBooth(null);
        void doMe(draft);
      },
      cancel: () => setBooth(null),
    });
  }, [boot, doMe, say]);

  // 路线一清掉就停止跟随，别在后台一直耗电
  useEffect(() => {
    if (!routeView && geo.watching) geo.stopWatch();
  }, [routeView, geo.watching, geo.stopWatch]);

  const matches = useMemo(() => {
    const needle = query.trim();
    if (!needle) return [];
    const hit = places.filter((place) => place.name.includes(needle) || place.blurb.includes(needle));
    // 名字命中的排前面，名字相等的排最前；避免 blurb 里带关键词的地点插队
    hit.sort((a, b) => {
      const an = a.name.includes(needle) ? 0 : 1;
      const bn = b.name.includes(needle) ? 0 : 1;
      if (an !== bn) return an - bn;
      return a.name === needle ? -1 : b.name === needle ? 1 : 0;
    });
    return hit.slice(0, 8);
  }, [places, query]);

  const daily = boot?.quests.find((q) => q.phase === "active" || q.phase === "ready") ?? boot?.quests[0] ?? null;
  const questIds = useMemo(() => (daily ? daily.steps.filter((s) => !s.done && s.placeId).map((s) => s.placeId as string) : []), [daily]);
  const psDistance = useCallback(
    (place: PlaceView): string => {
      // 有可用的设备定位就按真实位置算距离，否则按「我到了」记录的所在地点
      const live = usableFix(geo.fix, boot?.meta);
      const from = live
        ? live
        : boot
          ? boot.places.find((p) => p.id === boot.me.currentPlaceId) ?? boot.places.find((p) => p.id === "south-gate")
          : undefined;
      if (!from) return "";
      const m = Math.round(haversineMeters(from, place));
      return m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${m}m`;
    },
    [boot, geo.fix],
  );

  const owners = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [placeId, info] of Object.entries(boot?.storiesByPlace ?? {})) if (info.ownerId) map[placeId] = info.ownerId;
    return map;
  }, [boot]);

  // 地图气泡：每个地点点赞最高的一条故事（zoom 足够时直接在地图上点赞）
  const storyNotes = useMemo(() => {
    const map: Record<string, { id: string; title: string; author: string; likes: number; liked: boolean }> = {};
    for (const [placeId, info] of Object.entries(boot?.storiesByPlace ?? {})) {
      if (info.topStory) map[placeId] = info.topStory;
    }
    return map;
  }, [boot]);

  async function likeStory(storyId: string) {
    try {
      await api.like(storyId);
      await refresh();
    } catch (error) {
      say(error instanceof Error ? error.message : "点赞失败");
    }
  }

  const liveFix = usableFix(geo.fix, boot?.meta);
  const geoDot = useMemo(() => (boot && liveFix ? fixToPx(liveFix, boot.meta) : null), [boot, liveFix]);
  // 导航中的松鼠：实时模式下跟着真实定位走；否则（桌面、未授权）走预览动画
  const walkerTarget = useMemo(() => boot?.places.find((p) => p.id === routeView?.toId) ?? null, [boot, routeView?.toId]);
  const walkerFix = routeView && routeLive && isFreshFix(geo.fix) ? geo.fix : null;
  const walker = routeView && boot && walkerTarget ? (
    <RouteWalker
      coords={routeView.coords}
      meters={routeView.meters}
      minutes={routeView.minutes}
      meta={boot.meta}
      to={{ lng: walkerTarget.lng, lat: walkerTarget.lat }}
      fix={walkerFix}
      onArrive={() => {
        say(`到啦：${walkerTarget.name}，盖个章吧`);
        setSelectedId(walkerTarget.id);
      }}
      onProgress={setWalkerProgress}
    />
  ) : null;

  const brand = useMemo(
    () =>
      boot && vendor
        ? avatarSvg({ look: boot.me.look, tone: boot.me.tone, item: boot.me.item } as Parameters<typeof avatarSvg>[0], "wave")
        : "",
    [boot, vendor],
  );

  async function doVisit() {
    if (!selected || busy) return;
    setBusy(true);
    try {
      // 带上设备定位，由服务端核验是不是真的站在这里
      const live = usableFix(geo.fix, boot?.meta);
      const result = await api.visit(selected.id, live ? { lng: live.lng, lat: live.lat, accuracy: live.accuracy } : undefined);
      await Promise.all([refresh(), loadDetail(selected.id)]);
      if (result.geo?.onsite) say(`${selected.name} · 已确认你在现场`);
      else if (result.special) say(`${selected.name} · 盖到一枚${result.special.title}`);
      else say(`到访记下了：${selected.name}`);
    } catch (error) {
      say(error instanceof Error ? error.message : "到访失败");
    } finally {
      setBusy(false);
    }
  }

  /** 把足迹画成一张 720×960 的卡，方便发出去 */
  async function shareCard() {
    if (!boot) return;
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 960;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const svgToImage = (svg: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      });

    ctx.fillStyle = "#fff5df";
    ctx.fillRect(0, 0, 720, 960);
    ctx.strokeStyle = "#403024";
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, 680, 920);
    ctx.fillStyle = "#fa747a";
    ctx.fillRect(20, 20, 680, 92);
    ctx.fillStyle = "#fff5df";
    ctx.font = "bold 40px system-ui, sans-serif";
    ctx.fillText("华科探索", 52, 82);
    ctx.font = "22px system-ui, sans-serif";
    ctx.fillText("把校园走成你的故事", 300, 80);

    try {
      const avatar = await svgToImage(avatarSvg(boot.me, "idle"));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(avatar, 60, 156, 168, 200);
    } catch {
      // 头像画不出来就跳过，不影响整张卡
    }

    ctx.fillStyle = "#403024";
    ctx.font = "bold 38px system-ui, sans-serif";
    ctx.fillText(boot.me.name, 256, 210);
    ctx.font = "22px system-ui, sans-serif";
    ctx.fillStyle = "#806f5a";
    const squad = boot.squads.find((item) => item.id === boot.me.squadId);
    ctx.fillText(`${squad ? squad.name : "还没入队"} · ${boot.me.title}`, 256, 248);

    const stats = [
      ["去过", `${boot.me.summary.visitedCount} 个地方`],
      ["留下", `${boot.me.summary.storyCount} 条故事`],
      ["守着", `${boot.me.summary.ownedCount} 个地点`],
      ["拿到", `${boot.me.summary.achievementCount} 个称号`],
    ];
    stats.forEach(([label, value], index) => {
      const x = 60 + (index % 2) * 320;
      const y = 320 + Math.floor(index / 2) * 96;
      ctx.fillStyle = "#fff9ec";
      ctx.fillRect(x, y, 292, 76);
      ctx.strokeStyle = "#d5bb91";
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, 292, 76);
      ctx.fillStyle = "#806f5a";
      ctx.font = "20px system-ui, sans-serif";
      ctx.fillText(label, x + 18, y + 30);
      ctx.fillStyle = "#403024";
      ctx.font = "bold 26px system-ui, sans-serif";
      ctx.fillText(value, x + 18, y + 62);
    });

    const stamps = [...boot.me.questStamps.map((item) => item.art), ...boot.places.filter((p) => p.visited).slice(0, 8).map((p) => p.stampArt)];
    let sx = 60;
    let sy = 548;
    for (const art of stamps.slice(0, 8)) {
      try {
        const image = await svgToImage(stampSvg(art));
        ctx.drawImage(image, sx, sy, 76, 76);
      } catch {
        // 单枚印章失败不影响整张卡
      }
      sx += 84;
      if (sx > 640) {
        sx = 60;
        sy += 88;
      }
    }

    ctx.fillStyle = "#403024";
    ctx.font = "bold 26px system-ui, sans-serif";
    ctx.fillText("最近走的路", 60, 820);
    ctx.fillStyle = "#806f5a";
    ctx.font = "20px system-ui, sans-serif";
    const recent = boot.places.filter((p) => p.visited).slice(0, 4).map((p) => p.name);
    ctx.fillText(recent.length ? recent.join(" · ") : "还没开始，从南大门走起", 60, 856);
    ctx.fillText("华中科技大学 · 真实路网与楼栋", 60, 900);

    const link = document.createElement("a");
    link.download = "华科探索-足迹卡.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    say("足迹卡已经存到你电脑上了");
  }

  async function doCreateSquad(name: string) {
    if (busy) return;
    setBusy(true);
    try {
      await api.createSquad(name);
      await refresh();
      say(`「${name}」建好了，已经把你放进队里`);
    } catch (error) {
      say(error instanceof Error ? error.message : "建队没成功");
    } finally {
      setBusy(false);
    }
  }

  async function doMe(patch: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      await api.me(patch);
      await refresh();
      say("档案更新了");
    } catch (error) {
      say(error instanceof Error ? error.message : "更新失败");
    } finally {
      setBusy(false);
    }
  }

  /** 图片压到 1024px 宽的 jpeg dataURL，避免把 base64 原图塞进请求 */
  function pickStoryImage(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setStoryImage(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function doPublish() {
    if (!selected || busy) return;
    if (title.trim().length < 2) return say("标题至少写两个字");
    if (body.trim().length < 6) return say("正文再多写一点");
    setBusy(true);
    try {
      await api.publish(selected.id, title.trim(), body.trim(), storyImage);
      setCompose(false);
      setTitle("");
      setBody("");
      setStoryImage("");
      await Promise.all([refresh(), loadDetail(selected.id)]);
      say("故事已经留在这里了");
    } catch (error) {
      say(error instanceof Error ? error.message : "投递失败");
    } finally {
      setBusy(false);
    }
  }

  async function doLike(story: StoryView) {
    try {
      await api.like(story.id);
      if (selected) await Promise.all([loadDetail(selected.id), refresh()]);
    } catch (error) {
      say(error instanceof Error ? error.message : "点赞失败");
    }
  }

  async function doQuest(action: QuestView["next"], answer?: string, questId?: string) {
    const activeQuest = questId ?? daily?.id;
    if (!activeQuest || !action) return;
    setBusy(true);
    try {
      // visit / publish 是「去这里」的提示：委托还没接才要 accept，已经接了就直接带路
      if ((action.action === "visit" || action.action === "publish") && (daily?.phase ?? "available") !== "available") {
        if (action.placeId) {
          setFocus({ id: action.placeId, seq: Date.now() });
          setPanel("none");
        }
        return;
      }
      const kind = action.action === "visit" || action.action === "publish" ? "accept" : action.action;
      if (kind === "accept") {
        await api.quest(activeQuest, "accept");
        await refresh();
        say("委托接了，去地图上找它");
      } else if (kind === "guess") {
        if (!answer) return say("先选一个地点");
        const next = await api.quest(activeQuest, "answer", answer);
        if (next.wrongHint) say(next.wrongHint);
        await refresh();
      } else if (kind === "claim") {
        await api.quest(activeQuest, "claim");
        await refresh();
        say(`领到印章：${daily?.reward ?? "纪念章"}`);
      }
      if (action.placeId) {
        setFocus({ id: action.placeId, seq: Date.now() });
        setPanel("none");
      }
    } catch (error) {
      say(error instanceof Error ? error.message : "委托操作失败");
    } finally {
      setBusy(false);
    }
  }

  if (!boot) {
    return (
      <div className="map-loading">
        <span className="loading-sun">✦</span>
        {failed ?? "正在打开你的像素校园…"}
      </div>
    );
  }

  return (
    <div className={["app-shell", routeView ? "route-active" : "", selected ? "sheet-open" : "", panel !== "none" || compose ? "modal-open" : ""].filter(Boolean).join(" ")}>
      <header className="topbar pixel-panel">
        <div className="brand">
          <span className="brand-avatar" aria-hidden="true" dangerouslySetInnerHTML={{ __html: brand }} />
          <span>
            <strong>华科探索</strong>
            <small>
              {boot.me.name} · {boot.me.title}
            </small>
          </span>
        </div>
        <div className="header-right">
          {weather ? (
            <span className="weather" title={`校园天气 · ${weatherLabel(weather.code, weather.isDay)} ${weather.temp}°`}>
              <Icon name={weatherIconName(weather.code, weather.isDay) as IconName} />
              <b>{weatherLabel(weather.code, weather.isDay)} {weather.temp}°</b>
            </span>
          ) : null}
          <button
            type="button"
            className={["dev-toggle", devMode ? "active" : ""].filter(Boolean).join(" ")}
            aria-pressed={devMode}
            title="开发者模式：打开地点卡可修改地点名称与介绍"
            onClick={toggleDevMode}
          >
            <Icon name="info" />
            <b>开发</b>
          </button>
          <button type="button" className="icon-button" aria-label="我的档案" onClick={() => setPanel("profile")}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z" />
            </svg>
          </button>
        </div>
      </header>

      <button type="button" className="discover-chip pixel-panel" onClick={() => setPanel("intel")} aria-label="校园情报">
        <span>✦</span>
        {(() => {
          if (!intel) return "校园情报";
          const parts = [];
          if (intel.lessons.length > 0) parts.push(`${intel.lessons.length} 节课`);
          if (intel.matches.length > 0) parts.push(`${intel.matches.length} 场球`);
          if (intel.posts.length > 0) parts.push(`${intel.posts.length} 条新鲜事`);
          return parts.length > 0 ? parts.join(" · ") : "校园情报";
        })()}
      </button>
      <GameMap
        meta={boot.meta}
        places={places}
        selectedId={selectedId}
        onSelect={openPlace}
        route={routeView?.coords ?? null}
        questIds={[...questIds, ...(intel?.lessons ?? []).map((lesson) => lesson.placeId).filter((id): id is string => Boolean(id))]}
        owners={owners}
        meId={boot.me.id}
        focus={focus}
        storyNotes={storyNotes}
        onLikeStory={(storyId) => void likeStory(storyId)}
        devMode={devMode}
        onDevCreate={(bid, cat) => {
          setDevCreateName("");
          setDevCreate({ bid, cat });
        }}
        geoPoint={geoDot}
        onLocate={() => void onLocate()}
        geoBusy={geo.status === "requesting"}
        focusPoint={focusPoint}
        walker={walker}
      />

      {routeView ? (
        <div className="route-banner pixel-panel" role="status">
          <span className="route-line-icon" aria-hidden="true" />
          <span>
            {routeLive ? "从你的位置出发" : `从${routeView.fromName}出发`} · 步行 {routeView.meters} 米 · 约 {routeView.minutes} 分钟
            {walkerProgress
              ? walkerProgress.mode === "live"
                ? walkerProgress.remaining > 0
                  ? ` · 还剩约 ${walkerProgress.remaining} 米`
                  : " · 已到终点附近"
                : " · 松鼠在前面带路"
              : ""}
          </span>
          <button type="button" className="icon-button" aria-label="清除路线" onClick={clearRoute}>
            ✕
          </button>
        </div>
      ) : null}

      <section className="search-dock" aria-label="查找地点">
        <div className="search-box pixel-panel">
          <span id="search-icon">
            <Icon name="search" size={24} />
          </span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索地点、故事或委托"
            aria-label="搜索地点或故事"
          />
          {query ? (
            <button type="button" className="search-clear" aria-label="清空" onClick={() => setQuery("")}>
              ✕
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        {query.trim() ? (
          <div className="search-results pixel-panel">
            {matches.slice(0, 6).map((place) => (
              <button key={place.id} type="button" className="search-result" onClick={() => openPlace(place)}>
                {categoryIcon(place.category) ? (
                  <img className="search-result-icon" src={categoryIcon(place.category) ?? ""} alt="" />
                ) : (
                  <Icon name="search" size={22} />
                )}
                <span>
                  <strong>{place.name}</strong>
                  <small>{place.blurb || categoryLabel(place.category)}</small>
                </span>
              </button>
            ))}
            {matches.length === 0 ? <p className="search-empty">没找到这栋楼，换个说法试试。</p> : null}
          </div>
        ) : null}
      </section>

      {daily && questCardOpen ? (
        <aside id="quest-card" className="quest-card pixel-panel" aria-label="校园委托板">
          <div className="quest-title">
            <span className="quest-spark" aria-hidden="true">✦</span>
            <b>校园委托板</b>
            <button
              type="button"
              className="icon-btn compact"
              aria-label="收起委托板"
              onClick={() => setQuestCardOpen(false)}
            >
              <Icon name="close" size={15} />
            </button>
          </div>
          <p>挑一张委托，去校园里找线索。</p>
          <div className="quest-progress">
            <span>{daily.trackerText || daily.phaseLabel}</span>
            <span className="progress-track" aria-hidden="true">
              <i style={{ width: `${Math.round((daily.step / Math.max(1, daily.total)) * 100)}%` }} />
            </span>
          </div>
          <div className="quest-actions">
            <button type="button" id="open-quests" onClick={() => setPanel("quest")}>
              翻开委托
            </button>
            <button type="button" className="text-button" id="quest-library" onClick={() => {
              const library = boot.places.find((place) => place.id === "library");
              if (library) openPlace(toPlace(library));
            }}>
              从图书馆开始
            </button>
          </div>
        </aside>
      ) : null}

      {daily && !questCardOpen ? (
        <button type="button" id="quest-bookmark" className="quest-bookmark" aria-label="展开校园委托板" onClick={() => setQuestCardOpen(true)}>
          委托板
        </button>
      ) : null}

      {selected ? (
        <section className="place-sheet pixel-panel" aria-label={selected.name}>
          {selected.sprite ? (
            <div className="sheet-hero">
              <img className="sheet-hero-img" src={`/game/assets/landmarks/${selected.sprite}.png`} alt="" />
              <button type="button" className="icon-btn sheet-close" aria-label="关闭" onClick={() => setSelectedId(null)}>
                <Icon name="close" size={17} />
              </button>
              <span className="sheet-category">{categoryLabel(selected.category)}</span>
            </div>
          ) : (
            <div className="sheet-flat-head">
              <span className="sheet-category-flat">
                {SHEET_CATEGORY_ICON[selected.category] ? (
                  <img src={SHEET_CATEGORY_ICON[selected.category]} alt="" width={18} height={18} />
                ) : null}
                {categoryLabel(selected.category)}
              </span>
              <button type="button" className="icon-btn sheet-close" aria-label="关闭" onClick={() => setSelectedId(null)}>
                <Icon name="close" size={17} />
              </button>
            </div>
          )}

          <div className="sheet-scroll">
            <div className="place-heading">
              <div>
                <h1>{selected.name}</h1>
                <p>
                  <Icon name="footsteps" /> 距你 {psDistance(selected) || "—"}
                </p>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {devMode ? (
                  <>
                    <button
                      type="button"
                      className="text-button"
                      style={{ marginTop: 0 }}
                      onClick={() => {
                        setDevName(selected.name);
                        setDevEditing(true);
                      }}
                    >
                      改名
                    </button>
                    <button type="button" className="text-button dev-danger" style={{ marginTop: 0 }} onClick={() => void doDeletePlace()}>
                      删除
                    </button>
                  </>
                ) : null}
                <button type="button" className="mini-button" onClick={() => void navigateTo(toPlace(selected))}>
                  <Icon name="compass" /> 去这里
                </button>
              </div>
            </div>
            {devEditing && selected ? (
              <div className="form-row" style={{ margin: "4px 0 10px" }}>
                <input
                  type="text"
                  value={devName}
                  maxLength={24}
                  onChange={(event) => setDevName(event.target.value)}
                  placeholder="新的地点名（1–24 字）"
                />
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button type="button" className="primary-button" style={{ minHeight: 38 }} onClick={() => void doRenamePlace()}>
                    保存
                  </button>
                  <button type="button" className="secondary-button" style={{ minHeight: 38 }} onClick={() => setDevEditing(false)}>
                    取消
                  </button>
                </div>
              </div>
            ) : null}
            <p className="place-description">{selected.blurb || "校园的一角。"}</p>

            {detail?.owner ? (
              <div className="owner-banner">
                <span
                  className="owner-avatar"
                  aria-hidden="true"
                  dangerouslySetInnerHTML={{ __html: avatarSvg(defaultAvatarOptions(detail.owner.author)) }}
                />
                <span className="owner-info">
                  <small>👑 当前占领者</small>
                  <strong>@{detail.owner.author}</strong>
                  <span className="heart-inline">♥ {detail.owner.likes}</span>
                </span>
                <span className="pennant" aria-hidden="true">
                  {placeTitle(selected)}
                </span>
              </div>
            ) : (
              <p className="empty-owner">这里还没有人占领。写下第一条故事，再攒点赞，这里就是你的了。</p>
            )}

            {(() => {
              const lessons = (intel?.lessons ?? []).filter((lesson) => lesson.placeId === selected.id);
              const match = (intel?.matches ?? []).find((item) => item.placeId === selected.id);
              const posts = (intel?.posts ?? []).filter((post) => post.placeId === selected.id).slice(0, 2);
              if (lessons.length === 0 && !match && posts.length === 0) return null;
              return (
                <div className="place-intel-cards">
                  {lessons.length ? (
                    <p className="gq-hint place-intel">今天在这里上课：{lessons.map((lesson) => lesson.course).join("、")}</p>
                  ) : null}
                  {match ? (
                    <p className="gq-hint place-intel">
                      {match.start.slice(11, 16)} 有球局，还差 {match.slots} 人
                    </p>
                  ) : null}
                  {posts.map((post) => (
                    <div key={post.id} className="hot-card pixel-panel">
                      <b>{post.title}</b>
                      <span>{post.excerpt}</span>
                      <small>
                        校园新鲜事 · ♥ {post.likes} · 评论 {post.comments}
                      </small>
                    </div>
                  ))}
                </div>
              );
            })()}

            {!detail?.place.visited ? (
              <div className="empty-owner">
                <strong>还没人来占领这里</strong>
                <br />
                到达这里，留下第一个校园瞬间，你就有机会成为首任占领者。
              </div>
            ) : null}

            <div className="story-section-title">
              <span>这里发生的故事</span>
              <small>{detail ? `${detail.stories.length} 条 · 按获赞排序` : ""}</small>
            </div>
            {(detail?.stories ?? []).slice(0, 4).map((story) => (
              <article key={story.id} className="story-card">
                <div className="story-card-head">
                  <span
                    className="mini-avatar"
                    aria-hidden="true"
                    dangerouslySetInnerHTML={{ __html: avatarSvg(defaultAvatarOptions(story.author)) }}
                  />
                  <span className="author-name">@{story.author}</span>
                </div>
                <h2>{story.title}</h2>
                {story.image ? (
                  <img className="story-photo" src={story.image} alt={`${story.title}的照片`} loading="lazy" />
                ) : null}
                <p>{story.body}</p>
                <div className="story-card-footer">
                  <button
                    type="button"
                    className={`like-button${story.liked ? " liked" : ""}`}
                    onClick={() => void doLike(story)}
                    aria-label={story.liked ? "取消喜欢" : "喜欢"}
                    aria-pressed={story.liked}
                  >
                    <Icon name="heart" size={15} /> {story.likes}
                  </button>
                  {detail?.owner && detail.owner.author !== story.author && detail.owner.likes > story.likes ? (
                    <span className="claim-hint">再获 {detail.owner.likes - story.likes} 赞即可占领</span>
                  ) : null}
                </div>
              </article>
            ))}
            {detail && detail.stories.length === 0 ? (
              <p className="empty-state">这里还没有故事，你可以做第一个。</p>
            ) : null}
          </div>

          <footer className="sheet-footer">
            <button
              type="button"
              className="primary-button"
              disabled={busy}
              onClick={() => (detail?.place.visited ? setCompose(true) : doVisit())}
            >
              <Icon name="crown" /> {detail?.place.visited ? "发布故事，挑战占领" : "我也来挑战"}
            </button>
          </footer>
        </section>
      ) : null}

      <nav className="bottom-nav pixel-panel" aria-label="主导航">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`nav-item${tab === t.id ? " active" : ""}`}
            data-nav={t.id}
            onClick={() => {
              setTab(t.id);
              if (t.id === "footprints") setPanel("footprints");
              if (t.id === "profile") setPanel("profile");
              if (t.id === "publish") selected && setCompose(true);
            }}
          >
            {t.id === "publish" ? (
              <span className="publish-nav-icon" data-icon aria-hidden="true" />
            ) : (
              <span className="nav-icon" data-icon aria-hidden="true" />
            )}
            <span className="nav-text">{t.label}</span>
          </button>
        ))}
      </nav>

      {/* 她分支右下角的珊瑚色发布浮钮 */}
      <button
        type="button"
        className="floating-publish"
        aria-label="发布故事"
        onClick={() => {
          const cur = boot.me.currentPlaceId ? boot.places.find((p) => p.id === boot.me.currentPlaceId) : null;
          if (cur && cur.visited) {
            setSelectedId(cur.id);
            setDetail(null);
            void loadDetail(cur.id);
            setCompose(true);
          } else if (selected && detail?.place.visited) {
            setCompose(true);
          } else {
            say("先到访一个地点，才能在那里留下故事");
          }
        }}
      >
        <span id="floating-plus">
          <Icon name="plus" size={32} />
        </span>
        <small>留下故事</small>
      </button>

      {(panel === "quest" || panel === "footprints" || panel === "intel") ? (
        <div className="modal-layer" role="dialog" aria-modal="true">
          <div className="modal-card pixel-panel">
            <header className="modal-header">
              <h1>{panel === "quest" ? "校园委托板" : panel === "footprints" ? "今日足迹" : "校园情报"}</h1>
              <button type="button" className="icon-btn" aria-label="关闭" onClick={() => setPanel("none")}>
                <Icon name="close" size={17} />
              </button>
            </header>

            {panel === "quest" && daily ? (() => {
              const shown = boot.quests.find((quest) => quest.id === (questTab ?? daily.id)) ?? daily;
              const solving = shown.phase === "active" && shown.next?.action === "guess";
              return (
                <div className="modal-body quest-ledger">
                  <div className="quest-tabs" role="group" aria-label="挑选委托">
                    {boot.quests.map((quest) => (
                      <button
                        key={quest.id}
                        type="button"
                        aria-pressed={quest.id === shown.id}
                        onClick={() => setQuestTab(quest.id)}
                      >
                        <span dangerouslySetInnerHTML={{ __html: stampSvg(quest.art) }} />
                        <span>{quest.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="quest-sheet">
                    <div className="quest-sheet-head">
                      <div>
                        <small>{shown.kind} · {shown.phaseLabel}</small>
                        <h2>{shown.name}</h2>
                      </div>
                      <div className="quest-emblem" dangerouslySetInnerHTML={{ __html: stampSvg(shown.art) }} />
                    </div>
                    <p className="quest-intro">{shown.intro}</p>
                    <ol className="quest-itinerary">
                      {shown.steps.map((step, index) => (
                        <li key={`${shown.id}-${index}`} className={step.done ? "done" : step.current && shown.phase === "active" ? "now" : ""}>
                          <i aria-hidden="true">{step.done ? "✓" : index + 1}</i>
                          {step.concealed && !step.done ? "前往解出线索的地点" : step.label}
                        </li>
                      ))}
                    </ol>
                    {solving && shown.clue ? (
                      <div className="quest-clue">
                        <p>{shown.clue}</p>
                        <div className="quest-guesses" role="group" aria-label="选择地点">
                          {shown.guessOptions.map((option) => (
                            <button key={option.id} type="button" disabled={busy} onClick={() => void doQuest(shown.next, option.id, shown.id)}>
                              {option.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <p className="quest-answer" role="status">{shown.wrongHint ?? ""}</p>
                    <div className="quest-reward">
                      <div>
                        <small>{shown.phase === "claimed" ? "已收入我的纪念章" : "完成可领取"}</small>
                        <strong>{shown.reward}</strong>
                      </div>
                      {shown.phase === "available" ? (
                        <button type="button" className="quest-seal" disabled={busy} onClick={() => void doQuest({ action: "accept", placeId: null, label: null }, undefined, shown.id)}>
                          接下委托
                        </button>
                      ) : null}
                      {shown.phase === "ready" ? (
                        <button type="button" className="quest-seal" disabled={busy} onClick={() => void doQuest({ action: "claim", placeId: null, label: null }, undefined, shown.id)}>
                          领取纪念章
                        </button>
                      ) : null}
                      {shown.phase === "active" && !solving && shown.next ? (
                        <button type="button" className="quest-seal" disabled={busy} onClick={() => void doQuest(shown.next)}>
                          {shown.next.label ?? (shown.next.action === "publish" ? "写观察手记" : "在地图上找")}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })() : null}

            {panel === "footprints" ? (() => {
              const me = boot.me;
              const dateLabel = new Date().toLocaleDateString("zh-CN", {
                timeZone: "Asia/Shanghai",
                month: "long",
                day: "numeric",
                weekday: "long",
              });
              return (
                <>
                  <div className="modal-body">
                    <span className="section-eyebrow">{dateLabel}</span>
                    <h2 className="journal-heading">把今天，走成一个故事。</h2>
                    <p className="journal-subtitle">只收集你主动留下的到访与分享，每个小小瞬间都算数。</p>
                    <div className="stats-grid">
                      <div className="stat-box"><b>{me.todayVisits.length}</b><span>到访地点</span></div>
                      <div className="stat-box"><b>{me.summary.storyCount}</b><span>发布故事</span></div>
                      <div className="stat-box"><b>{me.achievements.length + me.questStamps.length}</b><span>解锁成就</span></div>
                    </div>
                    <div className="story-section-title"><span>今天的探索记录</span><small>点开即可回到地图</small></div>
                    {me.todayVisits.length ? (
                      <ol className="timeline">
                        {[...me.todayVisits].reverse().map((visit) => (
                          <li key={`${visit.placeId}-${visit.at}`}>
                            <button type="button" onClick={() => { setPanel("none"); const place = boot.places.find((item) => item.id === visit.placeId); if (place) openPlace(toPlace(place)); }}>
                              <strong>{visit.placeName}</strong>
                              <small>{new Date(visit.at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })} · 主动到访记录</small>
                            </button>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <div className="empty-state">
                        <img className="empty-mascot" src="/game/assets/mascot.png" alt="" aria-hidden="true" />
                        <h3>今天的冒险，还没有开始</h3>
                        <p>选一个想去的地点，到访之后，<br />这里就会留下你的第一枚足迹。</p>
                      </div>
                    )}
                    <p className="small-note">到访来自你主动确认的到访记录，不记录全天轨迹。</p>
                    {boot.notices.length ? (
                      <section className="gq-quest-stamps" aria-label="最近">
                        <h3>最近</h3>
                        <ul className="gq-notices">
                          {boot.notices.map((notice) => (
                            <li key={notice.id}>
                              <button type="button" className="gq-link" onClick={() => openPlace(toPlace(boot.places.find((p) => p.id === notice.placeId)!))}>
                                {notice.text}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ) : null}
                    {me.questStamps.length ? (
                      <section className="gq-quest-stamps" aria-label="委托纪念章">
                        <h3>委托纪念章</h3>
                        <div className="gq-stamp-grid">
                          {me.questStamps.map((stamp) => (
                            <div key={stamp.questId} className="gq-stamp quest">
                              <span dangerouslySetInnerHTML={{ __html: stampSvg(stamp.art) }} />
                              <small>{stamp.name}</small>
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : null}
                    {me.specialStamps?.length ? (
                      <section className="gq-quest-stamps" aria-label="天气限定章">
                        <h3>天气限定章</h3>
                        <div className="gq-stamp-grid">
                          {me.specialStamps.map((stamp) => (
                            <div key={`${stamp.day}-${stamp.kind}`} className="gq-stamp weather">
                              <span dangerouslySetInnerHTML={{ __html: stampSvg(stamp.art) }} />
                              <small>{stamp.title} · {stamp.day.slice(5)}</small>
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : null}
                    <h3 className="gq-subhead">去过的地点</h3>
                    <div className="gq-stamp-grid">
                      {boot.places.filter((p) => p.visited).map((p) => (
                        <button key={p.id} type="button" className="gq-stamp" onClick={() => openPlace(toPlace(p))}>
                          <span dangerouslySetInnerHTML={{ __html: stampSvg(p.stampArt) }} />
                          <small>{p.name}</small>
                        </button>
                      ))}
                      {me.summary.visitedCount === 0 ? <p className="gq-empty">还没有盖过章，去校门口走一趟吧。</p> : null}
                    </div>
                  </div>
                  <footer className="modal-footer">
                    <button type="button" className="primary-button" onClick={() => void shareCard()}>
                      <Icon name="save" /> 生成今日战绩卡
                    </button>
                  </footer>
                </>
              );
            })() : null}

            {panel === "intel" ? (
              <IntelPanel
                data={intel}
                places={boot.places}
                onGo={(placeId) => {
                  setPanel("none");
                  const place = boot.places.find((item) => item.id === placeId);
                  if (place) void navigateTo(toPlace(place));
                }}
              />
            ) : null}

          </div>
        </div>
      ) : null}

      {boot && panel === "profile" ? (
        <Journal
          me={boot.me}
          places={boot.places}
          avatarOptions={avatarOptions ?? { look: {}, tone: {}, item: {} }}
          busy={busy}
          squads={boot.squads}
          people={boot.people}
          squadId={boot.me.squadId}
          activity={boot.squadActivity}
          onClose={() => setPanel("none")}
          onOpenBooth={openBooth}
          onMe={(patch) => void doMe(patch)}
          onGo={(placeId) => {
            setPanel("none");
            setSelectedId(placeId);
            const place = boot.places.find((item) => item.id === placeId);
            if (place) navigateTo(toPlace(place));
          }}
          onJoin={(squadId) => void doMe({ squadId })}
          onCreate={(name) => void doCreateSquad(name)}
        />
      ) : null}

      {booth ? (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="照相亭">
          <div className={`modal-card pixel-panel ${booth.cls}`} dangerouslySetInnerHTML={{ __html: booth.html }} />
        </div>
      ) : null}

      {devCreate ? (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="给未命名建筑命名" onClick={(e) => e.target === e.currentTarget && setDevCreate(null)}>
          <div className="modal-card pixel-panel">
            <header className="modal-header">
              <h1>给这栋楼命名</h1>
              <button type="button" className="icon-btn" aria-label="关闭" onClick={() => setDevCreate(null)}>
                ×
              </button>
            </header>
            <div className="modal-body">
              <div className="form-row">
                <input
                  type="text"
                  value={devCreateName}
                  maxLength={24}
                  autoFocus
                  placeholder="地点名（1–24 字）"
                  onChange={(event) => setDevCreateName(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && void doCreatePlace()}
                />
              </div>
              <p className="form-hint">类别 {devCreate.cat} · 坐标取自真实楼栋轮廓，命名后立即可到访、写故事、被占领。</p>
            </div>
            <footer className="modal-footer">
              <button type="button" className="secondary-button" onClick={() => setDevCreate(null)}>
                取消
              </button>
              <button type="button" className="primary-button" onClick={() => void doCreatePlace()}>
                保存
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      {compose ? (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="发布故事">
          <div className="modal-card pixel-panel compose-card">
            <header className="modal-header">
              <button type="button" className="icon-btn" aria-label="返回" onClick={() => setCompose(false)}>
                <Icon name="back" size={17} />
              </button>
              <h2>发布故事</h2>
            </header>
            <div className="modal-body">
              <div className="location-confirm">
                <Icon name="check" />
                <div className="location-text">
                  <strong className="arrived">定位成功 · 已到达 {selected?.name ?? "未知地点"}</strong>
                  <small>只有亲自到场，才能在这里留下故事</small>
                </div>
              </div>
              <div className="form-row">
                <label htmlFor="story-title">标题</label>
                <input
                  id="story-title"
                  type="text"
                  value={title}
                  maxLength={32}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="今天也在图书馆偷偷升级"
                />
                <p className="field-count">{title.length}/32</p>
              </div>
              <div className="form-row">
                <label htmlFor="story-body">你的校园故事</label>
                <textarea
                  id="story-body"
                  value={body}
                  maxLength={500}
                  rows={5}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="分享这里发生的事、发现的好去处，或一个想记住的瞬间…"
                />
                <p className="field-count">{body.length}/500</p>
              </div>
              <div className="form-row">
                <label>
                  留下一张照片 <span style={{ fontWeight: 400, color: "#998465" }}>（可选）</span>
                </label>
                <div className="upload-row">
                  {storyImage ? (
                    <div className="upload-preview">
                      <img src={storyImage} alt="待发布的故事图片" />
                      <button type="button" className="remove-image" aria-label="移除图片" onClick={() => setStoryImage("")}>
                        <Icon name="close" size={14} />
                      </button>
                    </div>
                  ) : null}
                  <label className="upload-tile">
                    <Icon name="plus" />
                    <span>添加图片</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      aria-label="添加故事图片"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) pickStoryImage(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
              <p className="form-hint">
                <Icon name="crown" />
                <span>单条故事获赞超过当前第一名，即可占领地点。每个人对同一条故事可点赞一次，也可取消。</span>
              </p>
            </div>
            <footer className="modal-footer">
              <button type="button" className="primary-button" disabled={busy} onClick={() => void doPublish()}>
                <Icon name="upload" /> 发布故事
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      {toast ? <div className="toast-stack">{toast}</div> : null}
    </div>
  );
}
