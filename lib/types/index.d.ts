/** Merge consecutive reasoning blocks in one llm/stream call, before DSH records it. */
import type { Context } from '@deepseek-ai/cordis';
import type { StreamChunk } from '@deepseek-ai/dsh-llm';
/** Apply the streaming policy to a complete sequence, including normal EOF. */
export declare function normalizeReasoningChunks(chunks: readonly StreamChunk[]): StreamChunk[];
/** Close upstream on cancellation or failure without masking the original error. */
export declare function normalizeReasoningStream(stream: AsyncIterable<StreamChunk>): AsyncIterable<StreamChunk>;
export declare const name = "dsh-reasoning-merge";
export declare function apply(ctx: Context): void;
