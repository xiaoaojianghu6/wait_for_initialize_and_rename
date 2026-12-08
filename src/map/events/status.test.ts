import { test } from "node:test";
import assert from "node:assert/strict";
import { eventStatus, formatEventTime, statusRank, TIME_KIND_LABEL } from "./status";
import type { EventItem } from "./types";

const now = new Date("2026-12-09T12:00:00+08:00").getTime();

function ev(partial: Partial<EventItem>): EventItem {
  return {
    id: "x",
    source: "hot",
    title: "测试",
    excerpt: "",
    publishTime: "2026-12-01T10:00:00+08:00",
    place: null,
    timeKind: "explicit",
    confidence: 0.8,
    ...partial,
  };
}

test("正在进行的活动是 live", () => {
  const e = ev({ start: "2026-12-09T11:00:00+08:00", end: "2026-12-09T13:00:00+08:00" });
  assert.equal(eventStatus(e, now), "live");
});

test("三天内开始的是 soon，更远的是 later", () => {
  assert.equal(eventStatus(ev({ start: "2026-12-10T10:00:00+08:00" }), now), "soon");
  assert.equal(eventStatus(ev({ start: "2026-12-20T10:00:00+08:00" }), now), "later");
});

test("已经结束的是 done", () => {
  const e = ev({ start: "2026-12-01T10:00:00+08:00", end: "2026-12-01T12:00:00+08:00" });
  assert.equal(eventStatus(e, now), "done");
});

test("正文没写时间的永远是 unknown，不拿发布时刻冒充", () => {
  const e = ev({ timeKind: "publish_only", start: "2026-12-09T11:00:00+08:00" });
  assert.equal(eventStatus(e, now), "unknown");
});

test("排序：进行中 → 三天内 → 更远 → 没时间 → 已结束", () => {
  const order = (["live", "soon", "later", "unknown", "done"] as const).map(statusRank);
  assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test("时间文案：同一天只写一次日期", () => {
  const e = ev({ start: "2026-11-08T18:30:00+08:00", end: "2026-11-08T21:30:00+08:00" });
  assert.equal(formatEventTime(e), "11-08 18:30–21:30");
});

test("时间可信度有中文标注，避免误读", () => {
  assert.equal(TIME_KIND_LABEL.explicit, "正文写的时间");
  assert.equal(TIME_KIND_LABEL.publish_only, "只有发布时间");
});
