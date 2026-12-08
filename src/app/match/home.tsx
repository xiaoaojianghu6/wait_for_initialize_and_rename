"use client";

/**
 * 首屏：只有一张信息卡和三个入口（编辑、发布、信息结果）。
 * 信息卡是给人看的呈现样式，编辑表单在独立的子页里。
 */

import type { Profile } from "@/matching/profile";
import { Avatar, Icon, card, hint } from "./ui";

export const NEW_IDENTITY = "__new__";

export function ProfileCard({ me, onEdit }: { me: Profile; onEdit: () => void }) {
  const meta = [me.grade, me.major].filter(Boolean).join(" · ");
  return (
    <section className="overflow-hidden rounded-lg border border-text/10 bg-card">
      <div className="h-20 bg-gradient-to-b from-primary/20 to-primary/5" />
      <div className="px-md pb-md">
        <div className="-mt-8 flex items-end gap-sm">
          <span className="rounded-full ring-4 ring-card">
            <Avatar id={me.id} name={me.name} size="lg" />
          </span>
          <div className="min-w-0 pb-xs">
            <h2 className="truncate text-lg font-medium">{me.name}</h2>
            <p className={`truncate ${hint}`}>{meta || "还没填年级和专业"}</p>
          </div>
        </div>

        {me.tags.length > 0 && (
          <div className="mt-sm flex flex-wrap gap-xs">
            {me.tags.map((tag) => (
              <span key={tag} className="rounded-full bg-primary/10 px-sm py-xs text-xs text-primary">
                {tag}
              </span>
            ))}
          </div>
        )}

        <p className="mt-sm text-sm leading-relaxed">
          {me.intro || "还没写自我介绍。写两句，别人更容易找到你。"}
        </p>

        <div className="mt-md flex items-center gap-xs border-t border-text/10 pt-sm">
          <Icon name="lock" className="h-4 w-4 text-text/40" />
          <p className="min-w-0 flex-1 truncate text-xs text-text/60">
            {me.contact} · 只在撮合成功后公开
          </p>
          <button
            type="button"
            onClick={onEdit}
            className="flex shrink-0 items-center gap-xs rounded-full px-sm py-xs text-xs text-primary active:bg-primary/10"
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
      <p className="mt-sm text-base font-medium">还没有信息卡</p>
      <p className="mt-xs text-xs text-text/60">
        信息卡会跟着你的条目一起给对方看。建好之后才能发布。
      </p>
      <button
        type="button"
        onClick={onEdit}
        className="mt-md w-full rounded-md bg-primary px-md py-sm text-sm font-medium text-primary-fg"
      >
        建信息卡
      </button>
    </section>
  );
}

export function HomeScreen({
  me,
  pending,
  onEdit,
  onPublish,
  onResults,
}: {
  me: Profile | null;
  pending: number;
  onEdit: () => void;
  onPublish: () => void;
  onResults: () => void;
}) {
  return (
    <div className="px-md pt-md">
      {me ? <ProfileCard me={me} onEdit={onEdit} /> : <BlankCard onEdit={onEdit} />}

      <div className="mt-md grid grid-cols-2 gap-sm">
        <button
          type="button"
          onClick={onPublish}
          className="rounded-lg bg-primary p-md text-left text-primary-fg active:opacity-90"
        >
          <Icon name="plus" className="h-6 w-6" />
          <p className="mt-sm text-base font-medium">发布</p>
          <p className="mt-xs text-xs text-primary-fg/80">发一条，找人</p>
        </button>

        <button
          type="button"
          onClick={onResults}
          className={`relative p-md text-left active:bg-text/5 ${card}`}
        >
          <Icon name="inbox" className="h-6 w-6 text-text/70" />
          <p className="mt-sm text-base font-medium">信息结果</p>
          <p className="mt-xs text-xs text-text/60">匹配与申请</p>
          {pending > 0 && (
            <span className="absolute right-sm top-sm flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-xs text-[10px] font-medium text-primary-fg">
              {pending}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
