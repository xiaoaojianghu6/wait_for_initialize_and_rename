"use client";

/**
 * Message：两段——「可能合适的人」和「申请」。
 *
 * 只呈现人和条目本身：不给用户看匹配分数、不列被过滤掉的候选、不展示打分过程。
 * 分数和理由仍然由接口返回，留给排查和测试；界面按产品要求不显示。
 *
 * 每一张卡都由 cards.tsx 的信息卡和条目卡拼出来：
 * 候选 = 对方信息卡 + 对方条目卡；我的条目 = 标题，展开才看详情。
 */

import { useState } from "react";
import { INTEREST_STATE_LABEL } from "@/matching/interest";
import { effectiveState, isLive, type Item } from "@/matching/item";
import type { SceneConfig } from "@/matching/scenes";
import {
  hasContact,
  type InboxView,
  type InterestView,
  type MatchRow,
  type MatchView,
} from "@/matching/views";
import { ItemCard, MyItemRow, PersonCard, itemTitle } from "./cards";
import { Empty, Icon, TopBar, card, ghostBtn, hint, note, primaryBtn, typeScale } from "./ui";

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

/** 一句不带数字的共同点：同区、时间对得上、选项一致 */
function commonPoints(row: MatchRow, mine: Item, scene: SceneConfig | null): string[] {
  const out: string[] = [];
  const area = row.reasons.find((reason) => reason.code === "R_AREA" && reason.delta > 0);
  if (area) out.push(area.label);
  const overlap = row.reasons.find((reason) => reason.code === "R_OVERLAP" && reason.delta > 0);
  if (overlap) out.push("时间对得上");
  for (const field of scene?.compareFields ?? []) {
    const value = mine.choices[field];
    if (value && row.candidate.choices[field] === value) out.push(`${scene?.fieldLabels[field] ?? field}都是${value}`);
  }
  return out.slice(0, 3);
}

/* ---------- 我的条目：标题一行，展开才看详情和操作 ---------- */

function MyItems({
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
  onState: (id: string, state: "open" | "handed_off") => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const now = new Date();

  return (
    <section>
      <h2 className="text-xs font-medium leading-4 text-text/50">我的条目</h2>
      <ul className="mt-sm divide-y divide-text/10 overflow-hidden rounded-lg border border-text/10 bg-card">
        {items.map((item) => {
          const scene = scenes.find((entry) => entry.key === item.scene) ?? null;
          const state = effectiveState(item, now);
          const expanded = expandedId === item.id;
          return (
            <MyItemRow
              key={item.id}
              item={item}
              scene={scene}
              state={state}
              selected={item.id === activeId}
              expanded={expanded}
              onSelect={() => onSelect(item.id)}
              onToggle={() => setExpandedId(expanded ? null : item.id)}
            >
              <div className="mt-sm flex flex-wrap items-center gap-md">
                {view && view.item.id === item.id && view.slotsLeft !== null && (
                  <span className={hint}>还剩 {view.slotsLeft} 个名额</span>
                )}
                {(state === "open" || state === "matched") && (
                  <button
                    type="button"
                    className="text-xs leading-4 text-primary disabled:opacity-40"
                    disabled={busy}
                    onClick={() => onState(item.id, "handed_off")}
                  >
                    标记已交接
                  </button>
                )}
                {(state === "matched" || state === "handed_off") && (
                  <button
                    type="button"
                    className="text-xs leading-4 text-primary disabled:opacity-40"
                    disabled={busy}
                    onClick={() => onState(item.id, "open")}
                  >
                    重新开放
                  </button>
                )}
              </div>
            </MyItemRow>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------- 候选卡：对方信息卡 + 对方条目卡 ---------- */

function CandidateCard({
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
  const ongoing = link && link.state !== "declined" ? link : null;
  const bothRandom = mine.scene === "group" && mine.randomOptIn && candidate.randomOptIn;
  const points = commonPoints(row, mine, scene);

  return (
    <article className={`${card} p-md`}>
      <PersonCard profile={profile} full={scene?.personLead ?? false} />
      <div className="mt-sm">
        <ItemCard item={candidate} scene={scene} slotsLeft={row.slotsLeft} />
      </div>

      {points.length > 0 && (
        <p className="mt-sm flex items-center gap-xs text-xs leading-4 text-primary">
          <Icon name="check" className="h-4 w-4" />
          <span>共同点：{points.join(" · ")}</span>
        </p>
      )}
      {hasContact(profile) && (
        <p className="mt-sm text-xs leading-4 text-primary">
          {profile.name}：{profile.contact}
        </p>
      )}

      {ongoing ? (
        <p className={`mt-sm ${note}`}>
          {ongoing.fromItem.id === mine.id
            ? INTEREST_STATE_LABEL[ongoing.state]
            : "对方已经申请了，等你在「申请」里确认"}
          {ongoing.via === "random" ? "（随机组队）" : ""}
        </p>
      ) : live ? (
        <div className="mt-md grid gap-xs">
          {link && (
            <p className={typeScale.meta}>
              {link.fromItem.id === mine.id ? "对方上次婉拒了，可以再申请一次。" : "你上次婉拒过对方。"}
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
              直接组队（双方都同意随机）
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}

/* ---------- 申请：对方来申请我的 / 我申请别人的 ---------- */

function RequestCard({
  interest,
  incoming,
  scenes,
  busy,
  onDecide,
}: {
  interest: InterestView;
  incoming: boolean;
  scenes: SceneConfig[];
  busy: boolean;
  onDecide: (id: string, decision: "accepted" | "declined") => void;
}) {
  const other = incoming ? interest.fromProfile : interest.toProfile;
  const theirs = incoming ? interest.fromItem : interest.toItem;
  const mine = incoming ? interest.toItem : interest.fromItem;
  const sceneOf = (item: Item) => scenes.find((entry) => entry.key === item.scene) ?? null;

  return (
    <li className={`${card} p-md`}>
      <PersonCard
        profile={other}
        right={
          <span className="shrink-0 text-xs text-text/50">
            {INTEREST_STATE_LABEL[interest.state]}
            {interest.via === "random" ? " · 随机组队" : ""}
          </span>
        }
      />
      <div className="mt-sm">
        <ItemCard item={theirs} scene={sceneOf(theirs)} />
      </div>
      <p className={`mt-sm ${hint}`}>对应你的「{itemTitle(mine, sceneOf(mine))}」</p>

      {interest.state === "accepted" && (
        <div className="mt-sm grid gap-xs rounded-md bg-primary/5 px-sm py-sm text-xs leading-4">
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
        <div className="mt-md flex gap-sm">
          <button
            type="button"
            className={`${primaryBtn} flex-1`}
            disabled={busy}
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
    </li>
  );
}

/* ---------- Message ---------- */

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
  onState: (id: string, state: "open" | "handed_off") => void;
  onPublish: () => void;
  onBack: () => void;
}) {
  const [segment, setSegment] = useState<Segment>("people");
  const pending = inbox.incoming.filter((entry) => entry.state === "pending");
  const handled = inbox.incoming.filter((entry) => entry.state !== "pending");

  const now = new Date();
  const active = items.find((item) => item.id === activeId) ?? null;
  const scene = scenes.find((entry) => entry.key === active?.scene) ?? null;
  const people = view && view.item.id === activeId ? view.results.filter((row) => row.verdict === "match") : [];
  const live = active ? isLive(active, now) : false;

  return (
    <div>
      <TopBar title="Message" onBack={onBack} />

      <div className="px-md pt-md">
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
              className={`rounded-sm py-xs text-sm transition-colors ${
                segment === entry.key ? "bg-card font-medium text-text" : "text-text/60"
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
                <MyItems
                  items={items}
                  activeId={activeId}
                  scenes={scenes}
                  view={view}
                  busy={busy}
                  onSelect={onSelect}
                  onState={onState}
                />

                <div className="mt-lg">
                  {loading ? (
                    <p className="py-lg text-center text-sm text-text/60">正在找人…</p>
                  ) : !view || view.item.id !== activeId ? (
                    <p className="py-lg text-center text-sm text-text/60">选一条自己的条目。</p>
                  ) : view.expired ? (
                    <Empty title="这条已经过期" detail="不会再匹配新的人。重新发一条吧。" />
                  ) : people.length === 0 ? (
                    <Empty
                      title="暂时没有合适的人"
                      detail="换个时间段或区域再发一条，可能就有人了。"
                      action={
                        <button type="button" className={ghostBtn} onClick={onPublish}>
                          改发一条
                        </button>
                      }
                    />
                  ) : (
                    <div className="grid gap-3">
                      {people.map((row) => (
                        <CandidateCard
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
                </div>

                <p className="mt-lg text-center text-xs text-text/40">
                  找人依据是你填的选项和文字的词面相似，不是语义理解。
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
                  <h2 className="text-xs font-medium leading-4 text-text/50">等我确认</h2>
                  <ul className="mt-sm grid gap-3">
                    {pending.map((entry) => (
                      <RequestCard
                        key={entry.id}
                        interest={entry}
                        incoming
                        scenes={scenes}
                        busy={busy}
                        onDecide={onDecide}
                      />
                    ))}
                    {pending.length === 0 && <li className="text-sm text-text/60">暂时没有。</li>}
                  </ul>
                </section>

                <section>
                  <h2 className="text-xs font-medium leading-4 text-text/50">我发起的</h2>
                  <ul className="mt-sm grid gap-3">
                    {inbox.outgoing.map((entry) => (
                      <RequestCard
                        key={entry.id}
                        interest={entry}
                        incoming={false}
                        scenes={scenes}
                        busy={busy}
                        onDecide={onDecide}
                      />
                    ))}
                    {inbox.outgoing.length === 0 && <li className="text-sm text-text/60">暂时没有。</li>}
                  </ul>
                </section>

                {handled.length > 0 && (
                  <section>
                    <h2 className="text-xs font-medium leading-4 text-text/50">已处理</h2>
                    <ul className="mt-sm grid gap-3">
                      {handled.map((entry) => (
                        <RequestCard
                          key={entry.id}
                          interest={entry}
                          incoming
                          scenes={scenes}
                          busy={busy}
                          onDecide={onDecide}
                        />
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
