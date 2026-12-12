"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  {
    href: "/",
    label: "Map",
    icon: (
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" strokeLinejoin="round" />
    ),
  },
  {
    href: "/match",
    label: "Match",
    icon: (
      <>
        <circle cx="9" cy="9" r="4" />
        <circle cx="16" cy="16" r="4" />
        <path d="m12 12 2 2" strokeLinecap="round" />
      </>
    ),
  },
];

export default function TabBar() {
  const pathname = usePathname();
  // 游戏是独立界面，自己有底部导航，不叠旧的地利 TabBar
  if (pathname.startsWith("/game")) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-text/10 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[28rem]">
        {TABS.map((t) => {
          const on = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`flex flex-1 flex-col items-center justify-center gap-xs font-label text-xs font-semibold uppercase leading-4 tracking-[0.08em] transition-colors ${
                on ? "text-primary" : "text-text/50"
              }`}
            >
              <span
                className={`flex h-8 w-16 items-center justify-center rounded-full transition-colors ${
                  on ? "bg-primary/10" : ""
                }`}
              >
                <svg
                  className="h-6 w-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                >
                  {t.icon}
                </svg>
              </span>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
