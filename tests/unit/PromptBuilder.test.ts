import { describe, expect, it } from 'vitest';
import { TokenBudgetPromptBuilder } from '../../src/application/services/TokenBudgetPromptBuilder';

describe('TokenBudgetPromptBuilder', () => {
  it('includes retrieved context and recent conversation labels', () => {
    const builder = new TokenBudgetPromptBuilder();

    const prompt = builder.build({
      question: 'How do I memoize this function?',
      recentConversation: [
        {
          id: 'm1',
          conversationId: 'c1',
          userId: 'u1',
          role: 'user',
          content: 'How do I optimize map rendering?',
          createdAt: '2026-01-01T10:00:00.000Z',
        },
        {
          id: 'm2',
          conversationId: 'c1',
          userId: 'u1',
          role: 'assistant',
          content: 'Use key stability and memoization.',
          createdAt: '2026-01-01T10:00:03.000Z',
        },
      ],
      retrievedContext: [
        {
          messageId: 'm9',
          score: 0.91,
          role: 'assistant',
          content: 'Previous advice about React.memo and useMemo.',
          createdAt: '2026-01-01T09:50:00.000Z',
        },
      ],
    });

    expect(prompt).toContain('Retrieved context:');
    expect(prompt).toContain('Recent conversation:');
    expect(prompt).toContain('React.memo');
    expect(prompt).toContain('How do I memoize this function?');
  });
});
