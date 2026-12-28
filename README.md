# 思考块合并

[English](https://github.com/zhourenke/dsh-reasoning-merge/blob/main/README.en.md)

在 DeepSeek Harness（DSH）中，将同一次回复里相邻的「思考」块合并为一个。各段内容按原顺序实时显示，段间用空行分隔，展开一次即可读完。

插件不会额外调用模型，也不改变回复正文、工具调用或用量统计。

## 安装与验证

在 DSH 侧栏打开 **插件 → 添加插件**，输入 `github:zhourenke/dsh-reasoning-merge`，点击 **安装**，按提示选择 **立即启用**。

也可以在终端安装（需要 `dsh`、`pnpm` 和 Git）。下文以 `web` 为例，使用其他 profile 时请替换命令中的 `web`。

```sh
dsh plugin --profile web add "github:zhourenke/dsh-reasoning-merge"
```

在 **插件 → 已安装** 中打开 **思考块合并**。如果 **包含的组件** 下显示 **运行中**，说明插件已启用，无需配置。

选择一个会分段返回思考内容的模型，发送一条消息。展开回复中的「思考」，原本相邻的几段应显示在同一块里。如果模型只返回一段思考或不返回思考，界面不会有变化。

**为什么还会看到多个「思考」块？** 一轮对话可能多次调用模型，每次调用的思考分别显示。同一次调用中，如果两段思考之间有正文或工具调用，或者模型交替输出两段思考，它们也会分开显示。

- 合并前：`思考 A` → `思考 B` → `工具调用` → `思考 C`
- 合并后：`思考 A、B` → `工具调用` → `思考 C`

## 停用或卸载

在 **插件 → 已安装** 中打开 **思考块合并**，关闭开关可暂停合并，选择 **卸载** 可移除插件。也可以在终端卸载：

```sh
dsh plugin --profile web remove "@zhourenke/dsh-reasoning-merge"
```

插件只处理新回复。启用前的记录保持原样，停用或卸载也不会拆开已合并的「思考」块。

## DSH 兼容性

在 v0.4.0-rc.1（2026-12）下测试通过。

## 许可证

本版本采用 [MIT + No Capture License (MITNC-1.1)](https://github.com/zhourenke/dsh-reasoning-merge/blob/main/LICENSE)。这是源码可用许可证，允许非排除方在遵守条款的前提下商用。

最后一个以 [MIT](https://github.com/zhourenke/dsh-reasoning-merge/blob/6b81bee9bf6114a83d3b15d38474a12b03db8718/LICENSE) 许可证发布的版本是提交 [`6b81bee9bf61`](https://github.com/zhourenke/dsh-reasoning-merge/commit/6b81bee9bf6114a83d3b15d38474a12b03db8718)。此前已授予的 MIT 许可不受影响。
