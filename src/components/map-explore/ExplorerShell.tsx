"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import maplibregl from "maplibre-gl";
import {
  createExploreState, exploreReducer, getStories, getOwner, getSummary,
  getTodayVisits, getProfilePreferences, getEquippedTitle,
  type ExplorePlace, type ExploreState, type ExploreStory, type ExploreCategory,
} from "@/map/explore/model";
import { loadExploreState, saveExploreState } from "@/map/explore/store";
import { ExplorerAvatar, ExplorerIcon, type ExplorerIconName } from "./icons";
import "./explorer.css";

export type ExplorerShellProps = {
  map: maplibregl.Map | null;
  readyRevision: number;
  places: ExplorePlace[];
  active: boolean;
  selectionRequest: { placeId: string; nonce: number } | null;
  onNavigate(place: ExplorePlace): void;
  onMapTools(mode: "nav" | "view" | "user" | "dev"): void;
  onLocate(): void;
  onFit(): void;
  locating: boolean;
  locationError?: string | null;
};

type Modal = "info" | "publish" | "footprints" | "profile" | "arrival" | null;
type Draft = { placeId: string; title: string; body: string; image: string };
const DRAFT_KEY = "hustmap-explore-draft-v1";
const COVER = "/assets/hustmap/explorer/journal-cover.webp";
const CATEGORIES: ExploreCategory[] = ["学习", "风景", "运动", "生活"];
const CATEGORY_ICON: Record<ExploreCategory, ExplorerIconName> = { 学习: "book", 风景: "tree", 运动: "sport", 生活: "cup" };
const blankDraft = (placeId = ""): Draft => ({ placeId, title: "", body: "", image: "" });
const dayLabel = (at: string) => new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(new Date(at));
const timeLabel = (at: string) => new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(at));

function readDraft(): Draft {
  try {
    const value = JSON.parse(window.localStorage.getItem(DRAFT_KEY) || "null");
    if (value && typeof value.placeId === "string" && typeof value.title === "string" && value.title.length <= 32 &&
      typeof value.body === "string" && value.body.length <= 500 && typeof value.image === "string" &&
      value.image.length <= 1_200_000 && (!value.image || /^data:image\/(jpeg|png|webp);base64,/.test(value.image)))
      return { placeId: value.placeId, title: value.title, body: value.body, image: value.image };
  } catch { /* An unreadable draft must never prevent map exploration. */ }
  return blankDraft();
}

function ModalFrame({ title, onClose, children, kind }: { title: string; onClose(): void; children: ReactNode; kind?: string }) {
  const frame = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = frame.current;
    const focus = () => Array.from(node?.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex='0']") ?? [])
      .filter((element) => element.getClientRects().length > 0);
    (focus()[0] ?? node)?.focus({ preventScroll: true });
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onCloseRef.current(); }
      if (event.key !== "Tab") return;
      const items = focus(), first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); node?.focus(); return; }
      if (!node?.contains(document.activeElement)) { event.preventDefault(); first.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown, true);
    return () => { document.removeEventListener("keydown", keydown, true); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  return <div className="ex-modal-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={frame} className={`ex-panel ex-modal ex-modal-${kind ?? "default"}`} role="dialog" aria-modal="true" aria-labelledby="ex-modal-title" tabIndex={-1}>
      <header className="ex-modal-head"><h1 id="ex-modal-title"><ExplorerIcon name={kind === "journal" ? "book" : "compass"}/>{title}</h1><button className="ex-icon-button" onClick={onClose} aria-label={`关闭${title}`}><ExplorerIcon name="close"/></button></header>
      {children}
    </section>
  </div>;
}

function StatStrip({ values }: { values: [number, string][] }) {
  return <div className="ex-stat-strip">{values.map(([count, label]) => <div key={label}><b>{count}</b><span>{label}</span></div>)}</div>;
}

function StoryCard({ story, liked, owner, onLike }: { story: ExploreStory; liked: boolean; owner: boolean; onLike(): void }) {
  return <article className="ex-story">
    <div className="ex-story-author"><span className="ex-mini-avatar"><ExplorerAvatar/></span><strong>@{story.author}</strong><span className={`ex-data-label ${story.demo ? "is-demo" : ""}`}>{story.demo ? "演示故事" : "本机故事"}</span></div>
    <h3>{story.title}</h3>{story.image && <img className="ex-story-photo" src={story.image} alt={story.title} loading="lazy"/>}<p>{story.body}</p>
    <footer><button className={`ex-like ${liked ? "is-liked" : ""}`} onClick={onLike} aria-pressed={liked} aria-label={`${liked ? "取消点赞" : "点赞"}：${story.title}`}><ExplorerIcon name="heart"/>{story.likes}</button><small>{owner ? "当前占领故事" : "获赞领先，即可插旗"}</small></footer>
  </article>;
}

export function ExplorerShell({ map, readyRevision, places, active, selectionRequest, onNavigate, onMapTools, onLocate, onFit, locating, locationError }: ExplorerShellProps) {
  const [state, setState] = useState<ExploreState | null>(null);
  const [storageNotice, setStorageNotice] = useState("");
  const [canPersist, setCanPersist] = useState(false);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [draftReady, setDraftReady] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [questVisible, setQuestVisible] = useState(true);
  const [toast, setToast] = useState("");
  const [category, setCategory] = useState<ExploreCategory>("学习");
  const [stampId, setStampId] = useState<string | null>(null);
  const [titlePicker, setTitlePicker] = useState(false);
  const [arrivalId, setArrivalId] = useState("");
  const [arrivalReturn, setArrivalReturn] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const sheetClose = useRef<HTMLButtonElement>(null);
  const sheetOpener = useRef<HTMLElement | null>(null);
  const photoSequence = useRef(0);
  const lastSaveSucceeded = useRef(false);
  const handledSelection = useRef("");
  const mounted = useRef(true);
  const shell = useRef<HTMLDivElement>(null);
  const placesRef = useRef(places);
  placesRef.current = places;
  const placeKey = places.map((place) => place.id).join("|");
  const placesById = useMemo(() => new Map(places.map((place) => [place.id, place])), [places]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; photoSequence.current++; };
  }, []);
  useEffect(() => {
    if (!placesRef.current.length) return;
    try {
      const loaded = loadExploreState(window.localStorage, placesRef.current);
      setState(loaded.state); setStorageNotice(loaded.notice ?? ""); setCanPersist(loaded.canPersist);
    } catch { setState(createExploreState(placesRef.current)); setCanPersist(false); setStorageNotice("当前浏览器无法保存记录，本次仍可继续探索。"); }
    setDraft(readDraft()); setDraftReady(true);
  }, [placeKey]);
  useEffect(() => {
    if (!draftReady) return;
    setDraftSaved(false);
    const timer = window.setTimeout(() => {
      try { if (!draft.title && !draft.body && !draft.image) window.localStorage.removeItem(DRAFT_KEY); else window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); setDraftSaved(true); }
      catch { setStorageNotice("草稿未能保存到浏览器，请保持此页打开。"); }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft, draftReady]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(""), 4000); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => { if (!active) { setModal(null); setSelectedId(null); setSearchOpen(false); photoSequence.current++; setPhotoBusy(false); } }, [active]);

  const closeModal = useCallback(() => { photoSequence.current++; setPhotoBusy(false); setModal(null); setResetArmed(false); }, []);
  const closePlace = useCallback(() => { setSelectedId(null); if (sheetOpener.current?.isConnected) sheetOpener.current.focus({ preventScroll: true }); else document.querySelector<HTMLButtonElement>(".ex-brand")?.focus({ preventScroll: true }); }, []);
  const openPlace = useCallback((place: ExplorePlace, focusMap = true) => {
    sheetOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setModal(null); setSelectedId(place.id); setSearchOpen(false);
    if (focusMap && map) {
      map.easeTo({ center: place.displayCoordinates ?? place.coordinates, zoom: Math.max(map.getZoom(), place.displayCoordinates ? 17.8 : 16.3), offset: window.innerWidth <= 700 ? [0, -110] : [-170, 0], duration: 500 });
    }
    requestAnimationFrame(() => sheetClose.current?.focus({ preventScroll: true }));
  }, [map]);
  useEffect(() => {
    if (!active || !selectionRequest) return;
    const requestKey = `${selectionRequest.nonce}|${selectionRequest.placeId}`;
    if (handledSelection.current === requestKey) return;
    const place = placesRef.current.find((item) => item.id === selectionRequest.placeId);
    if (place) { handledSelection.current = requestKey; openPlace(place, false); }
  }, [active, selectionRequest?.nonce, selectionRequest?.placeId, openPlace]);
  useEffect(() => {
    if (!active) return;
    const keydown = (event: KeyboardEvent) => {
      if (modal) return;
      const editable = event.target instanceof HTMLElement && (event.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName));
      if (event.key === "/" && !editable) { event.preventDefault(); searchInput.current?.focus(); setSearchOpen(true); }
      if (event.key === "Escape") { if (searchOpen) { setSearchOpen(false); searchInput.current?.blur(); } else if (selectedId) closePlace(); }
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [active, modal, searchOpen, selectedId, closePlace]);

  useEffect(() => {
    if (!active || !map || !state || !readyRevision) return;
    const markers: maplibregl.Marker[] = [];
    const elements: HTMLElement[] = [];
    const listeners: (() => void)[] = [];
    for (const place of places) {
      const stories = getStories(state, place.id);
      if (!stories.length) continue;
      const owner = getOwner(state, place.id), top = owner ?? stories[0];
      const element = document.createElement("div");
      element.className = `ex-map-marker${owner?.authorId === state.currentUser.id ? " is-mine" : ""}`;
      const flag = document.createElement("button"); flag.type = "button"; flag.className = "ex-map-flag";
      flag.textContent = `⚑ ${place.name}`; flag.setAttribute("aria-label", `探索${place.name}，${stories.length}条故事`);
      const bubble = document.createElement("button"); bubble.type = "button"; bubble.className = "ex-map-bubble";
      const author = document.createElement("small"); author.textContent = top.demo ? "演示故事" : `@${top.author} · 本机故事`;
      const title = document.createElement("strong"); title.textContent = top.title;
      bubble.append(author, title); element.append(bubble, flag);
      const select = (event: Event) => { event.preventDefault(); event.stopPropagation(); openPlace(place); };
      flag.addEventListener("click", select); bubble.addEventListener("click", select);
      listeners.push(() => { flag.removeEventListener("click", select); bubble.removeEventListener("click", select); });
      markers.push(new maplibregl.Marker({ element, anchor: "bottom" }).setLngLat(place.displayCoordinates ?? place.coordinates).addTo(map));
      elements.push(element);
    }
    const update = () => { const zoomed = map.getZoom() >= 16.5; for (const element of elements) element.classList.toggle("is-zoomed", zoomed); };
    update(); map.on("zoom", update);
    return () => { map.off("zoom", update); listeners.forEach((remove) => remove()); markers.forEach((marker) => marker.remove()); };
  }, [active, map, readyRevision, places, state, openPlace]);

  const perform = (action: Parameters<typeof exploreReducer>[1]): boolean => {
    if (!state) return false;
    try {
      const next = exploreReducer(state, action, places);
      setState(next);
      lastSaveSucceeded.current = false;
      try { if (canPersist) { const saved = saveExploreState(window.localStorage, next); lastSaveSucceeded.current = saved.ok; setStorageNotice(saved.notice ?? ""); } else setStorageNotice("旧记录或浏览器存储无法读取，当前更改仅本次有效。可在体验说明中主动重置后保存。"); }
      catch { setStorageNotice("记录暂未保存到浏览器，本次仍可继续。"); }
      return true;
    } catch (error) { setToast(error instanceof Error ? error.message : "操作未完成，请重试。"); return false; }
  };
  const moveDraftTo = (placeId: string) => {
    if (draft.placeId !== placeId) { photoSequence.current++; setPhotoBusy(false); }
    setDraft((previous) => ({ ...previous, placeId }));
  };
  const startComposer = (placeId?: string) => {
    const fallback = selectedId ?? places.find((place) => place.featured)?.id ?? places[0]?.id ?? "";
    moveDraftTo(placeId ?? (placesById.has(draft.placeId) ? draft.placeId : fallback));
    setModal("publish"); setSearchOpen(false);
  };
  const arrive = (placeId: string, returnToComposer = false) => { setArrivalId(placeId); setArrivalReturn(returnToComposer); setModal("arrival"); };
  const uploadPhoto = async (file?: File) => {
    if (!file) return;
    const sequence = ++photoSequence.current;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) { setPhotoBusy(false); setToast("请选择10MB以内的 JPG、PNG 或 WebP 图片。"); return; }
    setPhotoBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image(); image.src = url; await image.decode();
      const ratio = Math.min(1, 960 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio));
      const context = canvas.getContext("2d"); if (!context) throw new Error("浏览器无法读取图片。");
      context.fillStyle = `rgb(${getComputedStyle(shell.current!).getPropertyValue("--token-color-game-cream").trim()})`;
      context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.78);
      if (mounted.current && sequence === photoSequence.current) setDraft((previous) => ({ ...previous, image: data }));
    } catch { if (mounted.current && sequence === photoSequence.current) setToast("图片无法读取，请换一张试试。"); }
    finally { URL.revokeObjectURL(url); if (mounted.current && sequence === photoSequence.current) setPhotoBusy(false); }
  };
  const publish = (event: React.FormEvent) => {
    event.preventDefault();
    if (photoBusy || !perform({ type: "publish", ...draft })) return;
    const place = placesById.get(draft.placeId);
    photoSequence.current++;
    if (lastSaveSucceeded.current) { setDraft(blankDraft()); try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* Main state notice covers storage failure. */ } }
    setModal(null); if (place) openPlace(place, false); setToast(lastSaveSucceeded.current ? "故事已保存到此浏览器。获得领先点赞后，才能占领地点。" : "故事已创建但未能保存，草稿已保留；请查看存储提示。");
  };

  const downloadCard = async () => {
    if (!state || exportBusy) return;
    setExportBusy(true);
    try {
      const style = getComputedStyle(shell.current!);
      const color = (token: string) => `rgb(${style.getPropertyValue(`--token-color-${token}`).trim()})`;
      const canvas = document.createElement("canvas"); canvas.width = 1024; canvas.height = 1280;
      const context = canvas.getContext("2d"); if (!context) throw new Error();
      context.fillStyle = color("game-cream"); context.fillRect(0, 0, 1024, 1280);
      context.fillStyle = color("game-forest"); context.fillRect(0, 0, 1024, 220);
      context.fillStyle = color("game-cream"); context.font = "bold 54px Microsoft YaHei, sans-serif"; context.fillText("华科探索 · 今日足迹", 60, 100);
      context.font = "26px Microsoft YaHei, sans-serif"; context.fillText(dayLabel(new Date().toISOString()), 62, 158);
      const visits = getTodayVisits(state), stories = state.stories.filter((story) => !story.demo && story.authorId === state.currentUser.id && new Date(story.createdAt).toDateString() === new Date().toDateString());
      const achievements = state.achievements.filter((badge) => new Date(badge.at).toDateString() === new Date().toDateString());
      context.fillStyle = color("game-ink"); context.font = "bold 36px Microsoft YaHei, sans-serif";
      context.fillText(`${new Set(visits.map((visit) => visit.placeId)).size} 个地点    ${stories.length} 篇故事    ${achievements.length} 枚成就`, 62, 307);
      context.font = "bold 28px Microsoft YaHei, sans-serif"; context.fillText("把今天，走成一个故事。", 62, 385);
      visits.slice().reverse().slice(0, 8).forEach((visit, index) => {
        const y = 467 + index * 76; context.fillStyle = color("game-gold"); context.fillRect(64, y - 20, 12, 12);
        context.fillStyle = color("game-ink"); context.font = "26px Microsoft YaHei, sans-serif"; context.fillText((placesById.get(visit.placeId)?.name ?? "校园地点").slice(0, 24), 100, y);
        context.fillStyle = color("game-muted"); context.font = "19px Microsoft YaHei, sans-serif"; context.fillText(timeLabel(visit.at), 100, y + 28);
      });
      if (!visits.length) { context.fillStyle = color("game-muted"); context.font = "28px Microsoft YaHei, sans-serif"; context.fillText("从一个喜欢的地点，留下第一枚足迹。", 64, 500); }
      context.fillStyle = color("game-paper"); context.fillRect(0, 1150, 1024, 130);
      context.fillStyle = color("game-muted"); context.font = "23px Microsoft YaHei, sans-serif"; context.fillText("手动到访记录 · 仅此浏览器 · 不代表 GPS 轨迹", 62, 1218);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(), "image/png"));
      const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `华科探索_今日足迹_${new Date().toLocaleDateString("sv-SE")}.png`; document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast("今日战绩卡已生成并下载。");
    } catch { setToast("战绩卡生成失败，请稍后重试。"); }
    finally { if (mounted.current) setExportBusy(false); }
  };

  if (!active || !state) return null;
  const selected = selectedId ? placesById.get(selectedId) : null;
  const selectedStories = selected ? getStories(state, selected.id) : [];
  const owner = selected ? getOwner(state, selected.id) : null;
  const visits = getTodayVisits(state);
  const todayIds = new Set(visits.map((visit) => visit.placeId));
  const summary = getSummary(state);
  const preferences = getProfilePreferences(state, places);
  const myStories = state.stories.filter((story) => !story.demo && story.authorId === state.currentUser.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const earnedIds = new Set(state.achievements.map((achievement) => achievement.placeId));
  const catalog = places.filter((place) => place.featured || earnedIds.has(place.id));
  const draftPlace = placesById.get(draft.placeId);
  const stampPlace = stampId ? placesById.get(stampId) : null;
  const arrivalPlace = placesById.get(arrivalId);
  const searchTerm = query.trim().toLocaleLowerCase();
  const searchResults = places.filter((place) => `${place.name}${place.category}${getStories(state, place.id).map((story) => story.title + story.body).join("")}`.toLocaleLowerCase().includes(searchTerm)).slice(0, searchTerm ? 8 : 4);
  const library = places.find((place) => place.featured && place.name.includes("图书馆")) ?? places.find((place) => place.name.includes("图书馆"));

  return <div className={`explorer-shell${selected ? " ex-sheet-open" : ""}${modal ? " ex-has-modal" : ""}`} ref={shell}>
    <header className="ex-panel ex-topbar">
      <button className="ex-brand" onClick={() => { closeModal(); closePlace(); onFit(); }} aria-label="华科探索，返回全校地图"><ExplorerAvatar/><span><strong>华科探索</strong><small>今天，也在校园里升级</small></span></button>
      <div className="ex-header-right"><button className="ex-local-chip" onClick={() => setModal("info")}>本机体验</button><span className="ex-weather" title="晴天仅为界面氛围，不是实时天气"><ExplorerIcon name="sun"/><b>晴</b></span></div>
    </header>

    {questVisible && <aside className="ex-panel ex-quest"><div className="ex-quest-title"><span>✦</span><b>今日探索任务</b><button className="ex-icon-button" aria-label="收起探索任务" onClick={() => setQuestVisible(false)}><ExplorerIcon name="close"/></button></div><p>在熟悉的路上，发现一点新故事。</p><div className="ex-quest-progress">到访 {Math.min(todayIds.size, 3)} / 3 个地点<div className="ex-progress" role="progressbar" aria-label="今日探索任务" aria-valuemin={0} aria-valuemax={3} aria-valuenow={Math.min(todayIds.size, 3)}><i style={{ width: `${Math.min(todayIds.size / 3, 1) * 100}%` }}/></div></div><button className="ex-text-button" onClick={() => library ? openPlace(library) : setToast("在搜索中选择一个想去的真实地点。")} >{todayIds.size >= 3 ? "今日任务达成 · 再去逛逛" : "从图书馆开始"}</button></aside>}

    <div className="ex-map-tools" role="group" aria-label="地图工具">
      <button className="ex-panel ex-map-tool" aria-label="放大地图" onClick={() => map?.zoomIn()}><ExplorerIcon name="plus"/></button>
      <button className="ex-panel ex-map-tool" aria-label="缩小地图" onClick={() => map?.zoomOut()}><ExplorerIcon name="minus"/></button>
      <button className="ex-panel ex-map-tool" aria-label="查看全校" onClick={onFit}><ExplorerIcon name="fit"/></button>
      <button className="ex-panel ex-map-tool" aria-label="定位我的真实位置" disabled={locating} onClick={onLocate}><ExplorerIcon name="locate"/></button>
      <button className="ex-panel ex-map-tool" aria-label="原地图功能与导航" title="原地图功能与导航" onClick={() => onMapTools("nav")}><ExplorerIcon name="tools"/></button>
    </div>

    <button className="ex-panel ex-discover" onClick={() => { if (library) openPlace(library); else map?.zoomIn(); }}><span>✦</span> 放大地图，发现故事</button>
    <section className="ex-search-dock" aria-label="搜索校园地点与故事">
      <div className="ex-panel ex-search-box"><ExplorerIcon name="search"/><input ref={searchInput} type="search" value={query} onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)} onKeyDown={(event) => { if (event.key === "Enter" && searchResults[0]) { event.preventDefault(); openPlace(searchResults[0]); } if (event.key === "Escape") setSearchOpen(false); }} placeholder="搜索地点或故事" aria-label="搜索地点或故事" aria-expanded={searchOpen} aria-controls="ex-search-results"/><kbd>/</kbd></div>
      {searchOpen && <div className="ex-panel ex-search-results" id="ex-search-results"><div className="ex-search-caption"><small>真实校园地点 · 故事含演示内容</small><button className="ex-icon-button" aria-label="关闭搜索结果" onClick={() => setSearchOpen(false)}><ExplorerIcon name="close"/></button></div>{searchResults.length ? searchResults.map((place) => <button key={place.id} onClick={() => openPlace(place)} className="ex-search-result"><ExplorerIcon name="pin"/><span><strong>{place.name}</strong><small>{place.category} · {getStories(state, place.id).length} 条故事</small></span><ExplorerIcon name="arrow"/></button>) : <p className="ex-muted ex-search-empty">没有找到「{query}」，试试楼名或故事标题。</p>}</div>}
    </section>

    <button className="ex-floating-publish" aria-label="发布地点故事" onClick={() => startComposer()}><ExplorerIcon name="plus"/><small>留下故事</small></button>
    <nav className="ex-panel ex-bottom-nav" aria-label="探索主要功能">
      {([{ key: "explore", label: "探索", icon: "compass" }, { key: "footprints", label: "足迹", icon: "footsteps" }, { key: "publish", label: "发布", icon: "plus" }, { key: "profile", label: "我的", icon: "badge" }] as const).map((item) => <button key={item.key} className={`ex-nav-item ${item.key === "publish" ? "ex-nav-publish" : ""} ${(!modal && item.key === "explore") || modal === item.key ? "is-active" : ""}`} onClick={() => { setSearchOpen(false); if (item.key === "explore") { closeModal(); closePlace(); } else if (item.key === "publish") startComposer(); else setModal(item.key); }}><span><ExplorerIcon name={item.icon}/></span>{item.label}</button>)}
    </nav>
    <p className="ex-zoom-caption">拖动探索 · 滚轮或双指缩放</p>

    {selected && <section className="ex-panel ex-place-sheet" role="dialog" aria-modal="false" aria-labelledby="ex-place-title">
      <div className="ex-sheet-hero"><img src={COVER} alt=""/><small className="ex-hero-note">校园像素插画</small><span className="ex-sheet-category"><ExplorerIcon name={CATEGORY_ICON[selected.category]}/>{selected.category}地点</span><button ref={sheetClose} className="ex-icon-button ex-sheet-close" aria-label="关闭地点详情" onClick={closePlace}><ExplorerIcon name="close"/></button></div>
      <div className="ex-sheet-scroll"><div className="ex-place-heading"><div><h1 id="ex-place-title">{selected.name}</h1><p><ExplorerIcon name="pin"/>{todayIds.has(selected.id) ? "今天已手动记录到访" : "真实校园地点 · 等你来探索"}</p></div><button className="ex-mini-button" onClick={() => { closePlace(); onNavigate(selected); }}><ExplorerIcon name="arrow"/>去这里</button></div><p className="ex-place-description">{selected.description}</p>
        {owner ? <div className="ex-owner"><ExplorerAvatar/><div><small>♛ 当前占领者{owner.demo ? " · 演示" : " · 本机"}</small><strong>@{owner.author}</strong></div><span>♥ {owner.likes}</span></div> : <div className="ex-owner ex-owner-empty">这里还没有占领者。发布故事并获得首个赞，有机会插上你的旗帜。</div>}
        <div className="ex-section-title"><h2>这里发生的故事</h2><small>{selectedStories.length} 条 · 按获赞排序</small></div><p className="ex-field-note">演示故事带标记；你的故事和点赞仅保存在此浏览器。</p>
        {selectedStories.length ? selectedStories.map((story) => <StoryCard key={story.id} story={story} liked={state.likedStoryIds.includes(story.id)} owner={owner?.id === story.id} onLike={() => { if (perform({ type: "toggle-like", storyId: story.id })) setToast(state.likedStoryIds.includes(story.id) ? "已取消本机点赞。" : "已点赞。占领与成就仅在此浏览器生效。"); }}/>) : <div className="ex-empty"><ExplorerIcon name="book"/><h3>故事，从你开始</h3><p>主动确认到访后，留下第一个校园瞬间。</p></div>}
      </div><footer className="ex-sheet-footer"><button className="ex-secondary" onClick={() => arrive(selected.id)}><ExplorerIcon name="check"/>{todayIds.has(selected.id) ? "查看到访确认" : "记录到访"}</button><button className="ex-primary" onClick={() => startComposer(selected.id)}><ExplorerIcon name="plus"/>留下我的故事</button></footer>
    </section>}

    {modal && <ModalFrame key={modal} title={{ info: "欢迎来到华科探索", publish: "发布地点故事", footprints: "今日足迹", profile: "我的探索手账", arrival: "主动确认到访" }[modal]} kind={modal === "profile" ? "journal" : modal} onClose={closeModal}>
      {modal === "info" && <><div className="ex-modal-body ex-info"><h2>把校园，走成你的故事。</h2><p>真实校园地图与原导航保留。探索、搜索或点开旗帜，可以看地点故事、主动记录到访、留下自己的校园瞬间。</p><ul><li><b>本机体验：</b>演示故事明确标记。发布、点赞、称号、到访和草稿仅保存在当前浏览器，不会向其他人发送。</li><li><b>主动到访：</b>由你手动确认，并非 GPS 验证，不记录全天轨迹。右侧定位工具使用原地图定位功能。</li><li><b>占领规则：</b>单条故事获赞领先后可占领；发布本身不获得占领。演示数据只为体验玩法。</li><li><b>真实导航：</b>“去这里”使用原地图路线；晴天只是界面氛围。</li></ul><button className="ex-text-button" onClick={() => { if (!resetArmed) { setResetArmed(true); return; } const next = createExploreState(places); setState(next); try { const saved = saveExploreState(window.localStorage, next); setStorageNotice(saved.notice ?? ""); setCanPersist(saved.ok); window.localStorage.removeItem(DRAFT_KEY); } catch { setCanPersist(false); setStorageNotice("浏览器未能保存重置结果。"); } setDraft(blankDraft()); setResetArmed(false); setToast("本机记录已清空，演示故事恢复初始状态。"); }}>{resetArmed ? "确认清空我的到访、发布、点赞和草稿" : "重新开始本机体验"}</button></div><footer className="ex-modal-footer"><button className="ex-primary" onClick={closeModal}>开始我的校园冒险<ExplorerIcon name="arrow"/></button></footer></>}

      {modal === "arrival" && <><div className="ex-modal-body"><span className="ex-eyebrow">由你确认 · 不验证 GPS</span><h2>抵达{arrivalPlace?.name ?? "这个地点"}</h2><p className="ex-prose">只有当你愿意留下这次到访时，再点击确认。这会在本机手账记下一枚足迹；不会获取位置，也不代表已经完成导航。</p><p className="ex-field-note">同一地点每天只记录一次。今天确认后，可以发布这里的故事。</p></div><footer className="ex-modal-footer"><button className="ex-secondary" onClick={closeModal}>暂不记录</button><button className="ex-primary" disabled={!arrivalPlace} onClick={() => { if (!arrivalPlace || !perform({ type: "visit", placeId: arrivalPlace.id })) return; setToast(`已手动记录到访：${arrivalPlace.name}`); setModal(arrivalReturn ? "publish" : null); }}><ExplorerIcon name="check"/>确认我已到访</button></footer></>}

      {modal === "publish" && <><form id="ex-compose-form" className="ex-modal-body ex-compose" onSubmit={publish}>
        <label className="ex-field">故事发生在哪里<select value={draft.placeId} onChange={(event) => moveDraftTo(event.target.value)} required><option value="" disabled>选择一个真实地点</option>{places.map((place) => <option value={place.id} key={place.id}>{place.name}</option>)}</select></label>
        <div className="ex-location-confirm"><ExplorerIcon name="pin"/><div><strong>{draftPlace?.name ?? "选择故事地点"}</strong><small>{todayIds.has(draft.placeId) ? "今天已主动确认到访 · 非 GPS 验证" : "先主动确认到访，才能发布故事"}</small></div><button className="ex-mini-button" type="button" disabled={!draftPlace} onClick={() => arrive(draft.placeId, true)}>{todayIds.has(draft.placeId) ? "已到访" : "确认到访"}</button></div>
        <label className="ex-field">给这一刻起个名字<input value={draft.title} maxLength={32} placeholder="今天也在图书馆偷偷升级" required onChange={(event) => setDraft((previous) => ({ ...previous, title: event.target.value }))}/><small className="ex-field-count">{draft.title.length} / 32</small></label>
        <label className="ex-field">你的校园故事<textarea value={draft.body} maxLength={500} rows={5} placeholder="分享这里发生的事、发现的好去处，或一个想记住的瞬间……" required onChange={(event) => setDraft((previous) => ({ ...previous, body: event.target.value }))}/><small className="ex-field-count">{draft.body.length} / 500</small></label>
        <div className="ex-field"><span>留下一张照片 <small>（可选，仅存本机）</small></span><div className="ex-upload-row">{draft.image && <div className="ex-upload-preview"><img src={draft.image} alt="待发布的故事照片"/><button type="button" className="ex-icon-button" aria-label="移除故事照片" onClick={() => { photoSequence.current++; setPhotoBusy(false); setDraft((previous) => ({ ...previous, image: "" })); }}><ExplorerIcon name="close"/></button></div>}<label className="ex-upload"><ExplorerIcon name="plus"/><span>{photoBusy ? "正在读取图片…" : "添加图片"}</span><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="添加故事图片" onChange={(event) => { void uploadPhoto(event.target.files?.[0]); event.target.value = ""; }}/></label></div></div>
        <p className="ex-field-note"><ExplorerIcon name="info"/>图片会压缩至最长960px。发布仅保存在此浏览器，不会公开上传。</p><p className="ex-draft-status" aria-live="polite">{draftSaved ? "草稿已保存在此浏览器" : "正在保存本地草稿…"}</p>
      </form><footer className="ex-modal-footer"><button className="ex-primary" form="ex-compose-form" type="submit" disabled={!draftPlace || !todayIds.has(draft.placeId) || photoBusy}><ExplorerIcon name="arrow"/>发布故事</button></footer></>}

      {modal === "footprints" && <><div className="ex-modal-body"><span className="ex-eyebrow">{dayLabel(new Date().toISOString())}</span><h2 className="ex-journal-heading">把今天，走成一个故事。</h2><p className="ex-prose">只收集你主动留下的到访与分享，每个小小瞬间都算数。</p><StatStrip values={[[todayIds.size, "到访地点"], [myStories.filter((story) => new Date(story.createdAt).toDateString() === new Date().toDateString()).length, "发布故事"], [state.achievements.filter((badge) => new Date(badge.at).toDateString() === new Date().toDateString()).length, "解锁成就"]]}/><div className="ex-section-title"><h2>今天的探索记录</h2><small>点开即可回到地图</small></div>{visits.length ? <ol className="ex-timeline">{visits.slice().reverse().map((visit) => { const place = placesById.get(visit.placeId); return <li key={`${visit.placeId}-${visit.at}`}><button disabled={!place} onClick={() => place && openPlace(place)}><ExplorerIcon name={place ? CATEGORY_ICON[place.category] : "pin"}/><span><strong>{place?.name ?? "校园地点"}</strong><small>{timeLabel(visit.at)} · 手动确认</small></span><ExplorerIcon name="arrow"/></button></li>; })}</ol> : <div className="ex-empty"><ExplorerIcon name="footsteps"/><h3>今天的冒险，还没有开始</h3><p>选一个想去的地点，主动到访后，<br/>这里就会留下第一枚足迹。</p><button className="ex-secondary" onClick={() => library ? openPlace(library) : closeModal()}>去校园逛逛</button></div>}<p className="ex-field-note">这是主动到访记录，不是 GPS 轨迹；仅在此浏览器保存。</p></div><footer className="ex-modal-footer"><button className="ex-primary" onClick={() => void downloadCard()} disabled={exportBusy}><ExplorerIcon name="save"/>{exportBusy ? "正在生成…" : "下载今日战绩卡 PNG"}</button></footer></>}

      {modal === "profile" && <div className="ex-modal-body ex-journal-scroll"><div className="ex-journal-cover" style={{ backgroundImage: `url("${COVER}")` }}><div className="ex-journal-portrait"><ExplorerAvatar/></div><div className="ex-journal-identity"><h2>{state.currentUser.name}</h2><button className="ex-title-button" aria-expanded={titlePicker} aria-controls="ex-title-picker" onClick={() => setTitlePicker((previous) => !previous)}><ExplorerIcon name="badge"/><span><small>佩戴称号</small><strong>{getEquippedTitle(state)}</strong></span><b>⌄</b></button></div></div>{titlePicker && <div className="ex-title-picker" id="ex-title-picker"><button aria-pressed={!state.equippedTitleId} onClick={() => perform({ type: "equip-title", placeId: null })}>校园探索者</button>{state.achievements.map((badge) => <button key={badge.placeId} aria-pressed={state.equippedTitleId === badge.placeId} onClick={() => perform({ type: "equip-title", placeId: badge.placeId })}>{badge.title}</button>)}<p className="ex-field-note">占领地点获得成就后，即可佩戴它的称号。</p></div>}<StatStrip values={[[summary.visited, "到访地点"], [summary.occupied, "正在占领"], [summary.achievements, "已获成就"]]}/>
        <div className="ex-journal-pages"><section className="ex-journal-block ex-atlas"><div className="ex-section-title"><h2>成就图鉴</h2><small>{catalog.filter((place) => earnedIds.has(place.id)).length} / {catalog.length} 已解锁</small></div><div className="ex-category-tabs" role="group" aria-label="成就类别">{CATEGORIES.map((item) => <button key={item} aria-pressed={category === item} onClick={() => { setCategory(item); setStampId(null); }}>{item}</button>)}</div><div className="ex-stamps">{catalog.filter((place) => place.category === category).map((place) => <button className={`ex-stamp ${earnedIds.has(place.id) ? "is-earned" : "is-locked"}`} key={place.id} aria-expanded={stampId === place.id} aria-controls="ex-stamp-detail" onClick={() => setStampId(stampId === place.id ? null : place.id)}><span className="ex-stamp-picture"><ExplorerIcon name={CATEGORY_ICON[place.category]}/></span><span><strong>{place.achievement}</strong><small>{earnedIds.has(place.id) ? "已解锁" : "未解锁"} · {place.name}</small></span></button>)}</div>{!catalog.some((place) => place.category === category) && <p className="ex-field-note">这类图鉴还没有可展示的真实地点。你的探索仍可从搜索开始。</p>}{stampPlace && <div className="ex-stamp-detail" id="ex-stamp-detail"><strong>{stampPlace.achievement}</strong><p>{stampPlace.description}</p>{earnedIds.has(stampPlace.id) ? <button className="ex-mini-button" onClick={() => perform({ type: "equip-title", placeId: stampPlace.id })}>{state.equippedTitleId === stampPlace.id ? "正在佩戴" : "佩戴此称号"}</button> : <button className="ex-mini-button" onClick={() => openPlace(stampPlace)}>去{stampPlace.name}探索</button>}</div>}</section>
          <div className="ex-journal-side"><section className="ex-journal-block ex-preferences"><h2>偏好总结</h2><p>{state.visits.length ? "每一次主动到访，都留下你的探索偏好。" : "你的第一枚足迹，会落在哪里？"}</p><ul>{CATEGORIES.map((item) => { const count = preferences.find((preference) => preference.category === item)?.count ?? 0; const total = preferences.reduce((sum, preference) => sum + preference.count, 0); return <li key={item}><span>{item}</span><i><i style={{ width: `${total ? Math.round(count / total * 100) : 0}%` }}/></i><b>{count} 次</b></li>; })}</ul><p className="ex-field-note">只根据你主动记录的到访总结，不收集后台位置。</p></section><section className="ex-journal-block ex-my-stories"><h2>我的故事 <small>{myStories.length} 篇</small></h2>{myStories.length ? myStories.map((story) => <button key={story.id} onClick={() => { const place = placesById.get(story.placeId); if (place) openPlace(place); }}><span><strong>{story.title}</strong><small>{placesById.get(story.placeId)?.name ?? "校园地点"}</small></span><b>♥ {story.likes}</b></button>) : <p className="ex-field-note">你还没有发布故事。演示故事不会计入你的发布数量。</p>}</section></div></div><footer className="ex-journal-footer"><span>仅此浏览器 · 主动探索</span><button className="ex-text-button" onClick={() => setModal("info")}>体验说明</button></footer>
      </div>}
    </ModalFrame>}
    {(storageNotice || locationError) && <div className="ex-notice" role="status">{locationError || storageNotice}</div>}
    {toast && <div className="ex-toast" role="status">{toast}</div>}
  </div>;
}
