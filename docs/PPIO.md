# PPIO 赞助额度接入

黑客松赞助商 PPIO 提供模型 API 额度，用于本仓库的开发调用。这不是终端日常默认模型，也不等于选题已经锁定。

## 在本机怎么调用

William 的 Mac 已配好独立 profile `ppio`。终端默认的 `claude` 仍是 GLM-5.3，不要改成这份额度。个人 MiniMax 订阅走另一个 profile `minimax`，与本额度分开，不要混用。

在本仓库目录下启动：

```bash
claude-ppio
# 或
~/.claude/claude-with.sh ppio
```

- 主模型（OPUS / SONNET）：`minimax/minimax-m4`
- 小活（HAIKU）：`deepseek/deepseek-v4.1-flash`
- 接口：`https://api.ppio.com/anthropic`

密钥只存放在本机 `~/.claude/model-configs.json` 的 `ppio` profile（字段名 `ANTHROPIC_AUTH_TOKEN`）。不要把密钥写入仓库、commit、PR、示例环境文件或聊天记录。

其他同学的电脑不会自动带上这份密钥。若要用同一额度，向 William 要本机配置方式，不要把密钥贴进仓库。

## 验证

2026-12-07（Asia/Shanghai）已在本机用 `~/.claude/claude-with.sh ppio -p` 验证：主模型与小活的最小调用均正常返回。
