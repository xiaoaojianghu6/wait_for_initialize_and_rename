"use client";

import { useEffect, useState } from "react";
import { INTEREST_STATE_LABEL } from "@/matching/interest";
import { STATE_LABEL, effectiveState, isLive, type Item } from "@/matching/item";
import { GENDERS, GRADES, TAGS, type Profile, type PublicProfile } from "@/matching/profile";
import type { SceneConfig } from "@/matching/scenes";
import {
  hasContact,
  type InboxView,
  type InterestView,
  type MatchRow,
  type MatchView,
} from "@/matching/views";
import { AREA_HINT, AREA_KEYS, AREA_LABEL, type AreaKey } from "@/matching/zones";
import { call, localInput, messageOf, signed, windowOf } from "./client";

/* ---------- 样式原子：只用令牌，不写具体颜色 ---------- */

const card = "rounded-md border border-text/10 p-md";
const input = "w-full rounded-md border border-text/20 bg-surface px-sm py-sm text-sm";
const primary = "rounded-md bg-primary px-md py-sm text-sm text-primary-fg disabled:opacity-50";
const ghost = "rounded-md border border-text/20 px-md py-sm text-sm disabled:opacity-50";
const chip = "rounded-sm border px-sm py-xs text-xs disabled:opacity-50";
const chipOn = "border-primary bg-primary text-primary-fg";
const chipOff = "border-text/20";
const hint = "text-xs text-text/60";

const areaLabel = (item: Item) => AREA_LABEL[item.area ?? "off"];

/* ---------- 身份栏 ---------- */

export const NEW_IDENTITY = "__new__";

export function IdentityBar({
  viewer,
  profiles,
  onSwitch,
}: {
  viewer: string;
  profiles: PublicProfile[];
  onSwitch: (id: string) => void;
}) {
  const known = profiles.some((p) => p.id === viewer);
  return (
    <section className="border-b border-text/10 px-md py-sm">
      <div className="flex items-center gap-sm">
        <label className="shrink-0 text-xs text-text/60" htmlFor="identity">
          当前身份
        </label>
        <select
          id="identity"
          className="min-w-0 flex-1 rounded-md border border-text/20 bg-surface px-sm py-xs text-sm"
          value={viewer}
          onChange={(event) => onSwitch(event.target.value)}
        >
          {!known && <option value={viewer}>还没建信息卡</option>}
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.major ? ` · ${p.major}` : ""}
            </option>
          ))}
          <option value={NEW_IDENTITY}>换成新身份</option>
        </select>
      </div>
      <p className="mt-xs text-xs text-text/50">
        演示用：身份只是浏览器本地的一个编号，没有登录校验。换一个身份就能扮演另一个人走流程。
      </p>
    </section>
  );
}

/* ---------- 信息卡 ---------- */

export function ProfileEditor({
  viewer,
  me,
  onSaved,
  onError,
}: {
  viewer: string;
  me: Profile | null;
  onSaved: (saved: Profile) => void;
  onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(!me);
  const [name, setName] = useState(me?.name ?? "");
  const [grade, setGrade] = useState(me?.grade ?? "");
  const [gender, setGender] = useState(me?.gender ?? "");
  const [major, setMajor] = useState(me?.major ?? "");
  const [intro, setIntro] = useState(me?.intro ?? "");
  const [tags, setTags] = useState<string[]>(me?.tags ?? []);
  const [contact, setContact] = useState(me?.contact ?? "");
  const [saving, setSaving] = useState(false);

  // 换身份时把表单换成那个人的信息卡；同一个人保存后不重置，避免打断输入
  useEffect(() => {
    setName(me?.name ?? "");
    setGrade(me?.grade ?? "");
    setGender(me?.gender ?? "");
    setMajor(me?.major ?? "");
    setIntro(me?.intro ?? "");
    setTags(me?.tags ?? []);
    setContact(me?.contact ?? "");
    setOpen(!me);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id]);

  function toggleTag(tag: string) {
    setTags((now) => (now.includes(tag) ? now.filter((t) => t !== tag) : [...now, tag]));
  }

  async function save() {
    setSaving(true);
    try {
      const saved = await call<Profile>("/api/profiles", viewer, {
        method: "POST",
        body: JSON.stringify({ name, grade, gender, major, intro, tags, contact }),
      });
      onSaved(saved);
    } catch (error) {
      onError(messageOf(error));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <section className="border-b border-text/10 px-md py-sm">
        <div className="flex items-center gap-sm">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{me?.name}</p>
            <p className={`truncate ${hint}`}>
              {[me?.grade, me?.major].filter(Boolean).join(" · ") || "没填年级和专业"}
            </p>
          </div>
          <button type="button" className={ghost} onClick={() => setOpen(true)}>
            改信息卡
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="border-b border-text/10 px-md py-md">
      <p className="text-sm font-medium">信息卡</p>
      <p className={`mt-xs ${hint}`}>
        信息卡会跟着你的条目一起给对方看。联系方式只在你和对方撮合成功后才公开。
      </p>

      <div className="mt-sm grid grid-cols-2 gap-sm">
        <label className="block">
          <span className={hint}>名字（必填）</span>
          <input className={`${input} mt-xs`} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block">
          <span className={hint}>联系方式（必填）</span>
          <input
            className={`${input} mt-xs`}
            placeholder="微信 / 手机号"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />
        </label>
        <label className="block">
          <span className={hint}>年级</span>
          <select className={`${input} mt-xs`} value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">不填</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={hint}>性别</span>
          <select className={`${input} mt-xs`} value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="">不填</option>
            {GENDERS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="mt-sm block">
        <span className={hint}>专业</span>
        <input className={`${input} mt-xs`} value={major} onChange={(e) => setMajor(e.target.value)} />
      </label>

      <label className="mt-sm block">
        <span className={hint}>自我介绍（会参与匹配里的文本相似度）</span>
        <textarea
          className={`${input} mt-xs min-h-[4rem]`}
          placeholder="例：喜欢看电影和打羽毛球，周末常泡图书馆"
          value={intro}
          onChange={(e) => setIntro(e.target.value)}
        />
      </label>

      <div className="mt-sm">
        <p className={hint}>兴趣标签</p>
        <div className="mt-xs flex flex-wrap gap-xs">
          {TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              className={`${chip} ${tags.includes(tag) ? chipOn : chipOff}`}
              onClick={() => toggleTag(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-md flex gap-sm">
        <button type="button" className={primary} disabled={saving} onClick={() => void save()}>
          {saving ? "保存中…" : "保存信息卡"}
        </button>
        {me && (
          <button type="button" className={ghost} onClick={() => setOpen(false)}>
            收起
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------- 发布 ---------- */

type PlaceLite = { id: number; name: string };

export function PublishForm({
  viewer,
  scenes,
  canPublish,
  onPublished,
  onError,
}: {
  viewer: string;
  scenes: SceneConfig[];
  canPublish: boolean;
  onPublished: (item: Item) => void;
  onError: (message: string) => void;
}) {
  const [sceneKey, setSceneKey] = useState<string>(scenes[0]?.key ?? "pair");
  const [side, setSide] = useState<"supply" | "demand">("supply");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [freeform, setFreeform] = useState<Record<string, string>>({});
  const [whenStart, setWhenStart] = useState("");
  const [whenEnd, setWhenEnd] = useState("");
  const [area, setArea] = useState<AreaKey | null>(null);
  const [place, setPlace] = useState<PlaceLite | null>(null);
  const [placeQuery, setPlaceQuery] = useState("");
  const [places, setPlaces] = useState<PlaceLite[]>([]);
  const [peopleMax, setPeopleMax] = useState("4");
  const [randomOptIn, setRandomOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // 时间窗要等挂载后再填默认值：服务端渲染时算出来的会和浏览器端不一致
  useEffect(() => {
    setWhenStart(localInput(1));
    setWhenEnd(localInput(3));
  }, []);

  const scene = scenes.find((s) => s.key === sceneKey) ?? scenes[0];

  useEffect(() => {
    const query = placeQuery.trim();
    if (!query) {
      setPlaces([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void call<{ items: PlaceLite[] }>(`/api/places?q=${encodeURIComponent(query)}`, viewer)
        .then((data) => setPlaces(data.items.slice(0, 8)))
        .catch(() => setPlaces([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [placeQuery, viewer]);

  if (!scene) {
    return <p className="px-md py-lg text-sm text-text/60">正在加载场景…</p>;
  }

  function pickScene(key: string) {
    setSceneKey(key);
    setChoices({});
    setFreeform({});
    setRandomOptIn(false);
  }

  function toggleChoice(field: string, value: string) {
    setChoices((now) => ({ ...now, [field]: now[field] === value ? "" : value }));
  }

  async function submit() {
    if (!whenStart || !whenEnd) {
      onError("先填好开始和结束时间。");
      return;
    }
    setSubmitting(true);
    try {
      const item = await call<Item>("/api/items", viewer, {
        method: "POST",
        body: JSON.stringify({
          scene: scene?.key,
          side,
          whenStart: new Date(whenStart).toISOString(),
          whenEnd: new Date(whenEnd).toISOString(),
          area,
          placeId: place?.id ?? null,
          placeName: place?.name ?? "",
          choices,
          freeform,
          payload: scene?.peopleMax && side === "supply" ? { peopleMax: Number(peopleMax) } : {},
          randomOptIn: scene?.key === "group" ? randomOptIn : false,
        }),
      });
      setFreeform({});
      onPublished(item);
    } catch (error) {
      onError(messageOf(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="px-md py-md">
      {!canPublish && (
        <p className="mb-md rounded-md border border-danger/40 p-sm text-xs text-danger">
          先在上面建好信息卡才能发条目。
        </p>
      )}

      <p className={hint}>场景</p>
      <div className="mt-xs grid grid-cols-3 gap-xs">
        {scenes.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`${chip} ${s.key === scene.key ? chipOn : chipOff}`}
            onClick={() => pickScene(s.key)}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="mt-md grid grid-cols-2 gap-xs">
        {(["supply", "demand"] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={`${chip} ${side === value ? chipOn : chipOff}`}
            onClick={() => setSide(value)}
          >
            {value === "supply" ? scene.supplyLabel : scene.demandLabel}
          </button>
        ))}
      </div>

      {Object.entries(scene.vocab).map(([field, values]) => (
        <div key={field} className="mt-md">
          <p className={hint}>
            {scene.fieldLabels[field] ?? field}
            {field === "kind" ? "（必选）" : ""}
          </p>
          <div className="mt-xs flex flex-wrap gap-xs">
            {values.map((value) => (
              <button
                key={value}
                type="button"
                className={`${chip} ${choices[field] === value ? chipOn : chipOff}`}
                onClick={() => toggleChoice(field, value)}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      ))}

      {scene.freeformFields.map((field) => (
        <label key={field.key} className="mt-md block">
          <span className={hint}>{field.label}</span>
          <textarea
            className={`${input} mt-xs min-h-[4rem]`}
            placeholder={field.placeholder}
            value={freeform[field.key] ?? ""}
            onChange={(e) => setFreeform((now) => ({ ...now, [field.key]: e.target.value }))}
          />
        </label>
      ))}

      <div className="mt-md grid grid-cols-2 gap-sm">
        <label className="block">
          <span className={hint}>开始</span>
          <input
            type="datetime-local"
            className={`${input} mt-xs`}
            value={whenStart}
            onChange={(e) => setWhenStart(e.target.value)}
          />
        </label>
        <label className="block">
          <span className={hint}>结束</span>
          <input
            type="datetime-local"
            className={`${input} mt-xs`}
            value={whenEnd}
            onChange={(e) => setWhenEnd(e.target.value)}
          />
        </label>
      </div>

      <div className="mt-md">
        <p className={hint}>区域（必选）</p>
        <div className="mt-xs flex flex-wrap gap-xs">
          {AREA_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={`${chip} ${area === key ? chipOn : chipOff}`}
              onClick={() => setArea(area === key ? null : key)}
            >
              {AREA_LABEL[key]}
            </button>
          ))}
        </div>
        {area && <p className="mt-xs text-xs text-text/50">{AREA_HINT[area]}</p>}
      </div>

      <div className="mt-md">
        <p className={hint}>具体地点（选填，对接成功后才用来算步行时间）</p>
        {place ? (
          <div className="mt-xs flex items-center gap-sm">
            <span className="min-w-0 flex-1 truncate text-sm">{place.name}</span>
            <button type="button" className={`${chip} ${chipOff}`} onClick={() => setPlace(null)}>
              换地点
            </button>
          </div>
        ) : (
          <>
            <input
              className={`${input} mt-xs`}
              placeholder="搜校园地点，例：东九楼"
              value={placeQuery}
              onChange={(e) => setPlaceQuery(e.target.value)}
            />
            {places.length > 0 && (
              <ul className="mt-xs rounded-md border border-text/10">
                {places.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="block w-full px-sm py-xs text-left text-sm"
                      onClick={() => {
                        setPlace(p);
                        setPlaceQuery("");
                        setPlaces([]);
                      }}
                    >
                      {p.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {scene.peopleMax && side === "supply" && (
        <label className="mt-md block">
          <span className={hint}>人数上限（收满自动下架）</span>
          <input
            type="number"
            min={1}
            max={20}
            className={`${input} mt-xs`}
            value={peopleMax}
            onChange={(e) => setPeopleMax(e.target.value)}
          />
        </label>
      )}

      {scene.key === "group" && (
        <label className="mt-md flex items-start gap-sm">
          <input
            type="checkbox"
            className="mt-xs"
            checked={randomOptIn}
            onChange={(e) => setRandomOptIn(e.target.checked)}
          />
          <span className="text-xs text-text/70">
            愿意随机组队：双方都勾了这一项，系统会直接配对并互相公开联系方式，没有确认环节。分数不到门槛不会硬凑。
          </span>
        </label>
      )}

      <button
        type="button"
        className={`${primary} mt-lg w-full`}
        disabled={!canPublish || submitting}
        onClick={() => void submit()}
      >
        {submitting ? "发布中…" : "发布"}
      </button>
    </section>
  );
}

/* ---------- 我的条目 ---------- */

export function MyItems({
  items,
  activeId,
  busy,
  onSelect,
  onState,
}: {
  items: Item[];
  activeId: string | null;
  busy: boolean;
  onSelect: (id: string) => void;
  onState: (id: string, state: "open" | "handed_off") => void;
}) {
  const now = new Date();
  if (items.length === 0) {
    return <p className="px-md py-lg text-sm text-text/60">你还没发过条目。去「发布」发一条，再回来看匹配。</p>;
  }
  return (
    <ul className="divide-y divide-text/10">
      {items.map((item) => {
        const shown = effectiveState(item, now);
        const active = item.id === activeId;
        return (
          <li key={item.id} className={`px-md py-sm ${active ? "bg-primary/5" : ""}`}>
            <button type="button" className="block w-full text-left" onClick={() => onSelect(item.id)}>
              <p className="text-sm font-medium">
                {item.choices.kind || "没写种类"} · {item.side === "supply" ? "供应" : "需求"}
              </p>
              <p className={`mt-xs ${hint}`}>
                {areaLabel(item)} · {windowOf(item)}
              </p>
            </button>
            <div className="mt-xs flex flex-wrap items-center gap-xs">
              <span className={`text-xs ${shown === "expired" ? "text-danger" : "text-text/60"}`}>
                {STATE_LABEL[shown]}
              </span>
              <button
                type="button"
                className={`${chip} ${active ? "border-primary text-primary" : chipOff}`}
                onClick={() => onSelect(item.id)}
              >
                {active ? "正在看匹配" : "看匹配"}
              </button>
              {(shown === "open" || shown === "matched") && (
                <button
                  type="button"
                  className={`${chip} ${chipOff}`}
                  disabled={busy}
                  onClick={() => onState(item.id, "handed_off")}
                >
                  标记已交接
                </button>
              )}
              {(shown === "matched" || shown === "handed_off") && (
                <button
                  type="button"
                  className={`${chip} ${chipOff}`}
                  disabled={busy}
                  onClick={() => onState(item.id, "open")}
                >
                  重新开放
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- 匹配结果 ---------- */

function pairInterest(inbox: InboxView, a: string, b: string): InterestView | null {
  const hits = [...inbox.incoming, ...inbox.outgoing]
    .filter(
      (i) =>
        (i.fromItem.id === a && i.toItem.id === b) || (i.fromItem.id === b && i.toItem.id === a),
    )
    .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
  return hits[0] ?? null;
}

export function MatchPanel({
  scene,
  view,
  loading,
  inbox,
  busy,
  onApply,
  onRandom,
}: {
  scene: SceneConfig | null;
  view: MatchView | null;
  loading: boolean;
  inbox: InboxView;
  busy: boolean;
  onApply: (fromItemId: string, toItemId: string) => void;
  onRandom: (itemId: string) => void;
}) {
  if (loading) {
    return <p className="px-md py-lg text-sm text-text/60">正在算匹配…</p>;
  }
  if (!view) {
    return (
      <p className="px-md py-lg text-sm text-text/60">
        上面点一条自己的条目，这里会列出匹配结果和每条理由。
      </p>
    );
  }

  const mine = view.item;
  const live = isLive(mine, new Date());
  const hits = view.results.filter((row) => row.verdict === "match");
  const misses = view.results.filter((row) => row.verdict !== "match");

  return (
    <section className="px-md py-md">
      <div className={card}>
        <p className={hint}>正在给这条找对象</p>
        <p className="mt-xs text-sm font-medium">
          {mine.choices.kind} · {mine.side === "supply" ? "供应" : "需求"}
        </p>
        <p className={`mt-xs ${hint}`}>
          {areaLabel(mine)} · {windowOf(mine)}
        </p>
        {view.slotsLeft !== null && <p className={`mt-xs ${hint}`}>还剩 {view.slotsLeft} 个名额</p>}
        <p className="mt-xs text-xs text-text/50">文本相似度用的是：{view.semanticLabel}</p>
        {view.expired ? (
          <p className="mt-sm text-xs text-danger">这条已经过期，下面的候选全部被拦。</p>
        ) : !live ? (
          <p className="mt-sm text-xs text-text/60">
            这条已经是「{STATE_LABEL[effectiveState(mine, new Date())]}」，不能再发起新的申请。
          </p>
        ) : null}
      </div>

      <h2 className="mt-lg text-sm font-medium">能配上的 {hits.length} 条</h2>
      {hits.length === 0 && (
        <p className="mt-sm text-sm text-text/60">
          没有能配上的。
          {misses.length > 0 ? "下面列了每条被拦的原因。" : "换个场景或时间再发一条试试。"}
        </p>
      )}
      <div className="mt-sm grid gap-sm">
        {hits.map((row) => (
          <MatchCard
            key={row.candidate.id}
            scene={scene}
            row={row}
            mine={mine}
            live={live}
            inbox={inbox}
            busy={busy}
            onApply={onApply}
            onRandom={onRandom}
          />
        ))}
      </div>

      {misses.length > 0 && (
        <details className="mt-lg rounded-md border border-text/10 p-md">
          <summary className="cursor-pointer text-sm">被拦的 {misses.length} 条（点开看原因）</summary>
          <ul className="mt-sm grid gap-sm">
            {misses.map((row) => (
              <li key={row.candidate.id} className="border-t border-text/10 pt-sm first:border-t-0 first:pt-0">
                <p className="text-sm">
                  {row.candidate.choices.kind} · {row.profile.name}
                </p>
                <p className="mt-xs text-xs text-danger">{row.blockedBy?.label}</p>
                <p className={`mt-xs ${hint}`}>{row.blockedBy?.detail}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function MatchCard({
  scene,
  row,
  mine,
  live,
  inbox,
  busy,
  onApply,
  onRandom,
}: {
  scene: SceneConfig | null;
  row: MatchRow;
  mine: Item;
  live: boolean;
  inbox: InboxView;
  busy: boolean;
  onApply: (fromItemId: string, toItemId: string) => void;
  onRandom: (itemId: string) => void;
}) {
  const { candidate, profile } = row;
  const link = pairInterest(inbox, mine.id, candidate.id);
  const ongoing = link && link.state !== "declined" ? link : null;
  const iAmApplicant = link ? link.fromItem.id === mine.id : true;
  const bothRandom = mine.scene === "group" && mine.randomOptIn && candidate.randomOptIn;

  return (
    <article className={card}>
      <div className="flex items-start gap-sm">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {candidate.choices.kind} · {profile.name}
          </p>
          <p className={`mt-xs ${hint}`}>
            {areaLabel(candidate)} · {windowOf(candidate)}
          </p>
          {candidate.placeName && <p className={`mt-xs ${hint}`}>地点：{candidate.placeName}</p>}
          {row.slotsLeft !== null && (
            <p className={`mt-xs ${hint}`}>对方还剩 {row.slotsLeft} 个名额</p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-medium">{row.score}</p>
          <p className="text-xs text-text/50">分</p>
        </div>
      </div>

      {Object.entries(candidate.choices)
        .filter(([field, value]) => field !== "kind" && value)
        .map(([field, value]) => (
          <p key={field} className="mt-xs text-xs text-text/70">
            {scene?.fieldLabels[field] ?? field}：{value}
          </p>
        ))}

      {Object.entries(candidate.freeform)
        .filter(([, value]) => value)
        .map(([field, value]) => (
          <p key={field} className="mt-xs text-xs">
            <span className="text-text/60">
              {scene?.freeformFields.find((f) => f.key === field)?.label ?? field}：
            </span>
            {value}
          </p>
        ))}

      <div className="mt-sm rounded-sm border border-text/10 p-sm">
        <p className={hint}>
          {[profile.grade, profile.major].filter(Boolean).join(" · ") || "没填年级和专业"}
        </p>
        {profile.tags.length > 0 && <p className={`mt-xs ${hint}`}>{profile.tags.join(" / ")}</p>}
        {profile.intro && <p className="mt-xs text-xs">{profile.intro}</p>}
        {hasContact(profile) ? (
          <p className="mt-xs text-xs text-primary">联系方式：{profile.contact}</p>
        ) : (
          <p className="mt-xs text-xs text-text/50">联系方式：对方确认后才公开</p>
        )}
      </div>

      <ul className="mt-sm grid gap-xs">
        {row.reasons.map((reason) => (
          <li key={reason.code} className="text-xs">
            <span className={reason.delta < 0 ? "text-danger" : "text-primary"}>
              {signed(reason.delta)}
            </span>
            <span className="ml-xs">{reason.label}</span>
            {reason.detail && <span className="ml-xs text-text/50">{reason.detail}</span>}
          </li>
        ))}
      </ul>

      {ongoing ? (
        <p className="mt-sm rounded-sm border border-text/10 px-sm py-xs text-xs">
          {ongoing.fromItem.id === mine.id
            ? INTEREST_STATE_LABEL[ongoing.state]
            : "对方已经申请了，等你在信箱里确认"}
          {ongoing.via === "random" ? "（随机组队）" : ""}
        </p>
      ) : live ? (
        <div className="mt-sm grid gap-xs">
          {link && (
            <p className="text-xs text-text/60">
              {iAmApplicant ? "对方上次婉拒了，可以再申请一次。" : "你上次婉拒过对方。"}
            </p>
          )}
          <button
            type="button"
            className={primary}
            disabled={busy}
            onClick={() => onApply(mine.id, candidate.id)}
          >
            申请对接
          </button>
          {bothRandom ? (
            <button type="button" className={ghost} disabled={busy} onClick={() => onRandom(mine.id)}>
              随机组队（直接配对）
            </button>
          ) : (
            mine.randomOptIn && (
              <p className="text-xs text-text/50">对方没勾随机组队，只能走申请。</p>
            )
          )}
        </div>
      ) : null}
    </article>
  );
}

/* ---------- 信箱 ---------- */

export function InboxPanel({
  inbox,
  busy,
  onDecide,
}: {
  inbox: InboxView;
  busy: boolean;
  onDecide: (id: string, decision: "accepted" | "declined") => void;
}) {
  const empty = inbox.incoming.length === 0 && inbox.outgoing.length === 0;
  if (empty) {
    return (
      <p className="px-md py-lg text-sm text-text/60">
        信箱是空的。在匹配结果里点「申请对接」，或者等别人来申请你。
      </p>
    );
  }
  return (
    <section className="px-md py-md">
      <h2 className="text-sm font-medium">别人申请我的 {inbox.incoming.length} 条</h2>
      <ul className="mt-sm grid gap-sm">
        {inbox.incoming.map((interest) => (
          <InterestRow key={interest.id} interest={interest} mine busy={busy} onDecide={onDecide} />
        ))}
        {inbox.incoming.length === 0 && <li className="text-sm text-text/60">暂时没有。</li>}
      </ul>

      <h2 className="mt-lg text-sm font-medium">我申请别人的 {inbox.outgoing.length} 条</h2>
      <ul className="mt-sm grid gap-sm">
        {inbox.outgoing.map((interest) => (
          <InterestRow key={interest.id} interest={interest} mine={false} busy={busy} onDecide={onDecide} />
        ))}
        {inbox.outgoing.length === 0 && <li className="text-sm text-text/60">暂时没有。</li>}
      </ul>
    </section>
  );
}

function InterestRow({
  interest,
  mine,
  busy,
  onDecide,
}: {
  interest: InterestView;
  mine: boolean;
  busy: boolean;
  onDecide: (id: string, decision: "accepted" | "declined") => void;
}) {
  return (
    <li className={card}>
      <p className="text-sm">
        {interest.fromProfile.name} 的「{interest.fromItem.choices.kind}」
        <span className="text-text/50"> 对 </span>
        {interest.toProfile.name} 的「{interest.toItem.choices.kind}」
      </p>
      <p className={`mt-xs ${hint}`}>
        {windowOf(interest.fromItem)} 对 {windowOf(interest.toItem)}
      </p>
      <p className="mt-xs text-xs">
        {INTEREST_STATE_LABEL[interest.state]}
        {interest.via === "random" ? "（随机组队）" : ""}
      </p>
      {interest.state === "accepted" && (
        <div className="mt-xs grid gap-xs text-xs">
          {hasContact(interest.fromProfile) && (
            <p>
              {interest.fromProfile.name}：{interest.fromProfile.contact}
            </p>
          )}
          {hasContact(interest.toProfile) && (
            <p>
              {interest.toProfile.name}：{interest.toProfile.contact}
            </p>
          )}
          {interest.walkMinutes !== null && (
            <p className="text-text/60">两地步行约 {interest.walkMinutes} 分钟</p>
          )}
        </div>
      )}
      {mine && interest.state === "pending" && (
        <div className="mt-sm flex gap-sm">
          <button
            type="button"
            className={primary}
            disabled={busy}
            onClick={() => onDecide(interest.id, "accepted")}
          >
            同意
          </button>
          <button
            type="button"
            className={ghost}
            disabled={busy}
            onClick={() => onDecide(interest.id, "declined")}
          >
            婉拒
          </button>
        </div>
      )}
    </li>
  );
}
