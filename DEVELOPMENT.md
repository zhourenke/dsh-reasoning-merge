# 思考块合并：维护与验证

安装与使用见 [README.md](README.md)。通用的打包、版本编号和 profile 操作见工作区的 `PLUGIN_RELEASE_GUIDE.md`。

## 本地验证

```powershell
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm test
pnpm run check:host
pnpm pack --dry-run
```

- `pnpm test` 先编译，再由 `test/index.test.mjs` 加载 `lib/index.js`。修改源码时一并提交生成的 JavaScript 和类型声明。测试还会核对双语 README 的兼容性说明与 DSH peer 声明。
- `pnpm run check:host` 需要 `DSH_INSTALL_DIR` 指向 npm 版 `@deepseek-ai/dsh` 的包目录。脚本核对实际 CLI 与 Cordis 版本，在临时 `DSH_HOME` 下通过目录链接加载 `dsh-base` 和本插件。它不启动 Web 服务，不修改现用 profile，也不调用付费模型。
- `scripts/check-host.mjs` 只用探针替代模型适配器。它通过真实的 `ctx.llm.stream()` 发出同一组块，再用宿主的 `AssistantStreamAccumulator` 记录并还原。插件管理器依次停用和重新启用插件，确认同一输入在两种状态下的差异。
- 目录链接不能证明发布包包含全部文件。检查包内的 `lib/`、`cordis.patch.yml`、图标、语言文件和两份 README。

## DSH 0.4.0-rc.1

本插件只在 Host 的 `llm/stream` 上注册监听器，不注入服务，也没有浏览器入口。升级前的 `@deepseek-ai/dsh-llm` peer `^0.3.0-rc.2` 会让宿主跳过整个 bundle。本版使用 `^0.4.0-rc.1`，开发依赖与宿主的 `dsh-llm` 和 Cordis `4.3.0` 对齐。

升级时检查以下接口。

- `dsh-llm` 根入口仍声明 Cordis 的 `llm/stream` 事件并导出 `StreamChunk`。保留类型导入，以便 TypeScript 校验监听器签名。只有扩展 LLM 映射表时才需要在 `/types` 上合并声明。本插件没有扩展映射表，也没有使用 `ctx.on` 的旧布尔参数。
- `BlockAssembler` 按索引首次出现的顺序组装，`AssistantStreamAccumulator` 只压缩同一索引的连续增量。聊天界面的 `AssistantMarkdown` 仍为每个有内容的思考块渲染 `ReasoningRow`。如果以后宿主能在记录前合并不同索引的相邻思考块，先用停用对照确认是否仍需要本插件。

## 合并规则

每次模型调用使用独立状态。监听器只消费 `next()` 返回的流，不改写请求。判断效果要看每条回复的块顺序，不能按整个用户回合统计思考块数量。

```text
停用    A → B → 工具调用 → C
启用    A\n\nB → 工具调用 → C
```

- 只有按首次出现顺序排在最后、已经收到结束事件的思考块可以与下一段合并。合并组沿用首段索引。正文、工具调用或用量事件打断连续性，但不能提前关闭仍可能收到增量的索引。
- 不同索引可以交错返回。`open` 保存尚未结束的来源，`closed` 拦截已结束索引的重复事件。缺少开始事件时补发一次。正常流结束或收到 `finish` 时收尾，不凭空生成 `finish`。消费者提前取消时只关闭上游。
- 仅在两段含非空白字符的内容之间插入空行。后一段开头的空白暂存到首个有效字符或结束事件。以 `block-end` 的全文为准，能确定是补全时立即发出缺失的后缀，否则由最终块替换已展示的草稿。
- 没有合并时，原样传递 `finish`。实际合并后，原有 `replayState.blocks` 与输出不再一一对应，保留 `response` 和请求标识，不猜测或拼接适配器私有的块签名。需要完整块元数据的 DeepSeek Messages 和 pi-ai 适配器可能降级为普通历史回放。

## 核对 Web 开发挂载

当前开发挂载通过 `web` profile 的目录连接点指向本仓库，插件行来自包内的 `cordis.patch.yml`。保留本地忽略的 `.profile-before-web/` 作为挂载前记录。手工创建且未写入 `dependencies` 的连接点与包管理器安装不同，移除前须核对来源和连接点目标，不能删除仓库目录。

查看 `list_bundles` 中的版本、来源及错误，再用 `list_plugins` 确认 `include:dsh-reasoning-merge` 的 `fiberPhase` 为 `active`。仅有 `enabled: true` 表示保存了启用选择，不代表宿主已加载。
