"use client";

/**
 * 两张卡：信息卡（人）和条目卡（事）。
 *
 * 候选、申请、我的条目都由这两张卡拼出来，不再各画一套：
 * - PersonCard：对方是谁。full 时带上兴趣标签和自我介绍，和人有关的场景才展开。
 * - ItemCard：对方发的条目，按他写的原样放（类型、方向、区域时间地点、其他选项、自由文本）。
 * - MyItemRow：我自己发的条目，默认只有标题，点开才看详情。
 */

import type { ReactNode } from "react";
import { STATE_LABEL, type Item, type ItemState } from "@/matching/item";
import { aboutEntries, type Profile, type PublicProfile } from "@/matching/profile";
import type { SceneConfig } from "@/matching/scenes";
import { AREA_LABEL } from "@/matching/zones";
import { windowOf } from "./client";
import { Avatar, Icon, tag, typeScale } from "./ui";

type AnyProfile = Profile | PublicProfile;

/** 条目标题：「类型 · 我有/我要」。种类不同直接硬拦，所以标题里一定带类型 */
export function itemTitle(item: Item, scene: SceneConfig | null): string {
  const side = item.side === "supply" ? (scene?.supplyLabel ?? "我有") : (scene?.demandLabel ?? "我要");
  return `${item.choices.kind || "未分类"} · ${side}`;
}

/* ---------- 信息卡 ---------- */

/** 标签最多露 3 个，多的收成「+N」 */
const MAX_TAGS = 3;
/** 头像 40 + 间距 8：标签和自我介绍的左边缘对齐名字，不贴卡片边 */
const AVATAR_INDENT = "pl-12";

/**
 * 分项介绍：标签 + 文字。
 * 首页整段展示；候选卡里每项压成一行，只给一个印象，不把对方整张卡搬过来。
 */
export function AboutList({
  profile,
  limit,
  oneLine = false,
}: {
  profile: AnyProfile;
  limit?: number;
  oneLine?: boolean;
}) {
  const entries = aboutEntries(profile);
  const shown = limit ? entries.slice(0, limit) : entries;
  if (shown.length === 0) return null;
  return (
    <dl className="grid gap-xs">
      {shown.map((entry) => (
        <div key={entry.key} className={oneLine ? "flex gap-sm text-xs leading-4" : "grid gap-xs"}>
          <dt className={oneLine ? "shrink-0 text-text/50" : "text-xs leading-4 text-text/50"}>
            {entry.label}
          </dt>
          <dd className={oneLine ? "min-w-0 flex-1 truncate text-text/70" : `${typeScale.body} text-text/80`}>
            {entry.text}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function PersonCard({
  profile,
  full = false,
  right,
}: {
  profile: AnyProfile;
  /** 和人有关的场景（组队）才把标签和自我介绍放出来 */
  full?: boolean;
  right?: ReactNode;
}) {
  const meta = [profile.grade, profile.major].filter(Boolean).join(" · ");
  const tags = profile.tags.slice(0, MAX_TAGS);
  const hasAbout = aboutEntries(profile).length > 0;
  return (
    <div>
      <div className="flex items-center gap-sm">
        <Avatar id={profile.id} name={profile.name} src={profile.avatar} />
        <div className="min-w-0 flex-1">
          <p className={`truncate ${typeScale.name}`}>{profile.name}</p>
          <p className={`mt-xs truncate ${typeScale.meta}`}>{meta || "没填年级和专业"}</p>
        </div>
        {right}
      </div>

      {full && (tags.length > 0 || profile.intro || hasAbout) && (
        <div className={`mt-sm ${AVATAR_INDENT}`}>
          {tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-xs">
              {tags.map((name) => (
                <span key={name} className={tag}>
                  {name}
                </span>
              ))}
              {profile.tags.length > MAX_TAGS && (
                <span className="px-xs text-xs leading-4 text-text/40">
                  +{profile.tags.length - MAX_TAGS}
                </span>
              )}
            </div>
          )}
          {profile.intro && (
            <p
              className={`${tags.length > 0 ? "mt-sm" : ""} line-clamp-2 ${typeScale.body} text-text/70`}
            >
              {profile.intro}
            </p>
          )}
          {hasAbout && (
            <div className="mt-sm">
              <AboutList profile={profile} limit={3} oneLine />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- 条目卡 ---------- */

export function ItemTitle({ item, scene, right }: { item: Item; scene: SceneConfig | null; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-sm">
      <p className={`min-w-0 flex-1 truncate ${typeScale.name}`}>{itemTitle(item, scene)}</p>
      {right}
    </div>
  );
}

/** 条目正文：区域和地点、时间、其他选项、自由文本。展示用，不参与打分 */
export function ItemBody({
  item,
  scene,
  slotsLeft = null,
}: {
  item: Item;
  scene: SceneConfig | null;
  slotsLeft?: number | null;
}) {
  const extras = Object.entries(item.choices).filter(([field, value]) => field !== "kind" && value);
  const known = (scene?.freeformFields ?? []).map((field) => ({
    key: field.key,
    label: field.label,
    value: item.freeform[field.key],
  }));
  const extra = Object.entries(item.freeform)
    .filter(([key, value]) => value && !known.some((entry) => entry.key === key))
    .map(([key, value]) => ({ key, label: key, value }));
  const texts = [...known, ...extra].filter((entry): entry is { key: string; label: string; value: string } =>
    Boolean(entry.value),
  );
  const place = [AREA_LABEL[item.area ?? "off"], item.placeName].filter(Boolean).join(" · ");

  return (
    <div>
      <div className={`grid gap-xs ${typeScale.meta}`}>
        <p className="flex items-center gap-xs">
          <Icon name="pin" className="h-4 w-4 text-text/40" />
          <span className="truncate">{place}</span>
        </p>
        <p className="flex items-center gap-xs">
          <Icon name="clock" className="h-4 w-4 text-text/40" />
          <span>{windowOf(item)}</span>
        </p>
      </div>

      {(extras.length > 0 || slotsLeft !== null) && (
        <div className="mt-sm flex flex-wrap gap-xs">
          {extras.map(([field, value]) => (
            <span key={field} className={tag}>
              {scene?.fieldLabels[field] ?? field} {value}
            </span>
          ))}
          {slotsLeft !== null && (
            <span className="rounded-md bg-primary/10 px-sm py-xs text-xs leading-4 text-primary">
              还剩 {slotsLeft} 个名额
            </span>
          )}
        </div>
      )}

      {texts.map((entry, index) =>
        index === 0 && entry.key === "description" ? (
          <p key={entry.key} className={`mt-sm ${typeScale.body}`}>
            {entry.value}
          </p>
        ) : (
          <p key={entry.key} className="mt-sm text-xs leading-relaxed text-text/70">
            <span className="text-text/50">{entry.label}：</span>
            {entry.value}
          </p>
        ),
      )}
    </div>
  );
}

/** 对方的条目：嵌在候选卡里的一小块，浅底托住 */
export function ItemCard({
  item,
  scene,
  slotsLeft = null,
}: {
  item: Item;
  scene: SceneConfig | null;
  slotsLeft?: number | null;
}) {
  return (
    <div className="rounded-md bg-surface p-3">
      <ItemTitle item={item} scene={scene} />
      <div className="mt-xs">
        <ItemBody item={item} scene={scene} slotsLeft={slotsLeft} />
      </div>
    </div>
  );
}

/**
 * 我自己发的条目：列表里的一行（56 高），默认只有标题，点右侧箭头才展开详情和操作。
 * 收起时详情还在文档里但不可聚焦、不可读屏，展开用 200ms 过渡。
 */
export function MyItemRow({
  item,
  scene,
  state,
  selected,
  expanded,
  onSelect,
  onToggle,
  children,
}: {
  item: Item;
  scene: SceneConfig | null;
  state: ItemState;
  selected: boolean;
  expanded: boolean;
  onSelect: () => void;
  onToggle: () => void;
  children?: ReactNode;
}) {
  return (
    <li className={selected ? "bg-primary/5" : ""}>
      <div className="flex items-center">
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-sm px-md text-left"
        >
          <span className={`truncate ${typeScale.name} ${selected ? "text-primary" : ""}`}>
            {itemTitle(item, scene)}
          </span>
          {state !== "open" && (
            <span className={`shrink-0 ${typeScale.meta}`}>{STATE_LABEL[state]}</span>
          )}
        </button>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={expanded ? "收起详情" : "展开详情"}
          className="flex h-14 w-12 shrink-0 items-center justify-center text-text/40 active:bg-text/5"
        >
          <Icon
            name="next"
            className={`h-4 w-4 transition-transform duration-200 ${expanded ? "rotate-90" : ""}`}
          />
        </button>
      </div>

      <div
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${
          expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="overflow-hidden">
          <div className="px-md pb-md">
            <ItemBody item={item} scene={scene} />
            {children}
          </div>
        </div>
      </div>
    </li>
  );
}
