"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import GameMap from "./map/GameMap";
import { Icon } from "./icons";
import { avatarSvg, stampSvg, useVendorScripts } from "./vendor";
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
import { IntelPanel, PeoplePanel } from "./panels";

type Tab = "explore" | "footprints" | "publish" | "profile";

/** 把 open-meteo 的 weather_code 折成中文，顶栏只放得下两三个字 */
function weatherLabel(w: WeatherView): string {
  const c = w.code;
  if (c === 0) return w.isDay ? "晴" : "晴夜";
  if (c <= 2) return "少云";
  if (c === 3) return "阴";
  if (c === 45 || c === 48) return "雾";
  if (c >= 51 && c <= 57) return "毛毛雨";
  if (c >= 61 && c <= 67) return "雨";
  if (c >= 71 && c <= 77) return "雪";
  if (c >= 80 && c <= 82) return "阵雨";
  if (c >= 85 && c <= 86) return "阵雪";
  if (c >= 95) return "雷雨";
  return "多云";
}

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

const categoryLabel = (category: string): string => CATEGORY_LABELS[category] ?? "校园一角";

/** 队友照相亭需要的选项文案：id 必须和 domain/avatar.ts 的取值范围一致 */
const AVATAR_OPTIONS = {
  look: { ginkgo: "银杏", runner: "运动", lens: "镜头", maker: "手工" },
  tone: { peach: "蜜桃", honey: "蜂蜜", umber: "赭石" },
  item: { none: "空手", book: "书", camera: "相机", leaf: "叶子" },
};

type BoothState = { html: string; cls: string };

const TABS: { id: Tab; label: string }[] = [
  { id: "explore", label: "探索" },
  { id: "footprints", label: "足迹" },
  { id: "publish", label: "发布" },
  { id: "profile", label: "我的" },
];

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
      void loadDetail(place.id);
    },
    [loadDetail],
  );

  const navigateTo = useCallback(
    async (place: Place) => {
      openPlace(place);
      if (!boot) return;
      const fromId = boot.me.currentPlaceId ?? "south-gate";
      if (fromId === place.id) {
        setRouteView(null);
        return;
      }
      try {
        const result = await api.route(fromId, place.id);
        const { origin, kx, ky } = boot.meta;
        const coords = result.coords
          .map(([lng, lat]) => [(lng - origin.lng) * kx, (origin.lat - lat) * ky] as [number, number]);
        const fromName = boot.places.find((item) => item.id === fromId)?.name ?? "你所在的位置";
        setRouteView({ coords, meters: result.meters, minutes: result.minutes, toId: place.id, fromName });
        setFocus({ id: place.id, seq: Date.now() });
      } catch (error) {
        setRouteView(null);
        say(error instanceof Error ? error.message : "路线暂时算不出来");
      }
    },
    [boot, openPlace, say],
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

  const matches = useMemo(() => {
    const needle = query.trim();
    if (!needle) return [];
    return places.filter((place) => place.name.includes(needle) || place.blurb.includes(needle)).slice(0, 8);
  }, [places, query]);

  const daily = boot?.quests.find((q) => q.phase === "active" || q.phase === "ready") ?? boot?.quests[0] ?? null;
  const questIds = useMemo(() => (daily ? daily.steps.filter((s) => !s.done && s.placeId).map((s) => s.placeId as string) : []), [daily]);
  const owners = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [placeId, info] of Object.entries(boot?.storiesByPlace ?? {})) if (info.ownerId) map[placeId] = info.ownerId;
    return map;
  }, [boot]);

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
      const result = await api.visit(selected.id);
      await Promise.all([refresh(), loadDetail(selected.id)]);
      if (result.special) say(`${selected.name} · 盖到一枚${result.special.title}`);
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

  async function doPublish() {
    if (!selected || busy) return;
    if (title.trim().length < 2) return say("标题至少写两个字");
    if (body.trim().length < 6) return say("正文再多写一点");
    setBusy(true);
    try {
      await api.publish(selected.id, title.trim(), body.trim());
      setCompose(false);
      setTitle("");
      setBody("");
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

  async function doQuest(action: QuestView["next"], answer?: string) {
    if (!daily || !action) return;
    setBusy(true);
    try {
      // visit / publish 是「去这里」的提示：委托还没接才要 accept，已经接了就直接带路
      if ((action.action === "visit" || action.action === "publish") && daily.phase !== "available") {
        if (action.placeId) {
          setFocus({ id: action.placeId, seq: Date.now() });
          setPanel("none");
        }
        return;
      }
      const kind = action.action === "visit" || action.action === "publish" ? "accept" : action.action;
      if (kind === "accept") {
        await api.quest(daily.id, "accept");
        await refresh();
        say("委托接了，去地图上找它");
      } else if (kind === "guess") {
        if (!answer) return say("先选一个地点");
        const next = await api.quest(daily.id, "answer", answer);
        if (next.wrongHint) say(next.wrongHint);
        await refresh();
      } else if (kind === "claim") {
        await api.quest(daily.id, "claim");
        await refresh();
        say(`领到印章：${daily.reward}`);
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
    <div className="app-shell">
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
            <span className="weather-chip" title={`校园天气 · ${weatherLabel(weather)} ${weather.temp}°`}>
              {weatherLabel(weather)} {weather.temp}°
            </span>
          ) : null}
          <button type="button" className="icon-button" aria-label="我的档案" onClick={() => setPanel("profile")}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z" />
            </svg>
          </button>
        </div>
      </header>

      <div className="intel-strip" aria-label="校园情报">
        <button type="button" className="intel-chip" onClick={() => setPanel("intel")}>
          <b>{intel?.lessons.length ?? 0}</b> 节课
        </button>
        <button type="button" className="intel-chip" onClick={() => setPanel("intel")}>
          <b>{intel?.matches.length ?? 0}</b> 场球
        </button>
        <button type="button" className="intel-chip" onClick={() => setPanel("intel")}>
          <b>{intel?.posts.length ?? 0}</b> 条新鲜事
        </button>
      </div>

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
      />

      {routeView ? (
        <div className="route-banner pixel-panel" role="status">
          <span className="route-line-icon" aria-hidden="true" />
          <span>
            从{routeView.fromName}出发 · 步行 {routeView.meters} 米 · 约 {routeView.minutes} 分钟
          </span>
          <button type="button" className="icon-button" aria-label="清除路线" onClick={() => setRouteView(null)}>
            ✕
          </button>
        </div>
      ) : null}

      <section className="search-dock" aria-label="查找地点">
        <div className="search-box pixel-panel">
          <Icon name="search" size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="找一栋楼、一个地标"
            aria-label="搜索地点"
          />
          {query ? (
            <button type="button" className="search-clear" aria-label="清空" onClick={() => setQuery("")}>
              ✕
            </button>
          ) : null}
        </div>
        {query.trim() ? (
          <div className="search-results pixel-panel">
            {matches.slice(0, 6).map((place) => (
              <button key={place.id} type="button" className="search-result" onClick={() => openPlace(place)}>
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

      {daily ? (
        <aside className="quest-card pixel-panel" aria-label="今日委托">
          <div className="quest-title">
            <span className="quest-spark">✦</span>
            <strong>{daily.name}</strong>
          </div>
          <div className="quest-progress">
            <span>{daily.trackerText || daily.phaseLabel}</span>
            <span className="gq-bar" aria-hidden="true">
              <i style={{ width: `${Math.round((daily.step / Math.max(1, daily.total)) * 100)}%` }} />
            </span>
            <button type="button" className="gq-link" onClick={() => setPanel("quest")}>
              {daily.phase === "available" ? "接这份委托" : daily.phase === "ready" ? "去领印章" : "看路线"}
            </button>
          </div>
        </aside>
      ) : null}

      {selected ? (
        <section className="place-sheet pixel-panel" aria-label={selected.name}>
          <header className="ps-head">
            {selected.sprite ? (
              <img
                className="ps-hero"
                src={`/game/assets/landmarks/${selected.sprite}.png`}
                alt=""
                height={72}
              />
            ) : null}
            <div>
              <h2>{selected.name}</h2>
              <p className="ps-blurb">
                {selected.category === "landmark" ? "地标 · " : ""}
                {selected.blurb || "校园的一角。"}
              </p>
            </div>
            <button type="button" className="icon-button" aria-label="关闭" onClick={() => setSelectedId(null)}>
              ✕
            </button>
          </header>

          <div className="gq-meta">
            {detail?.place.visited ? <span className="gq-tag on">已到访</span> : <span className="gq-tag">还没去过</span>}
            {detail?.place.visitCount ? <span className="gq-tag">来过 {detail.place.visitCount} 次</span> : null}
            {detail?.owner ? (
              <span className="gq-tag owner">
                <Icon name="crown" size={13} /> {detail.owner.author} 守着这里
              </span>
            ) : null}
          </div>

          {(() => {
            const lessons = (intel?.lessons ?? []).filter((lesson) => lesson.placeId === selected.id);
            const match = (intel?.matches ?? []).find((item) => item.placeId === selected.id);
            if (lessons.length === 0 && !match) return null;
            return (
              <p className="gq-hint place-intel">
                {lessons.length ? `今天在这里上课：${lessons.map((lesson) => lesson.course).join("、")}` : ""}
                {lessons.length && match ? " · " : ""}
                {match ? `${match.start.slice(11, 16)} 有球局，还差 ${match.slots} 人` : ""}
              </p>
            );
          })()}

          <div className="gq-actions">
            <button type="button" className="gq-action primary" disabled={busy} onClick={doVisit}>
              我到了
            </button>
            <button type="button" className="gq-action" disabled={busy} onClick={() => void navigateTo(toPlace(selected))}>
              <Icon name="compass" size={15} /> 带我去
            </button>
            <button type="button" className="gq-action" disabled={busy || !detail?.place.visited} onClick={() => setCompose(true)}>
              写一张
            </button>
          </div>
          {!detail?.place.visited ? <p className="gq-hint">先到访，才能在这里留下故事。</p> : null}

          <ul className="gq-stories">
            {(detail?.stories ?? []).slice(0, 4).map((story) => (
              <li key={story.id} className="gq-story">
                <div className="gq-story-head">
                  <strong>{story.title}</strong>
                  <button type="button" className={`gq-like${story.liked ? " on" : ""}`} onClick={() => void doLike(story)} aria-label={story.liked ? "取消喜欢" : "喜欢"}>
                    <Icon name="heart" size={14} /> {story.likes}
                  </button>
                </div>
                <p>{story.body}</p>
                <small>{story.author}</small>
              </li>
            ))}
            {detail && detail.stories.length === 0 ? <li className="gq-empty">这里还没有故事，你可以做第一个。</li> : null}
          </ul>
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
            <span className="nav-icon" data-icon aria-hidden="true" />
            <span className="nav-text">{t.label}</span>
          </button>
        ))}
      </nav>

      {panel !== "none" ? (
        <div className="modal-layer" role="dialog" aria-modal="true">
          <div className="modal-card pixel-panel">
            <header className="gq-modal-head">
              <h2>{panel === "quest" ? "今日委托" : panel === "footprints" ? "我的足迹" : panel === "intel" ? "校园情报" : "我的档案"}</h2>
              <button type="button" className="icon-button" aria-label="关闭" onClick={() => setPanel("none")}>
                ✕
              </button>
            </header>

            {panel === "quest" && daily ? (
              <div className="gq-quest">
                <p className="gq-intro">{daily.intro}</p>
                <ol className="gq-steps">
                  {daily.steps.map((step, index) => (
                    <li key={`${step.label}-${index}`} className={`${step.done ? "done" : ""}${step.current ? " current" : ""}`}>
                      <span className="gq-step-no">{step.done ? "✓" : index + 1}</span>
                      <span>{step.concealed && !step.done ? "？？？" : step.label}</span>
                    </li>
                  ))}
                </ol>
                {daily.clue ? <p className="gq-clue">{daily.clue}</p> : null}
                {daily.next?.action === "guess" ? (
                  <div className="gq-guesses">
                    {daily.guessOptions.map((option) => (
                      <button key={option.id} type="button" className="gq-action" disabled={busy} onClick={() => void doQuest(daily.next, option.id)}>
                        {option.name}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="gq-actions">
                  {daily.next ? (
                    <button type="button" className="gq-action primary" disabled={busy} onClick={() => void doQuest(daily.next)}>
                      {daily.phase === "available" ? "接下委托" : daily.next.label ?? "继续"}
                    </button>
                  ) : null}
                  {daily.phase === "ready" ? (
                    <button type="button" className="gq-action primary" disabled={busy} onClick={() => void doQuest({ action: "claim", placeId: null, label: null })}>
                      领取 {daily.reward}
                    </button>
                  ) : null}
                </div>
                {daily.wrongHint ? <p className="gq-hint">{daily.wrongHint}</p> : null}
              </div>
            ) : null}

            {panel === "footprints" ? (
              <>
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
                {boot.me.questStamps.length ? (
                  <section className="gq-quest-stamps" aria-label="委托纪念章">
                    <h3>委托纪念章</h3>
                    <div className="gq-stamp-grid">
                      {boot.me.questStamps.map((stamp) => (
                        <div key={stamp.questId} className="gq-stamp quest">
                          <span dangerouslySetInnerHTML={{ __html: stampSvg(stamp.art) }} />
                          <small>{stamp.name}</small>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
                {boot.me.specialStamps?.length ? (
                  <section className="gq-quest-stamps" aria-label="天气限定章">
                    <h3>天气限定章</h3>
                    <div className="gq-stamp-grid">
                      {boot.me.specialStamps.map((stamp) => (
                        <div key={`${stamp.day}-${stamp.kind}`} className="gq-stamp weather">
                          <span dangerouslySetInnerHTML={{ __html: stampSvg(stamp.art) }} />
                          <small>
                            {stamp.title} · {stamp.day.slice(5)}
                          </small>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
                <button type="button" className="gq-action" onClick={() => void shareCard()}>
                  生成足迹卡
                </button>
                <h3 className="gq-subhead">去过的地点</h3>
                <div className="gq-stamp-grid">
                {boot.places.filter((p) => p.visited).map((p) => (
                  <button key={p.id} type="button" className="gq-stamp" onClick={() => openPlace(toPlace(p))}>
                    <span dangerouslySetInnerHTML={{ __html: stampSvg(p.stampArt) }} />
                    <small>{p.name}</small>
                  </button>
                ))}
                {boot.me.summary.visitedCount === 0 ? <p className="gq-empty">还没有盖过章，去校门口走一趟吧。</p> : null}
                </div>
              </>
            ) : null}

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

            {panel === "profile" ? (
              <div className="gq-profile">
                <div
                  className="gq-profile-banner"
                  style={{ backgroundImage: "url(/game/assets/profile-campus.webp)" }}
                  aria-hidden="true"
                />
                <div className="gq-avatar" dangerouslySetInnerHTML={{ __html: avatarSvg({ look: boot.me.look, tone: boot.me.tone, item: boot.me.item } as Parameters<typeof avatarSvg>[0], "idle") }} />
                <h3>{boot.me.name}</h3>
                <p className="gq-title">{boot.me.title}</p>
                <dl className="gq-stats">
                  <div><dt>到访</dt><dd>{boot.me.summary.visitedCount}</dd></div>
                  <div><dt>故事</dt><dd>{boot.me.summary.storyCount}</dd></div>
                  <div><dt>守着的点</dt><dd>{boot.me.summary.ownedCount}</dd></div>
                  <div><dt>称号</dt><dd>{boot.me.summary.achievementCount}</dd></div>
                </dl>
                {boot.me.achievements.length ? (
                  <section className="gq-achievements" aria-label="成就">
                    <h3>成就</h3>
                    <div className="gq-stamp-grid">
                      {boot.me.achievements.map((achievement) => (
                        <div key={achievement.placeId} className="gq-stamp trophy">
                          <span dangerouslySetInnerHTML={{ __html: stampSvg(achievement.art) }} />
                          <small>{achievement.title}</small>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : (
                  <p className="gq-empty">还没有称号。选一个地点写下故事，被点赞最多的人会成为那里的占领者。</p>
                )}
                {boot.me.titleOptions.length > 1 ? (
                  <label className="gq-field">
                    <span>佩戴称号</span>
                    <select
                      value={boot.me.titlePlaceId}
                      onChange={(event) => void doMe({ title: event.target.value })}
                    >
                      {boot.me.titleOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <div className="avatar-editor">
                  {avatarOptions ? (
                    <>
                      <label className="gq-field">
                        <span>样子</span>
                        <select
                          value={boot.me.look}
                          disabled={busy}
                          onChange={(e) => void doMe({ look: e.target.value })}
                        >
                          {Object.entries(avatarOptions.look).map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="gq-field">
                        <span>肤色</span>
                        <select value={boot.me.tone} disabled={busy} onChange={(e) => void doMe({ tone: e.target.value })}>
                          {Object.entries(avatarOptions.tone).map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="gq-field">
                        <span>手里</span>
                        <select value={boot.me.item} disabled={busy} onChange={(e) => void doMe({ item: e.target.value })}>
                          {Object.entries(avatarOptions.item).map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  ) : null}
                  <button type="button" className="gq-action" disabled={busy} onClick={openBooth}>
                    去照相亭拍一张
                  </button>
                  {intel?.me ? (
                    <button
                      type="button"
                      className="gq-action"
                      disabled={busy || boot.me.name === intel.me.nickname}
                      onClick={() => void doMe({ name: intel.me?.nickname ?? boot.me.name })}
                    >
                      {boot.me.name === intel.me.nickname ? `已使用 HUSToday 昵称 ${intel.me.nickname}` : `改用 HUSToday 昵称 ${intel.me.nickname}`}
                    </button>
                  ) : null}
                </div>
                <PeoplePanel
                  squads={boot.squads}
                  people={boot.people}
                  squadId={boot.me.squadId}
                  busy={busy}
                  activity={boot.squadActivity}
                  onJoin={(squadId) => void doMe({ squadId })}
                  onCreate={(name) => void doCreateSquad(name)}
                  onGo={(placeId) => {
                    const place = boot.places.find((item) => item.id === placeId);
                    if (!place) return;
                    setPanel("none");
                    setSelectedId(placeId);
                    navigateTo(toPlace(place));
                  }}
                />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {booth ? (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="照相亭">
          <div className={`modal-card pixel-panel ${booth.cls}`} dangerouslySetInnerHTML={{ __html: booth.html }} />
        </div>
      ) : null}

      {compose ? (
        <div className="modal-layer" role="dialog" aria-modal="true">
          <div className="modal-card pixel-panel gq-compose">
            <header className="gq-modal-head">
              <h2>写给下一个到这儿的人</h2>
              <button type="button" className="icon-button" aria-label="关闭" onClick={() => setCompose(false)}>
                ✕
              </button>
            </header>
            <p className="gq-hint">留给：{selected?.name ?? "当前地点"} · 印章会记下这一天</p>
            <label className="gq-field">
              <span>标题</span>
              <input value={title} maxLength={32} onChange={(e) => setTitle(e.target.value)} placeholder="一句话就好" />
            </label>
            <label className="gq-field">
              <span>正文</span>
              <textarea value={body} maxLength={500} rows={5} onChange={(e) => setBody(e.target.value)} placeholder="这里让你想起了什么？" />
            </label>
            <div className="gq-actions">
              <button type="button" className="gq-action primary" disabled={busy} onClick={() => void doPublish()}>
                留在这里
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? <div className="toast-stack">{toast}</div> : null}
    </div>
  );
}
