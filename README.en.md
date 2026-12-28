# Reasoning Merge

[中文](https://github.com/zhourenke/dsh-reasoning-merge/blob/main/README.md)

Merge consecutive **Think** blocks in a single DeepSeek Harness (DSH) response. The segments stream in order, separated by a blank line. Expand one block to read them all.

The plugin makes no extra model requests and leaves the answer text, tool calls, and usage counts unchanged.

## Install and verify

In the DSH sidebar, open **Plugins → Add plugin**, enter `github:zhourenke/dsh-reasoning-merge`, and select **Install**. If prompted, select **Enable now**.

You can also install from a terminal with `dsh`, `pnpm`, and Git. The commands below use the `web` profile. If you use another profile, replace `web` with its name.

```sh
dsh plugin --profile web add "github:zhourenke/dsh-reasoning-merge"
```

Open **Plugins → Installed → Reasoning Merge**. If you see **Running** under **Components**, the plugin is active. No configuration is needed.

Send a new message to a model that previously showed several **Think** blocks in a row. Expand **Think** in the new reply to see the adjacent segments together. If the model returns only one reasoning segment or none at all, you won’t see a change.

**Why do I still see several Think blocks?** A single turn can involve multiple model calls. The plugin keeps reasoning from different calls separate. Within one call, blocks stay separate if the model streams them in parallel or puts answer text or a tool call between them.

- Before: `Think A` → `Think B` → `Tool call` → `Think C`
- After: `Think A and B` → `Tool call` → `Think C`

## Disable or uninstall

Open **Plugins → Installed → Reasoning Merge**. Turn off the switch to pause merging, or select **Uninstall** to remove the plugin. You can also uninstall it from a terminal:

```sh
dsh plugin --profile web remove "@zhourenke/dsh-reasoning-merge"
```

The plugin only processes new replies. Enabling it leaves earlier replies untouched, and disabling or uninstalling it won’t split blocks already saved together.

## DSH compatibility

Tested with v0.4.0-rc.1 (December 2026).

## License

This version uses the [MIT + No Capture License (MITNC-1.1)](https://github.com/zhourenke/dsh-reasoning-merge/blob/main/LICENSE). This source-available license permits commercial use by non-excluded parties under its terms.

Commit [`6b81bee9bf61`](https://github.com/zhourenke/dsh-reasoning-merge/commit/6b81bee9bf6114a83d3b15d38474a12b03db8718) was the last version published under the [MIT](https://github.com/zhourenke/dsh-reasoning-merge/blob/6b81bee9bf6114a83d3b15d38474a12b03db8718/LICENSE) license. Existing MIT grants remain unchanged.
