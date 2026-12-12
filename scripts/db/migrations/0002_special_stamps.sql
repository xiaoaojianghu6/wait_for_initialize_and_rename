-- 天气限定章：同一玩家、同一天、同一种天气只盖一次
CREATE TABLE IF NOT EXISTS special_stamps (
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  art        TEXT NOT NULL,
  at         TEXT NOT NULL,
  PRIMARY KEY (player_id, day, kind)
);
