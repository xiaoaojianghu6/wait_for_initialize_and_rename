"use client";

/**
 * 界面原子：样式常量、图标、头像、顶栏、步骤条、底部面板。
 *
 * 颜色只用令牌名（bg-primary / text-text / bg-card / bg-tint-*），
 * 不写具体色值；间距用令牌档位 xs/sm/md/lg 或显式值。
 */

import type { ReactNode } from "react";

/* ---------- 样式原子 ---------- */

export const card = "rounded-lg border border-text/10 bg-card";
export const input =
  "w-full rounded-md border border-text/20 bg-card px-sm py-sm text-sm outline-none focus:border-primary";
export const primaryBtn =
  "w-full rounded-md bg-primary px-md py-sm text-sm font-medium text-primary-fg transition-transform duration-150 active:scale-[0.98] disabled:opacity-40";
export const ghostBtn =
  "rounded-md border border-text/20 bg-card px-md py-sm text-sm transition-transform duration-150 active:scale-[0.98] disabled:opacity-40";
export const hint = "text-xs leading-4 text-text/60";
/** 状态提示条：申请中、已同意、已婉拒等小标签用 */
export const note = "rounded-md bg-text/5 px-sm py-sm text-xs leading-4 text-text/70";

/**
 * 字号只有四档：层级靠「字号 + 字重 + 颜色 + 字体」一起区分。
 * 20 页标题、16 人名和卡标题、14 正文、12 说明与标签。
 * 人名和标题用宋体（font-display），正文和说明用无衬线，拉开「人」和「说明」的差别。
 */
export const typeScale = {
  title: "font-display text-xl font-semibold leading-tight",
  name: "font-display text-base font-medium leading-snug",
  body: "text-sm leading-relaxed",
  meta: "text-xs leading-4 text-text/60",
};

/** 英文入口标签：全大写、字距放宽的罗马体小字 */
export const label = "font-label text-xs font-semibold uppercase leading-4 tracking-[0.08em]";

/** 小标签：圆角 8、内边距 4×8、12 号字。只用中性灰，颜色留给头像 */
export const tag = "rounded-md bg-text/5 px-sm py-xs text-xs leading-4 text-text/70";

/* ---------- 图标：线性图标，描边跟随文字颜色 ---------- */

export type IconName =
  | "back"
  | "plus"
  | "pencil"
  | "inbox"
  | "chat"
  | "check"
  | "clock"
  | "pin"
  | "lock"
  | "close"
  | "search"
  | "next"
  | "switch";

const PATHS: Record<IconName, string> = {
  back: "M15 5l-7 7 7 7",
  plus: "M12 5v14M5 12h14",
  pencil: "M4 20h4L19 9l-4-4L4 16v4z",
  inbox: "M3 13l3-8h12l3 8v6H3v-6zM3 13h5l1 3h6l1-3h5",
  chat: "M4 5h16v11H10l-6 4V5z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  clock: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  pin: "M12 21s-6-5.3-6-10a6 6 0 1112 0c0 4.7-6 10-6 10zM12 13a2 2 0 100-4 2 2 0 000 4z",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 016 0v3",
  close: "M6 6l12 12M18 6L6 18",
  search: "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3",
  next: "M9 5l7 7-7 7",
  switch: "M4 8h13l-3-3M20 16H7l3 3",
};

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      className={`shrink-0 ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/* ---------- 头像：有图片用图片，没有就用名字首字 + 按 id 稳定选一个浅底色 ---------- */

const TINTS = [
  "bg-tint-teaching",
  "bg-tint-college",
  "bg-tint-sports",
  "bg-tint-canteen",
  "bg-tint-public",
  "bg-tint-dorm",
  "bg-tint-staff",
];

export function tintOf(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[hash % TINTS.length];
}

export function Avatar({
  id,
  name,
  src = null,
  size = "md",
  ring = "ring-2 ring-surface",
}: {
  id: string;
  name: string;
  /** 头像图片路径；没有就退回首字 */
  src?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  /** 描边颜色：卡片里用页面底色挖出一圈，首屏大头像用卡白 */
  ring?: string;
}) {
  const sizes = {
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-16 w-16 text-xl",
    xl: "h-20 w-20 text-xl",
  };
  if (src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className={`shrink-0 rounded-full border border-text/10 object-cover ${sizes[size]} ${ring}`}
      />
    );
  }
  const initial = Array.from(name.trim())[0] ?? "?";
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full font-medium text-text ${sizes[size]} ${ring} ${tintOf(id)}`}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

/* ---------- 顶栏：子页左上角返回 ---------- */

export function TopBar({
  title,
  onBack,
  action,
}: {
  title: string;
  onBack: () => void;
  action?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 flex items-center gap-xs border-b border-text/10 bg-surface px-xs py-xs">
      <button
        type="button"
        onClick={onBack}
        aria-label="返回"
        className="flex h-10 w-10 items-center justify-center rounded-full text-text/70 active:bg-text/10"
      >
        <Icon name="back" />
      </button>
      <h1 className={`min-w-0 flex-1 truncate ${typeScale.title}`}>{title}</h1>
      {action}
    </header>
  );
}

/* ---------- 步骤条：发布向导的进度 ---------- */

export function StepBar({ step, total, label }: { step: number; total: number; label: string }) {
  return (
    <div className="px-md pt-sm">
      <div className="flex items-center gap-xs" role="progressbar" aria-valuenow={step} aria-valuemin={1} aria-valuemax={total}>
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            className={`h-1 flex-1 rounded-full ${index < step ? "bg-primary" : "bg-text/10"}`}
          />
        ))}
      </div>
      <p className="mt-xs text-xs text-text/50">
        第 {step} 步，共 {total} 步 · {label}
      </p>
    </div>
  );
}

/* ---------- 底部面板：切换身份这类不占首屏的操作 ---------- */

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-20 flex items-end justify-center bg-text/40"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="max-h-[80dvh] w-full max-w-[28rem] overflow-y-auto rounded-t-lg bg-card p-md"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">{title}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-full text-text/60 active:bg-text/10"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-sm">{children}</div>
      </div>
    </div>
  );
}

/* ---------- 可选标签：选项词表、兴趣标签 ---------- */

export function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-md border px-sm py-xs text-xs transition-colors ${
        on ? "border-primary bg-primary text-primary-fg" : "border-text/20 bg-card text-text"
      }`}
    >
      {children}
    </button>
  );
}

/* ---------- 空状态 ---------- */

export function Empty({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <div className={`${card} px-md py-lg text-center`}>
      <p className={typeScale.name}>{title}</p>
      <p className={`mt-xs ${typeScale.meta}`}>{detail}</p>
      {action && <div className="mt-md">{action}</div>}
    </div>
  );
}
