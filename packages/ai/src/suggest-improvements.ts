import { generateText, type LanguageModel, Output } from 'ai';
import { z } from 'zod';
import { model } from './model';

// An example structured call: the shape every AI feature copies
// (docs/agents/ai.md). A zod schema is the output contract, the prompt has a
// version, and the call goes through `model()` so it is traced.

export const suggestImprovementsVersion = 'suggest-improvements.1';

export const improvementSuggestions = z.object({
  accessibility: z
    .array(z.string())
    .describe('Actionable accessibility improvement suggestions.'),
  overallPriority: z
    .array(z.string())
    .describe('The most important actions, most important first.'),
  performance: z
    .array(z.string())
    .describe('Actionable performance improvement suggestions.'),
  seo: z.array(z.string()).describe('Actionable SEO improvement suggestions.'),
});

export type ImprovementSuggestions = z.infer<typeof improvementSuggestions>;

export async function suggestImprovements(
  analysis: { accessibility: string; seo: string; structure: string },
  context: { organizationId?: string; base?: LanguageModel } = {},
): Promise<ImprovementSuggestions> {
  const { output } = await generateText({
    model: model(
      {
        organizationId: context.organizationId,
        promptVersion: suggestImprovementsVersion,
        purpose: 'suggest_improvements',
      },
      { base: context.base },
    ),
    output: Output.object({ schema: improvementSuggestions }),
    prompt: [
      'Given the following website analysis:',
      `SEO metadata: ${analysis.seo}`,
      `Accessibility: ${analysis.accessibility}`,
      `Content structure: ${analysis.structure}`,
      '',
      'Give actionable suggestions for SEO, accessibility and performance,',
      'and list the most important actions for a developer first.',
    ].join('\n'),
  });
  return output;
}
