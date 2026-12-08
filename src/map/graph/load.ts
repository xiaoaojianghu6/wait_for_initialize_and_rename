import { readCampusJson } from "@/core/campus-data";
import { buildAdjacency, route, type Graph, type TravelMode } from "./route";

export function loadGraph(): { graph: Graph; adj: ReturnType<typeof buildAdjacency> } {
  const graph = readCampusJson<Graph>("graph.json");
  return { graph, adj: buildAdjacency(graph) };
}

export function planRoute(
  from: [number, number],
  to: [number, number],
  mode: TravelMode = "walk",
) {
  const { graph, adj } = loadGraph();
  return route(graph, adj, from, to, mode);
}
