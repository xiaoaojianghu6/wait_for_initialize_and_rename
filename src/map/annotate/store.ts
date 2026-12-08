import { join } from "node:path";
import { JsonStore } from "@/core/store";
import type { Annotation } from "./schema";

const store = new JsonStore<Annotation[]>(
  join(process.cwd(), "campus/annotations.json"),
  [],
);

export function listAnnotations(): Annotation[] {
  return store.read();
}

export function addAnnotation(a: Annotation): Annotation {
  const all = store.read();
  all.push(a);
  store.write(all);
  return a;
}

export function removeAnnotation(id: string): boolean {
  const all = store.read();
  const next = all.filter((a) => a.id !== id);
  if (next.length === all.length) return false;
  store.write(next);
  return true;
}

/** 有人确认「这条标得对」。达到阈值可以转成可信数据 */
export function confirmAnnotation(id: string): Annotation | null {
  const all = store.read();
  const hit = all.find((a) => a.id === id);
  if (!hit) return null;
  hit.confirmations += 1;
  store.write(all);
  return hit;
}
