// Run the installed CLI in a disposable profile. No Web listener or provider credentials.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import manifest from '../package.json' with { type: 'json' }

const cli = process.env.DSH_INSTALL_DIR
assert.ok(cli, 'Set DSH_INSTALL_DIR to the installed @deepseek-ai/dsh package directory')
const host = createRequire(join(cli, 'package.json'))
const load = name => import(pathToFileURL(host.resolve('@deepseek-ai/' + name)))
const runtime = host('./package.json')
assert.equal(runtime.name, '@deepseek-ai/dsh')
assert.equal(runtime.version, manifest.devDependencies['@deepseek-ai/dsh-llm'])
assert.equal(host('@deepseek-ai/cordis/package.json').version, manifest.devDependencies['@deepseek-ai/cordis'])

const reasoning = text => ({ type: 'reasoning', text })
const tool = { type: 'tool-call', id: 't', name: 'probe', arguments: '{}' }
const blocks = [reasoning('A'), reasoning('B'), tool, reasoning('C')]
const usage = { inputTokens: 10, outputTokens: 5, reasoningTokens: 3 }
const replay = { response: { id: 'probe' }, blocks: blocks.map(block => block.type) }

async function check(ctx) {
  const { LlmAdapter, AssistantStreamAccumulator, assembleAssistantStream, expandAssistantStream } = await load('dsh-llm')
  class Probe extends LlmAdapter {
    async resolveModel(provider, model) { return { provider, id: model, name: model } }
    async *stream() {
      for (const [index, block] of blocks.entries()) {
        yield { type: 'block-start', index, blockType: block.type }
        if (block.type === 'reasoning') yield { type: 'reasoning-delta', index, text: block.text }
        else yield { type: 'tool-call-delta', index, id: block.id, name: block.name, argumentsDelta: block.arguments }
        yield { type: 'block-end', index, block }
      }
      yield { type: 'usage', usage }
      yield { type: 'finish', reason: { kind: 'tool-calls' }, replayState: replay, requestId: 'req' }
    }
  }

  async function verify(enabled) {
    const chunks = await Array.fromAsync(ctx.llm.stream({
      provider: 'merge-probe', model: 'probe', messages: [{ role: 'user', content: [{ type: 'text', text: 'test' }] }],
    }))
    const accumulator = new AssistantStreamAccumulator()
    chunks.forEach((chunk, time) => accumulator.push({ time, chunk }))
    const records = accumulator.snapshot()
    assert.deepEqual(expandAssistantStream(records).map(item => item.chunk), chunks)
    const result = assembleAssistantStream(records)
    assert.deepEqual(result.blocks(), enabled ? [reasoning('A\n\nB'), tool, reasoning('C')] : blocks)
    assert.deepEqual(result.usage, usage)
    assert.deepEqual(result.finish, { kind: 'tool-calls' })
    assert.equal(chunks.at(-1).requestId, 'req')
    assert.deepEqual(result.replayState, enabled ? { response: replay.response } : replay)
    console.log(`PASS: ${enabled ? 'merged' : 'unmodified'} stream, tool boundary, usage and replay`)
  }

  const dispose = ctx.llm.registerAdapter(['merge-probe'], new Probe())
  try {
    await verify(true)
    for (const enabled of [false, true]) {
      const change = await ctx.pluginManager.setBundleEnabled(manifest.name, enabled)
      assert.equal(change.application, 'applied', JSON.stringify(change))
      await verify(enabled)
    }
  } finally {
    dispose()
  }
}

const home = mkdtempDisposableSync(join(tmpdir(), 'dsh-reasoning-merge-'))
try {
  const profile = 'merge-check'
  const dir = join(home.path, 'profiles', profile)
  Object.assign(process.env, { DSH_HOME: home.path, DSH_PROFILE: profile, DSH_PROFILE_DIR: dir, DSH_TELEMETRY_DISABLED: '1' })
  const link = join(dir, 'node_modules', manifest.name)
  mkdirSync(dirname(link), { recursive: true })
  symlinkSync(dirname(import.meta.dirname), link, 'junction')
  const pkg = join(dir, 'package.json')
  const bundles = ['@deepseek-ai/dsh-base', manifest.name]
  writeFileSync(pkg, JSON.stringify({ name: 'dsh-profile-merge-check', private: true, dsh: { profile: { bundles } } }))

  const { runProfile } = await import(pathToFileURL(join(cli, 'lib/profile-boot.js')))
  const { evaluatePluginCompatibility, loadLayeredEnv, readPluginMeta } = await load('dsh-app-boot')
  assert.equal(evaluatePluginCompatibility(manifest), undefined)
  const meta = readPluginMeta(manifest.name, pathToFileURL(pkg).href)
  assert.ok(meta?.icon && meta.title?.zh && meta.title.en && meta.description?.zh && meta.description.en && !meta.error, meta?.error)
  console.log(`PASS: DSH ${runtime.version} accepts ${manifest.name}@${manifest.version}, icon and translations`)
  const { ctx, shutdown } = await runProfile({ environment: loadLayeredEnv('dsh', home.path), profile, patchFiles: [], args: [] })
  try {
    await check(ctx)
  } finally {
    await shutdown.shutdown(0)
  }
} finally {
  home.remove()
}
