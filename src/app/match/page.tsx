"use client";

/**
 * 人和：首屏一张信息卡 + 三个入口（编辑、发布、信息结果）。
 * 发布是四步向导；结果页只呈现人和条目，不给用户看分数、被过滤掉的候选和打分过程。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { effectiveState, type Item } from "@/matching/item";
import type { Profile, PublicProfile } from "@/matching/profile";
import type { SceneConfig } from "@/matching/scenes";
import type { InboxView, MatchView } from "@/matching/views";
import { call, messageOf, newViewerId, readViewer, writeViewer } from "./client";
import { EditProfileScreen } from "./edit";
import { HomeScreen, NEW_IDENTITY } from "./home";
import { PublishWizard } from "./publish";
import { ResultsScreen } from "./results";
import { Avatar, Icon, Sheet } from "./ui";
import { exitConfirmation } from "./relationship-actions";
import { primaryBtn, ghostBtn } from "./ui";

type Screen = "home" | "edit" | "publish" | "results";

const EMPTY_INBOX: InboxView = { incoming: [], outgoing: [] };

export default function MatchPage() {
  const currentViewer = useRef<string | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [scenes, setScenes] = useState<SceneConfig[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [inbox, setInbox] = useState<InboxView>(EMPTY_INBOX);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [view, setView] = useState<MatchView | null>(null);
  const [matching, setMatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<Screen>("home");
  const [identityOpen, setIdentityOpen] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmation,setConfirmation] = useState<{title:string;label:string;detail:string;contact?:string;notification?:string;action:()=>void}|null>(null);

  const fail = useCallback((message: string) => setNotice({ text: message, error: true }), []);
  const done = useCallback((message: string) => setNotice({ text: message, error: false }), []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const refresh = useCallback(
    async (id: string) => {
      try {
        const [profileData, itemData, inboxData] = await Promise.all([
          call<{ me: Profile | null; profiles: PublicProfile[] }>("/api/profiles", id),
          call<{ items: Item[]; scenes: SceneConfig[] }>("/api/items", id),
          call<InboxView>("/api/interests", id),
        ]);
        if (currentViewer.current !== id) return;
        setMe(profileData.me);
        setProfiles(profileData.profiles);
        setScenes(itemData.scenes);
        setItems(itemData.items);
        setInbox(inboxData);
      } catch (error) {
        if (currentViewer.current === id) fail(messageOf(error));
      }
    },
    [fail],
  );

  // 挂载时确定身份并拉全量数据
  useEffect(() => {
    const id = readViewer();
    currentViewer.current = id;
    setViewer(id);
    void refresh(id);
  }, [refresh]);

  // 申请轮询：别人确认或申请后，这里能自己更新
  useEffect(() => {
    if (!viewer) return;
    const timer = window.setInterval(() => {
      void refresh(viewer);
      setReloadKey(n => n + 1);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [viewer, refresh]);

  const mine = useMemo(
    () => (viewer ? items.filter((item) => item.owner === viewer) : []),
    [items, viewer],
  );

  // 没选条目时默认选最近发的、还在进行中的那条；选中的条目没了也回退
  useEffect(() => {
    if (mine.length === 0) {
      if (activeId !== null) setActiveId(null);
      return;
    }
    if (activeId && mine.some((item) => item.id === activeId)) return;
    const now = new Date();
    const live = mine.find((item) => effectiveState(item, now) === "open");
    setActiveId((live ?? mine[0]).id);
  }, [mine, activeId]);

  // 只在结果页拉匹配结果：首屏不需要
  useEffect(() => {
    if (!viewer || !activeId || screen !== "results") {
      setView(null);
      return;
    }
    let alive = true;
    setMatching(true);
    call<MatchView>(`/api/match?id=${encodeURIComponent(activeId)}`, viewer)
      .then((data) => {
        if (alive) setView(data);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setView(null);
        fail(messageOf(error));
      })
      .finally(() => {
        if (alive) setMatching(false);
      });
    return () => {
      alive = false;
    };
  }, [viewer, activeId, screen, reloadKey, fail]);

  function switchIdentity(id: string) {
    const next = id === NEW_IDENTITY ? newViewerId() : id;
    writeViewer(next);
    currentViewer.current = next;
    setViewer(next);
    setActiveId(null);
    setView(null);
    setMe(null);
    setIdentityOpen(false);
    setConfirmation(null);
    setScreen("home");
    void refresh(next);
  }

  async function run(action: () => Promise<void>, message: string) {
    setBusy(true);
    try {
      await action();
      done(message);
    } catch (error) {
      fail(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  function apply(fromItemId: string, toItemId: string) {
    if (!viewer) return;
    void run(async () => {
      await call("/api/interests", viewer, {
        method: "POST",
        body: JSON.stringify({ fromItemId, toItemId }),
      });
      await refresh(viewer);
      setReloadKey((n) => n + 1);
    }, "已申请，等对方确认后才会看到联系方式。");
  }

  function random(itemId: string) {
    if (!viewer) return;
    void run(async () => {
      await call("/api/interests/random", viewer, {
        method: "POST",
        body: JSON.stringify({ itemId }),
      });
      await refresh(viewer);
      setReloadKey((n) => n + 1);
    }, "已为你推荐并发起申请，等待对方确认。");
  }

  function decide(id: string, decision: "accepted" | "declined") {
    if (!viewer) return;
    void run(async () => {
      await call(`/api/interests/${encodeURIComponent(id)}/decide`, viewer, {
        method: "POST",
        body: JSON.stringify({ decision }),
      });
      await refresh(viewer);
      setReloadKey((n) => n + 1);
    }, decision === "accepted" ? "已同意，双方联系方式已互相公开。" : "已婉拒。");
  }

  function withdraw(id: string) {
    if (!viewer) return;
    const interest=[...inbox.incoming,...inbox.outgoing].find(entry=>entry.id===id);
    const perform=()=>void run(async () => {
      await call(`/api/interests/${encodeURIComponent(id)}/withdraw`, viewer, { method: "POST" });
      await refresh(viewer);
      setReloadKey(n => n + 1);
    }, "已撤销申请或退出关系，相关占位已释放。");
    if(interest?.state==="accepted")setConfirmation({...exitConfirmation(interest.relationship),action:perform});
    else perform();
  }

  function changeState(id: string, state: "open" | "handed_off" | "cancelled") {
    if (!viewer) return;
    const perform=()=>void run(async () => {
      await call(`/api/items/${encodeURIComponent(id)}/state`, viewer, {
        method: "POST",
        body: JSON.stringify({ state }),
      });
      await refresh(viewer);
      setReloadKey((n) => n + 1);
    }, state === "cancelled" ? "已取消本条及关联申请、参与。" : state === "handed_off" ? "已标记为交接完成。" : "已重新开放。");
    if(state==="cancelled")setConfirmation({title:"取消本条及关联对接",label:"确认取消本条",detail:"这会取消本条的待处理申请及有效参与关系，并释放关联占位。已取消条目不能直接重开。",contact:"本关系的联系方式授权会撤销；存在其他有效确认关系时，双方仍可能可见。",notification:"演示环境只通过页面轮询更新状态，不发送站外通知或实时推送。",action:perform});
    else perform();
  }

  if (!viewer) {
    return (
      <main className="mx-auto min-h-dvh max-w-[28rem] bg-surface p-md text-sm text-text/60">
        正在加载…
      </main>
    );
  }

  const pending = inbox.incoming.filter((entry) => entry.state === "pending").length;

  return (
    <main className="mx-auto min-h-dvh max-w-[28rem] bg-surface pb-24" style={{paddingBottom:"calc(6rem + env(safe-area-inset-bottom))"}}>
      <p className="border-b border-text/10 px-md py-xs text-xs text-text/60">演示环境：身份未经认证，请使用虚构资料和联系方式。</p>
      {screen === "home" && (
        <>
          <header className="sticky top-0 z-10 flex items-center justify-between bg-surface px-md py-sm">
            <h1 className="text-base font-medium">人和</h1>
            <button
              type="button"
              onClick={() => setIdentityOpen(true)}
              className="min-h-[44px] flex items-center gap-xs rounded-full border border-text/10 bg-card px-sm py-xs text-xs text-text/60"
            >
              <Icon name="switch" className="h-4 w-4" />
              切换身份
            </button>
          </header>
          <HomeScreen
            me={me}
            pending={pending}
            onEdit={() => setScreen("edit")}
            onPublish={() => setScreen("publish")}
            onResults={() => setScreen("results")}
          />
        </>
      )}

      {screen === "edit" && (
        <EditProfileScreen
          viewer={viewer}
          me={me}
          onCancel={() => setScreen("home")}
          onSaved={(saved) => {
            setMe(saved);
            setScreen("home");
            void refresh(viewer);
          }}
          onError={fail}
        />
      )}

      {screen === "publish" && (
        <PublishWizard
          viewer={viewer}
          scenes={scenes}
          onCancel={() => setScreen("home")}
          onPublished={(item) => {
            // 先让新条目进入列表，避免默认选择 effect 用旧 mine 覆盖新 activeId。
            setItems(current => [item, ...current.filter(entry => entry.id !== item.id)]);
            setActiveId(item.id);
            setScreen("results");
            void refresh(viewer);
            setReloadKey((n) => n + 1);
            done("已发布，正在找可能合适的人。");
          }}
          onError={fail}
        />
      )}

      {screen === "results" && (
        <ResultsScreen
          items={mine}
          scenes={scenes}
          activeId={activeId}
          view={view}
          loading={matching}
          inbox={inbox}
          busy={busy}
          onSelect={setActiveId}
          onApply={apply}
          onRandom={random}
          onDecide={decide}
          onWithdraw={withdraw}
          onState={changeState}
          onPublish={() => setScreen("publish")}
          onBack={() => setScreen("home")}
        />
      )}

      {notice && (
        <div
          role="status"
          className={`fixed inset-x-0 bottom-20 z-30 mx-auto max-w-[28rem] px-md`}
        >
          <p
            className={`rounded-md px-sm py-sm text-xs shadow-sm ${
              notice.error ? "bg-danger text-primary-fg" : "bg-text text-primary-fg"
            }`}
          >
            {notice.text}
          </p>
        </div>
      )}

      {identityOpen && (
        <Sheet title="切换演示身份" onClose={() => setIdentityOpen(false)}>
          <p className="text-xs text-text/50">
            演示用：身份是浏览器本地的一个编号，没有登录校验。换一个身份就能扮演另一个人走流程。
          </p>
          <ul className="mt-sm grid gap-xs">
            {profiles.map((profile) => (
              <li key={profile.id}>
                <button
                  type="button"
                  onClick={() => switchIdentity(profile.id)}
                  className={`min-h-[44px] flex w-full items-center gap-sm rounded-md px-sm py-xs text-left ${
                    profile.id === viewer ? "bg-primary/10" : ""
                  }`}
                >
                  <Avatar id={profile.id} name={profile.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {profile.name}
                    <span className="text-text/50">
                      {profile.major ? ` · ${profile.major}` : ""}
                    </span>
                  </span>
                  {profile.id === viewer && <Icon name="check" className="h-4 w-4 text-primary" />}
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => switchIdentity(NEW_IDENTITY)}
                className="min-h-[44px] flex w-full items-center gap-sm rounded-md px-sm py-xs text-left text-sm text-primary"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-primary">
                  <Icon name="plus" className="h-4 w-4" />
                </span>
                换成新身份（空白）
              </button>
            </li>
          </ul>
        </Sheet>
      )}
      {confirmation&&<Sheet title={confirmation.title} onClose={()=>setConfirmation(null)}>
        <div className="grid gap-sm text-sm text-text/70">
          <p>{confirmation.detail}</p>{confirmation.contact&&<p>{confirmation.contact}</p>}{confirmation.notification&&<p className="text-xs">{confirmation.notification}</p>}
          <button type="button" className={primaryBtn} disabled={busy} onClick={()=>{const action=confirmation.action;setConfirmation(null);action();}}>{confirmation.label}</button>
          <button type="button" className={ghostBtn} onClick={()=>setConfirmation(null)}>暂不操作</button>
        </div>
      </Sheet>}
    </main>
  );
}
