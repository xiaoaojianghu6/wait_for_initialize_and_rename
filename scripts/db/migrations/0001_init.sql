-- 喻园邮差数据层：初始表结构
-- 约定：
--   * 点赞数 = stories.base_likes + story_likes 的行数（base_likes 只给种子故事用）
--   * 占领者放在 place_owners，点赞变化后由领域层重算
--   * 到访按 (玩家, 地点, 自然日) 去重，自然日是 Asia/Shanghai 的 YYYY-MM-DD
--   * 委托进度：progress 是已完成的步数，claimed=1 表示已领章

CREATE TABLE IF NOT EXISTS places (
  id        TEXT PRIMARY KEY,
  seq       INTEGER NOT NULL,
  name      TEXT NOT NULL,
  tier      INTEGER NOT NULL DEFAULT 2,
  blurb     TEXT NOT NULL DEFAULT '',
  category  TEXT NOT NULL DEFAULT '',
  kind      TEXT NOT NULL DEFAULT '',
  sprite    TEXT,
  source    TEXT NOT NULL DEFAULT '',
  x         REAL NOT NULL DEFAULT 0,
  y         REAL NOT NULL DEFAULT 0,
  lng       REAL NOT NULL DEFAULT 0,
  lat       REAL NOT NULL DEFAULT 0,
  building  TEXT
);

CREATE TABLE IF NOT EXISTS squads (
  id     TEXT PRIMARY KEY,
  name   TEXT NOT NULL,
  motto  TEXT NOT NULL DEFAULT '',
  seq    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS players (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  look              TEXT NOT NULL,
  tone              TEXT NOT NULL,
  item              TEXT NOT NULL,
  squad_id          TEXT REFERENCES squads(id) ON DELETE SET NULL,
  title_place_id    TEXT NOT NULL DEFAULT '',
  current_place_id  TEXT REFERENCES places(id) ON DELETE SET NULL,
  demo              INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stories (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT NOT NULL UNIQUE,
  place_id    TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  author_id   TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  author      TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  image       TEXT NOT NULL DEFAULT '',
  base_likes  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stories_place ON stories(place_id);
CREATE INDEX IF NOT EXISTS idx_stories_author ON stories(author_id);

CREATE TABLE IF NOT EXISTS story_likes (
  story_id   TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (story_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_story_likes_player ON story_likes(player_id);

CREATE TABLE IF NOT EXISTS place_owners (
  place_id  TEXT PRIMARY KEY REFERENCES places(id) ON DELETE CASCADE,
  story_id  TEXT NOT NULL UNIQUE REFERENCES stories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS visits (
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  place_id   TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  at         TEXT NOT NULL,
  kind       TEXT NOT NULL,
  PRIMARY KEY (player_id, place_id, day)
);

CREATE INDEX IF NOT EXISTS idx_visits_place ON visits(place_id);

CREATE TABLE IF NOT EXISTS achievements (
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  place_id   TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  at         TEXT NOT NULL,
  PRIMARY KEY (player_id, place_id)
);

CREATE TABLE IF NOT EXISTS quest_progress (
  player_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  quest_id     TEXT NOT NULL,
  progress     INTEGER NOT NULL DEFAULT 0,
  claimed      INTEGER NOT NULL DEFAULT 0,
  accepted_at  TEXT NOT NULL,
  claimed_at   TEXT,
  PRIMARY KEY (player_id, quest_id)
);

CREATE TABLE IF NOT EXISTS mail_letters (
  id          TEXT PRIMARY KEY,
  place_id    TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  from_name   TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  seq         INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_meta (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
