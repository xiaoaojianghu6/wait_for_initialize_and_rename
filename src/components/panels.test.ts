/**
 * 浮动面板不许溢出屏幕：凡是「绝对定位 + 表面色背景」的面板，必须带高度约束
 * （max-h-… 加 overflow-y-auto，或引用 PANEL_SCROLL / CARD_SCROLL 常量）。
 *
 * 这条检查来自一次真实翻车：开发者模式面板内容一多就超出屏幕顶部，
 * 里面的按钮点不到。写死一条测试，以后新加面板会被挡下来。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

/** 面板 = 同一行既绝对定位、又用 bg-surface 当底色的那层 div */
const LIMIT_HINTS = ["max-h-", "PANEL_SCROLL", "CARD_SCROLL"];

test("浮动面板都要有高度上限，不能超出屏幕", () => {
  const files = [...walk(join(ROOT, "src/components")), ...walk(join(ROOT, "src/app"))];
  const offenders: string[] = [];
  for (const file of files) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (!line.includes("className")) return;
      if (!line.includes("absolute")) return;
      if (!line.includes("bg-surface")) return;
      if (line.includes("bg-surface/")) return; // 半透明浮层（读数、提示）不是面板
      const guarded = LIMIT_HINTS.some((h) => line.includes(h));
      if (!guarded) offenders.push(`${relative(ROOT, file)}:${i + 1}`);
    });
  }
  assert.deepEqual(
    offenders,
    [],
    `这些浮动面板没有高度上限，内容多了会溢出屏幕：\n${offenders.join("\n")}`,
  );
});
