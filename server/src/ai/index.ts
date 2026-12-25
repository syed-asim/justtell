/**
 * The model behind the assistant, when the server has one (AI_PROVIDER in .env).
 *
 * People using the app never see or set this up: it is the server's own setting, and its
 * key stays on the server. The model is asked only about messages the built-in rules did
 * not understand, and whenever it fails, is slow or answers with something that is not
 * allowed, the rules' own answer is used instead.
 */
import type { AiConfig } from '../config.ts';
import { createAnthropic } from './anthropic.ts';
import { createOpenAi } from './openai.ts';
import { readAnswer, type Answer, type Question, type TaskBrief } from './prompt.ts';

export type { Answer, Mode, Question, TaskBrief } from './prompt.ts';
export { fillName } from './prompt.ts';

export { AiFailure } from './failure.ts';

/** Asks one model one question and returns its answer as parsed JSON (or null). */
export type Provider = (question: Question) => Promise<unknown>;

export interface TaskForModel extends Omit<TaskBrief, 'ref'> { id: string }
export interface Interpreter {
  /** Actions for a message (or for a plan, or a sick day: see `mode`), not yet checked, or null when the model has none to offer. */
  interpret(input: Omit<Question, 'tasks'> & { tasks: TaskForModel[] }): Promise<Answer | null>;
}

export function createInterpreter(config: AiConfig | null, { fetch: fetcher, provider }: { fetch?: typeof fetch; provider?: Provider } = {}): Interpreter | null {
  if (!config) return null;
  const ask = provider ?? (config.provider === 'anthropic' ? createAnthropic(config, fetcher) : createOpenAi(config, fetcher));
  return {
    async interpret({ tasks, ...rest }) {
      // The model gets "t1", "t2"… instead of the real ids.
      const ids = new Map<string, string>();
      const brief = tasks.map(({ id, ...task }, i) => { const ref = `t${i + 1}`; ids.set(ref, id); return { ref, ...task }; });
      return readAnswer(await ask({ ...rest, tasks: brief }), ids);
    },
  };
}
