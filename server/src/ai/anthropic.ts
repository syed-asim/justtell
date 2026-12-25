/** Claude models, through Anthropic's own SDK. */
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import type { AiConfig } from '../config.ts';
import { ANSWER_SCHEMA, READ_SCHEMA, systemFor, userContent, type Question } from './prompt.ts';
import { waitFor } from './openai.ts';
import { AiFailure } from './failure.ts';
import type { Provider } from './index.ts';

export function createAnthropic(config: AiConfig, fetcher?: typeof fetch): Provider {
  // Without AI_API_KEY the SDK finds the credentials itself (ANTHROPIC_API_KEY and the like).
  const client = new Anthropic({
    ...(config.key ? { apiKey: config.key } : {}),
    ...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
    ...(fetcher ? { fetch: fetcher } : {}),
    timeout: config.timeout,
    maxRetries: 1,
  });
  const formats = { answer: jsonSchemaOutputFormat(ANSWER_SCHEMA), read: jsonSchemaOutputFormat(READ_SCHEMA) };
  return async function ask(question: Question) {
    const said = userContent(question);
    let response;
    try {
      response = await client.messages.parse({
        model: config.model,
        max_tokens: 16000,
        // The instructions for each kind of question never change, so they can be read from the cache.
        system: [{ type: 'text', text: systemFor(question.mode), cache_control: { type: 'ephemeral' } }],
        // A photo to read comes first, then the question about it.
        messages: [{ role: 'user', content: question.image ? [{ type: 'image', source: { type: 'base64', media_type: question.image.type, data: question.image.data } }, { type: 'text', text: said }] : said }],
        // A short message about a to-do list: quick is worth more here than deep.
        output_config: { effort: 'low', format: question.mode === 'read' ? formats.read : formats.answer },
      }, { timeout: waitFor(config, question) });
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw new AiFailure('key');
      if (error instanceof Anthropic.NotFoundError) throw new AiFailure('model');
      if (error instanceof Anthropic.RateLimitError) throw new AiFailure('busy');
      if (error instanceof Anthropic.APIConnectionTimeoutError) throw new AiFailure('timeout');
      if (error instanceof Anthropic.APIConnectionError) throw new AiFailure('unreachable');
      if (error instanceof Anthropic.APIError) throw new AiFailure(`http ${error.status ?? '?'}`);
      throw new AiFailure('answer'); // JSON that was cut short
    }
    // Declined, cut off, or not in the shape asked for: nothing of it is used.
    if (response.stop_reason !== 'end_turn') throw new AiFailure(`stopped: ${response.stop_reason}`);
    return response.parsed_output ?? null;
  };
}
