# AI

Every model call uses the AI SDK (`ai`) through OpenRouter (`@openrouter/ai-sdk-provider`), from `packages/ai`. One key reaches every provider's models, OpenRouter reports what each call cost, and one wrapper records every call.

## Making a call
- Get the model from `model(context, { id })` in `@seawatts/ai/model`, never from a provider package directly. The id is OpenRouter's `provider/model` (`openai/gpt-5-mini`, `anthropic/claude-sonnet-4.5`); leave it out for `defaultModel`.
- `context` names the call: `purpose` (a fixed label such as `suggest_improvements`), `promptVersion` (bump it when the prompt or its schema changes, so evals and live quality compare by version), and opaque `organizationId`/`userId`. Calls of one turn share a `traceId`.
- Structured answers use `generateText` with `Output.object({ schema })` and a zod schema; the schema is the contract. `packages/ai/src/suggest-improvements.ts` is the example to copy.
- Heavy AI code loads with `await import()` inside the write that uses it, never at the top of an API area (`docs/agents/speed.md`).

## Tracing
- `traceGenerations` (`packages/ai/src/generation-trace.ts`) records one `ai_call` event per model call, streamed or not: model, provider, purpose, prompt version, input, output, cached and reasoning tokens, latency, finish reason, OpenRouter's reported cost, and whether it failed. `sc event summary --name ai_call --by purpose --measure cost_usd` adds up what each purpose cost.
- Never a prompt, an output or anything a person typed (`docs/agents/observability.md`).
- The test for a feature passes a mock model (`MockLanguageModelV4` from `ai/test`) as `base`, and `sendGenerationsTo` to see the events.

## Keys
- `OPENROUTER_API_KEY` lives in Infisical, wrapped around the one command that needs it (`bun with-env`; `docs/agents/secrets.md`). `OPENROUTER_APP_NAME` names the app on OpenRouter's dashboard.
- Set a monthly credit limit on the key in OpenRouter, so a loop can't spend past it.
