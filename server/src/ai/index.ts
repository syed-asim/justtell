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
import { readAnswer, readFound, type Answer, type Picture, type Question, type TaskBrief } from './prompt.ts';

export type { Answer, Mode, Picture, Question, TaskBrief } from './prompt.ts';
export { fillName } from './prompt.ts';

export { AiFailure } from './failure.ts';

/** Asks one model one question and returns its answer as parsed JSON (or null). */
export type Provider = (question: Question) => Promise<unknown>;

export interface TaskForModel extends Omit<TaskBrief, 'ref'> { id: string }
export interface Interpreter {
  /** Actions for a message (or for a plan, or a sick day: see `mode`), not yet checked, or null when the model has none to offer. `about`: a task id. */
  interpret(input: Omit<Question, 'tasks' | 'image'> & { tasks: TaskForModel[] }): Promise<Answer | null>;
  /**
   * The things to do in a text, or in a photo of one, as new tasks ('add' actions), not yet
   * checked. An empty list when there is nothing to do in it; null when the model gave no
   * usable answer. The person's own tasks are not part of the question.
   */
  read(input: Pick<Question, 'language' | 'today' | 'weekday' | 'time'> & ({ text: string; image?: null } | { image: Picture; text?: null })): Promise<unknown[] | null>;
  /** Whether the model can look at a photo. */
  vision: boolean;
}

export function createInterpreter(config: AiConfig | null, { fetch: fetcher, provider }: { fetch?: typeof fetch; provider?: Provider } = {}): Interpreter | null {
  if (!config) return null;
  const ask = provider ?? (config.provider === 'anthropic' ? createAnthropic(config, fetcher) : createOpenAi(config, fetcher));
  return {
    vision: config.vision,
    async interpret({ tasks, about, ...rest }) {
      // The model gets "t1", "t2"… instead of the real ids.
      const ids = new Map<string, string>();
      const brief = tasks.map(({ id, ...task }, i) => { const ref = `t${i + 1}`; ids.set(ref, id); return { ref, ...task }; });
      const subject = about ? [...ids].find(([, id]) => id === about)?.[0] ?? null : null;
      return readAnswer(await ask({ ...rest, about: subject, tasks: brief }), ids);
    },
    async read({ text, image, ...moment }) {
      return readFound(await ask({ ...moment, mode: 'read', text: image ? '' : text ?? '', image: image ?? null, tasks: [] }), image ? null : text ?? '');
    },
  };
}
