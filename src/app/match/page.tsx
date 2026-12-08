"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Item } from "@/matching/item";
import type { Profile, PublicProfile } from "@/matching/profile";
import type { SceneConfig } from "@/matching/scenes";
import type { InboxView, MatchView } from "@/matching/views";
import { call, messageOf, newViewerId, readViewer, writeViewer } from "./client";
import {
  IdentityBar,
  InboxPanel,
  MatchPanel,
  MyItems,
  NEW_IDENTITY,
  ProfileEditor,
  PublishForm,
} from "./sections";

type Tab = "publish" | "mine" | "inbox";

const TABS: { key: Tab; label: string }[] = [
  { key: "publish", label: "发布" },
  { key: "mine", label: "我的条目" },
  { key: "inbox", label: "信箱" },
];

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
  const [matching, setMatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("publish");
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const fail = useCallback((message: string) => setNotice(message), []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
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

  // 信箱轮询：别人确认或申请后，这里能自己更新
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

  // 没选条目时默认选第一条；身份换了、选中的条目没了也回到第一条
  useEffect(() => {
    if (mine.length === 0) {
      if (activeId !== null) setActiveId(null);
      return;
    }
    if (!activeId || !mine.some((item) => item.id === activeId)) setActiveId(mine[0].id);
  }, [mine, activeId]);

  // 条目数从 0 变成有（刚发完、刚换身份）时切到「我的条目」
  useEffect(() => {
    setTab(mine.length > 0 ? "mine" : "publish");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine.length]);

  // 选中条目后拉匹配结果
  useEffect(() => {
    if (!viewer || !activeId) {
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
  }, [viewer, activeId, reloadKey, fail]);

  function switchIdentity(id: string) {
    const next = id === NEW_IDENTITY ? newViewerId() : id;
    writeViewer(next);
    setViewer(next);
    setActiveId(null);
    setView(null);
    setMe(null);
    void refresh(next);
  }

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await action();
      setNotice(done);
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
    }, "已申请，等待对方确认。对方确认后才会看到联系方式。");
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
    }, "随机组队成功：已经直接配对，联系方式互相公开。");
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

  const pending = inbox.incoming.filter((interest) => interest.state === "pending").length;
  const scene = scenes.find((s) => s.key === view?.item.scene) ?? null;

  return (
    <main className="mx-auto min-h-dvh max-w-[28rem] bg-surface pb-24">
      <header className="sticky top-0 z-10 border-b border-text/10 bg-surface px-md py-sm">
        <h1 className="text-base font-medium">人和 · 匹配</h1>
        {notice && <p className="mt-xs text-xs text-danger">{notice}</p>}
      </header>

      <IdentityBar viewer={viewer} profiles={profiles} onSwitch={switchIdentity} />
      <ProfileEditor
        viewer={viewer}
        me={me}
        onSaved={(saved) => {
          setMe(saved);
          void refresh(viewer);
        }}
        onError={fail}
      />

      <nav className="grid grid-cols-3 gap-xs px-md pt-md">
        {TABS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            className={`rounded-sm border px-sm py-xs text-sm ${
              tab === entry.key ? "border-primary bg-primary text-primary-fg" : "border-text/20"
            }`}
            onClick={() => setTab(entry.key)}
          >
            {entry.label}
            {entry.key === "inbox" && pending > 0 ? `（${pending}）` : ""}
          </button>
        ))}
      </nav>

      {tab === "publish" && (
        <PublishForm
          viewer={viewer}
          scenes={scenes}
          canPublish={me !== null}
          onPublished={(item) => {
            setActiveId(item.id);
            setTab("mine");
            void refresh(viewer);
            setReloadKey((n) => n + 1);
          }}
          onError={fail}
        />
      )}

      {tab === "mine" && (
        <>
          <MyItems
            items={mine}
            activeId={activeId}
            busy={busy}
            onSelect={setActiveId}
            onState={changeState}
          />
          <MatchPanel
            scene={scene}
            view={view}
            loading={matching}
            inbox={inbox}
            busy={busy}
            onApply={apply}
            onRandom={random}
          />
        </>
      )}

      {tab === "inbox" && <InboxPanel inbox={inbox} busy={busy} onDecide={decide} />}

      <footer className="px-md py-lg text-xs text-text/50">
        匹配理由里的文本相似度是词面相似（字符 n-gram 余弦），不是语义理解，换个说法就可能改变分数。联系方式只在对方确认后才公开。
      </footer>
    </main>
  );
}
