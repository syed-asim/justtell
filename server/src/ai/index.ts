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

/**
 * The stand-in a model gets for the task at a place in its list: three letters that say
 * nothing about that place. Numbered ones ("t2") were read as an order: "the second one"
 * became the task called t2, whatever the person had said second.
 */
export function refFor(index: number): string {
  let n = (index * 7919 + 4099) % 17576; // every index up to 26³ gets letters of its own
  let ref = '';
  for (let i = 0; i < 3; i++) { ref = String.fromCharCode(97 + (n % 26)) + ref; n = Math.floor(n / 26); }
  return ref;
}
export interface Interpreter {
  /** Actions for a message (or for a plan, or a sick day: see `mode`), not yet checked, or null when the model has none to offer. `about`: a task id. */
  interpret(input: Omit<Question, 'tasks' | 'image'> & { tasks: TaskForModel[] }): Promise<Answer | null>;
  /**
   * The things to do in a text, or in a photo of one, as new tasks ('add' actions), not yet
   * checked. An empty list when there is nothing to do in it; null when the model gave no
   * usable answer. The person's own tasks are not part of the question.
   */
  read(input: Pick<Question, 'language' | 'today' | 'weekday' | 'time' | 'titles'> & ({ text: string; image?: null } | { image: Picture; text?: null })): Promise<unknown[] | null>;
  /** Whether the model can look at a photo. */
  vision: boolean;
}

export function createInterpreter(config: AiConfig | null, { fetch: fetcher, provider }: { fetch?: typeof fetch; provider?: Provider } = {}): Interpreter | null {
  if (!config) return null;
  const ask = provider ?? (config.provider === 'anthropic' ? createAnthropic(config, fetcher) : createOpenAi(config, fetcher));
  return {
    vision: config.vision,
    async interpret({ tasks, about, recent, ...rest }) {
      // The model gets a few letters for each task instead of the real ids.
      const ids = new Map<string, string>();
      // What a task doesn't have is not sent at all: no date is no "date", not "date": null.
      const said = (task: object) => Object.fromEntries(Object.entries(task).filter(([, v]) => v !== null && v !== undefined && v !== false && v !== '')) as Omit<TaskBrief, 'ref'>;
      const brief = tasks.map(({ id, ...task }, i) => { const ref = refFor(i); ids.set(ref, id); return { ref, ...said(task) }; });
      const refOf = (wanted?: string | null) => (wanted ? [...ids].find(([, id]) => id === wanted)?.[0] ?? null : null);
      // What was said before names tasks by the same stand-ins, and only those the model is shown.
      const before = rest.before?.map(({ tasks: about, ...said }) => { const refs = (about || []).map(refOf).filter((r): r is string => Boolean(r)); return { ...said, ...(refs.length ? { tasks: refs } : {}) }; });
      return readAnswer(await ask({ ...rest, ...(before ? { before } : {}), about: refOf(about), recent: refOf(recent), tasks: brief }), ids);
    },
    async read({ text, image, ...moment }) {
      return readFound(await ask({ ...moment, mode: 'read', text: image ? '' : text ?? '', image: image ?? null, tasks: [] }), image ? null : text ?? '');
    },
  };
}
