import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeTag, normalizeTags, tagLabel, TAXONOMY } from "./taxonomy";

test("标签 ID 唯一，分类彼此分离，父分类存在", () => {
  const ids = new Set(TAXONOMY.map(t => t.id));
  assert.equal(ids.size, TAXONOMY.length);
  for (const t of TAXONOMY) {
    assert.ok(t.id.startsWith(t.kind + ":"));
    if (t.parentId) assert.ok(ids.has(t.parentId), `${t.id} 的父分类不存在`);
  }
  assert.notEqual(normalizeTag("摄影", "interest"), normalizeTag("摄影", "skill"));
  assert.notEqual(normalizeTag("摄影", "skill"), normalizeTag("摄影", "role"));
});

test("技能别名、大小写和全角字符归并为稳定 ID", () => {
  assert.deepEqual(normalizeTags(["ROS2", "ros 2", "ROS-2", "skill:ros2"], "skill"), ["skill:ros2"]);
  assert.deepEqual(normalizeTags(["C++", "cpp", "Ｃ＋＋"], "skill"), ["skill:cpp"]);
  assert.equal(normalizeTag("看电影", "interest"), "interest:movie");
});

test("自定义标签可往返读取，大小写与重复输入被合并", () => {
  const id = normalizeTag("  URDF 建模  ", "skill");
  assert.equal(normalizeTag(id, "skill"), id);
  assert.equal(tagLabel(id), "urdf 建模");
  assert.deepEqual(normalizeTags(["URDF 建模", "urdf 建模", id], "skill"), [id]);
});

test("自定义 ID 不能绕过已有技能别名去重", () => {
  assert.deepEqual(normalizeTags(["ROS2", "custom:skill:ros2", "custom:skill:ros%202"], "skill"), ["skill:ros2"]);
});

test("分类混用和不合格标签拒绝，空输入保留为空", () => {
  assert.throws(() => normalizeTags(["interest:photography"], "skill"), /分类|标签/);
  assert.throws(() => normalizeTag("custom:role:摄影", "skill"), /分类|标签/);
  assert.throws(() => normalizeTag("x".repeat(41), "interest"), /40/);
  assert.throws(() => normalizeTags(["摄影", 123], "interest"), /标签/);
  assert.throws(() => normalizeTags(Array(21).fill("摄影"), "interest"), /20/);
  assert.deepEqual(normalizeTags(undefined, "interest"), []);
});
