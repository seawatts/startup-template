import {
  canSendLogRecords,
  sendLogRecord,
} from '@seawatts/analytics/log-records';
import type { LanguageModelMiddleware } from 'ai';

// One `ai_call` event per model call (docs/agents/ai.md), so spend, latency
// and failures can be added up by purpose, model and prompt version. Only counts, ids and fixed labels leave: never a
// prompt, an output or anything a person typed.

export type GenerationContext = {
  /** What the call is for, a fixed label: `suggest_improvements`. */
  purpose: string;
  /** The prompt's version: bump it when the prompt or its schema changes. */
  promptVersion: string;
  /** Opaque ids only. */
  organizationId?: string | null;
  userId?: string | null;
  /** Calls of one turn share an id; absent, a call is a turn of its own. */
  traceId?: string;
};

export type Generation = {
  organizationId?: string | null;
  properties: Record<string, boolean | number | string>;
  userId?: string | null;
};
type Sink = (generation: Generation) => void | Promise<void>;

let sink: Sink | null = null;
/** Tests only: see the events that would be sent. */
export function sendGenerationsTo(next: Sink | null) {
  sink = next;
}

const labelShape = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const finishReasons = new Set([
  'stop',
  'length',
  'content-filter',
  'tool-calls',
  'error',
  'other',
]);

type Usage = {
  inputTokens?: { total?: number; cacheRead?: number; cacheWrite?: number };
  outputTokens?: { total?: number; reasoning?: number };
};

/** OpenRouter reports what the call cost when asked (`usage.include`). */
function reportedCost(metadata: unknown) {
  const cost = (metadata as { openrouter?: { usage?: { cost?: unknown } } })
    ?.openrouter?.usage?.cost;
  return typeof cost === 'number' && Number.isFinite(cost) ? cost : null;
}

export function generationEvent(
  context: GenerationContext,
  call: {
    error?: boolean;
    finishReason?: string;
    latencyMs: number;
    metadata?: unknown;
    model: string;
    provider: string;
    usage?: Usage;
  },
): Generation {
  const label = (value: string, fallback: string) =>
    labelShape.test(value) ? value : fallback;
  const id = crypto.randomUUID();
  const properties: Record<string, boolean | number | string> = {
    latency_ms: Math.round(Math.max(0, call.latencyMs)),
    model: call.model.slice(0, 128),
    ok: !call.error,
    prompt_version: label(context.promptVersion, 'unversioned'),
    provider: call.provider.slice(0, 64),
    purpose: label(context.purpose, 'other'),
    turn: context.traceId ?? id,
  };
  if (call.finishReason && finishReasons.has(call.finishReason))
    properties.finish_reason = call.finishReason;
  const numbers: Array<[string, number | undefined | null]> = [
    ['input_tokens', call.usage?.inputTokens?.total],
    ['output_tokens', call.usage?.outputTokens?.total],
    ['cache_read_tokens', call.usage?.inputTokens?.cacheRead],
    ['cache_write_tokens', call.usage?.inputTokens?.cacheWrite],
    ['reasoning_tokens', call.usage?.outputTokens?.reasoning],
    // Only when OpenRouter reports what it charged.
    ['cost_usd', reportedCost(call.metadata)],
  ];
  for (const [name, value] of numbers)
    if (typeof value === 'number' && Number.isFinite(value))
      properties[name] = value;
  return {
    organizationId: context.organizationId,
    properties,
    userId: context.userId,
  };
}

async function send(generation: Generation) {
  if (sink) return sink(generation);
  if (!canSendLogRecords()) return;
  // Not awaited: the answer must not wait for it.
  void sendLogRecord({
    attributes: {
      ...generation.properties,
      'log.record.uid': crypto.randomUUID(),
      'organization.id': generation.organizationId,
      'user.id': generation.userId,
    },
    eventName: 'ai_call',
  });
}

function record(generation: Generation) {
  // Best effort: tracing never fails or delays the call.
  return Promise.resolve()
    .then(() => send(generation))
    .catch(() => {});
}

/** Middleware that records each call made through the wrapped model. */
export function traceGenerations(
  context: GenerationContext,
): LanguageModelMiddleware {
  return {
    async wrapGenerate({ doGenerate, model }) {
      const started = performance.now();
      try {
        const result = await doGenerate();
        await record(
          generationEvent(context, {
            finishReason: result.finishReason.unified,
            latencyMs: performance.now() - started,
            metadata: result.providerMetadata,
            model: result.response?.modelId ?? model.modelId,
            provider: model.provider,
            usage: result.usage,
          }),
        );
        return result;
      } catch (error) {
        await record(
          generationEvent(context, {
            error: true,
            latencyMs: performance.now() - started,
            model: model.modelId,
            provider: model.provider,
          }),
        );
        throw error;
      }
    },
    async wrapStream({ doStream, model }) {
      const started = performance.now();
      const { stream, ...rest } = await doStream();
      let finishReason: string | undefined;
      let usage: Usage | undefined;
      let metadata: unknown;
      let error = false;
      const traced = stream.pipeThrough(
        new TransformStream({
          transform(part, controller) {
            if (part.type === 'finish') {
              finishReason = part.finishReason.unified;
              usage = part.usage;
              metadata = part.providerMetadata;
            } else if (part.type === 'error') error = true;
            controller.enqueue(part);
          },
          async flush() {
            await record(
              generationEvent(context, {
                error,
                finishReason,
                latencyMs: performance.now() - started,
                metadata,
                model: model.modelId,
                provider: model.provider,
                usage,
              }),
            );
          },
        }),
      );
      return { stream: traced, ...rest };
    },
  };
}
