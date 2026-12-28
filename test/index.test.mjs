import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BlockAssembler } from '@deepseek-ai/dsh-llm'
import {
  apply,
  name,
  normalizeReasoningChunks,
  normalizeReasoningStream,
} from '../lib/index.js'

function start(index, blockType = 'reasoning') {
  return { type: 'block-start', index, blockType }
}

function reasoningDelta(index, text) {
  return { type: 'reasoning-delta', index, text }
}

function reasoningEnd(index, text) {
  return { type: 'block-end', index, block: { type: 'reasoning', text } }
}

function textStart(index) {
  return start(index, 'text')
}

function textDelta(index, text) {
  return { type: 'text-delta', index, text }
}

function textEnd(index, text) {
  return { type: 'block-end', index, block: { type: 'text', text } }
}

function toolStart(index) {
  return start(index, 'tool-call')
}

function toolDelta(index, id, name, argumentsDelta) {
  return { type: 'tool-call-delta', index, id, name, argumentsDelta }
}

function toolEnd(index, id, name, args) {
  return { type: 'block-end', index, block: { type: 'tool-call', id, name, arguments: args } }
}

function usage(inputTokens = 3) {
  return { type: 'usage', usage: { inputTokens, outputTokens: 2 } }
}

function finish(kind = 'stop', replayState) {
  return {
    type: 'finish',
    reason: { kind },
    ...(replayState === undefined ? {} : { replayState }),
  }
}

async function collect(iterable) {
  const output = []
  for await (const chunk of iterable) output.push(chunk)
  return output
}

function assemble(chunks) {
  const assembler = new BlockAssembler()
  for (const chunk of chunks) assembler.push(chunk)
  return assembler
}

function reasoningBlocks(chunks) {
  return assemble(chunks).blocks().filter((block) => block.type === 'reasoning')
}

test('exports the Host plugin contract', () => {
  assert.equal(name, 'dsh-reasoning-merge')
  assert.equal(typeof apply, 'function')
  assert.equal(typeof normalizeReasoningStream, 'function')
})

test('registers exactly one llm stream waterfall listener', () => {
  const registrations = []
  const ctx = {
    on(eventName, listener) {
      registrations.push({ eventName, listener })
      return () => true
    },
  }

  apply(ctx)

  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].eventName, 'llm/stream')
  assert.equal(typeof registrations[0].listener, 'function')
})

test('the registered listener merges reasoning across the provider stream', async () => {
  const registrations = []
  apply({
    on(eventName, listener) {
      registrations.push({ eventName, listener })
      return () => true
    },
  })
  const provider = (async function* () {
    yield start(0)
    yield reasoningDelta(0, 'A')
    yield reasoningEnd(0, 'A')
    yield start(1)
    yield reasoningDelta(1, 'B')
    yield reasoningEnd(1, 'B')
    yield finish()
  })()

  const output = await collect(registrations[0].listener({}, () => provider))

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'A\n\nB' }])
})

test('merges two complete consecutive reasoning blocks with one separator', () => {
  const input = [
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(1), reasoningDelta(1, 'B'), reasoningEnd(1, 'B'),
    finish(),
  ]
  const output = normalizeReasoningChunks(input)

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'A\n\nB' }])
  assert.equal(output.filter((chunk) => chunk.type === 'block-start' && chunk.blockType === 'reasoning').length, 1)
  assert.equal(output.filter((chunk) => chunk.type === 'block-end' && chunk.block.type === 'reasoning').length, 1)
  assert.equal(output.filter((chunk) => chunk.type === 'reasoning-delta').some((chunk) => chunk.text === '\n\n'), false)
})

test('preserves source order across three or more reasoning blocks', () => {
  const input = [
    start(4), reasoningDelta(4, 'A'), reasoningEnd(4, 'A'),
    start(8), reasoningDelta(8, 'B'), reasoningEnd(8, 'B'),
    start(12), reasoningDelta(12, 'C'), reasoningEnd(12, 'C'),
    finish(),
  ]

  assert.deepEqual(reasoningBlocks(normalizeReasoningChunks(input)), [{
    type: 'reasoning',
    text: 'A\n\nB\n\nC',
  }])
})

test('does not add separators between deltas of one source block', () => {
  const input = [
    start(0), reasoningDelta(0, 'A'), reasoningDelta(0, 'B'), reasoningEnd(0, 'AB'), finish(),
  ]
  const output = normalizeReasoningChunks(input)

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'AB' }])
  assert.deepEqual(
    output.filter((chunk) => chunk.type === 'reasoning-delta').map((chunk) => chunk.text),
    ['A', 'B'],
  )
})

test('empty reasoning blocks do not create an extra separator', () => {
  const input = [
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(1), reasoningDelta(1, ''), reasoningEnd(1, ''),
    start(2), reasoningDelta(2, 'B'), reasoningEnd(2, 'B'),
    finish(),
  ]

  assert.deepEqual(reasoningBlocks(normalizeReasoningChunks(input)), [{
    type: 'reasoning',
    text: 'A\n\nB',
  }])
})

test('buffers whitespace until a following source is known to be meaningful', () => {
  const input = [
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(1), reasoningDelta(1, ' '), reasoningDelta(1, 'B'), reasoningEnd(1, ' B'),
    finish(),
  ]
  const output = normalizeReasoningChunks(input)

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'A\n\n B' }])
  assert.deepEqual(
    output.filter((chunk) => chunk.type === 'reasoning-delta').map((chunk) => chunk.text),
    ['A', '\n\n B'],
  )
})

test('a source that never ended is closed instead of merged', () => {
  const viaStart = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'),
    start(7), reasoningDelta(7, 'B'), reasoningEnd(7, 'B'),
    finish(),
  ])
  const viaDelta = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'),
    reasoningDelta(9, 'B'), reasoningEnd(9, 'B'),
    finish(),
  ])

  for (const output of [viaStart, viaDelta]) {
    assert.deepEqual(reasoningBlocks(output), [
      { type: 'reasoning', text: 'A' },
      { type: 'reasoning', text: 'B' },
    ])
  }
})

test('interleaved reasoning indexes retain every delta and never merge across an overlap', () => {
  const input = [
    start(3), reasoningDelta(3, 'A'), start(8), reasoningDelta(8, 'X'),
    reasoningDelta(3, 'B'), reasoningDelta(8, 'Y'),
  ]
  for (const ends of [
    [reasoningEnd(3, 'AB'), reasoningEnd(8, 'XY')],
    [reasoningEnd(8, 'XY'), reasoningEnd(3, 'AB')],
  ]) {
    const output = normalizeReasoningChunks([...input, ...ends, finish()])
    assert.deepEqual(output.slice(0, input.length), input)
    assert.deepEqual(reasoningBlocks(output), [
      { type: 'reasoning', text: 'AB' },
      { type: 'reasoning', text: 'XY' },
    ])
  }
})

test('text and tool calls interrupt merging without closing a still-streaming source', () => {
  for (const boundary of [
    [textStart(4), textDelta(4, 'reply'), textEnd(4, 'reply')],
    [toolStart(4), toolDelta(4, 't', 'read', '{}'), toolEnd(4, 't', 'read', '{}')],
  ]) {
    const output = normalizeReasoningChunks([
      reasoningEnd(0, 'A'), start(1), reasoningDelta(1, 'B'), ...boundary,
      reasoningDelta(1, 'C'), reasoningEnd(1, 'BC'), reasoningEnd(5, 'D'), finish(),
    ])
    assert.deepEqual(assemble(output).blocks(), [
      { type: 'reasoning', text: 'A\n\nBC' }, boundary[2].block, { type: 'reasoning', text: 'D' },
    ])
    assert.deepEqual(output.filter(c => c.index === 4), boundary)
    assert.ok(output.some(c => c.type === 'reasoning-delta' && c.index === 0 && c.text === 'C'))
  }
})

test('the end supplies a missing suffix or replaces unsent whitespace before the next block', () => {
  const output = normalizeReasoningChunks([
    reasoningDelta(0, 'A'), reasoningEnd(0, 'AB'),
    reasoningDelta(1, ' '), reasoningEnd(1, ' C'),
    reasoningDelta(2, 'D'), reasoningEnd(2, 'DE'), finish(),
  ])
  const streamed = output.filter(c => c.type === 'reasoning-delta').map(c => c.text).join('')
  assert.equal(streamed, 'AB\n\n C\n\nDE')
  assert.equal(reasoningBlocks(output)[0].text, streamed)
})

test('a corrected block-end replaces provisional text without appending it twice', () => {
  const output = normalizeReasoningChunks([
    reasoningDelta(0, 'draft'), reasoningEnd(0, 'final'), reasoningEnd(1, 'next'), finish(),
  ])
  assert.deepEqual(output.filter(c => c.type === 'reasoning-delta').map(c => c.text), ['draft', '\n\nnext'])
  assert.equal(reasoningBlocks(output)[0].text, 'final\n\nnext')
})

test('a finish or EOF closes every incomplete source exactly once', () => {
  const partial = [reasoningDelta(0, 'A'), reasoningDelta(1, 'B'), reasoningDelta(0, 'C')]
  for (const terminal of [[], [finish()]]) {
    const output = normalizeReasoningChunks([...partial, ...terminal])
    assert.deepEqual(output.filter(c => c.type === 'block-end'), [reasoningEnd(0, 'AC'), reasoningEnd(1, 'B')])
    assert.deepEqual(output.filter(c => c.type === 'finish'), terminal)
  }
})

test('a source that carries its text only on the block-end still merges', () => {
  const output = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(1), reasoningEnd(1, 'X'),
    finish(),
  ])

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'A\n\nX' }])
  assert.deepEqual(
    output.filter((chunk) => chunk.type === 'reasoning-delta').map((chunk) => chunk.text),
    ['A', '\n\nX'],
  )
})

test('a whitespace-only source is emitted without a separator', () => {
  const output = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(1), reasoningDelta(1, ' '), reasoningEnd(1, ' '),
    finish(),
  ])

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'A ' }])
  assert.deepEqual(
    output.filter((chunk) => chunk.type === 'reasoning-delta').map((chunk) => chunk.text),
    ['A', ' '],
  )
})

test('an index that arrives without a start joins the group once the source ended', () => {
  const output = normalizeReasoningChunks([
    start(0), reasoningEnd(0, 'A'),
    reasoningDelta(9, 'B'), reasoningEnd(9, 'B'),
    finish(),
  ])

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'A\n\nB' }])
})

test('flushes reasoning before text and leaves text chunks unchanged', () => {
  const text = [textStart(5), textDelta(5, 'answer'), textEnd(5, 'answer')]
  const input = [start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'), ...text, finish()]
  const output = normalizeReasoningChunks(input)

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'A' }])
  assert.deepEqual(output.slice(-4), [...text, finish()])
  assert.deepEqual(assemble(output).blocks(), [
    { type: 'reasoning', text: 'A' },
    { type: 'text', text: 'answer' },
  ])
})

test('flushes reasoning before a tool call without changing tool payloads', () => {
  const tool = [
    toolStart(7),
    toolDelta(7, 'call-1', 'read_file', '{"path":"a"}'),
    toolEnd(7, 'call-1', 'read_file', '{"path":"a"}'),
  ]
  const output = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'inspect'), reasoningEnd(0, 'inspect'),
    ...tool,
    usage(), finish('tool-calls'),
  ])

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'inspect' }])
  assert.deepEqual(output.filter((chunk) => chunk.type === 'tool-call-delta'), [tool[1]])
  assert.deepEqual(output.filter((chunk) => chunk.type === 'block-end' && chunk.block.type === 'tool-call'), [tool[2]])
  assert.deepEqual(assemble(output).blocks(), [
    { type: 'reasoning', text: 'inspect' },
    { type: 'tool-call', id: 'call-1', name: 'read_file', arguments: '{"path":"a"}' },
  ])
})

test('reasoning after text starts a separate merge group', () => {
  const input = [
    start(0), reasoningDelta(0, 'before'), reasoningEnd(0, 'before'),
    textStart(2), textDelta(2, 'middle'), textEnd(2, 'middle'),
    start(4), reasoningDelta(4, 'after'), reasoningEnd(4, 'after'), finish(),
  ]

  assert.deepEqual(assemble(normalizeReasoningChunks(input)).blocks(), [
    { type: 'reasoning', text: 'before' },
    { type: 'text', text: 'middle' },
    { type: 'reasoning', text: 'after' },
  ])
})

test('supports delta-only and block-end-only reasoning', () => {
  const deltaOnly = normalizeReasoningChunks([
    reasoningDelta(3, 'delta-only'), finish(),
  ])
  const endOnly = normalizeReasoningChunks([
    reasoningEnd(6, 'end-only'), finish(),
  ])

  assert.deepEqual(reasoningBlocks(deltaOnly), [{ type: 'reasoning', text: 'delta-only' }])
  assert.deepEqual(reasoningBlocks(endOnly), [{ type: 'reasoning', text: 'end-only' }])
  assert.equal(deltaOnly[0].type, 'block-start')
  assert.equal(endOnly[0].type, 'block-start')
})

test('preserves usage and all finish reasons', () => {
  for (const reason of [
    { kind: 'stop' }, { kind: 'tool-calls' }, { kind: 'max-tokens', maxTokens: 256 },
    { kind: 'error', failure: { code: 'NETWORK', message: 'offline' } },
    { kind: 'aborted', failure: { code: 'ABORTED', message: 'cancelled' } },
  ]) {
    const input = [
      reasoningEnd(0, 'A'), reasoningEnd(1, 'B'), usage(11), { type: 'finish', reason },
    ]
    const output = normalizeReasoningChunks(input)
    assert.deepEqual(output.slice(-2), input.slice(-2))
  }
})

test('applies the replay policy only after a real merge', () => {
  const unchangedReplay = { response: { id: 'one' }, blocks: ['one'] }
  const noMerge = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'one'), reasoningEnd(0, 'one'), finish('stop', unchangedReplay),
  ])
  assert.deepEqual(noMerge.at(-1).replayState, unchangedReplay)

  const responseOnly = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(1), reasoningDelta(1, 'B'), reasoningEnd(1, 'B'),
    finish('stop', { response: { id: 'two' } }),
  ])
  assert.deepEqual(responseOnly.at(-1).replayState, { response: { id: 'two' } })

  const mergedReplay = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(1), reasoningDelta(1, 'B'), reasoningEnd(1, 'B'),
    { ...finish('stop', { response: { id: 'three' }, blocks: ['A', 'B'] }), requestId: 'req', traceId: 'trace' },
  ])
  assert.equal(mergedReplay.at(-1).requestId, 'req')
  assert.equal(mergedReplay.at(-1).traceId, 'trace')
  assert.deepEqual(mergedReplay.at(-1).replayState, { response: { id: 'three' } })

  const assembler = assemble(mergedReplay)
  assert.deepEqual(assembler.replayState, { response: { id: 'three' } })
})

test('late deltas after a closed source do not become merged content', () => {
  const output = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'kept'), reasoningEnd(0, 'kept'),
    reasoningDelta(0, 'late'), finish(),
  ])

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'kept' }])
  assert.equal(output.some((chunk) => chunk.type === 'reasoning-delta' && chunk.text === 'late'), false)
})

test('a repeated start, end, or delta for a closed index is dropped', () => {
  const output = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(0), reasoningDelta(0, 'late'), reasoningEnd(0, 'late'),
    start(5), reasoningDelta(5, 'C'), reasoningEnd(5, 'C'), reasoningEnd(5, 'C'),
    finish(),
  ])

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'A\n\nC' }])
  assert.equal(output.filter((chunk) => chunk.type === 'reasoning-delta').length, 2)
})

test('a repeated start for the still-open source keeps its deltas', () => {
  // The assembler keeps the first start for an index and ignores later ones, so a
  // provider that repeats the start of the block it is already streaming must not
  // cost that block its content: the repeated start is dropped, not treated as a
  // boundary that closes the index before the text arrives.
  const output = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'), start(0), reasoningDelta(0, 'B'), reasoningEnd(0, 'AB'),
    finish(),
  ])

  assert.deepEqual(reasoningBlocks(output), [{ type: 'reasoning', text: 'AB' }])
  assert.deepEqual(
    output.filter((chunk) => chunk.type === 'reasoning-delta').map((chunk) => chunk.text),
    ['A', 'B'],
  )
  assert.equal(output.filter((chunk) => chunk.type === 'block-start').length, 1)
})

test('concurrent calls stream independently before upstream finishes', async () => {
  const response = (label) => normalizeReasoningStream((async function* () {
    yield reasoningEnd(0, label)
    yield reasoningDelta(1, ' ')
    yield reasoningEnd(1, ' done')
    assert.fail('consumer should already have received both segments')
  })())
  const a = response('first')
  const b = response('second')
  for (const stream of [a, b]) assert.deepEqual((await stream.next()).value, start(0))
  assert.deepEqual((await a.next()).value, reasoningDelta(0, 'first'))
  assert.deepEqual((await b.next()).value, reasoningDelta(0, 'second'))
  for (const stream of [a, b]) {
    assert.deepEqual((await stream.next()).value, reasoningDelta(0, '\n\n done'))
    await stream.return()
  }
})

test('propagates upstream stream failures', async () => {
  const source = (async function* () {
    yield start(0)
    throw new Error('upstream failed')
  })()

  await assert.rejects(collect(normalizeReasoningStream(source)), /upstream failed/)
})

test('closes the upstream iterator on early consumer cancellation', async () => {
  let returns = 0
  let nextCalls = 0
  const source = {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          nextCalls++
          return { value: start(0), done: false }
        },
        async return() {
          returns++
          return { value: undefined, done: true }
        },
      }
    },
  }
  const iterator = normalizeReasoningStream(source)[Symbol.asyncIterator]()

  const first = await iterator.next()
  assert.deepEqual(first.value, start(0))
  await iterator.return()
  assert.equal(nextCalls, 1)
  assert.equal(returns, 1)
})

test('does not emit a synthetic end after early cancellation', async () => {
  const source = (async function* () {
    yield start(0)
    yield reasoningDelta(0, 'partial')
    yield finish()
  })()
  const iterator = normalizeReasoningStream(source)[Symbol.asyncIterator]()

  assert.deepEqual((await iterator.next()).value, start(0))
  await iterator.return()
  assert.deepEqual(await iterator.next(), { value: undefined, done: true })
})

test('streams a complete provider response through to its end', async () => {
  const input = [
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    textStart(2), textDelta(2, 'answer'), textEnd(2, 'answer'),
    usage(), finish(),
  ]
  const streamed = await collect(normalizeReasoningStream((async function* () {
    for (const chunk of input) yield chunk
  })()))

  assert.deepEqual(streamed, normalizeReasoningChunks(input))
  assert.deepEqual(assemble(streamed).blocks(), [
    { type: 'reasoning', text: 'A' },
    { type: 'text', text: 'answer' },
  ])
})

test('closes an open group when the input ends without a finish', () => {
  const closed = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
  ])
  const pending = normalizeReasoningChunks([
    start(0), reasoningDelta(0, 'A'), reasoningEnd(0, 'A'),
    start(1), reasoningDelta(1, ' '),
  ])

  assert.deepEqual(reasoningBlocks(closed), [{ type: 'reasoning', text: 'A' }])
  assert.equal(closed.at(-1).type, 'block-end')
  assert.equal(closed.at(-1).block.type, 'reasoning')
  assert.equal(closed.some((chunk) => chunk.type === 'finish'), false)

  assert.deepEqual(reasoningBlocks(pending), [{ type: 'reasoning', text: 'A ' }])
  assert.deepEqual(
    pending.filter((chunk) => chunk.type === 'reasoning-delta').map((chunk) => chunk.text),
    ['A', ' '],
  )
})

test('flushes the open group when the provider stream ends without a finish', async () => {
  const streamed = await collect(normalizeReasoningStream((async function* () {
    yield start(0)
    yield reasoningDelta(0, 'A')
    yield reasoningEnd(0, 'A')
  })()))

  assert.deepEqual(reasoningBlocks(streamed), [{ type: 'reasoning', text: 'A' }])
  assert.equal(streamed.at(-1).type, 'block-end')
  assert.equal(streamed.some((chunk) => chunk.type === 'finish'), false)
  assert.deepEqual(assemble(streamed).blocks(), [{ type: 'reasoning', text: 'A' }])
})

test('an upstream return() failure never masks a stream failure', async () => {
  const source = {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          throw new Error('stream failed')
        },
        async return() {
          throw new Error('return failed')
        },
      }
    },
  }

  await assert.rejects(collect(normalizeReasoningStream(source)), /stream failed/)
})

test('an upstream return() failure surfaces after early cancellation', async () => {
  const source = {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          return { value: start(0), done: false }
        },
        async return() {
          throw new Error('return failed')
        },
      }
    },
  }
  const iterator = normalizeReasoningStream(source)[Symbol.asyncIterator]()

  assert.deepEqual((await iterator.next()).value, start(0))
  await assert.rejects(iterator.return(), /return failed/)
})

test('peerDependencies and README compatibility declarations stay in step', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const dshPeers = Object.entries(manifest.peerDependencies ?? {})
    .filter(([name]) => name.startsWith('@deepseek-ai/dsh-'))
  assert.ok(dshPeers.length > 0, 'must declare dsh-* peerDependencies')

  const expectedRange = dshPeers[0][1]
  for (const [name, range] of dshPeers) {
    assert.equal(range, expectedRange, `${name} peer range must match other dsh-* packages`)
  }

  const peerVersions = expectedRange
    .split('||')
    .map((arm) => arm.trim().replace(/^\^/, ''))
    .sort()

  const readmeZh = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const zhMatches = [...readmeZh.matchAll(/在 v([0-9a-zA-Z.-]+)（\d{4}-\d{2}）下测试通过。/g)]
    .map((m) => m[1])
    .sort()
  assert.deepEqual(zhMatches, peerVersions, 'README.md compatibility lines must match peerDependencies baselines')

  const readmeEn = readFileSync(new URL('../README.en.md', import.meta.url), 'utf8')
  const enMatches = [...readmeEn.matchAll(/Tested with v([0-9a-zA-Z.-]+) \([A-Za-z]+ \d{4}\)\./g)]
    .map((m) => m[1])
    .sort()
  assert.deepEqual(enMatches, peerVersions, 'README.en.md compatibility lines must match peerDependencies baselines')
})
