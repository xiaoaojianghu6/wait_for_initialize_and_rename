"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import GameMap from "./map/GameMap";
import { avatarSvg, stampSvg, useVendorScripts } from "./vendor";
import { api, type Bootstrap, type PlaceDetail, type PlaceView, type QuestView, type StoryView } from "./api";
import type { Place, PlaceCategory } from "./types";

type Tab = "explore" | "footprints" | "publish" | "profile";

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
  const [panel, setPanel] = useState<"none" | "quest" | "footprints" | "profile">("none");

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
    void refresh();
  }, [refresh]);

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
      void loadDetail(place.id);
    },
    [loadDetail],
  );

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
      await api.visit(selected.id);
      await Promise.all([refresh(), loadDetail(selected.id)]);
      say(`到访记下了：${selected.name}`);
    } catch (error) {
      say(error instanceof Error ? error.message : "到访失败");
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
          <button type="button" className="icon-button" aria-label="我的足迹" onClick={() => setPanel("profile")}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z" />
            </svg>
          </button>
        </div>
      </header>

      <GameMap
        meta={boot.meta}
        places={places}
        selectedId={selectedId}
        onSelect={openPlace}
        questIds={questIds}
        owners={owners}
        meId={boot.me.id}
        focus={focus}
      />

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
            {detail?.owner ? <span className="gq-tag owner">{detail.owner.author} 守着这里</span> : null}
          </div>

          <div className="gq-actions">
            <button type="button" className="gq-action primary" disabled={busy} onClick={doVisit}>
              我到了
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
                  <button type="button" className={`gq-like${story.liked ? " on" : ""}`} onClick={() => void doLike(story)}>
                    ♥ {story.likes}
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
            {t.label}
          </button>
        ))}
      </nav>

      {panel !== "none" ? (
        <div className="modal-layer" role="dialog" aria-modal="true">
          <div className="modal-card pixel-panel">
            <header className="gq-modal-head">
              <h2>{panel === "quest" ? "今日委托" : panel === "footprints" ? "我的足迹" : "我的档案"}</h2>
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
              <div className="gq-stamp-grid">
                {boot.places.filter((p) => p.visited).map((p) => (
                  <button key={p.id} type="button" className="gq-stamp" onClick={() => openPlace(toPlace(p))}>
                    <span dangerouslySetInnerHTML={{ __html: stampSvg(p.stampArt) }} />
                    <small>{p.name}</small>
                  </button>
                ))}
                {boot.me.summary.visitedCount === 0 ? <p className="gq-empty">还没有盖过章，去校门口走一趟吧。</p> : null}
              </div>
            ) : null}

            {panel === "profile" ? (
              <div className="gq-profile">
                <div className="gq-avatar" dangerouslySetInnerHTML={{ __html: avatarSvg({ look: boot.me.look, tone: boot.me.tone, item: boot.me.item } as Parameters<typeof avatarSvg>[0], "idle") }} />
                <h3>{boot.me.name}</h3>
                <p className="gq-title">{boot.me.title}</p>
                <dl className="gq-stats">
                  <div><dt>到访</dt><dd>{boot.me.summary.visitedCount}</dd></div>
                  <div><dt>故事</dt><dd>{boot.me.summary.storyCount}</dd></div>
                  <div><dt>守着的点</dt><dd>{boot.me.summary.ownedCount}</dd></div>
                  <div><dt>称号</dt><dd>{boot.me.summary.achievementCount}</dd></div>
                </dl>
                <p className="gq-hint">{boot.squads.map((s) => s.name).join(" · ") || "还没加入小队"}</p>
              </div>
            ) : null}
          </div>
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
