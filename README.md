# 思考块合并

[English](https://github.com/zhourenke/dsh-reasoning-merge/blob/main/README.en.md)

DeepSeek Harness（DSH）有时会在一次回复中连续显示多个「思考」块。插件将相邻的块实时合并，展开一次就能按原顺序读完，段间用空行分隔。

- **合并前**：`思考 A` → `思考 B` → `工具调用` → `思考 C`
- **合并后**：`思考 A、B` → `工具调用` → `思考 C`

正文或工具调用会隔开前后的思考。即使在同一轮对话中，不同模型调用的思考也不会合并。

插件不会额外调用模型，也不改变正文、工具调用或用量统计。

## 安装与启用

在 v0.3.0-rc.2（2026-12）下测试通过。

**Web**：打开 **插件 → 添加插件**，粘贴以下地址，点击 **安装**。如有提示，选择 **立即启用**。

```text
https://github.com/zhourenke/dsh-reasoning-merge
```

**命令行**：如已安装 `dsh`，也可以直接安装到 `web` profile：

```sh
dsh plugin --profile web add "github:zhourenke/dsh-reasoning-merge"
```

打开 **插件 → 思考块合并**，确认 **包含的组件** 下显示 **运行中**。无需配置。

**验证效果**：选用曾连续显示多个「思考」块的模型，发送新消息。展开「思考」，相邻的几段应出现在同一块里。模型没有返回思考或只返回一段时，看不出变化。

## 停用或卸载

在 **思考块合并** 详情页关闭开关即可停用。要移除插件，点击 **卸载**，或在终端运行：

```sh
dsh plugin --profile web remove @zhourenke/dsh-reasoning-merge
```

插件只处理新回复。启用前的记录不会改写，停用或卸载也不会拆开已经合并的「思考」块。

[MIT 许可证](https://github.com/zhourenke/dsh-reasoning-merge/blob/main/LICENSE)
