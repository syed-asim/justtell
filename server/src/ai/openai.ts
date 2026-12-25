/**
 * OpenAI models, and models running on your own machine: anything that speaks the
 * "chat completions" protocol (Ollama, LM Studio, llama.cpp, vLLM and others do).
 */
import type { AiConfig } from '../config.ts';
import { firstObject, jsonOnlyFor, systemFor, userContent, type Question } from './prompt.ts';
import { AiFailure } from './failure.ts';
import type { Provider } from './index.ts';

export const OPENAI_URL = 'https://api.openai.com/v1';

/** Reading a letter or a photo takes longer than a short message: twice the usual wait, up to 40 seconds. */
export const waitFor = (config: AiConfig, question: Question) => (question.mode === 'read' ? Math.min(config.timeout * 2, Math.max(config.timeout, 40_000)) : config.timeout);

export function createOpenAi(config: AiConfig, fetcher: typeof fetch = fetch): Provider {
  const url = `${(config.baseUrl || OPENAI_URL).replace(/\/+$/, '')}/chat/completions`;
  // Some local servers don't know "response_format"; after one refusal it is left out.
  let jsonMode = true;

  async function post(question: Question) {
    const said = userContent(question);
    const body = {
      model: config.model,
      messages: [
        { role: 'system', content: `${systemFor(question.mode)}\n\n${jsonOnlyFor(question.mode)}` },
        // A photo to read goes along as a picture, the way every server with this protocol takes one.
        { role: 'user', content: question.image ? [{ type: 'text', text: said }, { type: 'image_url', image_url: { url: `data:${question.image.type};base64,${question.image.data}` } }] : said },
      ],
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    };
    try {
      return await fetcher(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(config.key ? { authorization: `Bearer ${config.key}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(waitFor(config, question)),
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
