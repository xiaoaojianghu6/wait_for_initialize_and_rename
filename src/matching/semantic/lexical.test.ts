import assert from "node:assert/strict";
import { test } from "node:test";
import { lexicalSimilarity, tokenize } from "./lexical";

test("完全相同的文本相似度是 1", () => {
  assert.equal(lexicalSimilarity("周六下午看电影", "周六下午看电影"), 1);
});

test("空文本相似度是 0", () => {
  assert.equal(lexicalSimilarity("", "看电影"), 0);
  assert.equal(lexicalSimilarity("看电影", ""), 0);
  assert.equal(lexicalSimilarity("的了吗", "的了吗"), 0, "全是虚词等于没内容");
});

test("有共同内容的文本相似度在 0 和 1 之间", () => {
  const sim = lexicalSimilarity("周六下午看《寻梦环游记》，看完去吃火锅", "想找人一起看《寻梦环游记》");
  assert.ok(sim > 0.2 && sim < 1, `实际 ${sim}`);
});

test("不相干的文本相似度接近 0", () => {
  const sim = lexicalSimilarity("在东九楼捡到一把黑色雨伞", "有没有一起自习的地方");
  assert.ok(sim < 0.1, `实际 ${sim}`);
});

test("对称", () => {
  const a = "每周两次打羽毛球，找固定搭子";
  const b = "羽毛球老手，缺固定搭子";
  assert.equal(lexicalSimilarity(a, b), lexicalSimilarity(b, a));
});

test("同词不同意的文本会被判成相似——这是词面相似的固有局限", () => {
  // 「找人看电影」和「招人看电影」只差一个字，词面相似度高但意思相反。
  // 界面必须如实标注它不是语义理解。
  const sim = lexicalSimilarity("我找人看电影", "我招人看电影");
  assert.ok(sim > 0.8, `实际 ${sim}`);
});

test("结果确定：同样的输入永远同样的输出", () => {
  const a = "周六下午看电影";
  const b = "想找人一起看电影";
  assert.equal(lexicalSimilarity(a, b), lexicalSimilarity(a, b));
});

test("切词：中文取二元组和单字，英文数字整词", () => {
  const tokens = tokenize("打羽毛球 bwf 3");
  assert.equal(tokens.get("b:羽毛"), 1);
  assert.equal(tokens.get("c:羽"), 0.5);
  assert.equal(tokens.get("w:bwf"), 1);
  assert.equal(tokens.get("w:3"), 1);
  assert.equal(tokens.has("c:的"), false, "虚词不进 token");
});
