import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { type LanguageModel, wrapLanguageModel } from 'ai';
import { type GenerationContext, traceGenerations } from './generation-trace';

// Every model call goes through OpenRouter with the AI SDK (docs/agents/ai.md):
// one key reaches every provider's models, and OpenRouter reports what each
// call cost. `OPENROUTER_API_KEY` comes from Infisical, never a committed
// file. A model id is OpenRouter's `provider/model`.

/** The default for structured answers: cheap, fast and good at JSON. */
export const defaultModel = 'openai/gpt-5-mini';

let openRouter: ReturnType<typeof createOpenRouter> | null = null;

function provider() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey)
    throw new Error('OPENROUTER_API_KEY is not set (Infisical, docs/agents/ai.md).');
  openRouter ??= createOpenRouter({
    apiKey,
    // Shown on OpenRouter's dashboard as the app making the calls.
    appName: process.env.OPENROUTER_APP_NAME ?? 'startup-template',
    compatibility: 'strict',
  });
  return openRouter;
}

/** A model that records one `$ai_generation` event per call. Tests pass
 * `base` (a mock model) instead of calling OpenRouter. */
export function model(
  context: GenerationContext,
  options: { id?: string; base?: LanguageModel } = {},
) {
  const base =
    options.base ??
    provider()(options.id ?? defaultModel, {
      // Ask OpenRouter to report the call's cost in the response.
      usage: { include: true },
    });
  if (typeof base === 'string')
    throw new Error('Pass a model instance, not a gateway id.');
  return wrapLanguageModel({
    middleware: traceGenerations(context),
    model: base,
  });
}
