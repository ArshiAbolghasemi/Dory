export interface LlmService {
  generate(prompt: string): Promise<string>;
  streamGenerate?(
    prompt: string,
    onToken: (chunk: string) => void | Promise<void>,
  ): Promise<string>;
}
