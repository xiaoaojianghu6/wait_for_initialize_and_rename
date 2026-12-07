import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildAdjacency, route, type Graph } from "./route";

let graph: Graph | null = null;
let adj: ReturnType<typeof buildAdjacency> | null = null;

export function loadGraph(): { graph: Graph; adj: ReturnType<typeof buildAdjacency> } {
  if (!graph || !adj) {
    const path = join(process.cwd(), "campus/graph.json");
    graph = JSON.parse(readFileSync(path, "utf8")) as Graph;
    adj = buildAdjacency(graph);
  }
  return { graph, adj };
}

export function planRoute(from: [number, number], to: [number, number]) {
  const { graph: g, adj: a } = loadGraph();
  return route(g, a, from, to);
}
