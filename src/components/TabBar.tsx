"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  {
    href: "/",
    label: "地图",
    icon: (
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" strokeLinejoin="round" />
    ),
  },
  {
    href: "/match",
    label: "匹配",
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
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-text/10 bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-[28rem]">
        {TABS.map((t) => {
          const on = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`flex flex-1 flex-col items-center gap-xs py-sm text-xs ${
                on ? "text-primary" : "text-text/50"
              }`}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                {t.icon}
              </svg>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
