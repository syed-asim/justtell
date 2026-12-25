/**
 * OpenAI models, and models running on your own machine: anything that speaks the
 * "chat completions" protocol (Ollama, LM Studio, llama.cpp, vLLM and others do).
 */
import type { AiConfig } from '../config.ts';
import { JSON_ONLY, firstObject, systemFor, userContent, type Question } from './prompt.ts';
import { AiFailure } from './failure.ts';
import type { Provider } from './index.ts';

export const OPENAI_URL = 'https://api.openai.com/v1';

export function createOpenAi(config: AiConfig, fetcher: typeof fetch = fetch): Provider {
  const url = `${(config.baseUrl || OPENAI_URL).replace(/\/+$/, '')}/chat/completions`;
  // Some local servers don't know "response_format"; after one refusal it is left out.
  let jsonMode = true;

  async function post(question: Question) {
    const body = {
      model: config.model,
      messages: [{ role: 'system', content: `${systemFor(question.mode)}\n\n${JSON_ONLY}` }, { role: 'user', content: userContent(question) }],
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    };
    try {
      return await fetcher(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(config.key ? { authorization: `Bearer ${config.key}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeout),
      });
    } catch (error) {
      throw new AiFailure((error as Error)?.name === 'TimeoutError' ? 'timeout' : 'unreachable');
    }
  }

  return async function ask(question: Question) {
    let response = await post(question);
    if (response.status === 400 && jsonMode) { jsonMode = false; response = await post(question); }
    if (response.status === 401 || response.status === 403) throw new AiFailure('key');
    if (response.status === 404) throw new AiFailure('model');
    if (response.status === 429) throw new AiFailure('busy');
    if (!response.ok) throw new AiFailure(`http ${response.status}`);
    let data: any;
    try { data = await response.json(); } catch { throw new AiFailure('answer'); }
    const choice = data?.choices?.[0];
    if (choice?.finish_reason && choice.finish_reason !== 'stop') throw new AiFailure(`stopped: ${String(choice.finish_reason).slice(0, 40)}`);
    const text = choice?.message?.content;
    return typeof text === 'string' ? firstObject(text) : null;
  };
}
