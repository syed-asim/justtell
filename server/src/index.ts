import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import { connectEmbedded, connectPostgres, migrate } from './db.ts';
import { cleanUp } from './sync.ts';

try {
  // Settings from server/.env, if there is one. (Node's own option for this fails together with --watch.)
  try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const config = readConfig();
  const db = config.databaseUrl ? connectPostgres(config.databaseUrl) : await connectEmbedded('data/dev-db');
  const ran = await migrate(db);
  if (ran.length) console.log(`Database updated: ${ran.join(', ')}`);
  const app = await createApp({ db, config, logger: config.production });
  await app.listen({ port: config.port, host: config.host });
  console.log(`JustTell server on port ${config.port}${config.databaseUrl ? '' : ', with its own database in server/data'}`);
  if (config.devCodes) console.log('Sign-in codes are printed here instead of being sent.');
  console.log(config.ai ? `Messages the rules don't understand go to ${config.ai.provider} (${config.ai.model}).${config.ai.longFrom ? ` ${config.ai.longFrom === 1 ? 'So does every other message' : `So do messages of ${config.ai.longFrom} words or more`}, except questions about the list, "undo" and answers to the app's own questions.` : ''}` : 'No AI model is set up: messages are read by the built-in rules only.');
  console.log(config.speech ? `Recordings are turned into text by ${config.speech.provider} (${config.speech.model}).` : 'No speech service is set up: the app shows no microphone.');

  const tidy = () => cleanUp(db).catch((e) => console.error('Clean-up failed:', e.message));
  const timer = setInterval(tidy, 6 * 3_600_000);
  void tidy();

  let closing = false;
  const stop = async () => { if (closing) return; closing = true; clearInterval(timer); await app.close(); await db.close(); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
