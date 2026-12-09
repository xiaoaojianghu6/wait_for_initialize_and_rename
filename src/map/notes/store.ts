import { join } from "node:path";
import { JsonStore } from "@/core/store";
import type { Note } from "./aggregate";

const store = new JsonStore<Note[]>(join(process.cwd(), "campus/notes.json"), []);

export function listNotes(): Note[] {
  return store.read();
}

export function addNote(note: Note): Note {
  const all = store.read();
  all.push(note);
  store.write(all);
  return note;
}

/** 写错了撤掉（演示阶段谁都能撤，正式版要加权限） */
export function removeNote(id: string): boolean {
  const all = store.read();
  const next = all.filter((n) => n.id !== id);
  if (next.length === all.length) return false;
  store.write(next);
  return true;
}
