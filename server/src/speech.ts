/**
 * Speech to text, when the server has a service for it (SPEECH_PROVIDER in .env).
 *
 * The phone records what the person says and sends the recording here. It goes to the
 * speech service once, the text comes back to the phone, and the phone sends that text as
 * an ordinary message. The recording is never stored and never logged, here or in the app.
 *
 * One request fits OpenAI's API and the speech servers people run themselves
 * (faster-whisper-server, whisper.cpp's server, LocalAI, vLLM and others): "audio/transcriptions".
 */
import type { SpeechConfig } from './config.ts';
import { AiFailure } from './ai/failure.ts';

export const OPENAI_URL = 'https://api.openai.com/v1';
/** A minute of speech is a few hundred kilobytes; this leaves room for phones that record less tightly. */
export const MAX_AUDIO = 3 * 1024 * 1024;
/** The kinds of recording a phone or a browser makes, and the file ending a speech service knows each by. */
const KINDS: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/3gpp': '3gp' };

/** "audio/webm;codecs=opus" → "audio/webm", or null when it is not a recording we take. */
export function audioKind(type: unknown): string | null {
  const kind = typeof type === 'string' ? type.split(';')[0]!.trim().toLowerCase() : '';
  return kind in KINDS ? kind : null;
}

/** How long a hint may be: Whisper reads at most about 220 tokens of one, and keeps the end of a longer one. */
export const MAX_HINT = 600;

export interface Transcriber {
  /**
   * The words in a recording, or '' when nothing was said. `language`: a hint (a two-letter code), or null to
   * let the service tell. `hint`: words the person is likely to say (the names on their list), or null.
   */
  transcribe(input: { audio: Uint8Array; type: string; language: string | null; hint?: string | null; /** The languages the person speaks, most likely first. */ languages?: string[] }): Promise<string>;
}

export function createTranscriber(config: SpeechConfig | null, fetcher: typeof fetch = fetch): Transcriber | null {
  if (!config) return null;
  const url = `${(config.baseUrl || OPENAI_URL).replace(/\/+$/, '')}/audio/transcriptions`;
  return {
    async transcribe({ audio, type, language, hint = null, languages = [] }) {
      const form = new FormData();
      form.append('file', new Blob([audio], { type }), `speech.${KINDS[type] || 'webm'}`);
      form.append('model', config.model);
      form.append('response_format', 'json');
      // A speech server of one's own gets the person's languages to choose among, and no language forced on it:
      // someone whose app is in Urdu may speak English. OpenAI's API takes one language, as a hint.
      if (config.provider === 'local' && languages.length) form.append('languages', languages.join(','));
      else if (language) form.append('language', language);
      // "prompt" is the name OpenAI's API gives it, and the speech servers people run themselves follow it.
      if (hint && config.hints) form.append('prompt', hint.slice(-MAX_HINT));
      let response: Response;
      try {
        response = await fetcher(url, { method: 'POST', headers: config.key ? { authorization: `Bearer ${config.key}` } : {}, body: form, signal: AbortSignal.timeout(config.timeout) });
      } catch (error) {
        throw new AiFailure((error as Error)?.name === 'TimeoutError' ? 'timeout' : 'unreachable');
      }
      if (response.status === 401 || response.status === 403) throw new AiFailure('key');
      if (response.status === 404) throw new AiFailure('model');
      if (response.status === 429) throw new AiFailure('busy');
      if (!response.ok) throw new AiFailure(`http ${response.status}`);
      let data: any;
      try { data = await response.json(); } catch { throw new AiFailure('answer'); }
      return typeof data?.text === 'string' ? data.text.replace(/\s+/g, ' ').trim() : '';
    },
  };
}
