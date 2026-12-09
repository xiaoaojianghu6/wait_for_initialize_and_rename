"use client";

/**
 * 信息结果：两段——「可能合适的人」和「申请」。
 *
 * 呈现条目及计算得到的真实推荐依据，不把内部排序分数当作成功概率。
 */

import { useState } from "react";
import { INTEREST_STATE_LABEL } from "@/matching/interest";
import { STATE_LABEL, effectiveState, isLive, type Item } from "@/matching/item";
import type { SceneConfig } from "@/matching/scenes";
import type { RelationshipKind } from "@/matching/strategy-types";
import { tagLabel, SKILL_LEVEL_LABEL } from "@/matching/taxonomy";
import {
  hasContact,
  type InboxView,
  type InterestView,
  type MatchRow,
  type MatchView,
} from "@/matching/views";
import { AREA_LABEL } from "@/matching/zones";
import { windowOf } from "./client";
import { MatchingSummary } from "./matching-summary";
import { EXIT_LABEL } from "./relationship-actions";
import { Avatar, Empty, Icon, TopBar, card, ghostBtn, hint, note, primaryBtn } from "./ui";

type Segment = "people" | "requests";

function pairInterest(inbox: InboxView, a: string, b: string): InterestView | null {
  const hits = [...inbox.incoming, ...inbox.outgoing]
    .filter(
      (entry) =>
        (entry.fromItem.id === a && entry.toItem.id === b) ||
        (entry.fromItem.id === b && entry.toItem.id === a),
    )
    .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
  return hits[0] ?? null;
}

const RELATION_LABEL: Record<RelationshipKind, string> = {
  exchange: "供需对接", participation: "活动参与", membership: "组织成员关系", team_membership: "项目团队关系",
};

const sideLabel = (item: Item, scene: SceneConfig | null) =>
  item.side === "supply" ? (scene?.supplyLabel ?? "我有") : (scene?.demandLabel ?? "我要");

const areaLabel = (item: Item) => AREA_LABEL[item.area ?? "off"];

/* ---------- 我的条目：选一条看它匹配到的人 ---------- */

function ItemPicker({
  items,
  activeId,
  scenes,
  view,
  busy,
  onSelect,
  onState,
}: {
  items: Item[];
  activeId: string | null;
  scenes: SceneConfig[];
  view: MatchView | null;
  busy: boolean;
  onSelect: (id: string) => void;
  onState: (id: string, state: "open" | "handed_off" | "cancelled") => void;
}) {
  const now = new Date();
  const active = items.find((item) => item.id === activeId) ?? null;
  const scene = scenes.find((entry) => entry.key === active?.scene) ?? null;
  const state = active ? effectiveState(active, now) : "open";

  return (
    <div>
      {items.length > 1 && (
        <div className="flex gap-xs overflow-x-auto pb-xs">
          {items.map((item) => {
            const on = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-pressed={on}
                className={`min-h-[44px] shrink-0 rounded-full border px-sm py-xs text-xs ${
                  on
                    ? "border-primary bg-primary text-primary-fg"
                    : "border-text/20 bg-card text-text"
                }`}
              >
                {item.choices.kind || "未分类"}
              </button>
            );
          })}
        </div>
      )}

      {active && (
        <div className={`${card} mt-sm p-sm`}>
          <p className="text-sm font-medium">
            {active.choices.kind} · {sideLabel(active, scene)}
          </p>
          <p className={`mt-xs ${hint}`}>
            {areaLabel(active)} · {windowOf(active)}
          </p>
          <p className={`mt-xs ${hint}`}>
            {STATE_LABEL[state]}
            {view && view.item.id === active.id && view.slotsLeft !== null
              ? ` · 招募 ${active.payload.peopleMax} 人（不含发布人），已确认 ${view.confirmedCount}，剩余 ${view.slotsLeft}`
              : ""}
          </p>
          {view && view.item.id === active.id && view.quantityLeft !== null && <p className={`mt-xs ${hint}`}>剩余资源数量：{view.quantityLeft}</p>}
          <div className="mt-xs flex flex-wrap gap-md">
            {(state === "open" || state === "matched") && (
              <button
                type="button"
                className="min-h-[44px] text-xs text-primary disabled:opacity-40"
                disabled={busy}
                onClick={() => onState(active.id, "handed_off")}
              >
                标记已交接
              </button>
            )}
            {(state === "matched" || state === "handed_off") && view?.slotsLeft !== 0 && view?.confirmedCount === 0 && (
              <button
                type="button"
                className="min-h-[44px] text-xs text-primary disabled:opacity-40"
                disabled={busy}
                onClick={() => onState(active.id, "open")}
              >
                重新开放
              </button>
            )}
            {(state === "open" || state === "matched") && <button type="button" className="min-h-[44px] text-xs text-danger disabled:opacity-40" disabled={busy} onClick={() => onState(active.id, "cancelled")}>取消本条及关联参与</button>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- 候选卡：像一张名片，只讲这个人和他发的条目 ---------- */

function PersonCard({
  row,
  scene,
  mine,
  live,
  inbox,
  busy,
  onApply,
  onRandom,
}: {
  row: MatchRow;
  scene: SceneConfig | null;
  mine: Item;
  live: boolean;
  inbox: InboxView;
  busy: boolean;
  onApply: (fromItemId: string, toItemId: string) => void;
  onRandom: (itemId: string) => void;
}) {
  const { candidate, profile } = row;
  const link = pairInterest(inbox, mine.id, candidate.id);
  const ongoing = link && (link.state === "pending" || link.state === "accepted") ? link : null;
  const bothRandom = mine.scene === "group" && mine.randomOptIn && candidate.randomOptIn;
  const explanations = row.reasons.filter(reason => reason.source !== "semantic" &&
    (reason.delta > 0 || ["R_ROLE","R_REQUIRED_SKILLS","R_CAPACITY"].includes(reason.code)));

  return (
    <article className={`${card} p-md`}>
      <div className="flex items-center gap-sm">
        <Avatar id={profile.id} name={profile.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{profile.name}</p>
          <p className={`truncate ${hint}`}>
            {[profile.grade, profile.major].filter(Boolean).join(" · ") || "没填年级和专业"}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-primary/10 px-sm py-xs text-xs text-primary">
          {candidate.choices.kind}
        </span>
      </div>

      <section className="mt-sm rounded-md bg-primary/5 p-sm">
        <h3 className="text-xs font-medium text-primary">为什么推荐</h3>
        <ul className="mt-xs grid gap-xs text-xs text-text/70">{explanations.map(reason => <li key={reason.code}>{reason.detail}</li>)}</ul>
        {row.matchedRoleId && <p className="mt-xs text-xs text-primary">本次拟对接角色：{tagLabel(row.matchedRoleId)}</p>}
        {row.matchedTags?.length > 0 && <p className="mt-xs text-xs text-text/70">相关条件：{row.matchedTags.map(tagLabel).join(" · ")}</p>}
        {row.recommendationStatus === "needs_confirmation" && <p className="mt-xs text-xs text-text/60">部分资料尚缺，需进一步确认。</p>}
        {row.optionalMismatches?.length > 0 && <ul className="mt-xs grid gap-xs text-xs text-text/60">{row.optionalMismatches.map((message, i) => <li key={i}>{message}</li>)}</ul>}
      </section>

      <p className="mt-sm text-sm">{sideLabel(candidate, scene)}</p>
      <p className={`mt-xs ${hint}`}>
        {areaLabel(candidate)} · {windowOf(candidate)}
      </p>
      {candidate.placeName && <p className={`mt-xs ${hint}`}>{candidate.placeName}</p>}
      <MatchingSummary item={candidate} />
      {row.slotsLeft !== null && <p className={`mt-xs ${hint}`}>还剩 {row.slotsLeft} 个名额</p>}
      {row.quantityLeft !== null && <p className={`mt-xs ${hint}`}>剩余资源数量：{row.quantityLeft}</p>}

      {Object.entries(candidate.freeform)
        .filter(([, value]) => value)
        .map(([field, value]) => (
          <p key={field} className="mt-sm text-sm leading-relaxed">
            <span className="text-text/50">
              {scene?.freeformFields.find((entry) => entry.key === field)?.label ?? field}：
            </span>
            {value}
          </p>
        ))}

      {profile.tags.length > 0 && (
        <div className="mt-sm flex flex-wrap gap-xs">
          {profile.tags.map((tag) => (
            <span key={tag} className="rounded-full bg-text/5 px-sm py-xs text-xs text-text/70">
              {tag}
            </span>
          ))}
        </div>
      )}
      {profile.intro && <p className="mt-sm text-xs leading-relaxed text-text/70">{profile.intro}</p>}
      {profile.abilities?.skills?.length ? <p className="mt-sm text-xs text-text/60">自报能力：{profile.abilities.skills.map(skill => `${tagLabel(skill.id)}（${SKILL_LEVEL_LABEL[skill.level]}）`).join("、")}，未经平台核验。</p> : null}

      <p className="mt-sm flex items-center gap-xs text-xs text-text/50">
        <Icon name="lock" className="h-3.5 w-3.5" />
        {hasContact(profile) ? (
          <span className="text-primary">{profile.contact}</span>
        ) : (
          <span>联系方式：对方确认后才公开</span>
        )}
      </p>

      {ongoing ? (
        <p className={`mt-sm ${note}`}>
          {ongoing.fromItem.id === mine.id
            ? INTEREST_STATE_LABEL[ongoing.state]
            : "对方已经申请了，等你在「申请」里确认"}
          {ongoing.via === "random" ? "（快捷推荐）" : ""}
        </p>
      ) : live ? (
        <div className="mt-sm grid gap-xs">
          {link && (
            <p className="text-xs text-text/60">
              上一次申请已结束，可以重新申请。
            </p>
          )}
          <button
            type="button"
            className={primaryBtn}
            disabled={busy}
            onClick={() => onApply(mine.id, candidate.id)}
          >
            申请对接
          </button>
          {bothRandom && (
            <button
              type="button"
              className={ghostBtn}
              disabled={busy}
              onClick={() => onRandom(mine.id)}
            >
              帮我推荐一位并申请
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}

/* ---------- 申请：对方来申请我的 / 我申请别人的 ---------- */

function RequestRow({
  interest,
  incoming,
  busy,
  onDecide,
  onWithdraw,
}: {
  interest: InterestView;
  incoming: boolean;
  busy: boolean;
  onDecide: (id: string, decision: "accepted" | "declined") => void;
  onWithdraw: (id: string) => void;
}) {
  const other = incoming ? interest.fromProfile : interest.toProfile;
  const theirs = incoming ? interest.fromItem : interest.toItem;
  const mine = incoming ? interest.toItem : interest.fromItem;

  return (
    <li className={`${card} p-md`}>
      <div className="flex items-center gap-sm">
        <Avatar id={other.id} name={other.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{other.name}</p>
          <p className={`truncate ${hint}`}>
            {theirs.choices.kind} · {areaLabel(theirs)}
          </p>
        </div>
        <span className="max-w-[45%] shrink-0 break-words text-right text-xs text-text/60">
          {INTEREST_STATE_LABEL[interest.state]}
          {interest.via === "random" ? " · 快捷推荐" : ""}
        </span>
      </div>

      <p className={`mt-sm ${hint}`}>
        你的「{mine.choices.kind}」对 TA 的「{theirs.choices.kind}」 · {windowOf(theirs)}
      </p>
      <MatchingSummary item={theirs} />
      <p className="mt-xs text-xs text-text/60">{RELATION_LABEL[interest.relationship]}{interest.matchedRoleId ? ` · 角色：${tagLabel(interest.matchedRoleId)}` : ""}</p>
      {interest.state==="pending"&&<p className="mt-sm rounded-md bg-text/5 p-sm text-xs text-text/70">{interest.pendingMessage??"申请已提交，等待对方人工确认；待处理申请不占名额。"}</p>}

      {interest.state === "accepted" && (
        <div className="mt-sm grid gap-xs rounded-md bg-primary/5 px-sm py-sm text-xs">
          {hasContact(other) && (
            <p className="text-primary">
              {other.name}：{other.contact}
            </p>
          )}
          {interest.walkMinutes !== null && (
            <p className="text-text/60">两地步行约 {interest.walkMinutes} 分钟</p>
          )}
        </div>
      )}

      {incoming && interest.state === "pending" && (
        <div className="mt-sm flex gap-sm">
          <button
            type="button"
            className={`${primaryBtn} flex-1`}
            disabled={busy || (interest.pendingAvailability!=null&&interest.pendingAvailability!=="available")}
            onClick={() => onDecide(interest.id, "accepted")}
          >
            同意
          </button>
          <button
            type="button"
            className={`${ghostBtn} flex-1`}
            disabled={busy}
            onClick={() => onDecide(interest.id, "declined")}
          >
            婉拒
          </button>
        </div>
      )}
      {((!incoming && interest.state === "pending") || interest.state === "accepted") && (
        <button type="button" className="mt-sm min-h-[44px] text-xs text-primary disabled:opacity-40" disabled={busy} onClick={() => onWithdraw(interest.id)}>
          {interest.state === "pending" ? "撤回申请" : EXIT_LABEL[interest.relationship]}
        </button>
      )}
    </li>
  );
}

/* ---------- 结果页 ---------- */

export function ResultsScreen({
  items,
  scenes,
  activeId,
  view,
  loading,
  inbox,
  busy,
  onSelect,
  onApply,
  onRandom,
  onDecide,
  onWithdraw,
  onState,
  onPublish,
  onBack,
}: {
  items: Item[];
  scenes: SceneConfig[];
  activeId: string | null;
  view: MatchView | null;
  loading: boolean;
  inbox: InboxView;
  busy: boolean;
  onSelect: (id: string) => void;
  onApply: (fromItemId: string, toItemId: string) => void;
  onRandom: (itemId: string) => void;
  onDecide: (id: string, decision: "accepted" | "declined") => void;
  onWithdraw: (id: string) => void;
  onState: (id: string, state: "open" | "handed_off" | "cancelled") => void;
  onPublish: () => void;
  onBack: () => void;
}) {
  const [segment, setSegment] = useState<Segment>("people");
  const pending = inbox.incoming.filter((entry) => entry.state === "pending");
  const handled = inbox.incoming.filter((entry) => entry.state !== "pending");
  const latestPending=inbox.outgoing.find(entry=>entry.state==="pending");

  const now = new Date();
  const active = items.find((item) => item.id === activeId) ?? null;
  const scene = scenes.find((entry) => entry.key === active?.scene) ?? null;
  const people = view && view.item.id === activeId ? view.results.filter((row) => row.verdict === "match") : [];
  const live = active ? isLive(active, now) : false;

  return (
    <div>
      <TopBar title="信息结果" onBack={onBack} />

      <div className="px-md pt-md">
        {latestPending&&<section role="status" aria-label="申请已提交" className="mb-md rounded-md border border-primary/20 bg-primary/5 p-sm">
          <p className="text-sm font-medium">申请已提交 · {latestPending.toItem.choices.kind}</p>
          <p className="mt-xs text-xs text-text/70">{latestPending.pendingMessage??"等待对方人工确认。待处理申请不占名额。"}</p>
          <button type="button" className="mt-xs min-h-[44px] text-sm text-primary" onClick={()=>setSegment("requests")}>查看我的申请</button>
        </section>}
        <div className="grid grid-cols-2 gap-xs rounded-md bg-text/5 p-xs" role="tablist">
          {(
            [
              { key: "people", label: "可能合适的人" },
              { key: "requests", label: pending.length > 0 ? `申请（${pending.length}）` : "申请" },
            ] as const
          ).map((entry) => (
            <button
              key={entry.key}
              type="button"
              role="tab"
              aria-selected={segment === entry.key}
              onClick={() => setSegment(entry.key)}
              className={`min-h-[44px] rounded-sm py-xs text-sm ${
                segment === entry.key ? "bg-card font-medium text-text shadow-sm" : "text-text/60"
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {segment === "people" ? (
          <div className="pt-md">
            {items.length === 0 ? (
              <Empty
                title="还没有发布过"
                detail="发一条，回来看谁可能合适。"
                action={
                  <button type="button" className={primaryBtn} onClick={onPublish}>
                    去发布
                  </button>
                }
              />
            ) : (
              <>
                <ItemPicker
                  items={items}
                  activeId={activeId}
                  scenes={scenes}
                  view={view}
                  busy={busy}
                  onSelect={onSelect}
                  onState={onState}
                />

                {loading && (!view || view.item.id !== activeId) ? (
                  <p className="py-lg text-center text-sm text-text/60">正在找人…</p>
                ) : !view || view.item.id !== activeId ? (
                  <p className="py-lg text-center text-sm text-text/60">选一条自己的条目。</p>
                ) : view.expired ? (
                  <div className="mt-md">
                    <Empty title="这条已经过期" detail="不会再匹配新的人。重新发一条吧。" />
                  </div>
                ) : !live ? (
                  <div className="mt-md"><Empty title="这条已停止匹配" detail="满员、结束或取消的条目不再推荐新的人。已确认的参与可在申请页查看。" /></div>
                ) : people.length === 0 ? (
                  <div className="mt-md">
                    <Empty
                      title="暂时没有合适的人"
                      detail="换个时间段或区域再发一条，可能就有人了。"
                      action={
                        <button type="button" className={ghostBtn} onClick={onPublish}>
                          改发一条
                        </button>
                      }
                    />
                  </div>
                ) : (
                  <div className="mt-md grid gap-sm">
                    {people.map((row) => (
                      <PersonCard
                        key={row.candidate.id}
                        row={row}
                        scene={scene}
                        mine={view.item}
                        live={live}
                        inbox={inbox}
                        busy={busy}
                        onApply={onApply}
                        onRandom={onRandom}
                      />
                    ))}
                  </div>
                )}

                <p className="mt-md text-center text-xs text-text/40">
                  推荐优先检查场景、时间、名额与明确条件；文字只作辅助。能力资料为用户自报，申请仍需对方确认。
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="pt-md">
            {inbox.incoming.length === 0 && inbox.outgoing.length === 0 ? (
              <Empty
                title="还没有申请"
                detail="在「可能合适的人」里点申请对接，或者等别人来申请你。"
              />
            ) : (
              <div className="grid gap-lg">
                <section>
                  <h2 className="text-sm font-medium">等我确认</h2>
                  <ul className="mt-sm grid gap-sm">
                    {pending.map((entry) => (
                      <RequestRow
                        key={entry.id}
                        interest={entry}
                        incoming
                        busy={busy}
                        onDecide={onDecide}
                        onWithdraw={onWithdraw}
                      />
                    ))}
                    {pending.length === 0 && <li className="text-sm text-text/60">暂时没有。</li>}
                  </ul>
                </section>

                <section>
                  <h2 className="text-sm font-medium">我发起的</h2>
                  <ul className="mt-sm grid gap-sm">
                    {inbox.outgoing.map((entry) => (
                      <RequestRow
                        key={entry.id}
                        interest={entry}
                        incoming={false}
                        busy={busy}
                        onDecide={onDecide}
                        onWithdraw={onWithdraw}
                      />
                    ))}
                    {inbox.outgoing.length === 0 && <li className="text-sm text-text/60">暂时没有。</li>}
                  </ul>
                </section>

                {handled.length > 0 && (
                  <section>
                    <h2 className="text-sm font-medium">已处理</h2>
                    <ul className="mt-sm grid gap-sm">
                      {handled.map((entry) => (
                        <RequestRow
                          key={entry.id}
                          interest={entry}
                          incoming
                          busy={busy}
                          onDecide={onDecide}
                          onWithdraw={onWithdraw}
                        />
                      ))}
                    </ul>
                  </section>
                )}
                <p className="text-xs text-text/60">演示环境仅在页面约每 10 秒刷新站内状态，不发送站外通知或实时推送。</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
