# 上传与设计资产规则（Upload Law）

UI / 设计工作会产生大量背景配置与导出物。无规则时，下一棒 Agent 无法在没有原聊天的情况下复用。

## 1. 目录与真相源

| 路径 | 角色 | 可否提交 |
|------|------|----------|
| `design/source/` | **真相源**：Figma 导出说明、Penpot/Sketch 源、设计说明 Markdown | 小文件可提交；大二进制见下 |
| `design/tokens/` | **设计令牌真相源**（色板、字号、圆角、间距）。推荐 JSON/YAML | 必须提交 |
| `design/exports/` | 从真相源生成的切图、PDF、预览图 | 仅提交评审必需的小预览；大图用 Git LFS 或外链，并在包内留指针 |
| `src/` | 实现代码；实现中的 token 应**派生自** `design/tokens/`，不得另起一套无名色值 | 提交 |
| `product/flows/`、`product/prototypes/` | 可选的产品审阅图（流程、原型 / UI），不是设计令牌真相源 | 有图且体积合适再提交；体积限制同导出预览 |
| `*.fig` / 超大 PSD / 未压缩视频 | 默认**不**进 Git | 外链 + 在目标决策上下文 `evidence` 注明 |

不要把审阅图写进 `design/`，也不要把令牌真相源放进 `product/`。

## 2. 命名

- Token 文件：`design/tokens/<主题>.tokens.yaml`（或 `.json`）。
- 导出预览：`design/exports/<feature>-<yyyyMMdd>-<short>.png`。
- 背景/环境配置（若有）：`design/source/<feature>.env.example` 或 `design/source/<feature>.config.md`，**禁止**提交含密钥的真实 `.env`。

## 3. 每个设计相关包必须写清

在目标决策上下文中：

1. `evidence.files`：哪些是真相源（`role: exists`），哪些是生成物。
2. `decision`：为何改 token / 布局。
3. `next_agent.must_verify_against_code`：至少一项核对「实现是否仍引用旧色值/旧间距」（例如搜索硬编码 hex）。可以附上 `check`，未命中只警告。

改 `design/tokens/**` 时在 `leases.yaml` 加一条，做完删掉。这条路径在 `contracts.yaml` 的 watch 里，PR 里说一声。不要把租约写进决策包。

## 4. 体积与二进制

- 单文件建议 &lt; 2 MiB；超过则 LFS 或外链。
- 禁止提交 `node_modules/`、构建产物、`.DS_Store`、本地 IDE 私有状态。
- 生成物变更时：同 PR 更新 tokens 或注明「仅预览、token 未变」。

## 5. 背景配置文件（Agent 可复用的最低文档）

凡提交「只有原作者 Agent 懂」的配置，必须在同目录附 `README.md` 或在包内 `notes_for_humans` 写明：

- 用途（一句话）
- 输入 / 输出
- 如何重新生成
- 依赖的人机工具版本（如 Figma 插件名）
- 与 `design/tokens` 的关系

没有这五条，视为上传不合格，PR 应要求补齐。
