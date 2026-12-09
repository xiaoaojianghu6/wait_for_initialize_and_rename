"use client";

/**
 * 首屏：只有一张信息卡和三个入口（编辑、发布、信息结果）。
 * 信息卡是给人看的呈现样式：背景墙、头像、自我介绍。名字放在白底上，
 * 只有头像压住背景墙，文字不和图片抢位置。编辑表单在独立的子页里。
 */

import { storyParagraphs, type Profile } from "@/matching/profile";
import { PeopleStrip, type PeopleSuggestion } from "./people";
import { Avatar, Icon, card, label, tag, typeScale } from "./ui";

export const NEW_IDENTITY = "__new__";

export function ProfileCard({ me, onEdit }: { me: Profile; onEdit: () => void }) {
  const meta = [me.grade, me.major].filter(Boolean).join(" · ");
  const paragraphs = storyParagraphs(me);
  return (
    <section className="overflow-hidden rounded-lg border border-text/10 bg-card">
      {me.cover ? (
        <img src={me.cover} alt="" aria-hidden="true" className="h-28 w-full object-cover" />
      ) : (
        <div className="h-28 bg-primary/10" />
      )}

      <div className="px-md pb-md">
        {/* 只有头像压住背景墙；名字、标签、介绍都在白底上，配色再深也不会看不清 */}
        <div className="-mt-10">
          <Avatar id={me.id} name={me.name} src={me.avatar} size="xl" ring="ring-4 ring-card" />
        </div>

        <h2 className={`mt-sm truncate ${typeScale.title}`}>{me.name}</h2>
        <p className={`mt-xs truncate ${typeScale.meta}`}>{meta || "还没填年级和专业"}</p>

        {me.tags.length > 0 && (
          <div className="mt-sm flex flex-wrap gap-xs">
            {me.tags.map((name) => (
              <span key={name} className={tag}>
                {name}
              </span>
            ))}
          </div>
        )}

        <div className="mt-md">
          {paragraphs.length > 0 ? (
            paragraphs.map((text, index) => (
              <p
                key={index}
                className={`whitespace-pre-line ${typeScale.body} text-text/80 ${index > 0 ? "mt-sm" : ""}`}
              >
                {text}
              </p>
            ))
          ) : (
            <p className={typeScale.meta}>还没写自我介绍。写两句，别人更容易找到你。</p>
          )}
        </div>

        <div className="mt-md flex items-center gap-xs border-t border-text/10 pt-sm">
          <Icon name="lock" className="h-4 w-4 text-text/40" />
          <p className={`min-w-0 flex-1 truncate ${typeScale.meta}`}>
            {me.contact} · 只在撮合成功后公开
          </p>
          <button
            type="button"
            onClick={onEdit}
            className="flex shrink-0 items-center gap-xs rounded-md px-sm py-xs text-xs leading-4 text-primary active:bg-primary/10"
          >
            <Icon name="pencil" className="h-4 w-4" />
            编辑
          </button>
        </div>
      </div>
    </section>
  );
}

function BlankCard({ onEdit }: { onEdit: () => void }) {
  return (
    <section className={`${card} p-md text-center`}>
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-text/30 text-text/40">
        <Icon name="plus" className="h-6 w-6" />
      </div>
      <p className={`mt-sm ${typeScale.name}`}>还没有信息卡</p>
      <p className={`mt-xs ${typeScale.meta}`}>
        信息卡会跟着你的条目一起给对方看。建好之后才能发布。
      </p>
      <button
        type="button"
        onClick={onEdit}
        className="mt-md w-full rounded-md bg-primary px-md py-sm text-sm font-medium text-primary-fg transition-transform duration-150 active:scale-[0.98]"
      >
        建信息卡
      </button>
    </section>
  );
}

export function HomeScreen({
  me,
  pending,
  suggestions,
  onEdit,
  onPublish,
  onResults,
  onPeople,
}: {
  me: Profile | null;
  pending: number;
  suggestions: PeopleSuggestion[];
  onEdit: () => void;
  onPublish: () => void;
  onResults: () => void;
  onPeople: () => void;
}) {
  return (
    <div className="px-md pt-md">
      {me ? <ProfileCard me={me} onEdit={onEdit} /> : <BlankCard onEdit={onEdit} />}

      <div className="mt-lg grid grid-cols-2 gap-sm">
        <button
          type="button"
          onClick={onPublish}
          className="rounded-lg bg-primary p-md text-left text-primary-fg transition-transform duration-150 active:scale-[0.98]"
        >
          <Icon name="plus" className="h-6 w-6" />
          <p className={`mt-sm text-base leading-snug ${label}`}>Match</p>
          <p className="mt-xs text-xs leading-4 text-primary-fg/80">发一条，找人</p>
        </button>

        <button
          type="button"
          onClick={onResults}
          className={`relative p-md text-left transition-transform duration-150 active:scale-[0.98] ${card}`}
        >
          <Icon name="chat" className="h-6 w-6 text-text/70" />
          <p className={`mt-sm text-base leading-snug ${label}`}>Message</p>
          <p className={`mt-xs ${typeScale.meta}`}>人选与申请</p>
          {pending > 0 && (
            <span className="absolute right-sm top-sm flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-xs text-xs font-medium leading-4 text-primary-fg">
              {pending}
            </span>
          )}
        </button>
      </div>

      {me && <PeopleStrip suggestions={suggestions} onOpen={onPeople} />}
    </div>
  );
}
