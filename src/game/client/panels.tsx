"use client";

/**
 * 校园情报与人际面板：课表、球局、新鲜事、小队、同行。
 *
 * 只负责展示和回调，所有写操作都走 api.ts，失败由 GameApp 统一 toast。
 */

import { useState } from "react";
import type {
  AvatarOptionsView,
  BingyanView,
  HotView,
  LessonView,
  MatchView,
  MeView,
  PeopleView,
  PlaceView,
  SquadActivityView,
  SquadView,
} from "./api";
import { avatarSvg, stampSvg } from "./vendor";

type IntelProps = {
  data: BingyanView | null;
  places: PlaceView[];
  onGo: (placeId: string) => void;
};

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

function period(lesson: LessonView): string {
  if (lesson.startTime && lesson.endTime) return `${lesson.startTime.slice(0, 5)}–${lesson.endTime.slice(0, 5)}`;
  return `第 ${lesson.startPeriod}-${lesson.endPeriod} 节`;
}


/** 第二位同学贡献的 48px 卡通图标，按场景取用 */
const PLACE_ICONS: Record<string, string> = {
  teaching: "study",
  college: "study",
  sports: "sport",
  canteen: "food",
  dorm: "bike",
  landmark: "atlas",
  public: "service",
  staff: "atlas",
  other: "tea",
};

function placeIcon(place: PlaceView | undefined): string | null {
  if (!place) return null;
  const name = PLACE_ICONS[place.category];
  return name ? `/game/assets/icons/${name}.png` : null;
}

export function IntelPanel({ data, places, onGo }: IntelProps) {
  const [preferred, setPreferred] = useState<"lesson" | "match" | "post" | null>(null);
  const byId = new Map(places.map((place) => [place.id, place]));

  if (!data) return <p className="gq-empty">正在取今天的校园情报…</p>;
  if (!data.hasKey) {
    return <p className="gq-empty">还没配冰岩 key，课表、球局和新鲜事暂时读不到。其他功能不受影响。</p>;
  }

  // 只保留有数据的板块：课表要账号同步过才有，球局看上游，新鲜事基本常在。
  const available = (
    [
      { key: "lesson" as const, count: data.lessons.length },
      { key: "match" as const, count: data.matches.length },
      { key: "post" as const, count: data.posts.length },
    ]
  ).filter((entry) => entry.count > 0);

  if (available.length === 0) {
    const reason =
      data.degraded.badminton ??
      data.degraded.schedule ??
      data.degraded.hot ??
      "冰岩服务暂时不可用，校园情报休息中，晚点再来看看。";
    return (
      <div className="empty-state">
        <img className="empty-mascot" src="/game/assets/mascot.png" alt="" aria-hidden="true" />
        <h3>校园情报暂时是空的</h3>
        <p>{reason}</p>
      </div>
    );
  }

  const tab = preferred && available.some((entry) => entry.key === preferred) ? preferred : available[0].key;

  const go = (placeId: string | null) => {
    if (!placeId) return;
    if (!byId.has(placeId)) return;
    onGo(placeId);
  };

  return (
    <div className="intel">
      <div className="intel-tabs" role="tablist">
        {available.map((entry) => {
          const [icon, label] =
            entry.key === "lesson"
              ? ["/game/assets/icons/study.png", "今天有课"]
              : entry.key === "match"
                ? ["/game/assets/icons/sport.png", "约球"]
                : ["/game/assets/icons/tea.png", "新鲜事"];
          return (
            <button
              key={entry.key}
              type="button"
              className={`intel-tab${tab === entry.key ? " on" : ""}`}
              onClick={() => setPreferred(entry.key)}
            >
              <img src={icon} alt="" width={22} height={22} /> {label} <b>{entry.count}</b>
            </button>
          );
        })}
      </div>

      {tab === "lesson" ? (
        <div className="intel-list">
          {(() => {
            // 按节次排序，抽取今天要跑的地点（去重），给你一条“今天要去哪里”的清单
            const sorted = [...data.lessons].sort(
              (a, b) => (a.startPeriod ?? 99) - (b.startPeriod ?? 99),
            );
            const seen = new Set<string>();
            const route: { placeId: string; name: string; periods: number[] }[] = [];
            for (const lesson of sorted) {
              if (!lesson.placeId || seen.has(lesson.placeId)) continue;
              seen.add(lesson.placeId);
              route.push({
                placeId: lesson.placeId,
                name: lesson.placeName ?? lesson.location ?? "未知地点",
                periods: [lesson.startPeriod ?? 0],
              });
            }
            if (route.length === 0) return null;
            return (
              <div className="intel-today">
                <p className="intel-today-title">
                  今天 {data.lessons.length} 节课，要去 <b>{route.length}</b> 个地方
                  <small>（同步自你登录的 HUSToday 课表）</small>
                </p>
                <div className="intel-today-chips">
                  {route.map((stop, index) => (
                    <button key={stop.placeId} type="button" className="intel-today-chip" onClick={() => go(stop.placeId)}>
                      <i>{index + 1}</i> {stop.name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
          {data.day ? (
            <p className="gq-hint">
              {data.day.date} · 第 {data.day.week} 周 · 周{WEEKDAYS[data.day.weekday] ?? ""}
              {data.day.inTerm ? "" : "（假期）"}
            </p>
          ) : null}
          {data.lessons.map((lesson, index) => (
            <div key={`${lesson.course}-${index}`} className="intel-row">
              <div>
                {placeIcon(lesson.placeId ? byId.get(lesson.placeId) : undefined) ? (
                  <img className="intel-icon" src={placeIcon(lesson.placeId ? byId.get(lesson.placeId) : undefined) ?? undefined} alt="" width={24} height={24} />
                ) : null}
                <strong>{lesson.course}</strong>
                <small>
                  {period(lesson)}
                  {lesson.placeName ? ` · ${lesson.placeName}` : lesson.location ? ` · ${lesson.location}` : ""}
                </small>
              </div>
              {lesson.placeId ? (
                <button type="button" className="mini-button" onClick={() => go(lesson.placeId)}>
                  顺路去看看
                </button>
              ) : null}
            </div>
          ))}
          {data.lessons.length === 0 ? (
            <p className="gq-empty">
              {data.degraded.schedule
                ? data.degraded.schedule
                : data.day
                  ? "今天课表上是空的，去校园里逛一圈吧。"
                  : "今天不在教学周（或还没排课），去校园里逛一圈吧。"}
            </p>
          ) : null}
        </div>
      ) : null}

      {tab === "match" ? (
        <div className="intel-list">
          {data.matches.map((match: MatchView) => (
            <div key={match.id} className="intel-row">
              <div>
                <img className="intel-icon" src="/game/assets/icons/sport.png" alt="" width={24} height={24} />
                <strong>{match.title}</strong>
                <small>
                  {match.start.slice(5, 16).replace("T", " ")} · {match.placeName ?? match.location} · 还差 {match.slots} 人
                </small>
              </div>
              {match.placeId ? (
                <button type="button" className="mini-button" onClick={() => go(match.placeId)}>
                  去球场
                </button>
              ) : null}
            </div>
          ))}
          {data.matches.length === 0 ? (
            <p className="gq-empty">{data.degraded.badminton ?? "现在没有可报名的球局，晚点再来看看。"}</p>
          ) : null}
        </div>
      ) : null}

      {tab === "post" ? (
        <div className="intel-list">
          {data.posts.map((post: HotView) => (
            <div key={post.id} className="intel-row">
              <div>
                {placeIcon(post.placeId ? byId.get(post.placeId) : undefined) ? (
                  <img className="intel-icon" src={placeIcon(post.placeId ? byId.get(post.placeId) : undefined) ?? undefined} alt="" width={24} height={24} />
                ) : <img className="intel-icon" src="/game/assets/icons/tea.png" alt="" width={24} height={24} />}
                <strong>{post.title}</strong>
                <small>{post.excerpt}</small>
              </div>
              {post.placeId ? (
                <button type="button" className="mini-button" onClick={() => go(post.placeId)}>
                  去这里
                </button>
              ) : null}
            </div>
          ))}
          {data.posts.length === 0 ? (
            <p className="gq-empty">{data.degraded.hot ?? "今天还没有新动态。"}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type PeopleProps = {
  squads: SquadView[];
  people: PeopleView[];
  squadId: string | null;
  busy: boolean;
  activity: SquadActivityView | null;
  onJoin: (squadId: string | null) => void;
  onCreate: (name: string) => void;
  onGo: (placeId: string) => void;
};

export function PeoplePanel({ squads, people, squadId, busy, activity, onJoin, onCreate, onGo }: PeopleProps) {
  const [name, setName] = useState("");
  return (
    <div className="people">
      <h4>小队</h4>
      <div className="people-squads">
        {squads.map((squad) => (
          <button
            key={squad.id}
            type="button"
            className={`gq-tag squad${squad.id === squadId ? " on" : ""}`}
            disabled={busy}
            onClick={() => onJoin(squad.id === squadId ? null : squad.id)}
          >
            {squad.name}
            <small>{squad.members.length} 人</small>
          </button>
        ))}
      </div>
      <form
        className="gq-field people-create"
        onSubmit={(event) => {
          event.preventDefault();
          const clean = name.trim();
          if (clean.length < 2) return;
          onCreate(clean);
          setName("");
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={20}
          placeholder="自己建一个小队，比如「早八逃兵」"
          aria-label="小队名"
        />
        <button type="submit" className="gq-action" disabled={busy || name.trim().length < 2}>
          建队
        </button>
      </form>

      {activity ? (
        <section className="people-route" aria-label="今日小队路线">
          <h4>
            今日小队路线 · {activity.squad.name}
            <small>
              {activity.done}/{activity.total}
            </small>
          </h4>
          <ol>
            {activity.checkpoints.map((checkpoint, index) => (
              <li key={checkpoint.placeId} className={checkpoint.members.some((m) => m.id === activity.mineId) ? "on" : ""}>
                <span className="route-index">{index + 1}</span>
                <div>
                  <strong>{checkpoint.name}</strong>
                  <small>
                    {checkpoint.members.length
                      ? `${checkpoint.members.map((member) => member.name).join("、")} 今天到过`
                      : "还没人去，你可以打头阵"}
                  </small>
                </div>
                <button type="button" className="gq-link" onClick={() => onGo(checkpoint.placeId)}>
                  带我去
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <h4>可能同路的人</h4>
      <div className="people-list">
        {people.map((person) => (
          <div key={person.id} className="people-row">
            <span
              className="people-avatar"
              dangerouslySetInnerHTML={{
                __html: avatarSvg({ look: person.look, tone: person.tone, item: person.item } as Parameters<typeof avatarSvg>[0], "idle"),
              }}
            />
            <div>
              <strong>{person.name}</strong>
              <small>
                {person.squadName ? `${person.squadName} · ` : ""}
                {person.sharedPlaces.length ? `都去过 ${person.sharedPlaces.join("、")}` : "足迹有点重合"}
              </small>
            </div>
          </div>
        ))}
        {people.length === 0 ? <p className="gq-empty">多盖几个章，就会遇到走过同一条路的人。</p> : null}
      </div>
    </div>
  );
}

/* ---------------- 探索手账（React 版队友 journal） ---------------- */

/** 图鉴收录的 24 个地标，按队友的四类分页 */
const JOURNAL_TAB_NAMES: Record<string, string> = {
  主校区图书馆: "学习",
  西十二楼: "学习",
  东九楼: "学习",
  南一楼: "学习",
  逸夫科技楼: "学习",
  校史馆: "风景",
  青年园: "风景",
  喻家山: "风景",
  喻家湖: "风景",
  东九湖: "风景",
  荷塘: "风景",
  源湖: "风景",
  毛泽东像: "风景",
  爱因斯坦广场: "风景",
  醉晚亭: "风景",
  建校纪念碑: "风景",
  南大门: "风景",
  中心操场: "运动",
  光谷体育馆: "运动",
  游泳馆: "运动",
  沁苑: "生活",
  韵苑: "生活",
  集锦园: "生活",
  百景园餐厅: "生活",
};
const JOURNAL_TABS = ["学习", "风景", "运动", "生活"] as const;
const CATEGORY_CN: Record<string, string> = {
  teaching: "上课",
  college: "学院",
  landmark: "风景",
  sports: "运动",
  dorm: "宿舍",
  canteen: "食堂",
  public: "公共",
};
const METER_INKS = ["", "green", "coral", "blue"] as const;

type JournalProps = {
  me: MeView;
  places: PlaceView[];
  avatarOptions: AvatarOptionsView;
  busy: boolean;
  squads: SquadView[];
  people: PeopleView[];
  squadId: string | null;
  activity: SquadActivityView | null;
  onClose: () => void;
  onOpenBooth: () => void;
  onMe: (patch: { name?: string; look?: string; tone?: string; item?: string; title?: string }) => void;
  onGo: (placeId: string) => void;
  onJoin: (squadId: string | null) => void;
  onCreate: (name: string) => void;
};

export function Journal({
  me,
  places,
  avatarOptions,
  busy,
  squads,
  people,
  squadId,
  activity,
  onClose,
  onOpenBooth,
  onMe,
  onGo,
  onJoin,
  onCreate,
}: JournalProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tab, setTab] = useState<(typeof JOURNAL_TABS)[number]>("学习");
  const [detailId, setDetailId] = useState<string | null>(null);
  const earned = new Set(me.achievements.map((a) => a.placeId));
  const atlas = places.filter((p) => JOURNAL_TAB_NAMES[p.name] === tab);
  const detail = detailId ? places.find((p) => p.id === detailId) ?? null : null;
  const detailEarned = detail ? earned.has(detail.id) : false;
  const wearing = detail ? me.titlePlaceId === detail.id : false;
  const bars = me.preferences.categories.slice().sort((a, b) => b.count - a.count).slice(0, 4);
  const maxBar = Math.max(1, ...bars.map((b) => b.count));

  return (
    <div className="modal-layer" role="dialog" aria-modal="true" aria-label="探索手账" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card journal-card">
        <header className="modal-header">
          <h1>探索手账 · 华科校园</h1>
          <button type="button" className="icon-btn" aria-label="关闭手账" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="journal-scroll">
          <div className="journal-cover">
            <div className="journal-id">
              <button type="button" className="journal-portrait" aria-label="去照相亭换个形象" onClick={onOpenBooth}>
                <span
                  dangerouslySetInnerHTML={{
                    __html: avatarSvg({ look: me.look, tone: me.tone, item: me.item } as Parameters<typeof avatarSvg>[0], "idle"),
                  }}
                />
              </button>
              <div className="journal-identity">
                <h2>{me.name}</h2>
                <button type="button" className="journal-title-button" onClick={() => setPickerOpen((v) => !v)} aria-expanded={pickerOpen}>
                  <span
                    dangerouslySetInnerHTML={{
                      __html: stampSvg(
                        me.achievements.find((a) => a.placeId === me.titlePlaceId)?.art ?? "ribbon",
                      ),
                    }}
                  />
                  <span>
                    <small>佩戴称号</small>
                    <strong>{me.title}</strong>
                  </span>
                  <b aria-hidden="true">▾</b>
                </button>
              </div>
            </div>
          </div>

          {pickerOpen ? (
            <div className="journal-picker">
              <div className="title-options">
                {me.titleOptions.map((option) => (
                  <button
                    key={option.id || "default"}
                    type="button"
                    aria-pressed={me.titlePlaceId === option.id}
                    disabled={busy}
                    onClick={() => {
                      onMe({ title: option.id });
                      setPickerOpen(false);
                    }}
                  >
                    {option.title}
                  </button>
                ))}
              </div>
              <p className="field-note">称号来自你占领过的地点，占领一个新地方就能解锁一枚新锦旗。</p>
            </div>
          ) : null}

          <div className="journal-stats">
            <div>
              <b>{me.summary.visitedCount}</b>
              <span>到过</span>
            </div>
            <div>
              <b>{me.summary.storyCount}</b>
              <span>故事</span>
            </div>
            <div>
              <b>{me.summary.achievementCount}</b>
              <span>称号</span>
            </div>
          </div>

          <div className="journal-pages">
            <div className="journal-col">
            <div className="journal-block">
              <h2>
                成就图鉴 <small>占领地点解锁</small>
              </h2>
              <div className="journal-tabs" role="tablist">
                {JOURNAL_TABS.map((name) => (
                  <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>
                    {name}
                  </button>
                ))}
              </div>
              <div className="journal-stamps">
                {atlas.map((place) => {
                  const has = earned.has(place.id);
                  return (
                    <button
                      key={place.id}
                      type="button"
                      className={`journal-stamp${has ? " earned" : " locked"}${detailId === place.id ? "" : ""}`}
                      aria-expanded={detailId === place.id}
                      onClick={() => setDetailId(detailId === place.id ? null : place.id)}
                    >
                      <span className={`stamp-picture${has ? "" : " locked"}`}>
                        {place.sprite ? (
                          <img src={`/game/assets/landmarks/${place.sprite}-sm.png`} alt="" draggable={false} />
                        ) : (
                          <span dangerouslySetInnerHTML={{ __html: stampSvg(place.stampArt) }} />
                        )}
                      </span>
                      <span className="stamp-label">
                        <strong>{place.name}</strong>
                        <small>{has ? place.achievement : "尚未解锁"}</small>
                      </span>
                    </button>
                  );
                })}
              </div>

              {detail ? (
                <div className="stamp-detail">
                  <div className="stamp-detail-heading">
                    <strong>
                      {detail.name} · {detail.achievement}
                    </strong>
                    <small>{detailEarned ? "已解锁" : "未解锁"}</small>
                  </div>
                  <p>
                    {detailEarned
                      ? `你在 ${detail.name} 留下了足迹并成为占领者，这枚称号已经写进你的手账。`
                      : `到 ${detail.name} 盖一枚章，再写下一条点赞最高的故事，就能把这枚锦旗带回家。`}
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="journal-action" onClick={() => onGo(detail.id)}>
                      去看看
                    </button>
                    {detailEarned && !wearing ? (
                      <button type="button" className="journal-action" disabled={busy} onClick={() => onMe({ title: detail.id })}>
                        佩戴此称号
                      </button>
                    ) : null}
                    {wearing ? <span className="field-note" style={{ alignSelf: "center" }}>正戴着这枚称号</span> : null}
                  </div>
                </div>
              ) : null}
            </div>

              <div className="journal-block">
                <h2>小队与同行</h2>
                <PeoplePanel squads={squads} people={people} squadId={squadId} busy={busy} activity={activity} onJoin={onJoin} onCreate={onCreate} onGo={onGo} />
              </div>
            </div>

            <div className="journal-side">
              <div className="journal-block mascot-block">
                <img src="/game/assets/mascot.png" alt="校园吉祥物" width={64} height={100} />
                <p>走一走，把校园收进你的手账。</p>
              </div>
              <div className="journal-block preference-block">
                <h2>
                  偏好总结 <small>去过 {me.preferences.totalVisits} 次</small>
                </h2>
                <p className="preference-head">
                  {bars.length
                    ? "你去过的地方大概是这种构成——"
                    : "还没盖章，先去校园里走一走吧。"}
                </p>
                <ul className="preference-bars">
                  {bars.map((bar, index) => (
                    <li key={bar.category}>
                      <b>{CATEGORY_CN[bar.category] ?? bar.category}</b>
                      <span className={`journal-meter ${METER_INKS[index] ?? ""}`.trim()}>
                        <i style={{ width: `${Math.round((bar.count / maxBar) * 100)}%` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="journal-block journal-stories">
                <h2>
                  我的故事 <small>{me.myStories.length} 条</small>
                </h2>
                {me.myStories.map((story) => (
                  <button key={story.id} type="button" className="my-story-row" onClick={() => onGo(story.placeId)}>
                    <span>
                      <strong>{story.title}</strong>
                      <small>
                        {story.placeName} · {story.likes} 赞
                      </small>
                    </span>
                    <span>›</span>
                  </button>
                ))}
                {me.myStories.length === 0 ? <p className="field-note">到一个地方，写一条故事，它就会收进这里。</p> : null}
              </div>

              <div className="journal-block">
                <h2>
                  委托纪念章 <small>{me.questStamps.length} 枚</small>
                </h2>
                <div className="journal-stamps">
                  {me.questStamps.map((stamp) => (
                    <div key={stamp.questId} className="journal-stamp earned">
                      <span className="stamp-picture">
                        <span dangerouslySetInnerHTML={{ __html: stampSvg(stamp.art) }} />
                      </span>
                      <span className="stamp-label">
                        <strong>{stamp.name}</strong>
                        <small>委托完成纪念</small>
                      </span>
                    </div>
                  ))}
                  {me.questStamps.length === 0 ? <p className="field-note">接一份委托并走完它，就能得到第一枚纪念章。</p> : null}
                </div>
              </div>

              <div className="journal-block">
                <h2>我的形象</h2>
                <div className="gq-field" style={{ display: "grid", gap: 8, marginTop: 9 }}>
                  <select value={me.look} disabled={busy} onChange={(e) => onMe({ look: e.target.value })} aria-label="样子">
                    {Object.entries(avatarOptions.look).map(([value, label]) => (
                      <option key={value} value={value}>
                        样子：{label}
                      </option>
                    ))}
                  </select>
                  <select value={me.tone} disabled={busy} onChange={(e) => onMe({ tone: e.target.value })} aria-label="肤色">
                    {Object.entries(avatarOptions.tone).map(([value, label]) => (
                      <option key={value} value={value}>
                        肤色：{label}
                      </option>
                    ))}
                  </select>
                  <select value={me.item} disabled={busy} onChange={(e) => onMe({ item: e.target.value })} aria-label="手里拿着">
                    {Object.entries(avatarOptions.item).map(([value, label]) => (
                      <option key={value} value={value}>
                        手里：{label}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="journal-action" disabled={busy} onClick={onOpenBooth}>
                    去照相亭拍一张
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <footer className="journal-footer">
          <button type="button" className="journal-link" onClick={onOpenBooth}>
            照相亭
          </button>
          <button type="button" className="journal-link" onClick={onClose}>
            合上手账
          </button>
        </footer>
      </div>
    </div>
  );
}
