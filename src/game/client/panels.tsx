"use client";

/**
 * 校园情报与人际面板：课表、球局、新鲜事、小队、同行。
 *
 * 只负责展示和回调，所有写操作都走 api.ts，失败由 GameApp 统一 toast。
 */

import { useState } from "react";
import type {
  BingyanView,
  HotView,
  LessonView,
  MatchView,
  PeopleView,
  PlaceView,
  SquadActivityView,
  SquadView,
} from "./api";
import { avatarSvg } from "./vendor";

type IntelProps = {
  data: BingyanView | null;
  places: PlaceView[];
  onGo: (placeId: string) => void;
};

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

function period(lesson: LessonView): string {
  if (lesson.startTime && lesson.endTime) return `${lesson.startTime.slice(0, 5)}–${lesson.endTime.slice(0, 5)}`;
  return `第 ${lesson.startPeriod}-${lesson.endPeriod} 节`;
}

export function IntelPanel({ data, places, onGo }: IntelProps) {
  const [tab, setTab] = useState<"lesson" | "match" | "post">("lesson");
  const byId = new Map(places.map((place) => [place.id, place]));

  if (!data) return <p className="gq-empty">正在取今天的校园情报…</p>;
  if (!data.hasKey) {
    return <p className="gq-empty">还没配冰岩 key，课表、球局和新鲜事暂时读不到。其他功能不受影响。</p>;
  }

  const go = (placeId: string | null) => {
    if (!placeId) return;
    if (!byId.has(placeId)) return;
    onGo(placeId);
  };

  return (
    <div className="intel">
      <div className="intel-tabs" role="tablist">
        <button type="button" className={`intel-tab${tab === "lesson" ? " on" : ""}`} onClick={() => setTab("lesson")}>
          今天有课 <b>{data.lessons.length}</b>
        </button>
        <button type="button" className={`intel-tab${tab === "match" ? " on" : ""}`} onClick={() => setTab("match")}>
          约球 <b>{data.matches.length}</b>
        </button>
        <button type="button" className={`intel-tab${tab === "post" ? " on" : ""}`} onClick={() => setTab("post")}>
          新鲜事 <b>{data.posts.length}</b>
        </button>
      </div>

      {tab === "lesson" ? (
        <div className="intel-list">
          {data.day ? (
            <p className="gq-hint">
              {data.day.date} · 第 {data.day.week} 周 · 周{WEEKDAYS[data.day.weekday] ?? ""}
              {data.day.inTerm ? "" : "（假期）"}
            </p>
          ) : null}
          {data.lessons.map((lesson, index) => (
            <div key={`${lesson.course}-${index}`} className="intel-row">
              <div>
                <strong>{lesson.course}</strong>
                <small>
                  {period(lesson)}
                  {lesson.placeName ? ` · ${lesson.placeName}` : lesson.location ? ` · ${lesson.location}` : ""}
                </small>
              </div>
              {lesson.placeId ? (
                <button type="button" className="gq-link" onClick={() => go(lesson.placeId)}>
                  顺路去看看
                </button>
              ) : null}
            </div>
          ))}
          {data.lessons.length === 0 ? (
            <p className="gq-empty">
              {data.degraded.schedule
                ? data.degraded.schedule
                : data.day
                  ? "今天课表上是空的，去校园里逛一圈吧。"
                  : "今天不在教学周（或还没排课），去校园里逛一圈吧。"}
            </p>
          ) : null}
        </div>
      ) : null}

      {tab === "match" ? (
        <div className="intel-list">
          {data.matches.map((match: MatchView) => (
            <div key={match.id} className="intel-row">
              <div>
                <strong>{match.title}</strong>
                <small>
                  {match.start.slice(5, 16).replace("T", " ")} · {match.placeName ?? match.location} · 还差 {match.slots} 人
                </small>
              </div>
              {match.placeId ? (
                <button type="button" className="gq-link" onClick={() => go(match.placeId)}>
                  去球场
                </button>
              ) : null}
            </div>
          ))}
          {data.matches.length === 0 ? (
            <p className="gq-empty">{data.degraded.badminton ?? "现在没有可报名的球局，晚点再来看看。"}</p>
          ) : null}
        </div>
      ) : null}

      {tab === "post" ? (
        <div className="intel-list">
          {data.posts.map((post: HotView) => (
            <div key={post.id} className="intel-row">
              <div>
                <strong>{post.title}</strong>
                <small>{post.excerpt}</small>
              </div>
              {post.placeId ? (
                <button type="button" className="gq-link" onClick={() => go(post.placeId)}>
                  去这里
                </button>
              ) : null}
            </div>
          ))}
          {data.posts.length === 0 ? (
            <p className="gq-empty">{data.degraded.hot ?? "今天还没有新动态。"}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type PeopleProps = {
  squads: SquadView[];
  people: PeopleView[];
  squadId: string | null;
  busy: boolean;
  activity: SquadActivityView | null;
  onJoin: (squadId: string | null) => void;
  onCreate: (name: string) => void;
  onGo: (placeId: string) => void;
};

export function PeoplePanel({ squads, people, squadId, busy, activity, onJoin, onCreate, onGo }: PeopleProps) {
  const [name, setName] = useState("");
  return (
    <div className="people">
      <h4>小队</h4>
      <div className="people-squads">
        {squads.map((squad) => (
          <button
            key={squad.id}
            type="button"
            className={`gq-tag squad${squad.id === squadId ? " on" : ""}`}
            disabled={busy}
            onClick={() => onJoin(squad.id === squadId ? null : squad.id)}
          >
            {squad.name}
            <small>{squad.members.length} 人</small>
          </button>
        ))}
      </div>
      <form
        className="gq-field people-create"
        onSubmit={(event) => {
          event.preventDefault();
          const clean = name.trim();
          if (clean.length < 2) return;
          onCreate(clean);
          setName("");
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={20}
          placeholder="自己建一个小队，比如「早八逃兵」"
          aria-label="小队名"
        />
        <button type="submit" className="gq-action" disabled={busy || name.trim().length < 2}>
          建队
        </button>
      </form>

      {activity ? (
        <section className="people-route" aria-label="今日小队路线">
          <h4>
            今日小队路线 · {activity.squad.name}
            <small>
              {activity.done}/{activity.total}
            </small>
          </h4>
          <ol>
            {activity.checkpoints.map((checkpoint, index) => (
              <li key={checkpoint.placeId} className={checkpoint.members.some((m) => m.id === activity.mineId) ? "on" : ""}>
                <span className="route-index">{index + 1}</span>
                <div>
                  <strong>{checkpoint.name}</strong>
                  <small>
                    {checkpoint.members.length
                      ? `${checkpoint.members.map((member) => member.name).join("、")} 今天到过`
                      : "还没人去，你可以打头阵"}
                  </small>
                </div>
                <button type="button" className="gq-link" onClick={() => onGo(checkpoint.placeId)}>
                  带我去
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <h4>可能同路的人</h4>
      <div className="people-list">
        {people.map((person) => (
          <div key={person.id} className="people-row">
            <span
              className="people-avatar"
              dangerouslySetInnerHTML={{
                __html: avatarSvg({ look: person.look, tone: person.tone, item: person.item } as Parameters<typeof avatarSvg>[0], "idle"),
              }}
            />
            <div>
              <strong>{person.name}</strong>
              <small>
                {person.squadName ? `${person.squadName} · ` : ""}
                {person.sharedPlaces.length ? `都去过 ${person.sharedPlaces.join("、")}` : "足迹有点重合"}
              </small>
            </div>
          </div>
        ))}
        {people.length === 0 ? <p className="gq-empty">多盖几个章，就会遇到走过同一条路的人。</p> : null}
      </div>
    </div>
  );
}
