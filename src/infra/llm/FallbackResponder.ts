import { injectable } from 'tsyringe';
import type { LlmService } from '../../application/services/LlmService';

@injectable()
export class FallbackResponder implements LlmService {
  async generate(_prompt: string): Promise<string> {
    return 'I cannot reach the model right now. Please set OPENAI_API_KEY in environment variables and ensure services are running.';
  }

  async streamGenerate(
    prompt: string,
    onToken: (chunk: string) => void | Promise<void>,
  ): Promise<string> {
    const answer = await this.generate(prompt);
    await onToken(answer);
    return answer;
  }
}
