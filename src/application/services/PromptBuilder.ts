import type { Message, RetrievedContext } from '../../domain/entities';

export type PromptBuilderInput = {
  question: string;
  recentConversation: Message[];
  retrievedContext: RetrievedContext[];
};

export interface PromptBuilder {
  build(input: PromptBuilderInput): string;
}
