import { expect, test } from 'bun:test';
import { MockLanguageModelV4 } from 'ai/test';
import { type Generation, sendGenerationsTo } from '../src/generation-trace';
import {
  suggestImprovements,
  suggestImprovementsVersion,
} from '../src/suggest-improvements';

const answer = {
  accessibility: ['Add alt text to the hero image'],
  overallPriority: ['Add a meta description'],
  performance: ['Lazy-load images below the fold'],
  seo: ['Add a meta description'],
};

function mock(text: string) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ text, type: 'text' }],
      finishReason: { raw: 'stop', unified: 'stop' },
      providerMetadata: { openrouter: { usage: { cost: 0.00042 } } },
      usage: {
        inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 120, total: 120 },
        outputTokens: { reasoning: 0, text: 40, total: 40 },
      },
      warnings: [],
    }),
    modelId: 'openai/gpt-5-mini',
    provider: 'openrouter',
  });
}

test('a structured call returns the schema and records one content-free generation', async () => {
  const seen: Generation[] = [];
  sendGenerationsTo((generation) => void seen.push(generation));
  try {
    const result = await suggestImprovements(
      { accessibility: 'none', seo: 'secret page title', structure: 'h1' },
      { base: mock(JSON.stringify(answer)), organizationId: 'org_1' },
    );
    expect(result).toEqual(answer);
  } finally {
    sendGenerationsTo(null);
  }
  expect(seen).toHaveLength(1);
  expect(seen[0]?.distinctId).toBe('org:org_1');
  expect(seen[0]?.properties).toMatchObject({
    $ai_input_tokens: 120,
    $ai_is_error: false,
    $ai_model: 'openai/gpt-5-mini',
    $ai_output_tokens: 40,
    $ai_total_cost_usd: 0.00042,
    finish_reason: 'stop',
    prompt_version: suggestImprovementsVersion,
    purpose: 'suggest_improvements',
  });
  // Nothing from the prompt or the answer leaves.
  const sent = JSON.stringify(seen);
  expect(sent).not.toContain('secret');
  expect(sent).not.toContain('alt text');
});

test('a failed call is recorded as an error and still throws', async () => {
  const seen: Generation[] = [];
  sendGenerationsTo((generation) => void seen.push(generation));
  const failing = new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error('provider down');
    },
  });
  try {
    await expect(
      suggestImprovements(
        { accessibility: '', seo: '', structure: '' },
        { base: failing },
      ),
    ).rejects.toThrow();
  } finally {
    sendGenerationsTo(null);
  }
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((g) => g.properties.$ai_is_error === true)).toBe(true);
});
