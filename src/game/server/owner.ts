/**
 * 占领者的重算：故事、点赞变了以后都要走这里，规则在领域层。
 */

import type { DatabaseSync } from "node:sqlite";
import { resolveOwner, sortStories } from "../domain/story";
import type { Story } from "../domain/types";
import { getOwnerStoryId, listStoriesByPlace, setOwner } from "./repos/stories";

export type OwnerChange = {
  /** 这次重算之前的占领者（只认属于这个地点且有点赞的故事） */
  previousOwner: Story | null;
  /** 重算之后的占领者 */
  owner: Story | null;
};

export function refreshOwner(db: DatabaseSync, placeId: string): OwnerChange {
  const stories = sortStories(listStoriesByPlace(db, placeId));
  const incumbentId = getOwnerStoryId(db, placeId);
  const previousOwner = incumbentId ? (stories.find((story) => story.id === incumbentId && story.likes > 0) ?? null) : null;
  const owner = resolveOwner(stories, incumbentId);
  setOwner(db, placeId, owner ? owner.id : null);
  return { previousOwner, owner };
}
