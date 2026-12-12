-- 到访带定位：记录设备到地点的距离，以及是否核验为「人在现场」
ALTER TABLE visits ADD COLUMN geo_m INTEGER;
ALTER TABLE visits ADD COLUMN onsite INTEGER NOT NULL DEFAULT 0;
