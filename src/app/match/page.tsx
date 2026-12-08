"use client";

import { useEffect, useState } from "react";

type Scene = {
  key: string;
  label: string;
  vocab: Record<string, string[]>;
  freeformFields: string[];
};

type Item = {
  id: string;
  scene: string;
  side: "supply" | "demand";
  whenStart: string;
  whenEnd: string;
  placeName: string;
  choices: Record<string, string>;
  freeform: Record<string, string>;
  contact: string;
  owner: string;
};

type Reason = { code: string; label: string; delta: number };
type Block = { code: string; label: string };
type MatchResult = {
  candidateId: string;
  verdict: "match" | "blocked";
  score: number;
  reasons: Reason[];
  blockedBy: Block[];
};

const FIELD_LABEL: Record<string, string> = {
  kind: "类型",
  commitment: "投入强度",
  capacity: "容量",
  description: "描述",
  requirements: "要求",
};

function nowLocal(offsetHours: number): string {
  const d = new Date(Date.now() + offsetHours * 3600_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function MatchPage() {
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [sceneKey, setSceneKey] = useState("pair");
  const [side, setSide] = useState<"supply" | "demand">("supply");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [freeform, setFreeform] = useState<Record<string, string>>({});
  const [placeName, setPlaceName] = useState("");
  const [contact, setContact] = useState("");
  const [owner, setOwner] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [active, setActive] = useState<Item | null>(null);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [matching, setMatching] = useState(false);

  const scene = scenes.find((s) => s.key === sceneKey);

  const load = async () => {
    const d = await fetch("/api/items").then((r) => r.json());
    setScenes(d.scenes ?? []);
    setItems(d.items ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  // 换场景时清掉不属于新场景的选项
  useEffect(() => {
    setChoices({});
    setFreeform({});
  }, [sceneKey]);

  // 选了条目就算匹配
  useEffect(() => {
    if (!active) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setMatching(true);
    fetch(`/api/match?id=${active.id}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setResults(d.results ?? []);
      })
      .finally(() => {
        if (!cancelled) setMatching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  const publish = async () => {
    if (!scene) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scene: scene.key,
          side,
          whenStart: new Date(nowLocal(1)).toISOString(),
          whenEnd: new Date(nowLocal(3)).toISOString(),
          placeName: placeName.trim(),
          choices,
          freeform,
          contact: contact.trim(),
          owner: owner.trim() || "匿名",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "发布失败");
      } else {
        setChoices({});
        setFreeform({});
        setPlaceName("");
        await load();
        setActive(data.item);
      }
    } catch {
      setError("发布失败");
    } finally {
      setSaving(false);
    }
  };

  const matched = results.filter((r) => r.verdict === "match");
  const blocked = results.filter((r) => r.verdict === "blocked");

  return (
    <div className="mx-auto min-h-dvh max-w-[28rem] bg-surface pb-24">
      <header className="sticky top-0 z-10 border-b border-text/10 bg-surface px-md py-md">
        <h1 className="text-lg font-semibold text-text">匹配</h1>
        <p className="mt-xs text-xs text-text/50">
          发一条「我有什么」或「我要什么」，系统按时间、地点、选项算匹配
        </p>
      </header>

      {/* 发布 */}
      <section className="border-b border-text/10 p-md">
        <div className="flex gap-sm">
          {scenes.map((s) => (
            <button
              key={s.key}
              onClick={() => setSceneKey(s.key)}
              className={`flex-1 rounded-md py-sm text-sm ${
                s.key === sceneKey
                  ? "bg-primary text-primary-fg"
                  : "border border-text/15 text-text/70"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="mt-md flex gap-sm">
          <button
            onClick={() => setSide("supply")}
            className={`flex-1 rounded-md py-sm text-sm ${
              side === "supply"
                ? "bg-text text-primary-fg"
                : "border border-text/15 text-text/70"
            }`}
          >
            我有
          </button>
          <button
            onClick={() => setSide("demand")}
            className={`flex-1 rounded-md py-sm text-sm ${
              side === "demand"
                ? "bg-text text-primary-fg"
                : "border border-text/15 text-text/70"
            }`}
          >
            我要
          </button>
        </div>

        {scene &&
          Object.entries(scene.vocab).map(([field, options]) => (
            <div key={field} className="mt-md">
              <label className="text-xs text-text/50">{FIELD_LABEL[field] ?? field}</label>
              <div className="mt-xs flex flex-wrap gap-sm">
                {options.map((opt) => (
                  <button
                    key={opt}
                    onClick={() => setChoices((c) => ({ ...c, [field]: opt }))}
                    className={`rounded-md px-sm py-xs text-sm ${
                      choices[field] === opt
                        ? "bg-primary text-primary-fg"
                        : "border border-text/15 text-text/80"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ))}

        {scene?.freeformFields.map((field) => (
          <div key={field} className="mt-md">
            <label className="text-xs text-text/50">
              {FIELD_LABEL[field] ?? field}
              <span className="ml-xs text-text/35">自由填写</span>
            </label>
            <input
              value={freeform[field] ?? ""}
              onChange={(e) => setFreeform((f) => ({ ...f, [field]: e.target.value }))}
              placeholder="用自己的话说，不用凑关键词"
              className="mt-xs h-10 w-full rounded-md border border-text/15 bg-surface px-sm text-sm text-text outline-none placeholder:text-text/35"
            />
          </div>
        ))}

        <div className="mt-md">
          <label className="text-xs text-text/50">地点</label>
          <input
            value={placeName}
            onChange={(e) => setPlaceName(e.target.value)}
            placeholder="如：东九教学楼"
            className="mt-xs h-10 w-full rounded-md border border-text/15 bg-surface px-sm text-sm text-text outline-none placeholder:text-text/35"
          />
        </div>

        <div className="mt-md flex gap-sm">
          <input
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            placeholder="你的名字"
            className="h-10 w-1/2 rounded-md border border-text/15 bg-surface px-sm text-sm text-text outline-none placeholder:text-text/35"
          />
          <input
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="联系方式"
            className="h-10 w-1/2 rounded-md border border-text/15 bg-surface px-sm text-sm text-text outline-none placeholder:text-text/35"
          />
        </div>

        {error && <p className="mt-sm text-sm text-danger">{error}</p>}

        <button
          onClick={publish}
          disabled={saving}
          className="mt-md w-full rounded-md bg-primary py-sm text-sm text-primary-fg disabled:opacity-40"
        >
          {saving ? "发布中…" : "发布"}
        </button>
      </section>

      {/* 我的条目 */}
      {items.length > 0 && (
        <section className="border-b border-text/10 p-md">
          <h2 className="text-xs text-text/50">已发布 {items.length} 条</h2>
          <div className="mt-sm space-y-sm">
            {items.map((it) => (
              <button
                key={it.id}
                onClick={() => setActive(it)}
                className={`w-full rounded-md border p-sm text-left ${
                  active?.id === it.id
                    ? "border-primary bg-primary/5"
                    : "border-text/10"
                }`}
              >
                <div className="flex items-center gap-sm">
                  <span
                    className={`rounded-sm px-xs py-[2px] text-xs ${
                      it.side === "supply"
                        ? "bg-primary/10 text-primary"
                        : "bg-danger/10 text-danger"
                    }`}
                  >
                    {it.side === "supply" ? "我有" : "我要"}
                  </span>
                  <span className="truncate text-sm text-text">
                    {Object.values(it.choices).join(" · ") || "未选类型"}
                  </span>
                </div>
                <p className="mt-xs truncate text-xs text-text/50">
                  {it.placeName || "未填地点"} · {it.owner}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 匹配结果 */}
      {active && (
        <section className="p-md">
          <h2 className="text-xs text-text/50">
            匹配结果
            {!matching && ` · 匹配上 ${matched.length} 条，被拦 ${blocked.length} 条`}
          </h2>

          {matching && <p className="mt-md text-sm text-text/50">正在算…</p>}

          {!matching && matched.length === 0 && blocked.length === 0 && (
            <p className="mt-md text-sm text-text/50">
              还没有别的条目。换个账号再发一条试试。
            </p>
          )}

          {matched.map((r) => {
            const it = items.find((i) => i.id === r.candidateId);
            return (
              <div key={r.candidateId} className="mt-md rounded-md border border-text/10 p-md">
                <div className="flex items-baseline gap-sm">
                  <span className="text-2xl font-semibold tabular-nums text-primary">
                    {r.score}
                  </span>
                  <span className="text-xs text-text/50">分</span>
                  <span className="ml-auto truncate text-sm text-text">
                    {it?.placeName || "未知地点"}
                  </span>
                </div>
                {it && (
                  <p className="mt-xs text-xs text-text/50">
                    {it.owner}
                    {it.contact && ` · ${it.contact}`}
                  </p>
                )}
                <ul className="mt-sm space-y-xs border-t border-text/10 pt-sm">
                  {r.reasons.map((x) => (
                    <li key={x.code} className="flex gap-sm text-xs">
                      <span
                        className={`w-10 shrink-0 text-right tabular-nums ${
                          x.delta >= 0 ? "text-primary" : "text-danger"
                        }`}
                      >
                        {x.delta >= 0 ? `+${x.delta}` : x.delta}
                      </span>
                      <span className="text-text/70">{x.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          {blocked.length > 0 && (
            <details className="mt-md">
              <summary className="cursor-pointer text-xs text-text/50">
                没匹配上的 {blocked.length} 条，为什么
              </summary>
              <div className="mt-sm space-y-sm">
                {blocked.map((r) => {
                  const it = items.find((i) => i.id === r.candidateId);
                  return (
                    <div key={r.candidateId} className="rounded-md border border-text/10 p-sm">
                      <p className="text-xs text-text/70">
                        {it?.placeName || "未知地点"} · {it?.owner}
                      </p>
                      {r.blockedBy.map((b) => (
                        <p key={b.code} className="mt-xs text-xs text-danger">
                          ✗ {b.label}
                        </p>
                      ))}
                    </div>
                  );
                })}
              </div>
            </details>
          )}
        </section>
      )}
    </div>
  );
}
