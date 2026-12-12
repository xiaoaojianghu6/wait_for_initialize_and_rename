/**
 * 灌种子：把 places.json 的地点同步进库，再写入演示玩家、小队、示例故事和信件。
 *
 * 所有写入都在一个事务里；地点按「名称」引用，找不到名称的条目跳过并记进报告。
 * 重复执行是安全的：玩家、故事、信件都只在不存在时插入。
 */

import type { DatabaseSync } from "node:sqlite";
import { avatarFor, DEFAULT_AVATAR, stablePick } from "../../../src/game/domain/avatar";
import { STORY_BODY_MAX, STORY_TITLE_MAX } from "../../../src/game/domain/story";
import type { Story } from "../../../src/game/domain/types";
import { refreshOwner } from "../../../src/game/server/owner";
import * as placesRepo from "../../../src/game/server/repos/places";
import * as playersRepo from "../../../src/game/server/repos/players";
import * as storiesRepo from "../../../src/game/server/repos/stories";
import { withTransaction } from "../../../src/game/server/sqlite";
import type { PlaceInput } from "./places";
import {
  AUTO_STORY_AUTHORS,
  AUTO_STORY_IMAGES,
  MAX_SEED_STORIES_PER_PLACE,
  SEED_LETTERS,
  SEED_PLAYERS,
  SEED_SQUADS,
  SEED_STORIES,
  SEED_TIME,
} from "./seed-data";

export type SeedReport = {
  places: number;
  players: number;
  stories: number;
  autoStories: number;
  letters: number;
  /** 因为地点表里找不到对应名称而跳过的条目 */
  skipped: string[];
};

function seedTime(offsetSeconds: number): string {
  return new Date(Date.parse(SEED_TIME) + offsetSeconds * 1000).toISOString();
}

function writePlaces(db: DatabaseSync, places: readonly PlaceInput[]): void {
  const upsert = db.prepare(`
    INSERT INTO places (id, seq, name, tier, blurb, category, kind, sprite, source, x, y, lng, lat, building)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      seq = excluded.seq, name = excluded.name, tier = excluded.tier, blurb = excluded.blurb,
      category = excluded.category, kind = excluded.kind, sprite = excluded.sprite, source = excluded.source,
      x = excluded.x, y = excluded.y, lng = excluded.lng, lat = excluded.lat, building = excluded.building
  `);

  places.forEach((place, index) => {
    upsert.run(
      place.id,
      index,
      place.name,
      place.tier,
      place.blurb,
      place.category,
      place.kind,
      place.sprite,
      place.source,
      place.x,
      place.y,
      place.lng,
      place.lat,
      place.building,
    );
  });

  // 文件里已经没有的地点要清掉（它的故事、到访会跟着级联删除）
  const keep = new Set(places.map((place) => place.id));
  const remove = db.prepare("DELETE FROM places WHERE id = ?");
  for (const existing of placesRepo.listPlaces(db)) {
    if (!keep.has(existing.id)) remove.run(existing.id);
  }
}

/**
 * 把地点表同步成 places.json 的内容：新增、更新、清掉文件里没有的。
 * 传空数组表示什么都没读到，这时不动库里的地点。
 */
export function syncPlaces(db: DatabaseSync, places: readonly PlaceInput[]): void {
  if (places.length === 0) return;
  withTransaction(db, () => writePlaces(db, places));
}

function writeContent(db: DatabaseSync, places: readonly PlaceInput[]): SeedReport {
  const report: SeedReport = { places: places.length, players: 0, stories: 0, autoStories: 0, letters: 0, skipped: [] };
  const placeByName = new Map(places.map((place) => [place.name, place]));

  SEED_SQUADS.forEach((squad, index) => {
    db.prepare(
      `INSERT INTO squads (id, name, motto, seq) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, motto = excluded.motto, seq = excluded.seq`,
    ).run(squad.id, squad.name, squad.motto, index);
  });

  SEED_PLAYERS.forEach((player, index) => {
    if (playersRepo.getPlayer(db, player.id)) return;
    const avatar = player.id === "me" ? DEFAULT_AVATAR : avatarFor(player.id);
    playersRepo.insertPlayer(db, {
      id: player.id,
      name: player.name,
      look: avatar.look,
      tone: avatar.tone,
      item: avatar.item,
      squadId: player.squadId,
      titlePlaceId: "",
      currentPlaceId: null,
      demo: player.demo,
      createdAt: seedTime(index),
    });
    report.players += 1;
  });

  const playerNames = new Map(SEED_PLAYERS.map((player) => [player.id, player.name]));
  const perPlace = new Map<string, number>();
  const insertStory = (story: Story, baseLikes: number) => {
    if (storiesRepo.hasStory(db, story.id)) return;
    storiesRepo.insertStory(db, story, baseLikes);
  };

  SEED_STORIES.forEach((seed, index) => {
    const place = placeByName.get(seed.placeName);
    if (!place) {
      report.skipped.push(`故事 ${seed.id}（${seed.placeName}）`);
      return;
    }
    if ((perPlace.get(place.id) ?? 0) >= MAX_SEED_STORIES_PER_PLACE) {
      report.skipped.push(`故事 ${seed.id}（${seed.placeName} 已有 ${MAX_SEED_STORIES_PER_PLACE} 条）`);
      return;
    }
    const author = playerNames.get(seed.authorId) ?? seed.authorId;
    insertStory(
      {
        id: seed.id,
        placeId: place.id,
        authorId: seed.authorId,
        author,
        title: seed.title,
        body: seed.body,
        image: seed.image ?? "",
        likes: seed.likes,
        createdAt: seedTime(1000 + index * 60),
      },
      seed.likes,
    );
    perPlace.set(place.id, (perPlace.get(place.id) ?? 0) + 1);
    report.stories += 1;
  });

  // 高优先级地点没有示例故事时补一条，署名和点赞数按地点 id 定下来
  places
    .filter((place) => place.tier === 1 && !perPlace.has(place.id))
    .forEach((place, index) => {
      const authorId = AUTO_STORY_AUTHORS[stablePick(place.id, AUTO_STORY_AUTHORS.length)];
      const author = playerNames.get(authorId) ?? authorId;
      const body = place.blurb.trim() || `在${place.name}坐了一会儿，记下今天的天气。`;
      const likes = 1 + stablePick(`${place.id}:likes`, 6);
      const titleTemplates = [
        `在${place.name}的半天`,
        `路过${place.name}`,
        `${place.name}门口的风`,
        `把${place.name}装进口袋`,
        `${place.name}的傍晚`,
        `今天也在${place.name}`,
      ];
      const title = titleTemplates[stablePick(`${place.id}:title`, titleTemplates.length)];
      insertStory(
        {
          id: `seed-auto-${place.id}`,
          placeId: place.id,
          authorId,
          author,
          title: title.slice(0, STORY_TITLE_MAX),
          body: body.slice(0, STORY_BODY_MAX),
          image: AUTO_STORY_IMAGES.get(place.name) ?? "",
          likes,
          createdAt: seedTime(100000 + index * 60),
        },
        likes,
      );
      report.autoStories += 1;
    });

  SEED_LETTERS.forEach((letter, index) => {
    const place = placeByName.get(letter.placeName);
    if (!place) {
      report.skipped.push(`信件 ${letter.id}（${letter.placeName}）`);
      return;
    }
    const result = db
      .prepare(
        `INSERT OR IGNORE INTO mail_letters (id, place_id, from_name, title, body, seq, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(letter.id, place.id, letter.fromName, letter.title, letter.body, index, seedTime(200000 + index * 60));
    if (result.changes > 0) report.letters += 1;
  });

  const placesWithStories = storiesRepo.countStoriesByPlace(db);
  for (const place of places) {
    if (placesWithStories.has(place.id)) refreshOwner(db, place.id);
  }

  return report;
}

/** 只灌演示内容，不动地点表 */
export function seedContent(db: DatabaseSync, places: readonly PlaceInput[]): SeedReport {
  if (places.length === 0) return { places: 0, players: 0, stories: 0, autoStories: 0, letters: 0, skipped: [] };
  return withTransaction(db, () => writeContent(db, places));
}

/** 同步地点表并灌演示内容 */
export function seedDatabase(db: DatabaseSync, places: readonly PlaceInput[]): SeedReport {
  if (places.length === 0) return { places: 0, players: 0, stories: 0, autoStories: 0, letters: 0, skipped: [] };
  return withTransaction(db, () => {
    writePlaces(db, places);
    return writeContent(db, places);
  });
}
