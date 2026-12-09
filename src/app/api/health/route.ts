import { noStoreResponse } from "@/core/http";

/**
 * 这个进程是谁。
 *
 * 两个窗口（地利 / 人和）共用同一套代码、各在各的 worktree，端口很容易撞车：
 * demo 脚本靠它确认「跑在端口上的到底是不是这个仓库的地利应用」，
 * 而不是随便一个 200 就当成自己的。
 */
export function GET() {
  return noStoreResponse({
    app: "dili",
    root: process.cwd().split("/").pop() ?? "",
  });
}
