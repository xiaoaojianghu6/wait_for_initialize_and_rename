import test from "node:test";
import assert from "node:assert/strict";
import { deleteScope } from "@/map/dev/edits";

test("界面说了只删点，就只删点", () => {
  assert.equal(deleteScope({ id: 170, kind: "point" }), "point");
});

test("界面说了删楼，就只删楼", () => {
  assert.equal(deleteScope({ id: "way/103495738", kind: "building" }), "building");
});

test("没给 kind 时按 id 形态猜：way/relation 是楼", () => {
  assert.equal(deleteScope({ id: "way/103495738" }), "building");
  assert.equal(deleteScope({ id: "relation/13705821" }), "building");
});

test("没给 kind 时纯数字是点——点删了不能把同名的楼一起带走", () => {
  assert.equal(deleteScope({ id: 170 }), "point");
  assert.equal(deleteScope({ id: "118" }), "point");
});

test("只给名字才回到点与楼一起，且要显式可见", () => {
  assert.equal(deleteScope({}), "both");
  assert.equal(deleteScope({ kind: undefined }), "both");
});
