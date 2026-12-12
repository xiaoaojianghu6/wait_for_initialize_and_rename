# 冰岩适配器（以后接这里）

这一轮没有做冰岩相关接口：账号 `/v1/me`、课表、羽球、热点都还没接。
目录先占位，等真实账号绑定时再往这里放代码。

## 现有能力

`src/bingyan/client.ts` 已经封装好冰岩开放平台：

- 进程内缓存，TTL 五分钟（`TTL_MS = 5 * 60 * 1000`）
- 没有 `BINGYAN_API_KEY`、接口非 2xx 或请求异常时返回 `null`，8 秒超时
- 导出 `profile`、`scheduleDays`、`badmintonMatches`、`hotPosts`、`hasKey`

## 以后怎么接

1. 在本目录写一个适配器，把 `src/bingyan/client.ts` 的返回形状转成游戏领域类型，
   只依赖 `client.ts`，不直接发请求。
2. 在 `src/game/server/services/` 里加一个 `bingyan-service.ts`，由它调用适配器；
   路由仍然只做「校验 → 调服务 → 统一响应」。
3. 缓存沿用 `client.ts` 里现成的五分钟缓存，不要在适配器里另起一套。
4. 失败降级：冰岩接口返回 `null` 时给前端一个可用的空状态（比如空课表），
   不要让游戏首屏因为外部接口挂掉而报错。
5. 账号绑定：一个冰岩 key 只能读一个账号，所以身份会从「演示身份切换」换成
   「key → 账号 → 玩家」。那时候只需要改 `src/game/server/session.ts` 里解析当前玩家的地方，
   路由和服务都不用动。
