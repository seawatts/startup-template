import type { LanguageModelMiddleware } from 'ai';

// One PostHog `$ai_generation` event per model call (docs/agents/ai.md), so
// spend, latency and failures show in PostHog's LLM analytics by purpose,
// model and prompt version. Only counts, ids and fixed labels leave: never a
// prompt, an output or anything a person typed.

export type GenerationContext = {
  /** What the call is for, a fixed label: `suggest_improvements`. */
  purpose: string;
  /** The prompt's version: bump it when the prompt or its schema changes. */
  promptVersion: string;
  /** Opaque ids only. */
  organizationId?: string | null;
  userId?: string | null;
  /** Calls of one turn share a trace id; absent, a call is its own trace. */
  traceId?: string;
};

export type Generation = {
  distinctId: string;
  properties: Record<string, boolean | number | string>;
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
    $ai_is_error: call.error ?? false,
    $ai_latency: Math.max(0, call.latencyMs) / 1000,
    $ai_model: call.model.slice(0, 128),
    $ai_provider: call.provider.slice(0, 64),
    $ai_span_name: label(context.purpose, 'other'),
    $ai_trace_id: context.traceId ?? id,
    $process_person_profile: Boolean(context.userId),
    prompt_version: label(context.promptVersion, 'unversioned'),
    purpose: label(context.purpose, 'other'),
  };
  if (call.finishReason && finishReasons.has(call.finishReason))
    properties.finish_reason = call.finishReason;
  const numbers: Array<[string, number | undefined | null]> = [
    ['$ai_input_tokens', call.usage?.inputTokens?.total],
    ['$ai_output_tokens', call.usage?.outputTokens?.total],
    ['$ai_cache_read_input_tokens', call.usage?.inputTokens?.cacheRead],
    ['$ai_cache_creation_input_tokens', call.usage?.inputTokens?.cacheWrite],
    ['$ai_reasoning_tokens', call.usage?.outputTokens?.reasoning],
    // When OpenRouter reports the charge it is the cost; otherwise PostHog
    // prices the tokens from its own model list.
    ['$ai_total_cost_usd', reportedCost(call.metadata)],
  ];
  for (const [name, value] of numbers)
    if (typeof value === 'number' && Number.isFinite(value))
      properties[name] = value;
  return {
    distinctId:
      context.userId ??
      (context.organizationId ? `org:${context.organizationId}` : 'server'),
    properties,
  };
}

async function send(generation: Generation) {
  if (sink) return sink(generation);
  if (!process.env.POSTHOG_KEY || !process.env.POSTHOG_HOST) return;
  const { posthog } = await import('@seawatts/analytics/posthog/server');
  await posthog.captureImmediate({
    distinctId: generation.distinctId,
    event: '$ai_generation',
    properties: generation.properties,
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
