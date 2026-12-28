function delta(index, text) {
    return { type: 'reasoning-delta', index, text };
}
// Keep the first index for live output. Only the current source needs a draft:
// its authoritative block-end may extend or replace the streamed text.
class ReasoningGroup {
    index;
    text = '';
    hasContent = false;
    draft = '';
    sent = false;
    constructor(index) {
        this.index = index;
    }
    append(text, output) {
        if (!text)
            return;
        this.draft += text;
        if (!this.sent && this.hasContent) {
            // Wait for the first non-whitespace fragment before adding a separator.
            if (!/\S/.test(text))
                return;
            text = '\n\n' + this.draft;
        }
        output.push(delta(this.index, text));
        this.sent = true;
    }
    closeSource(output, text = this.draft) {
        const meaningful = /\S/.test(text);
        const separator = this.hasContent && meaningful ? '\n\n' : '';
        if (!this.sent) {
            if (text)
                output.push(delta(this.index, separator + text));
        }
        else if (text.length > this.draft.length && text.startsWith(this.draft)) {
            // Only an extension is safe to append. A correction replaces the draft at block-end.
            output.push(delta(this.index, text.slice(this.draft.length)));
        }
        this.text += separator + text;
        this.hasContent ||= meaningful;
        this.draft = '';
        this.sent = false;
    }
    end() {
        return { type: 'block-end', index: this.index, block: { type: 'reasoning', text: this.text } };
    }
}
class ReasoningNormalizer {
    open = new Map();
    closed = new Set();
    // Only the last block in first-seen order can grow into the next block.
    // Earlier blocks may still receive interleaved deltas until their own end.
    lastIndex;
    pending;
    merged = false;
    transform(chunk) {
        if (chunk.type === 'finish') {
            const output = this.drain();
            // Block metadata is opaque and no longer aligns after a merge.
            const replay = chunk.replayState;
            output.push(this.merged && replay?.blocks !== undefined
                ? { ...chunk, replayState: { response: replay.response } }
                : chunk);
            return output;
        }
        const output = [];
        if (chunk.type === 'block-start' && chunk.blockType === 'reasoning') {
            this.source(chunk.index, output);
        }
        else if (chunk.type === 'reasoning-delta') {
            this.source(chunk.index, output)?.append(chunk.text, output);
        }
        else if (chunk.type === 'block-end' && chunk.block.type === 'reasoning') {
            const group = this.source(chunk.index, output);
            if (!group)
                return output;
            group.closeSource(output, chunk.block.text);
            this.open.delete(chunk.index);
            this.closed.add(chunk.index);
            if (chunk.index === this.lastIndex)
                this.pending = group;
            else
                output.push(group.end());
        }
        else {
            this.breakRun(output);
            output.push(chunk);
        }
        return output;
    }
    // Starts, deltas and ends can all be the first event for an index.
    source(index, output) {
        if (this.closed.has(index))
            return;
        const existing = this.open.get(index);
        if (existing)
            return existing;
        const group = this.pending ?? new ReasoningGroup(index);
        if (this.pending) {
            this.pending = undefined;
            this.merged = true;
        }
        else {
            output.push({ type: 'block-start', index, blockType: 'reasoning' });
        }
        this.lastIndex = index;
        this.open.set(index, group);
        return group;
    }
    breakRun(output) {
        if (this.pending)
            output.push(this.pending.end());
        this.pending = undefined;
        this.lastIndex = undefined;
    }
    // Normal EOF can lack a finish chunk. Never invent a provider finish reason.
    drain() {
        const output = [];
        for (const group of this.open.values()) {
            group.closeSource(output);
            output.push(group.end());
        }
        this.open.clear();
        this.breakRun(output);
        return output;
    }
}
/** Apply the streaming policy to a complete sequence, including normal EOF. */
export function normalizeReasoningChunks(chunks) {
    const normalizer = new ReasoningNormalizer();
    const output = [];
    for (const chunk of chunks)
        output.push(...normalizer.transform(chunk));
    output.push(...normalizer.drain());
    return output;
}
/** Close upstream on cancellation or failure without masking the original error. */
export async function* normalizeReasoningStream(stream) {
    const iterator = stream[Symbol.asyncIterator]();
    const normalizer = new ReasoningNormalizer();
    let completed = false;
    let failed = false;
    try {
        while (true) {
            const result = await iterator.next();
            if (result.done) {
                completed = true;
                for (const chunk of normalizer.drain())
                    yield chunk;
                return;
            }
            for (const chunk of normalizer.transform(result.value))
                yield chunk;
        }
    }
    catch (error) {
        failed = true;
        throw error;
    }
    finally {
        if (!completed) {
            try {
                await iterator.return?.();
            }
            catch (error) {
                if (!failed)
                    throw error;
            }
        }
    }
}
export const name = 'dsh-reasoning-merge';
export function apply(ctx) {
    ctx.on('llm/stream', (_options, next) => normalizeReasoningStream(next()));
}
