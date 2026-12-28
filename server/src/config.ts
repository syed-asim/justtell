/** Settings come from environment variables; see .env.example. */

export interface Config {
  production: boolean;
  port: number;
  host: string;
  databaseUrl: string | null;
  secret: string;
  trustProxy: boolean | number;
  corsOrigins: string[];
  googleClientIds: string[];
  smtpUrl: string | null;
  mailFrom: string;
  twilio: { accountSid: string; authToken: string; from: string } | null;
  phoneCountries: string[];
  smsPerDay: number;
  /** Development only: codes are printed and shown in the app instead of being sent. */
  devCodes: boolean;
  /** The model that helps with messages the rules don't understand, or null: rules only. */
  ai: AiConfig | null;
  /** The service that turns a recording into text, or null: no talking to the app. */
  speech: SpeechConfig | null;
}

export interface AiConfig {
  /** openai: OpenAI's API. anthropic: Claude. local: a model on your own machine, or any other OpenAI-compatible server. */
  provider: 'openai' | 'anthropic' | 'local';
  model: string;
  key: string | null;
  baseUrl: string | null;
  /** Milliseconds to wait for the model before the rules answer instead. */
  timeout: number;
  /** How many messages a day one person may have sent to the model. */
  perDay: number;
  /** Whether the model can look at a picture (a photo of a note or a letter). */
  vision: boolean;
  /**
   * From how many words on a message goes to the model first although the rules can read it
   * (1: every message). Not what is the app's own business ("undo", a yes or no), and not a
   * question about the list. 0: never, the rules keep whatever they can read.
   */
  longFrom: number;
  /**
   * How hard the model thinks before it answers, for models that can be told (OpenAI's
   * reasoning models): its thinking is paid for like its answer, and takes time. null: the
   * model's own default.
   */
  effort: string | null;
}

export interface SpeechConfig {
  /** openai: OpenAI's API. local: a speech model on your own machine, or any other server with the same "audio/transcriptions" request. */
  provider: 'openai' | 'local';
  model: string;
  key: string | null;
  baseUrl: string | null;
  /** Milliseconds to wait for the text of a recording. */
  timeout: number;
  /** How many recordings a day one person may have turned into text. */
  perDay: number;
  /**
   * Whether the names on the person's list go along with a recording, as a hint: speech to
   * text then hears "Siobhan", "metformin" or "Xero" as those words, not as some others.
   */
  hints: boolean;
}

/** Used for Claude when AI_MODEL is not set. */
export const DEFAULT_CLAUDE_MODEL = 'claude-opus-5-6';

function readAi(env: NodeJS.ProcessEnv, problems: string[]): AiConfig | null {
  const provider = (env.AI_PROVIDER || '').trim().toLowerCase();
  if (!provider || provider === 'none' || provider === 'off') return null;
  if (provider !== 'openai' && provider !== 'anthropic' && provider !== 'local') { problems.push('AI_PROVIDER must be openai, anthropic, local or none.'); return null; }
  const model = (env.AI_MODEL || '').trim() || (provider === 'anthropic' ? DEFAULT_CLAUDE_MODEL : '');
  const key = (env.AI_API_KEY || '').trim() || null;
  const baseUrl = (env.AI_BASE_URL || '').trim() || null;
  if (!model) problems.push(`AI_MODEL is required with AI_PROVIDER=${provider}.`);
  if (provider === 'openai' && !key) problems.push('AI_API_KEY is required with AI_PROVIDER=openai.');
  if (provider === 'local' && !baseUrl) problems.push('AI_BASE_URL is required with AI_PROVIDER=local, for example http://localhost:11434/v1');
  if (baseUrl && !/^https?:\/\/[^\s]+$/i.test(baseUrl)) problems.push('AI_BASE_URL must start with http:// or https://');
  // Claude and OpenAI's models can read a picture. A local model often can't, so it has to be said.
  const sees = (env.AI_VISION || '').trim().toLowerCase();
  if (sees && !['true', 'false'].includes(sees)) problems.push('AI_VISION must be true or false.');
  const effort = (env.AI_EFFORT || '').trim().toLowerCase();
  if (effort && !/^[a-z]{2,10}$/.test(effort)) problems.push('AI_EFFORT must be one word the model knows, such as none, low, medium or high.');
  const long = (env.AI_LONG_WORDS || '').trim();
  if (long && !/^\d{1,3}$/.test(long)) problems.push('AI_LONG_WORDS must be a number of words: 1 for every message, 12 for long ones only, 0 for never.');
  return { provider, model, key, baseUrl, timeout: Math.min(Math.max(Number(env.AI_TIMEOUT_MS) || 20_000, 1_000), 120_000), perDay: Math.max(Number(env.AI_PER_DAY) || 300, 1), vision: sees ? sees === 'true' : provider !== 'local', longFrom: /^\d{1,3}$/.test(long) ? Number(long) : 0, effort: /^[a-z]{2,10}$/.test(effort) ? effort : null };
}

function readSpeech(env: NodeJS.ProcessEnv, problems: string[]): SpeechConfig | null {
  const provider = (env.SPEECH_PROVIDER || '').trim().toLowerCase();
  if (!provider || provider === 'none' || provider === 'off') return null;
  if (provider !== 'openai' && provider !== 'local') { problems.push('SPEECH_PROVIDER must be openai, local or none.'); return null; }
  const model = (env.SPEECH_MODEL || '').trim();
  // With OpenAI for both, one key is enough.
  const key = (env.SPEECH_API_KEY || '').trim() || ((env.AI_PROVIDER || '').trim().toLowerCase() === 'openai' && provider === 'openai' ? (env.AI_API_KEY || '').trim() : '') || null;
  const baseUrl = (env.SPEECH_BASE_URL || '').trim() || null;
  if (!model) problems.push(`SPEECH_MODEL is required with SPEECH_PROVIDER=${provider}.`);
  if (provider === 'openai' && !key) problems.push('SPEECH_API_KEY is required with SPEECH_PROVIDER=openai.');
  if (provider === 'local' && !baseUrl) problems.push('SPEECH_BASE_URL is required with SPEECH_PROVIDER=local, for example http://localhost:8000/v1');
  if (baseUrl && !/^https?:\/\/[^\s]+$/i.test(baseUrl)) problems.push('SPEECH_BASE_URL must start with http:// or https://');
  const hints = (env.SPEECH_HINTS || '').trim().toLowerCase();
  if (hints && !['true', 'false'].includes(hints)) problems.push('SPEECH_HINTS must be true or false.');
  return { provider, model, key, baseUrl, timeout: Math.min(Math.max(Number(env.SPEECH_TIMEOUT_MS) || 30_000, 1_000), 120_000), perDay: Math.max(Number(env.SPEECH_PER_DAY) || 100, 1), hints: hints !== 'false' };
}

const list = (v: string | undefined) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const problems: string[] = [];
  const secret = env.APP_SECRET || '';
  if (production && secret.length < 32) problems.push('APP_SECRET must be at least 32 random characters.');
  if (production && !env.DATABASE_URL) problems.push('DATABASE_URL is required.');
  const twilioParts = [env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN, env.TWILIO_FROM];
  const twilio = twilioParts.every(Boolean) ? { accountSid: twilioParts[0]!, authToken: twilioParts[1]!, from: twilioParts[2]! } : null;
  if (!twilio && twilioParts.some(Boolean)) problems.push('Text messages need TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM together.');
  const googleClientIds = list(env.GOOGLE_CLIENT_IDS);
  if (production && !env.SMTP_URL && !twilio && !googleClientIds.length) problems.push('Nobody could sign in: set GOOGLE_CLIENT_IDS, SMTP_URL or the TWILIO settings.');
  if (production && env.SMTP_URL && !env.MAIL_FROM) problems.push('MAIL_FROM is required with SMTP_URL.');
  const ai = readAi(env, problems);
  const speech = readSpeech(env, problems);
  if (problems.length) throw new Error(`Check the server settings:\n- ${problems.join('\n- ')}`);
  const proxies = env.TRUST_PROXY;
  return {
    production,
    port: Number(env.PORT) || 4000,
    host: env.HOST || '0.0.0.0',
    databaseUrl: env.DATABASE_URL || null,
    secret: secret || 'only-for-development-on-your-own-computer',
    trustProxy: proxies === 'true' ? true : Number(proxies) || false,
    corsOrigins: list(env.CORS_ORIGINS),
    googleClientIds,
    smtpUrl: env.SMTP_URL || null,
    mailFrom: env.MAIL_FROM || 'JustTell <hello@localhost>',
    twilio,
    phoneCountries: list(env.PHONE_COUNTRIES).map((c) => c.toUpperCase()),
    smsPerDay: Number(env.SMS_PER_DAY) || 200,
    devCodes: !production && !env.SMTP_URL && !twilio,
    ai,
    speech,
  };
}
