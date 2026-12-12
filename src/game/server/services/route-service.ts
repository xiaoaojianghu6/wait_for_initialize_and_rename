/**
 * 路线服务：把两个地点交给校园路网规划，返回给前端画线用。
 *
 * 寻路本身复用 src/map/graph（最近节点吸附 + A*），这里只负责把地点 id 换成经纬度、
 * 把「走不通」翻译成统一的领域错误。
 */

import type { DatabaseSync } from "node:sqlite";
import { planRoute } from "../../../map/graph/load";
import { ErrorCode, GameError } from "../../domain/errors";
import { isValidLngLat } from "../../domain/geo";
import { getGameDatabase } from "../db";
import { getPlace } from "../repos/places";

export type RouteView = {
  meters: number;
  minutes: number;
  /** 路线坐标 [lng, lat][] */
  coords: [number, number][];
};

function plan(db: DatabaseSync, from: [number, number], toId: string): RouteView {
  const to = getPlace(db, toId);
  if (!to) throw new GameError(ErrorCode.PLACE_NOT_FOUND, "找不到终点", 404);

  const result = planRoute(from, [to.lng, to.lat], "walk");
  if (!result) throw new GameError(ErrorCode.ROUTE_NOT_FOUND, "这两个地点之间走不通", 404);

  return { meters: Math.round(result.meters), minutes: Math.round(result.minutes), coords: result.coords };
}

/** 从一个地点走到另一个地点 */
export function planRouteBetween(db: DatabaseSync, fromId: string, toId: string): RouteView {
  const from = getPlace(db, fromId);
  if (!from) throw new GameError(ErrorCode.PLACE_NOT_FOUND, "找不到起点", 404);
  return plan(db, [from.lng, from.lat], toId);
}

/** 从设备的实时位置走到一个地点 */
export function planRouteFromPoint(from: [number, number], toId: string): RouteView {
  if (!isValidLngLat(from[0], from[1])) throw new GameError(ErrorCode.VALIDATION_ERROR, "起点坐标无效");
  return plan(getGameDatabase().db, from, toId);
}
