# Reasoning Merge

[中文](https://github.com/zhourenke/dsh-reasoning-merge/blob/main/README.md)

This DeepSeek Harness (DSH) plugin merges adjacent **Think** blocks as a model response streams in. Expand one block to read the segments in order, separated by a blank line.

- **Before:** `Think A` → `Think B` → `Tool call` → `Think C`
- **After:** `Think A and B` → `Tool call` → `Think C`

Answer text or a tool call keeps the surrounding blocks separate. The plugin never merges reasoning across model calls, even within the same turn.

It makes no extra model requests and leaves the answer text, tool calls, and usage counts unchanged.

## Install and enable

Tested with v0.3.0-rc.2 (December 2026).

**Web:** Open **Plugins → Add plugin**, paste the address below, and select **Install**. If prompted, select **Enable now**.

```text
https://github.com/zhourenke/dsh-reasoning-merge
```

**Command line:** If you have the `dsh` CLI, you can install the plugin in the `web` profile instead:

```sh
dsh plugin --profile web add "github:zhourenke/dsh-reasoning-merge"
```

Open **Plugins → Reasoning Merge** and check for **Running** under **Components**. No configuration is needed.

**Check the result:** Send a new message to a model that previously showed several **Think** blocks in a row. Expand **Think** to see the adjacent segments together. If the model returns only one reasoning segment or none at all, you won’t see a change.

## Disable or uninstall

To disable the plugin, turn off the switch on the **Reasoning Merge** page. To remove it, select **Uninstall** or run:

```sh
dsh plugin --profile web remove @zhourenke/dsh-reasoning-merge
```

The plugin only processes new replies. It leaves earlier replies untouched, and disabling or uninstalling it won’t split blocks already saved together.

[MIT License](https://github.com/zhourenke/dsh-reasoning-merge/blob/main/LICENSE)
