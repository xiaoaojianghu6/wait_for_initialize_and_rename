"use client";

/**
 * 认识人：不发条目，按信息卡推荐可能想认识的同学。
 *
 * 规则都在服务端（src/matching/people.ts），这里只呈现「为什么是他」——
 * 只说共同兴趣、经历像不像、同年级、不同专业、常在同一片活动，
 * 不给分数、不给权重、不给百分比。
 *
 * 每张卡两个动作：认识 / 先不了。两种都从推荐里消失，可以在「已处理」里撤销。
 */

import { useState } from "react";
import type { PersonReason } from "@/matching/people";
import type { PublicProfile } from "@/matching/profile";
import { Story } from "./cards";
import { Avatar, Empty, TopBar, card, ghostBtn, hint, primaryBtn, tag, typeScale } from "./ui";

export type PeopleSuggestion = { profile: PublicProfile; score: number; reasons: PersonReason[] };
export type HandledPerson = { profile: PublicProfile; state: "known" | "dismissed" };

export type PeopleData = {
  suggestions: PeopleSuggestion[];
  handled: HandledPerson[];
  minScore: number;
};

export function PeopleStrip({
  suggestions,
  onOpen,
}: {
  suggestions: PeopleSuggestion[];
  onOpen: () => void;
}) {
  const faces = suggestions.slice(0, 3).map((entry) => entry.profile);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`mt-sm flex w-full items-center gap-sm px-md py-sm text-left transition-transform duration-150 active:scale-[0.99] ${card}`}
    >
      <span className="flex shrink-0 -space-x-2">
        {faces.length > 0 ? (
          faces.map((profile) => (
            <Avatar
              key={profile.id}
              id={profile.id}
              name={profile.name}
              src={profile.avatar}
              size="sm"
              ring="ring-2 ring-card"
            />
          ))
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-text/5 text-text/40">
            ?
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">可能认识的人</span>
        <span className={`mt-xs block truncate ${typeScale.meta}`}>
          {suggestions.length > 0 ? `${suggestions.length} 位同学和你有点像` : "暂时没有新的人"}
        </span>
      </span>
    </button>
  );
}

/** 为什么推荐：一行字，不带数字 */
function why(reasons: PersonReason[]): string {
  const labels = reasons.map((reason) => reason.label);
  return labels.slice(0, 3).join(" · ");
}

export function PeopleScreen({
  data,
  loading,
  busy,
  onBack,
  onMark,
}: {
  data: PeopleData | null;
  loading: boolean;
  busy: boolean;
  onBack: () => void;
  onMark: (targetId: string, state: "known" | "dismissed" | null) => void;
}) {
  const [tab, setTab] = useState<"suggest" | "handled">("suggest");
  const suggestions = data?.suggestions ?? [];
  const handled = data?.handled ?? [];

  return (
    <div className="pb-lg">
      <TopBar title="认识人" onBack={onBack} />

      <div className="px-md pt-sm">
        <p className={hint}>
          按兴趣和自我介绍帮你找。认识过、不想认识的都不再出现，随时可以撤销。
        </p>

        <div
          className="mt-sm grid grid-cols-2 gap-xs rounded-md bg-text/5 p-xs"
          role="tablist"
          aria-label="认识人"
        >
          {(
            [
              ["suggest", "推荐"],
              ["handled", `已处理${handled.length > 0 ? ` ${handled.length}` : ""}`],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`rounded-md py-xs text-sm ${
                tab === key ? "bg-card font-medium text-text" : "text-text/60"
              }`}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      <div className="px-md pt-md">
        {tab === "suggest" ? (
          loading && suggestions.length === 0 ? (
            <p className={hint}>正在找…</p>
          ) : suggestions.length === 0 ? (
            <Empty
              title="暂时没有合适的人"
              detail="等更多人建好信息卡，或者把自我介绍写得更具体一点，会更容易遇到人。"
            />
          ) : (
            <ul className="grid gap-sm">
              {suggestions.map((entry) => (
                <li key={entry.profile.id} className={`${card} p-md`}>
                  <div className="flex items-center gap-sm">
                    <Avatar
                      id={entry.profile.id}
                      name={entry.profile.name}
                      src={entry.profile.avatar}
                      size="lg"
                      ring="ring-2 ring-card"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`truncate ${typeScale.name}`}>{entry.profile.name}</p>
                      <p className={`mt-xs truncate ${typeScale.meta}`}>
                        {[entry.profile.grade, entry.profile.major].filter(Boolean).join(" · ") ||
                          "还没填年级和专业"}
                      </p>
                      {entry.profile.tags.length > 0 && (
                        <div className="mt-xs flex flex-wrap gap-xs">
                          {entry.profile.tags.slice(0, 3).map((name) => (
                            <span key={name} className={tag}>
                              {name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="mt-sm text-xs leading-4 text-primary">{why(entry.reasons)}</p>

                  <div className="mt-sm">
                    <Story profile={entry.profile} clamp />
                  </div>

                  <div className="mt-md grid grid-cols-2 gap-sm">
                    <button
                      type="button"
                      className={ghostBtn}
                      disabled={busy}
                      onClick={() => onMark(entry.profile.id, "dismissed")}
                    >
                      先不了
                    </button>
                    <button
                      type="button"
                      className={primaryBtn}
                      disabled={busy}
                      onClick={() => onMark(entry.profile.id, "known")}
                    >
                      认识
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : handled.length === 0 ? (
          <Empty title="还没有处理过的人" detail="点过「认识」或「先不了」的人会记在这里。" />
        ) : (
          <ul className={`${card} divide-y divide-text/10`}>
            {handled.map((entry) => (
              <li key={entry.profile.id} className="flex items-center gap-sm px-md py-sm">
                <Avatar id={entry.profile.id} name={entry.profile.name} src={entry.profile.avatar} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{entry.profile.name}</p>
                  <p className={`mt-xs ${typeScale.meta}`}>
                    {entry.state === "known" ? "已经认识" : "不想认识"}
                  </p>
                </div>
                <button
                  type="button"
                  className="shrink-0 rounded-md px-sm py-xs text-xs text-primary active:bg-primary/10"
                  disabled={busy}
                  onClick={() => onMark(entry.profile.id, null)}
                >
                  撤销
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
