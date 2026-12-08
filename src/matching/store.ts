import { join } from "node:path";
import { JsonStore } from "@/core/store";
import type { Item } from "./item";

const store = new JsonStore<Item[]>(join(process.cwd(), "campus/items.json"), []);

export function listItems(scene?: string): Item[] {
  const all = store.read();
  return scene ? all.filter((i) => i.scene === scene) : all;
}

export function getItem(id: string): Item | null {
  return store.read().find((i) => i.id === id) ?? null;
}

export function addItem(item: Item): Item {
  const all = store.read();
  all.push(item);
  store.write(all);
  return item;
}

export function setItemState(id: string, state: Item["state"]): Item | null {
  const all = store.read();
  const hit = all.find((i) => i.id === id);
  if (!hit) return null;
  hit.state = state;
  store.write(all);
  return hit;
}
