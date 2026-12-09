"use client";

/**
 * 发布向导：四步，每步只问一类事。
 *   1 选条目（场景 + 我有/我要 + 类型）→ 2 定时间 → 3 选地点 → 4 写说明
 *
 * 选项都收起来：类型、投入强度、容量点开底部单子选，不铺一屏按钮。
 * 每一项都可以不挑：类型可选「其他」自己写，投入强度和容量可选「不确定」。
 * 时间可以「都行」，也可以挑好几块；挑不出来就自己定一段。
 */

import { useEffect, useMemo, useState } from "react";
import type { Item, TimeSlot } from "@/matching/item";
import type { SceneConfig } from "@/matching/scenes";
import { AREA_HINT, AREA_KEYS, AREA_LABEL, type AreaKey } from "@/matching/zones";
import { call, messageOf, slotLabel } from "./client";
import { Sheet, StepBar, TopBar, hint, input, primaryBtn } from "./ui";

type StepKey = "kind" | "when" | "where" | "text";

const STEPS: { key: StepKey; label: string }[] = [
  { key: "kind", label: "选条目" },
  { key: "when", label: "定时间" },
  { key: "where", label: "选地点" },
  { key: "text", label: "写说明" },
];

type Preset = { key: string; label: string; day: number; from: number; to: number };

const PRESETS: Preset[] = [
  { key: "today-am", label: "今天上午", day: 0, from: 9, to: 12 },
  { key: "today-pm", label: "今天下午", day: 0, from: 14, to: 18 },
  { key: "today-night", label: "今天晚上", day: 0, from: 19, to: 23 },
  { key: "tmr-am", label: "明天上午", day: 1, from: 9, to: 12 },
  { key: "tmr-pm", label: "明天下午", day: 1, from: 14, to: 18 },
  { key: "tmr-night", label: "明天晚上", day: 1, from: 19, to: 23 },
];

const MAX_SLOTS = 6;

type PlaceLite = { id: number; name: string };

function rangeOf(preset: Preset): { start: string; end: string } {
  const start = new Date();
  start.setDate(start.getDate() + preset.day);
  start.setHours(preset.from, 0, 0, 0);
  const end = new Date(start);
  end.setHours(preset.to, 0, 0, 0);
  return { start: start.toISOString(), end: end.toISOString() };
}

/** 一行：左边问什么，右边现在选的是什么 */
function Row({
  label,
  value,
  placeholder,
  onClick,
}: {
  label: string;
  value: string;
  placeholder: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-sm border-b border-text/10 py-sm text-left last:border-0"
    >
      <span className="text-sm text-text/70">{label}</span>
      <span className={`flex items-center gap-xs text-sm ${value ? "text-text" : "text-text/40"}`}>
        {value || placeholder}
        <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4 text-text/30">
          <path
            d="M9 6l6 6-6 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </button>
  );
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
  const [sceneKey, setSceneKey] = useState<string | null>(null);
  const [side, setSide] = useState<"supply" | "demand">("supply");
  const [choices, setChoices] = useState<Record<string, string>>({});

  const [agent, setAgent] = useState<null | { field: string; label: string; values: string[] }>(null);
  const [customKind, setCustomKind] = useState("");

  const [timeMode, setTimeMode] = useState<"any" | "slots">("slots");
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [customOpen, setCustomOpen] = useState(false);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const [area, setArea] = useState<AreaKey | null>(null);
  const [place, setPlace] = useState<PlaceLite | null>(null);
  const [placeQuery, setPlaceQuery] = useState("");
  const [places, setPlaces] = useState<PlaceLite[]>([]);
  const [freeform, setFreeform] = useState<Record<string, string>>({});
  const [peopleMax, setPeopleMax] = useState("4");
  const [randomOptIn, setRandomOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const scene = scenes.find((entry) => entry.key === sceneKey) ?? null;
  const index = STEPS.findIndex((entry) => entry.key === step);
  const last = index === STEPS.length - 1;

  // 已经过去的时间段不显示
  const presets = useMemo(
    () =>
      PRESETS.map((preset) => ({ ...preset, ...rangeOf(preset) })).filter(
        (preset) => new Date(preset.start).getTime() > Date.now(),
      ),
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
    setSceneKey(key);
    setChoices({});
    setFreeform({});
    setRandomOptIn(false);
  }

  function choose(field: string, value: string) {
    setChoices((now) => ({ ...now, [field]: value }));
    setAgent(null);
  }

  function togglePreset(key: string, start: string, end: string) {
    setTimeMode("slots");
    setSlots((now) => {
      const hit = now.findIndex((slot) => slot.start === start);
      if (hit >= 0) return now.filter((_, at) => at !== hit);
      if (now.length >= MAX_SLOTS) return now;
      return [...now, { start, end }];
    });
  }

  function addCustom() {
    if (!customStart || !customEnd) return;
    if (new Date(customEnd).getTime() <= new Date(customStart).getTime()) return;
    setTimeMode("slots");
    setSlots((now) =>
      now.length >= MAX_SLOTS
        ? now
        : [...now, { start: new Date(customStart).toISOString(), end: new Date(customEnd).toISOString() }],
    );
    setCustomStart("");
    setCustomEnd("");
    setCustomOpen(false);
  }

  const whenSummary =
    timeMode === "any" ? "时间都行" : slots.length === 0 ? "还没挑" : slots.map(slotLabel).join("、");

  const ready = (() => {
    switch (step) {
      case "kind":
        return scene !== null && Boolean(choices.kind);
      case "when":
        return timeMode === "any" || slots.length > 0;
      case "where":
        return area !== null;
      default:
        return true;
    }
  })();

  function back() {
    if (agent) {
      setAgent(null);
      return;
    }
    if (index === 0) onCancel();
    else setStep(STEPS[index - 1].key);
  }

  async function submit() {
    if (!scene) return;
    setSubmitting(true);
    try {
      const people = Number(peopleMax);
      const item = await call<Item>("/api/items", viewer, {
        method: "POST",
        body: JSON.stringify({
          scene: scene.key,
          side,
          when: timeMode === "any" ? { kind: "any" } : { kind: "slots", slots },
          area,
          placeId: place?.id ?? null,
          placeName: place?.name ?? "",
          choices,
          freeform,
          payload:
            scene.peopleMax && side === "supply" && Number.isInteger(people) ? { peopleMax: people } : {},
          randomOptIn: scene.key === "group" ? randomOptIn : false,
        }),
      });
      onPublished(item);
    } catch (error) {
      onError(messageOf(error));
    } finally {
      setSubmitting(false);
    }
  }

  /** 类型之外的可选字段（投入强度、容量），点开单子选，含「不确定」 */
  const extraFields = scene
    ? Object.keys(scene.vocab).filter((field) => field !== "kind")
    : [];

  const sheetValues = agent ? ["", ...agent.values].filter((value) => value !== undefined) : [];

  return (
    <div className="pb-lg">
      <TopBar title="Match" onBack={back} />
      <StepBar step={index + 1} total={STEPS.length} label={STEPS[index].label} />

      <div className="px-md pt-md">
        {step === "kind" && (
          <div>
            <p className="text-sm font-medium">哪一类</p>
            <div className="mt-sm overflow-hidden rounded-lg border border-text/10 bg-card">
              {scenes.map((entry, at) => (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => pickScene(entry.key)}
                  aria-pressed={entry.key === sceneKey}
                  className={`flex w-full items-center justify-between gap-sm px-md py-sm text-left ${
                    at > 0 ? "border-t border-text/10" : ""
                  } ${entry.key === sceneKey ? "bg-primary/5" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="block text-base font-medium">{entry.label}</span>
                    <span className="mt-xs block truncate text-xs text-text/60">{entry.blurb}</span>
                  </span>
                  <span
                    aria-hidden
                    className={`h-4 w-4 shrink-0 rounded-full border ${
                      entry.key === sceneKey ? "border-primary bg-primary" : "border-text/25"
                    }`}
                  />
                </button>
              ))}
            </div>

            {scene && (
              <div className="mt-lg">
                <div className="grid grid-cols-2 gap-sm">
                  {(["supply", "demand"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setSide(value)}
                      aria-pressed={side === value}
                      className={`rounded-md border px-sm py-sm text-center text-sm font-medium ${
                        side === value
                          ? "border-primary bg-primary text-primary-fg"
                          : "border-text/10 bg-card"
                      }`}
                    >
                      {value === "supply" ? scene.supplyLabel : scene.demandLabel}
                    </button>
                  ))}
                </div>

                <div className="mt-md rounded-lg border border-text/10 bg-card px-md">
                  <Row
                    label={scene.fieldLabels.kind ?? "类型"}
                    value={choices.kind ?? ""}
                    placeholder="选一个"
                    onClick={() =>
                      setAgent({
                        field: "kind",
                        label: scene.fieldLabels.kind ?? "类型",
                        values: scene.vocab.kind,
                      })
                    }
                  />
                  {extraFields.map((field) => (
                    <Row
                      key={field}
                      label={scene.fieldLabels[field] ?? field}
                      value={choices[field] ?? ""}
                      placeholder="不挑也行"
                      onClick={() =>
                        setAgent({
                          field,
                          label: scene.fieldLabels[field] ?? field,
                          values: scene.vocab[field] ?? [],
                        })
                      }
                    />
                  ))}
                </div>
                <p className={`mt-sm ${hint}`}>都可以不挑：类型可以选「其他」自己写，其余可以选「不确定」。</p>
              </div>
            )}
          </div>
        )}

        {step === "when" && (
          <div>
            <div className="grid grid-cols-2 gap-sm">
              {(
                [
                  ["slots", "挑时间段"],
                  ["any", "时间都行"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTimeMode(mode)}
                  aria-pressed={timeMode === mode}
                  className={`rounded-md border px-sm py-sm text-center text-sm font-medium ${
                    timeMode === mode
                      ? "border-primary bg-primary text-primary-fg"
                      : "border-text/10 bg-card"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {timeMode === "any" ? (
              <p className={`mt-md ${hint}`}>不卡时间，谁都能来聊，什么时候方便再说。</p>
            ) : (
              <>
                <p className="mt-md text-sm font-medium">挑几块都行</p>
                <div className="mt-sm grid grid-cols-3 gap-xs">
                  {presets.map((preset) => {
                    const on = slots.some((slot) => slot.start === preset.start);
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => togglePreset(preset.key, preset.start, preset.end)}
                        aria-pressed={on}
                        className={`rounded-md border px-xs py-sm text-xs ${
                          on ? "border-primary bg-primary/5 text-primary" : "border-text/10 bg-card text-text/70"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setCustomOpen(true)}
                    className="rounded-md border border-dashed border-text/20 px-xs py-sm text-xs text-text/60"
                  >
                    自己定
                  </button>
                </div>

                {slots.length > 0 ? (
                  <ul className="mt-md grid gap-xs">
                    {slots.map((slot, at) => (
                      <li
                        key={`${slot.start}-${at}`}
                        className="flex items-center justify-between rounded-md bg-text/5 px-sm py-xs text-sm"
                      >
                        <span>{slotLabel(slot)}</span>
                        <button
                          type="button"
                          aria-label={`去掉 ${slotLabel(slot)}`}
                          className="text-text/40"
                          onClick={() => setSlots((now) => now.filter((_, index) => index !== at))}
                        >
                          ✕
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={`mt-md ${hint}`}>一块都没挑也可以，或者干脆选「时间都行」。</p>
                )}
                <p className={`mt-sm ${hint}`}>最多挑 {MAX_SLOTS} 块。有重叠的人才会被找到。</p>
              </>
            )}
          </div>
        )}

        {step === "where" && (
          <div>
            <p className="text-sm font-medium">在哪个区域</p>
            <div className="mt-sm overflow-hidden rounded-lg border border-text/10 bg-card">
              {AREA_KEYS.map((key, at) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setArea(area === key ? null : key)}
                  aria-pressed={area === key}
                  className={`flex w-full items-center justify-between px-md py-sm text-left text-sm ${
                    at > 0 ? "border-t border-text/10" : ""
                  } ${area === key ? "bg-primary/5" : ""}`}
                >
                  <span>
                    <span className="block font-medium">{AREA_LABEL[key]}</span>
                    <span className="mt-xs block text-xs text-text/60">{AREA_HINT[key]}</span>
                  </span>
                  <span
                    aria-hidden
                    className={`h-4 w-4 shrink-0 rounded-full border ${
                      area === key ? "border-primary bg-primary" : "border-text/25"
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="mt-lg">
              <p className="text-sm font-medium">具体地点</p>
              <p className={`mt-xs ${hint}`}>可不填。只在撮合成功后用来告诉对方你们隔多远。</p>
              {place ? (
                <div className="mt-sm flex items-center gap-sm rounded-md border border-text/10 bg-card px-sm py-sm">
                  <span className="min-w-0 flex-1 truncate text-sm">{place.name}</span>
                  <button type="button" className="text-xs text-primary" onClick={() => setPlace(null)}>
                    换地点
                  </button>
                </div>
              ) : (
                <>
                  <input
                    className={`${input} mt-sm`}
                    placeholder="搜校园地点，例：东九楼"
                    value={placeQuery}
                    onChange={(event) => setPlaceQuery(event.target.value)}
                  />
                  {places.length > 0 && (
                    <ul className="mt-xs divide-y divide-text/10 overflow-hidden rounded-md border border-text/10 bg-card">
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
                {area ? AREA_LABEL[area] : "还没选区域"} · {whenSummary}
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
                <span className="text-sm font-medium">人数上限</span>
                <p className={`mt-xs ${hint}`}>收满之后这条自动下架。</p>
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

            {scene.key === "group" && (
              <label className="mt-md flex items-start gap-sm rounded-md border border-text/10 bg-card p-sm">
                <input
                  type="checkbox"
                  className="mt-xs"
                  checked={randomOptIn}
                  onChange={(event) => setRandomOptIn(event.target.checked)}
                />
                <span className="text-xs leading-relaxed text-text/70">
                  愿意随机组队：双方都勾了这一项，系统会直接配对并互相公开联系方式，没有确认环节。
                </span>
              </label>
            )}
          </div>
        )}
      </div>

      <div className="px-md pt-lg">
        <button
          type="button"
          className={primaryBtn}
          disabled={!ready || submitting}
          onClick={() => (last ? void submit() : setStep(STEPS[index + 1].key))}
        >
          {last ? (submitting ? "发布中…" : "发布") : "下一步"}
        </button>
      </div>

      {agent && (
        <Sheet title={agent.label} onClose={() => setAgent(null)}>
          <div className="grid gap-xs">
            {sheetValues.map((value) => (
              <button
                key={value || "__empty"}
                type="button"
                onClick={() => {
                  if (value === "") {
                    setChoices((now) => {
                      const next = { ...now };
                      delete next[agent.field];
                      return next;
                    });
                    setAgent(null);
                    return;
                  }
                  if (value === "其他" && agent.field === "kind") {
                    setCustomKind("");
                    return;
                  }
                  choose(agent.field, value);
                }}
                className={`rounded-md px-sm py-sm text-left text-sm ${
                  choices[agent.field] === value && value !== ""
                    ? "bg-primary/5 text-primary"
                    : "text-text"
                }`}
              >
                {value === "" ? "不挑" : value}
              </button>
            ))}
            {agent.field === "kind" && (
              <div className="mt-sm border-t border-text/10 pt-sm">
                <p className={hint}>自己写一个</p>
                <input
                  className={`${input} mt-xs`}
                  placeholder="例：退课换课"
                  value={customKind}
                  maxLength={20}
                  onChange={(event) => setCustomKind(event.target.value)}
                />
                <button
                  type="button"
                  className={`${primaryBtn} mt-sm`}
                  disabled={customKind.trim().length === 0}
                  onClick={() => choose("kind", customKind.trim())}
                >
                  用这个
                </button>
              </div>
            )}
          </div>
        </Sheet>
      )}

      {customOpen && (
        <Sheet title="自己定一块时间" onClose={() => setCustomOpen(false)}>
          <label className="block">
            <span className={hint}>开始</span>
            <input
              type="datetime-local"
              className={`${input} mt-xs`}
              value={customStart}
              onChange={(event) => setCustomStart(event.target.value)}
            />
          </label>
          <label className="mt-md block">
            <span className={hint}>结束</span>
            <input
              type="datetime-local"
              className={`${input} mt-xs`}
              value={customEnd}
              onChange={(event) => setCustomEnd(event.target.value)}
            />
          </label>
          <button type="button" className={`${primaryBtn} mt-md`} onClick={addCustom}>
            加到时间段里
          </button>
        </Sheet>
      )}
    </div>
  );
}
