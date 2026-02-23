import type { PromptBuilder, PromptBuilderInput } from './PromptBuilder';

export class TokenBudgetPromptBuilder implements PromptBuilder {
  private readonly systemInstruction =
    'You are a helpful coding assistant. Provide concise, correct code and explanations.';

  build(input: PromptBuilderInput): string {
    const retrieved = input.retrievedContext
      .map((item, index) => {
        return `${index + 1}. [${item.role}] (${item.createdAt}) score=${item.score.toFixed(3)}\n${item.content}`;
      })
      .join('\n\n');

    const recent = input.recentConversation
      .map((msg) => `[${msg.role}] (${msg.createdAt}) ${msg.content}`)
      .join('\n');

    return [
      `System: ${this.systemInstruction}`,
      'Retrieved context:',
      retrieved || 'None',
      'Recent conversation:',
      recent || 'None',
      `Current user question:\n${input.question}`,
      'Answer with practical coding help.',
    ].join('\n\n');
  }
}
