"use client";

/**
 * 人和：首屏一张信息卡 + 三个入口（编辑、发布、信息结果），再加一行「可能认识的人」。
 * 认识人不发条目，直接按信息卡推荐；标记过认识/不想认识的人不再出现。
 * 发布是四步向导；结果页只呈现人和条目，不给用户看分数、被过滤掉的候选和打分过程。
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { effectiveState, type Item } from "@/matching/item";
import type { Profile, PublicProfile } from "@/matching/profile";
import type { SceneConfig } from "@/matching/scenes";
import type { InboxView, MatchView } from "@/matching/views";
import { call, messageOf, newViewerId, readViewer, writeViewer } from "./client";
import { EditProfileScreen } from "./edit";
import { HomeScreen, NEW_IDENTITY } from "./home";
import { PeopleScreen, type PeopleData } from "./people";
import { PublishWizard } from "./publish";
import { ResultsScreen } from "./results";
import { Avatar, Icon, Sheet, typeScale } from "./ui";

type Screen = "home" | "edit" | "publish" | "results" | "people";

const EMPTY_INBOX: InboxView = { incoming: [], outgoing: [] };

export default function MatchPage() {
  const [viewer, setViewer] = useState<string | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [scenes, setScenes] = useState<SceneConfig[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [inbox, setInbox] = useState<InboxView>(EMPTY_INBOX);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [view, setView] = useState<MatchView | null>(null);
  const [people, setPeople] = useState<PeopleData | null>(null);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [matching, setMatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<Screen>("home");
  const [identityOpen, setIdentityOpen] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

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
        setMe(profileData.me);
        setProfiles(profileData.profiles);
        setScenes(itemData.scenes);
        setItems(itemData.items);
        setInbox(inboxData);
        if (profileData.me) {
          setPeopleLoading(true);
          await call<PeopleData>("/api/people", id)
            .then(setPeople)
            .catch(() => setPeople(null))
            .finally(() => setPeopleLoading(false));
        } else {
          setPeople(null);
        }
      } catch (error) {
        fail(messageOf(error));
      }
    },
    [fail],
  );

  // 挂载时确定身份并拉全量数据
  useEffect(() => {
    const id = readViewer();
    setViewer(id);
    void refresh(id);
  }, [refresh]);

  // 申请轮询：别人确认或申请后，这里能自己更新
  useEffect(() => {
    if (!viewer) return;
    const timer = window.setInterval(() => {
      void call<InboxView>("/api/interests", viewer)
        .then(setInbox)
        .catch(() => undefined);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [viewer]);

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
    setViewer(next);
    setActiveId(null);
    setView(null);
    setMe(null);
    setPeople(null);
    setIdentityOpen(false);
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
    }, "已经直接配上，联系方式互相公开。");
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

  /** 认识 / 先不了 / 撤销：标记完刷新推荐列表 */
  function markPerson(targetId: string, state: "known" | "dismissed" | null) {
    if (!viewer) return;
    void run(async () => {
      await call("/api/people", viewer, {
        method: "POST",
        body: JSON.stringify({ targetId, state }),
      });
      await refresh(viewer);
    }, state === "known" ? "记成已认识，不再推荐给你。" : state === "dismissed" ? "记成不想认识，不再推荐给你。" : "已撤销，重新参与推荐。");
  }

  function changeState(id: string, state: "open" | "handed_off") {
    if (!viewer) return;
    void run(async () => {
      await call(`/api/items/${encodeURIComponent(id)}/state`, viewer, {
        method: "POST",
        body: JSON.stringify({ state }),
      });
      await refresh(viewer);
      setReloadKey((n) => n + 1);
    }, state === "handed_off" ? "已标记为交接完成。" : "已重新开放。");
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
    <main className="mx-auto min-h-dvh max-w-[28rem] bg-surface pb-24">
      {screen === "home" && (
        <>
          <header className="sticky top-0 z-10 flex items-center justify-between bg-surface px-md py-sm">
            <h1 className={typeScale.title}>Match</h1>
            <button
              type="button"
              onClick={() => setIdentityOpen(true)}
              className="flex items-center gap-xs rounded-md border border-text/10 bg-card px-sm py-xs text-xs leading-4 text-text/60"
            >
              <Icon name="switch" className="h-4 w-4" />
              切换身份
            </button>
          </header>
          <HomeScreen
            me={me}
            pending={pending}
            suggestions={people?.suggestions ?? []}
            onEdit={() => setScreen("edit")}
            onPublish={() => setScreen("publish")}
            onResults={() => setScreen("results")}
            onPeople={() => setScreen("people")}
          />
        </>
      )}

      {screen === "people" && (
        <PeopleScreen
          data={people}
          loading={peopleLoading}
          busy={busy}
          onBack={() => setScreen("home")}
          onMark={markPerson}
        />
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
            className={`rounded-md px-sm py-sm text-xs leading-4 ${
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
                  className={`flex min-h-14 w-full items-center gap-sm rounded-md px-sm text-left ${
                    profile.id === viewer ? "bg-primary/10" : ""
                  }`}
                >
                  <Avatar id={profile.id} name={profile.name} />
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
                className="flex min-h-14 w-full items-center gap-sm rounded-md px-sm text-left text-sm text-primary"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-primary">
                  <Icon name="plus" className="h-4 w-4" />
                </span>
                换成新身份（空白）
              </button>
            </li>
          </ul>
        </Sheet>
      )}
    </main>
  );
}
