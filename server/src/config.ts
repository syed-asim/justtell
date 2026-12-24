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
  };
}
