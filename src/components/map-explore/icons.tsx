import type { CSSProperties } from "react";

export type ExplorerIconName = "compass" | "footsteps" | "plus" | "minus" | "badge" | "pin" | "fit" | "locate" | "search" | "close" | "sun" | "arrow" | "heart" | "book" | "tree" | "sport" | "cup" | "flag" | "save" | "tools" | "check" | "info";

const paths: Record<ExplorerIconName, React.ReactNode> = {
  compass: <><path d="M8 8 17 5l-3 9-9 3z"/><path d="m8 8 6 6"/><path d="M20 8V4h-4M4 16v4h4"/></>,
  footsteps: <><path d="M7 3h3v7H6V6zM6 13h4v6H6zM15 6h3v7h-4V9zM14 16h4v5h-4z"/></>,
  plus: <path d="M12 4v16M4 12h16"/>, minus: <path d="M4 12h16"/>,
  badge: <><path d="m12 3 3 4 5 1-2 5 1 6-7-2-7 2 1-6-2-5 5-1z"/><path d="m8 11 3 3 5-5"/></>,
  pin: <><path d="M6 4h12v11l-6 6-6-6z"/><path d="M10 8h4v4h-4z"/></>,
  fit: <><path d="M9 3H3v6M15 3h6v6M3 15v6h6M15 21h6v-6M8 8l8 8M16 8l-8 8"/></>,
  locate: <><path d="M7 5h10l2 2v10l-2 2H7l-2-2V7zM10 9h4v6h-4zM12 1v4M12 19v4M1 12h4M19 12h4"/></>,
  search: <><path d="M4 3h9l3 3v8l-3 3H5l-3-3V6zM16 16l6 6"/></>,
  close: <path d="m5 5 14 14M19 5 5 19"/>,
  sun: <><path d="M8 7h8v10H8zM12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M20 4l-2 2M6 18l-2 2"/></>,
  arrow: <path d="M3 12h17M13 5l7 7-7 7"/>,
  heart: <path d="M12 6 9 3H5L2 6v5l10 10 10-10V6l-3-3h-4z"/>,
  book: <><path d="M12 5 4 3H2v16h3l7 2 7-2h3V3h-2l-8 2v16M5 7h4M5 10h4M15 7h4M15 10h4"/></>,
  tree: <><path d="m12 2 5 5h-2l5 6h-3l5 5H2l5-5H4l5-6H7zM10 18v4h4v-4"/></>,
  sport: <><path d="M8 2h8v9l-4 4-4-4zM8 4H3v5l5 3M16 4h5v5l-5 3M12 15v5M7 22h10M9 19h6"/></>,
  cup: <><path d="M4 7h12v12H4zM16 9h5v6h-5M2 22h17M7 2v2M12 2v2"/></>,
  flag: <path d="M5 22V2h15l-3 5 3 5H5"/>,
  save: <><path d="M3 2h15l3 3v17H3zM7 2v7h10V2M7 22V13h10v9M13 4v3"/></>,
  tools: <><path d="M3 4h18v4H3zM3 10h18v4H3zM3 16h18v4H3zM7 4v4M16 10v4M10 16v4"/></>,
  check: <path d="m3 12 6 6L21 6"/>,
  info: <><path d="M5 2h14l3 3v14l-3 3H5l-3-3V5zM12 10v8M12 6v1"/></>,
};

export function ExplorerIcon({ name, className = "", style }: { name: ExplorerIconName; className?: string; style?: CSSProperties }) {
  return <svg className={`ex-icon ${className}`} style={style} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">{paths[name]}</svg>;
}

/** A tiny original pixel avatar, with every swatch derived from the shared tokens. */
export function ExplorerAvatar() {
  const rows = ["   hhhh   ", "  hhhhhh  ", " hhsssshh ", " hsessesh ", " hssssssh ", "  sssmss  ", "   ssss   ", "  tttttt  ", " ttsttstt ", " tttttttt ", "  tttttt  ", "  hh  hh  "];
  const palette: Record<string, string> = { h: "game-ink", e: "game-ink", s: "game-paper", m: "game-wood", t: "game-teal" };
  return <svg className="ex-avatar" viewBox="0 0 10 12" shapeRendering="crispEdges" aria-hidden="true">{rows.flatMap((row, y) => [...row].flatMap((cell, x) => cell === " " ? [] : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={`rgb(var(--token-color-${palette[cell]}))`}/>))}</svg>;
}
