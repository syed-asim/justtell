/**
 * OpenAI models, and models running on your own machine: anything that speaks the
 * "chat completions" protocol (Ollama, LM Studio, llama.cpp, vLLM and others do).
 */
import type { AiConfig } from '../config.ts';
import { firstObject, jsonOnlyFor, schemaFor, systemFor, userContent, type Question } from './prompt.ts';
import { AiFailure } from './failure.ts';
import type { Provider } from './index.ts';

export const OPENAI_URL = 'https://api.openai.com/v1';

/** Reading a letter or a photo takes longer than a short message: twice the usual wait, up to 40 seconds. */
export const waitFor = (config: AiConfig, question: Question) => (question.mode === 'read' ? Math.min(config.timeout * 2, Math.max(config.timeout, 40_000)) : config.timeout);

export function createOpenAi(config: AiConfig, fetcher: typeof fetch = fetch): Provider {
  const url = `${(config.baseUrl || OPENAI_URL).replace(/\/+$/, '')}/chat/completions`;
  // How the answer is held to its shape. OpenAI's own API takes the shape itself and keeps the
  // model to it; other servers are asked for "some JSON"; some know neither. After a refusal
  // the next weaker one is used from then on.
  let format: 'schema' | 'json' | 'none' = config.provider === 'openai' && !config.baseUrl ? 'schema' : 'json';
  // Only OpenAI's own API is sure to know these two. An answer to a message is short: a cap on what the model
  // may write (its thinking counts) keeps one odd message from costing a hundred times the usual.
  const own = config.provider === 'openai' && !config.baseUrl;
  const limits = (question: Question) => (own ? { max_completion_tokens: question.mode === 'read' ? 6000 : 4000, ...(config.effort ? { reasoning_effort: config.effort } : {}) } : {});
  const shape = (question: Question) => (format === 'schema'
    ? { response_format: { type: 'json_schema', json_schema: { name: question.mode === 'read' ? 'found' : 'answer', strict: true, schema: schemaFor(question.mode) } } }
    : format === 'json' ? { response_format: { type: 'json_object' } } : {});

  async function post(question: Question) {
    const said = userContent(question);
    const body = {
      model: config.model,
      messages: [
        { role: 'system', content: `${systemFor(question.mode)}\n\n${jsonOnlyFor(question.mode)}` },
        // A photo to read goes along as a picture, the way every server with this protocol takes one.
        { role: 'user', content: question.image ? [{ type: 'text', text: said }, { type: 'image_url', image_url: { url: `data:${question.image.type};base64,${question.image.data}` } }] : said },
      ],
      ...shape(question),
      ...limits(question),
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
    while (response.status === 400 && format !== 'none') { format = format === 'schema' ? 'json' : 'none'; response = await post(question); }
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
