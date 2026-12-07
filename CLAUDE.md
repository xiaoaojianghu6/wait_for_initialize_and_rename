# Claude Code

遵循根目录 `AGENTS.md`。法则全文在 `law/INFOSEMON.md`。开工读什么、什么时候可以跳过，见 `AGENTS.md`。

改文件前确认当前分支不是 `main`；在 `main` 上先 `git checkout -b feat/<短名>`。

决策变了才改包。领目录只改租约文件。一切提交走功能分支 + PR；不要推 `main`。拦坏包的是 PR 上的 `pheromone-check`，不要要求用户装本地 hook。

设计/UI 变更遵守 `law/UPLOAD.md`。
