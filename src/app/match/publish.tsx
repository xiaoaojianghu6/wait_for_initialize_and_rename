"use client";

/**
 * 发布向导：四步，每步只问一类事。
 *   1 选条目（场景 + 我有/我要 + 类型）→ 2 定时间 → 3 选地点 → 4 写说明
 * 一次只做一个决定，下一步的按钮在当前步填好之前不可点。
 * 场景和类型同属「这条是什么」，放同一步；时间、地点、说明各自单独一步。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { isSceneKey, type Item, type SceneKey } from "@/matching/item";
import type { SceneConfig } from "@/matching/scenes";
import { templateFor, STRATEGY_LABEL } from "@/matching/scenes/templates";
import type { MatchingSpec } from "@/matching/strategy-types";
import { AREA_HINT, AREA_KEYS, AREA_LABEL, type AreaKey } from "@/matching/zones";
import { call, clock, messageOf, toLocalInput } from "./client";
import { Chip, Icon, StepBar, TopBar, hint, input, primaryBtn } from "./ui";
import { MatchingFields } from "./structured-fields";
import { clearPublishDraft, draftScenario, latestPublishDraft, readPublishDraft, savePublishDraft, type DraftStorage, type PublishDraft, type PublishStep } from "./draft";
import { TAXONOMY } from "@/matching/taxonomy";

type StepKey = PublishStep;

const STEPS: { key: StepKey; label: string }[] = [
  { key: "kind", label: "选条目" },
  { key: "when", label: "定时间" },
  { key: "where", label: "选地点" },
  { key: "text", label: "写说明" },
];

type Slot = { key: string; label: string; day: number; from: number; to: number };

const SLOTS: Slot[] = [
  { key: "today-am", label: "今天上午", day: 0, from: 9, to: 12 },
  { key: "today-pm", label: "今天下午", day: 0, from: 14, to: 18 },
  { key: "today-night", label: "今天晚上", day: 0, from: 19, to: 23 },
  { key: "tmr-am", label: "明天上午", day: 1, from: 9, to: 12 },
  { key: "tmr-pm", label: "明天下午", day: 1, from: 14, to: 18 },
  { key: "tmr-night", label: "明天晚上", day: 1, from: 19, to: 23 },
];

type PlaceLite = { id: number; name: string };

function rangeOf(slot: Slot): { start: Date; end: Date } {
  const start = new Date();
  start.setDate(start.getDate() + slot.day);
  start.setHours(slot.from, 0, 0, 0);
  const end = new Date(start);
  end.setHours(slot.to, 0, 0, 0);
  return { start, end };
}

function kindGroups(scene: SceneConfig): {label:string;values:string[]}[] {
  if (scene.key !== "group") return [{label:scene.fieldLabels.kind ?? "类型",values:scene.vocab.kind}];
  const groups = [
    {label:"运动搭子",values:[] as string[]},
    {label:"兴趣与校园活动",values:[] as string[]},
    {label:"社团与部门招募",values:[] as string[]},
    {label:"项目与竞赛组队",values:[] as string[]},
  ];
  for (const kind of scene.vocab.kind) {
    const t = templateFor(scene.key,kind);
    const sports = t?.id === "sports" || t?.interestIds?.some(id => TAXONOMY.some(tag => tag.id === id && tag.parentId === "domain:sports"));
    const index = t?.strategy === "organization_role_fit"
      ? t.fitMode === "capability_complementarity" ? 3 : 2 : sports ? 0 : 1;
    groups[index].values.push(kind);
  }
  return groups.filter(group => group.values.length);
}

export function PublishWizard({
  viewer,
  scenes,
  onPublished,
  onCancel,
  onError,
}: {
  viewer: string;
  scenes: SceneConfig[];
  onPublished: (item: Item) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}) {
  const [step, setStep] = useState<StepKey>("kind");
  const [sceneKey, setSceneKey] = useState<SceneKey | null>(null);
  const [side, setSide] = useState<"supply" | "demand">("supply");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [freeform, setFreeform] = useState<Record<string, string>>({});
  const [preset, setPreset] = useState<string | null>(null);
  const [whenStart, setWhenStart] = useState("");
  const [whenEnd, setWhenEnd] = useState("");
  const [area, setArea] = useState<AreaKey | null>(null);
  const [place, setPlace] = useState<PlaceLite | null>(null);
  const [placeQuery, setPlaceQuery] = useState("");
  const [places, setPlaces] = useState<PlaceLite[]>([]);
  const [peopleMax, setPeopleMax] = useState("4");
  const [randomOptIn, setRandomOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [matching, setMatching] = useState<Partial<MatchingSpec>>({});
  const storage = useRef<DraftStorage | null>(null);
  const published = useRef(false);
  const [hydratedViewer, setHydratedViewer] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [draftUnavailable, setDraftUnavailable] = useState(false);

  const scene = scenes.find((entry) => entry.key === sceneKey) ?? null;
  const template = templateFor(sceneKey ?? "", choices.kind ?? "");
  const index = STEPS.findIndex((entry) => entry.key === step);
  const last = index === STEPS.length - 1;

  function restoreDraft(draft: PublishDraft | null, fallbackScene: SceneKey | null = null) {
    setSceneKey(draft?.sceneKey ?? fallbackScene);
    setStep(draft?.step ?? "kind"); setSide(draft?.side ?? "supply");
    setChoices(draft?.choices ?? {}); setFreeform(draft?.freeform ?? {});
    setPreset(draft?.preset ?? null); setWhenStart(draft?.whenStart ?? ""); setWhenEnd(draft?.whenEnd ?? "");
    setArea(draft?.area ?? null); setPlace(draft?.place ?? null); setPlaceQuery(draft?.placeQuery ?? "");
    setPeopleMax(draft?.peopleMax ?? "4"); setRandomOptIn(draft?.randomOptIn ?? false); setMatching(draft?.matching ?? {});
    setPlaces([]); setRestored(Boolean(draft));
  }
  function currentDraft(): PublishDraft | null {
    if (!sceneKey) return null;
    return { version: 1, viewer, sceneKey, savedAt: new Date().toISOString(), step, side,
      choices, freeform, preset, whenStart, whenEnd, area, place, placeQuery, peopleMax, randomOptIn, matching };
  }
  function persistCurrent() {
    const draft = currentDraft();
    if (draft && hydratedViewer === viewer && !published.current)
      setDraftUnavailable(!savePublishDraft(storage.current, draft));
  }
  // 必须先完成当前身份的恢复，再启用保存，防止初始空表单覆盖已有草稿。
  useEffect(() => {
    try { storage.current = window.localStorage; } catch { storage.current = null; }
    published.current = false;
    restoreDraft(latestPublishDraft(storage.current, viewer));
    setDraftUnavailable(storage.current === null);
    setHydratedViewer(viewer);
  }, [viewer]);
  useEffect(() => {
    persistCurrent();
    window.addEventListener("pagehide", persistCurrent);
    return () => window.removeEventListener("pagehide", persistCurrent);
  }, [hydratedViewer, viewer, sceneKey, step, side, choices, freeform, preset, whenStart, whenEnd,
    area, place, placeQuery, peopleMax, randomOptIn, matching]);

  // 已经过去的时间段不显示
  const slots = useMemo(
    () => SLOTS.map((slot) => ({ ...slot, ...rangeOf(slot) })).filter((slot) => slot.start.getTime() > Date.now()),
    [],
  );

  useEffect(() => {
    const query = placeQuery.trim();
    if (!query) {
      setPlaces([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void call<{ items: PlaceLite[] }>(`/api/places?q=${encodeURIComponent(query)}`, viewer)
        .then((data) => setPlaces(data.items.slice(0, 6)))
        .catch(() => setPlaces([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [placeQuery, viewer]);

  function pickScene(key: string) {
    if (!isSceneKey(key) || key === sceneKey) return;
    persistCurrent();
    restoreDraft(latestPublishDraft(storage.current, viewer, key), key);
    setStep("kind");
  }

  function toggleChoice(field: string, value: string) {
    if (field === "kind") {
      const next = choices.kind === value ? null : templateFor(sceneKey ?? "", value);
      persistCurrent();
      const previous = next && sceneKey ? readPublishDraft(storage.current, viewer, sceneKey, next.id) : null;
      restoreDraft(previous, sceneKey);
      setStep("kind");
      if (previous) return;
      setChoices(next ? { kind: value } : {});
      setMatching(next ? {
        version: 2, scenarioId: next.id, strategy: next.strategy, fitMode: next.fitMode,
        interestIds: next.interestIds ?? [], quantity: next.strategy === "supply_demand" ? 1 : undefined,
        timeRule: sceneKey === "venue" ? "cover" : "overlap",
      } : {});
      setRandomOptIn(false);
    } else {
      setChoices((now) => ({ ...now, [field]: now[field] === value ? "" : value }));
    }
  }

  function pickSlot(key: string, start: Date, end: Date) {
    setPreset(key);
    setWhenStart(toLocalInput(start));
    setWhenEnd(toLocalInput(end));
  }

  const ready = (() => {
    switch (step) {
      case "kind":
        return scene !== null && Boolean(choices.kind);
      case "when":
        return Boolean(whenStart && whenEnd && new Date(whenEnd) > new Date(whenStart));
      case "where":
        return area !== null;
      default: {
        if (!matching.willingness) return false;
        if (template?.id === "borrow" && !matching.resourceId?.trim()) return false;
        const modes = [matching.fitMode, ...(matching.additionalFitModes ?? [])];
        if (side === "supply" && template?.strategy === "organization_role_fit") {
          if (modes.includes("interest_fit") && !matching.interestIds?.length) return false;
          if (modes.some(m => m === "role_fit" || m === "capability_complementarity") && !matching.roles?.length) return false;
          if (modes.includes("capability_complementarity") && (!matching.goal?.trim() || !matching.roles?.some(r => r.requiredSkills.length))) return false;
        }
        if (matching.levelRule && matching.levelRule !== "any" && !matching.requiredLevel) return false;
        if (scene?.peopleMax && side === "supply" && (!Number.isInteger(Number(peopleMax)) || Number(peopleMax) < 1 || Number(peopleMax) > 20)) return false;
        return true;
      }
    }
  })();

  function back() {
    persistCurrent();
    if (index === 0) onCancel();
    else setStep(STEPS[index - 1].key);
  }

  async function submit() {
    if (!scene) return;
    setSubmitting(true);
    try {
      const item = await call<Item>("/api/items", viewer, {
        method: "POST",
        body: JSON.stringify({
          scene: scene.key,
          side,
          whenStart: new Date(whenStart).toISOString(),
          whenEnd: new Date(whenEnd).toISOString(),
          area,
          placeId: place?.id ?? null,
          placeName: place?.name ?? "",
          choices,
          freeform,
          payload: scene.peopleMax && side === "supply" ? { peopleMax: Number(peopleMax) } : {},
          randomOptIn: template?.strategy === "shared_intent" ? randomOptIn : false,
          matching,
        }),
      });
      published.current = true;
      if (sceneKey) clearPublishDraft(storage.current, viewer, sceneKey, draftScenario({ sceneKey, choices }));
      onPublished(item);
    } catch (error) {
      onError(messageOf(error));
    } finally {
      setSubmitting(false);
    }
  }

  const whenText =
    whenStart && whenEnd
      ? `${clock.format(new Date(whenStart))} 到 ${clock.format(new Date(whenEnd))}`
      : "还没定";

  return (
    <div className="pb-lg">
      <TopBar title="发布" onBack={back} />
      <StepBar step={index + 1} total={STEPS.length} label={STEPS[index].label} />
      <p role="status" className="px-md pt-sm text-xs text-text/60">
        {draftUnavailable ? "当前浏览器无法保存草稿；请留在本页完成发布。"
          : restored ? "已恢复当前身份的本地草稿，请核对时间后继续。"
          : "草稿仅保存在本浏览器，按身份和具体场景自动保存；发布成功后清除。"}
      </p>

      <div className="px-md pt-md">
        {step === "kind" && (
          <div>
            <p className="text-sm font-medium">哪一类</p>
            <div className="mt-sm grid gap-sm">
              {scenes.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => pickScene(entry.key)}
                  aria-pressed={entry.key === sceneKey}
                  className={`rounded-lg border p-md text-left ${
                    entry.key === sceneKey
                      ? "border-primary bg-primary/5"
                      : "border-text/10 bg-card"
                  }`}
                >
                  <p className="text-base font-medium">{entry.label}</p>
                  <p className="mt-xs text-xs text-text/60">{entry.blurb}</p>
                </button>
              ))}
            </div>

            {scene && (
              <div className="mt-lg border-t border-text/10 pt-lg">
                <div className="grid grid-cols-2 gap-sm">
                  {(["supply", "demand"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setSide(value)}
                      aria-pressed={side === value}
                      className={`rounded-lg border px-sm py-md text-center text-sm font-medium ${
                        side === value
                          ? "border-primary bg-primary text-primary-fg"
                          : "border-text/10 bg-card"
                      }`}
                    >
                      {value === "supply" ? scene.supplyLabel : scene.demandLabel}
                    </button>
                  ))}
                </div>

                <div className="mt-lg">
                  <p className="text-sm font-medium">{scene.fieldLabels.kind ?? "类型"}</p>
                  {kindGroups(scene).map(group => scene.key === "group" ? (
                    <details key={group.label} className="mt-sm rounded-md border border-text/10 p-sm" open={group.values.includes(choices.kind)}>
                      <summary className="cursor-pointer text-sm">{group.label}{group.values.includes(choices.kind) ? ` · ${choices.kind}` : ""}</summary>
                      <div className="mt-sm flex flex-wrap gap-xs">{group.values.map(value =>
                        <Chip key={value} on={choices.kind === value} onClick={() => toggleChoice("kind",value)}>{value}</Chip>)}</div>
                    </details>
                  ) : (
                    <div key={group.label} className="mt-sm flex flex-wrap gap-xs">{group.values.map(value =>
                      <Chip key={value} on={choices.kind === value} onClick={() => toggleChoice("kind",value)}>{value}</Chip>)}</div>
                  ))}
                </div>

                {Object.entries(scene.vocab)
                  .filter(([field]) => field !== "kind")
                  .map(([field, values]) => (
                    <details key={field} className="mt-md">
                      <summary className="cursor-pointer text-xs text-primary">{scene.fieldLabels[field] ?? field}（选填）{choices[field] ? ` · ${choices[field]}` : ""}</summary>
                      <div className="mt-sm flex flex-wrap gap-xs">
                        {values.map((value) => (
                          <Chip
                            key={value}
                            on={choices[field] === value}
                            onClick={() => toggleChoice(field, value)}
                          >
                            {value}
                          </Chip>
                        ))}
                      </div>
                    </details>
                  ))}
                {template && <p className="mt-md text-xs text-text/60">匹配方式：{STRATEGY_LABEL[template.strategy]}。下一步只填写这类需求用得上的信息。</p>}
              </div>
            )}
          </div>
        )}

        {step === "when" && (
          <div>
            <p className="text-sm font-medium">大概什么时候</p>
            <div className="mt-sm flex flex-wrap gap-xs">
              {slots.map((slot) => (
                <Chip key={slot.key} on={preset === slot.key} onClick={() => pickSlot(slot.key, slot.start, slot.end)}>
                  {slot.label}
                </Chip>
              ))}
              <Chip on={preset === "custom"} onClick={() => setPreset("custom")}>
                自己定
              </Chip>
            </div>

            {preset === "custom" ? (
              <div className="mt-md grid gap-sm">
                <label className="block">
                  <span className={hint}>开始</span>
                  <input
                    type="datetime-local"
                    className={`${input} mt-xs`}
                    value={whenStart}
                    onChange={(event) => setWhenStart(event.target.value)}
                  />
                </label>
                <label className="block">
                  <span className={hint}>结束</span>
                  <input
                    type="datetime-local"
                    className={`${input} mt-xs`}
                    value={whenEnd}
                    onChange={(event) => setWhenEnd(event.target.value)}
                  />
                </label>
              </div>
            ) : (
              <p className="mt-md text-sm text-text/70">{whenText}</p>
            )}
            <p className="mt-sm text-xs text-text/50">先选可参与或可提供的时段；第 4 步的「时间和区域限制」可设置最短共同时间和完整时段要求。</p>
          </div>
        )}

        {step === "where" && (
          <div>
            <p className="text-sm font-medium">在哪个区域</p>
            <div className="mt-sm flex flex-wrap gap-xs">
              {AREA_KEYS.map((key) => (
                <Chip key={key} on={area === key} onClick={() => setArea(area === key ? null : key)}>
                  {AREA_LABEL[key]}
                </Chip>
              ))}
            </div>
            {area && <p className="mt-sm text-xs text-text/60">{AREA_HINT[area]}</p>}

            <div className="mt-lg">
              <p className="text-sm font-medium">具体地点（可不填）</p>
              <p className="mt-xs text-xs text-text/50">地点沿用校园地点库。区域用于匹配，具体地点用于展示和确认后的步行时间。</p>
              {place ? (
                <div className="mt-sm flex items-center gap-sm rounded-md border border-text/10 bg-card px-sm py-sm">
                  <Icon name="pin" className="h-4 w-4 text-text/50" />
                  <span className="min-w-0 flex-1 truncate text-sm">{place.name}</span>
                  <button
                    type="button"
                    className="text-xs text-primary"
                    onClick={() => setPlace(null)}
                  >
                    换地点
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative mt-sm">
                    <Icon
                      name="search"
                      className="pointer-events-none absolute left-sm top-1/2 h-4 w-4 -translate-y-1/2 text-text/40"
                    />
                    <input
                      className={`${input} pl-lg`}
                      placeholder="搜校园地点，例：东九楼"
                      value={placeQuery}
                      onChange={(event) => setPlaceQuery(event.target.value)}
                    />
                  </div>
                  {places.length > 0 && (
                    <ul className="mt-xs divide-y divide-text/10 rounded-md border border-text/10 bg-card">
                      {places.map((entry) => (
                        <li key={entry.id}>
                          <button
                            type="button"
                            className="block w-full px-sm py-sm text-left text-sm"
                            onClick={() => {
                              setPlace(entry);
                              setPlaceQuery("");
                              setPlaces([]);
                            }}
                          >
                            {entry.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {step === "text" && scene && (
          <div>
            <div className="rounded-md border border-text/10 bg-card px-sm py-sm">
              <p className="text-sm">
                {scene.label} · {side === "supply" ? scene.supplyLabel : scene.demandLabel} ·{" "}
                {choices.kind || "还没选类型"}
              </p>
              <p className="mt-xs text-xs text-text/60">
                {area ? AREA_LABEL[area] : "还没选区域"} · {whenText}
              </p>
            </div>

            {scene.freeformFields.map((field) => (
              <label key={field.key} className="mt-md block">
                <span className="text-sm font-medium">{field.label}</span>
                <textarea
                  className={`${input} mt-xs min-h-[4rem]`}
                  placeholder={field.placeholder}
                  value={freeform[field.key] ?? ""}
                  onChange={(event) =>
                    setFreeform((now) => ({ ...now, [field.key]: event.target.value }))
                  }
                />
              </label>
            ))}

            {scene.peopleMax && side === "supply" && (
              <label className="mt-md block">
                <span className="text-sm font-medium">招募名额（不含发布人）</span>
                <p className="mt-xs text-xs text-text/50">待确认申请不占名额；确认后占位，收满停止招募，退出后释放名额。</p>
                <input
                  type="number"
                  min={1}
                  max={20}
                  className={`${input} mt-xs`}
                  value={peopleMax}
                  onChange={(event) => setPeopleMax(event.target.value)}
                />
              </label>
            )}

            <MatchingFields value={matching} onChange={setMatching} side={side} scene={scene.key} />

            {template?.strategy === "shared_intent" && (
              <label className="mt-md flex items-start gap-sm rounded-md border border-text/10 bg-card p-sm">
                <input
                  type="checkbox"
                  className="mt-xs"
                  checked={randomOptIn}
                  onChange={(event) => setRandomOptIn(event.target.checked)}
                />
                <span className="text-xs leading-relaxed text-text/70">
                  加入快捷推荐：可由系统挑选一位合适候选并发起申请，仍需对方确认，不会自动公开联系方式。
                </span>
              </label>
            )}
          </div>
        )}
      </div>

      <div className="px-md pt-lg">
        {last && !ready && <p className="mb-sm text-xs text-text/60">请补齐本场景的必填项：本次意愿，以及标为必填的物品、兴趣或角色要求。</p>}
        <button
          type="button"
          className={primaryBtn}
          disabled={!ready || submitting}
          onClick={() => (last ? void submit() : setStep(STEPS[index + 1].key))}
        >
          {last ? (submitting ? "发布中…" : "发布") : "下一步"}
        </button>
      </div>
    </div>
  );
}
