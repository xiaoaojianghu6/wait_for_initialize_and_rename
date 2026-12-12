/**
 * 故事仓储：故事、点赞、占领者。
 *
 * 点赞数不在表里存，每次按 base_likes + 点赞行数算出来，
 * 这样取消点赞不会留下对不上的计数。
 */

import type { DatabaseSync } from "node:sqlite";
import type { Story } from "../../domain/types";
import { numberOf, queryAll, queryOne, text, type Row } from "./rows";

const STORY_SELECT = `
  SELECT s.id, s.place_id, s.author_id, s.author, s.title, s.body, s.image, s.created_at,
         s.base_likes + (SELECT COUNT(*) FROM story_likes l WHERE l.story_id = s.id) AS likes
  FROM stories s`;

export type OwnerRecord = {
  placeId: string;
  storyId: string;
  authorId: string;
  author: string;
  title: string;
  likes: number;
};

function toStory(row: Row): Story {
  return {
    id: text(row, "id"),
    placeId: text(row, "place_id"),
    authorId: text(row, "author_id"),
    author: text(row, "author"),
    title: text(row, "title"),
    body: text(row, "body"),
    image: text(row, "image"),
    likes: numberOf(row, "likes"),
    createdAt: text(row, "created_at"),
  };
}

/** 某个地点的故事，按写入先后返回；谁排前面由领域层的排序规则决定 */
export function listStoriesByPlace(db: DatabaseSync, placeId: string): Story[] {
  return queryAll(db, `${STORY_SELECT} WHERE s.place_id = ? ORDER BY s.seq ASC`, placeId).map(toStory);
}

export function getStory(db: DatabaseSync, id: string): Story | null {
  const row = queryOne(db, `${STORY_SELECT} WHERE s.id = ?`, id);
  return row ? toStory(row) : null;
}

export function hasStory(db: DatabaseSync, id: string): boolean {
  return queryOne(db, "SELECT 1 AS ok FROM stories WHERE id = ?", id) !== null;
}

export function listStoriesByAuthor(db: DatabaseSync, authorId: string): Story[] {
  return queryAll(db, `${STORY_SELECT} WHERE s.author_id = ? ORDER BY s.seq ASC`, authorId).map(toStory);
}

export function countStories(db: DatabaseSync): number {
  const row = queryOne(db, "SELECT COUNT(*) AS n FROM stories");
  return row ? numberOf(row, "n") : 0;
}

export function countStoriesByPlace(db: DatabaseSync): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of queryAll(db, "SELECT place_id, COUNT(*) AS n FROM stories GROUP BY place_id")) {
    counts.set(text(row, "place_id"), numberOf(row, "n"));
  }
  return counts;
}

/** 每个地点点赞最高的一条故事（地图气泡用）；同票取最新。 */
export function topStoryByPlace(db: DatabaseSync): Map<string, { id: string; title: string; author: string; likes: number }> {
  const top = new Map<string, { id: string; title: string; author: string; likes: number }>();
  for (const row of queryAll(
    db,
    "SELECT s.place_id, s.id, s.title, s.author, s.base_likes + (SELECT COUNT(*) FROM story_likes l WHERE l.story_id = s.id) AS likes FROM stories s ORDER BY s.place_id ASC, likes DESC, s.created_at DESC, s.seq DESC",
  )) {
    const placeId = text(row, "place_id");
    if (top.has(placeId)) continue;
    top.set(placeId, { id: text(row, "id"), title: text(row, "title"), author: text(row, "author"), likes: numberOf(row, "likes") });
  }
  return top;
}

/** base_likes 只给种子故事用，玩家发布的故事从 0 开始 */
export function insertStory(db: DatabaseSync, story: Story, baseLikes = 0): void {
  db.prepare(
    `INSERT INTO stories (id, place_id, author_id, author, title, body, image, base_likes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    story.id,
    story.placeId,
    story.authorId,
    story.author,
    story.title,
    story.body,
    story.image,
    baseLikes,
    story.createdAt,
  );
}

export function hasLike(db: DatabaseSync, storyId: string, playerId: string): boolean {
  return queryOne(db, "SELECT 1 AS ok FROM story_likes WHERE story_id = ? AND player_id = ?", storyId, playerId) !== null;
}

export function addLike(db: DatabaseSync, storyId: string, playerId: string, at: string): void {
  db.prepare("INSERT OR IGNORE INTO story_likes (story_id, player_id, created_at) VALUES (?, ?, ?)").run(
    storyId,
    playerId,
    at,
  );
}

export function removeLike(db: DatabaseSync, storyId: string, playerId: string): void {
  db.prepare("DELETE FROM story_likes WHERE story_id = ? AND player_id = ?").run(storyId, playerId);
}

/** 我点过赞的故事 id；给了地点就只看这个地点的 */
export function listLikedStoryIds(db: DatabaseSync, playerId: string, placeId?: string): Set<string> {
  const rows = placeId
    ? queryAll(
        db,
        `SELECT l.story_id FROM story_likes l JOIN stories s ON s.id = l.story_id WHERE l.player_id = ? AND s.place_id = ?`,
        playerId,
        placeId,
      )
    : queryAll(db, "SELECT story_id FROM story_likes WHERE player_id = ?", playerId);
  return new Set(rows.map((row) => text(row, "story_id")));
}

/** 现任占领者的故事 id；没有就是 null */
export function getOwnerStoryId(db: DatabaseSync, placeId: string): string | null {
  const row = queryOne(db, "SELECT story_id FROM place_owners WHERE place_id = ?", placeId);
  return row ? text(row, "story_id") : null;
}

export function setOwner(db: DatabaseSync, placeId: string, storyId: string | null): void {
  if (!storyId) {
    db.prepare("DELETE FROM place_owners WHERE place_id = ?").run(placeId);
    return;
  }
  db.prepare(
    `INSERT INTO place_owners (place_id, story_id) VALUES (?, ?)
     ON CONFLICT(place_id) DO UPDATE SET story_id = excluded.story_id`,
  ).run(placeId, storyId);
}

export function listOwners(db: DatabaseSync): OwnerRecord[] {
  return queryAll(
    db,
    `SELECT o.place_id, s.id AS story_id, s.author_id, s.author, s.title,
            s.base_likes + (SELECT COUNT(*) FROM story_likes l WHERE l.story_id = s.id) AS likes
     FROM place_owners o JOIN stories s ON s.id = o.story_id`,
  ).map((row) => ({
    placeId: text(row, "place_id"),
    storyId: text(row, "story_id"),
    authorId: text(row, "author_id"),
    author: text(row, "author"),
    title: text(row, "title"),
    likes: numberOf(row, "likes"),
  }));
}

export type StoryLikeNotice = {
  storyId: string;
  placeId: string;
  placeName: string;
  title: string;
  likerName: string;
  at: string;
};

/** 别人给我点过的赞，最近的在前（站内提醒用） */
export function listLikesOnMyStories(
  db: DatabaseSync,
  authorId: string,
  sinceIso: string,
  limit = 12,
): StoryLikeNotice[] {
  return queryAll(
    db,
    `SELECT l.story_id, l.created_at, p.name AS liker_name, s.place_id, s.title, pl.name AS place_name
       FROM story_likes l
       JOIN stories s ON s.id = l.story_id
       JOIN players p ON p.id = l.player_id
       JOIN places pl ON pl.id = s.place_id
      WHERE s.author_id = ? AND l.player_id <> ? AND l.created_at >= ?
      ORDER BY l.created_at DESC
      LIMIT ?`,
    authorId,
    authorId,
    sinceIso,
    limit,
  ).map((row) => ({
    storyId: text(row, "story_id"),
    placeId: text(row, "place_id"),
    placeName: text(row, "place_name"),
    title: text(row, "title"),
    likerName: text(row, "liker_name"),
    at: text(row, "created_at"),
  }));
}
