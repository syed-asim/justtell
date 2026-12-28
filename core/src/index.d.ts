export type Priority = 'low' | 'medium' | 'high';
export type Language = 'en' | 'zh' | 'hi' | 'es' | 'ar' | 'fr' | 'bn' | 'pt' | 'ru' | 'ur' | 'id' | 'de';
export interface Repeat {
  freq: 'hour' | 'day' | 'week' | 'month' | 'year'; every: number; from: 'schedule' | 'completion'; days?: number[]; monthBy?: 'date' | 'weekday' | 'lastWeekday'; start: string | null; until: string | null; limit: number | null; count: number;
  /** Hourly only: the time the day's first one is at, and the time after which there is none that day. The next day starts again at `first`. */
  first?: string | null; last?: string | null;
}
export interface Task {
  id: string; title: string; description: string; dueDate: string | null; dueTime: string | null; priority: Priority; status: 'pending' | 'completed'; stage: string;
  createdAt: string; updatedAt: string; completedAt: string | null; reminderEnabled: boolean; reminderOffset: number | 'custom' | null; reminderAt: string | null;
  category: string | null; tags: string[]; source: string; repeat: Repeat | null; alarmSound: boolean; alertRepeat: number;
  /** The words this task came from, when it was added by a message. */
  said: string | null;
  /** The parts the assistant chose itself, because the message did not say them. */
  guessed: ('date' | 'time')[];
  /** A message written for the person to send to someone else. The app never sends it. */
  draft: string | null;
}
export type TaskInput = Partial<Omit<Task, 'id' | 'repeat' | 'createdAt' | 'updatedAt'>> & { repeat?: Partial<Repeat> | null };
export interface CompletedTask extends Task { repeated?: boolean; seriesId?: string; nextDueDate?: string; seriesEnded?: boolean }
export interface Stage { id: string; name: string; color: string; hidden: boolean }
export interface DateFilter { type: 'any' | 'overdue' | 'today' | 'tomorrow' | 'week' | 'month' | 'nodate' | 'custom'; from?: string; to?: string }
export interface FilterOptions { category?: string; search?: string }
export interface Section { key: string; label: string; tasks: Task[] }
export interface Summary { completedToday: number; dueToday: number; overdue: number; pending: number; next: Task | null }

export interface TaskEngine {
  NO_CATEGORY: string;
  getTasks(): Task[]; getTask(id: string): Task | null;
  createTask(input: TaskInput, source?: 'chat' | 'manual' | 'import'): Task;
  updateTask(id: string, changes: TaskInput): { before: Task; after: Task };
  deleteTask(id: string): Task; deleteTasks(ids: string[]): unknown; canRestore(id: string): boolean; restoreTasks(ids: string[]): unknown;
  completeTask(id: string): CompletedTask; undoRepeatCompletion(copyId: string): boolean; reopenTask(id: string): Task; stopRepeating(id: string): Task;
  getStages(): Stage[]; getStage(id: string): Stage | null; addStage(name: string, color?: string): Stage; updateStage(id: string, changes: Partial<Stage>): Stage; moveStage(id: string, delta: number): unknown; deleteStage(id: string): unknown; stageTaskCount(id: string): number;
  setTaskStage(id: string, stageId: string): { before: Task; after: CompletedTask };
  getCategories(): { name: string; count: number }[]; cleanCategory(name: string): string;
  getDateFilterCounts(options?: { category?: string }, now?: Date): Record<string, number>; refreshReminderTimes(): void;
  getListSections(filter: DateFilter, status?: 'open' | 'completed' | 'all', options?: FilterOptions, now?: Date): Section[];
  getBoard(filter: DateFilter, options?: FilterOptions, now?: Date): { stage: Stage; tasks: Task[] }[];
  getDailySummary(now?: Date): Summary; reminderLabel(task: Task, now?: Date): string;
}

export type RecordKind = 'task' | 'stage' | 'settings' | 'message';
export interface DataRecord { kind: RecordKind; id: string; data: { [group: string]: any }; times: { [group: string]: number } }
export interface Op { id: string; kind: RecordKind; rid: string; at: number; set: { [group: string]: any } }
export interface ActionLog { type: 'ADDED' | 'UPDATED' | 'COMPLETED' | 'REOPENED' | 'DELETED' | 'RESTORED'; taskId: string; title: string; detail: string }
export interface QueryResult { filter: string; label: string; total: number; ids: string[] }
export interface Message { id: string; role: 'user' | 'assistant'; text: string; lang: Language; createdAt: string; replyTo: string | null; log: ActionLog[]; queries: QueryResult[] }
export interface Settings { language: Language | null; defaultReminderTime: string; snoozeMinutes: number; stageOrder: string[] | null; chatClearedAt: string | null; /** Suggestions answered with "Not now": never made again. */ declined: string[]; /** The morning plan: the day it was last asked for, and how often in a row it was turned down. */ plan: { day: string | null; no: number }; /** The morning message on a full day. On unless the person switched it off. */ morning: boolean; /** The assistant may remember what the person says about themselves. On unless they switched it off. */ memory: boolean; /** They were told where to find what is remembered. */ memoryTold: boolean; /** What the person said about themselves, in their own words. */ facts: Fact[]; /** The language the assistant writes task titles in, or null: the language the person speaks. */ taskLanguage: Language | null }
/** Something a person said about themselves that the assistant keeps: "I work nights". */
export interface Fact { id: string; text: string; at: string }
/** What a person's own tasks show about their days. Null where there are too few tasks to tell. */
export interface Habits { /** The hours most of their timed tasks fall between. */ hours: { from: string; to: string } | null; /** Minutes before a task that they usually want its reminder. */ lead: number | null }
export const MAX_FACTS: number; export const MAX_FACT: number;
export function cleanFact(value: unknown): string;
export function factsOf(settings: Partial<Pick<Settings, 'memory' | 'facts'>> | null | undefined): Fact[];
export function withFact(facts: Fact[], text: string, now?: Date): Fact[] | null;
export function habitsOf(tasks: Task[], now?: Date): Habits;
export type Context = unknown;

export interface SyncAnswer { rev: number; records: DataRecord[]; serverTime: number; rejected: string[]; more: boolean }
export interface MessageAnswer extends SyncAnswer { reply: Message; context: Context }
export interface User { id: string; name: string | null; email: string | null; phone: string | null; google: boolean }
export interface SignIn { token: string; user: User; isNew: boolean }
export interface ServerConfig { google: boolean; email: boolean; phone: boolean; dev?: boolean; /** The server has a model to help with messages the rules don't understand. */ ai?: boolean; /** It can turn a recording into text. */ voice?: boolean; /** Its model can read a photo. */ photo?: boolean }

export class ApiError extends Error { constructor(code: string, status?: number, details?: object); code: string; status: number; details: any; readonly offline: boolean }
export interface Api {
  config(): Promise<ServerConfig>; startCode(to: string, language: string): Promise<{ challengeId: string; to: string; resendIn: number; devCode?: string }>; verifyCode(challengeId: string, code: string, device?: string): Promise<SignIn>;
  google(idToken: string, device?: string): Promise<SignIn>; me(): Promise<{ user: User }>; updateMe(changes: { name?: string }): Promise<{ user: User }>; signOut(): Promise<unknown>; deleteAccount(): Promise<unknown>; exportData(): Promise<any>;
  sync(body: { since: number; ops: Op[] }): Promise<SyncAnswer>; message(body: object): Promise<MessageAnswer>;
  plan(body: { timeZone: string; locale: string | null; language: string }): Promise<{ offer: { kind: 'plan'; say: string; actions: unknown[] } | null }>;
  /** A recording (base64) to text. Nothing is kept on the server. */
  voice(body: { audio: string; type: string; language: string; /** The languages the phone is set up for. */ languages?: string[] }): Promise<{ text: string }>;
  /** Things to do in a text, or in a photo (base64) of one. `read`: a model looked at it; when false, there is none or it gave no answer. */
  read(body: ({ text: string } | { image: string; type: string }) & { timeZone: string; locale: string | null; language: string }): Promise<{ read: boolean; offer: { kind: 'found'; actions: unknown[] } | null }>;
}
export function createApi(options: { baseUrl: string; getToken?: () => string | null; fetch?: typeof fetch; timeout?: number }): Api;

export interface Meta { userId: string | null; since: number; context: Context }
export interface StorageChange { records?: DataRecord[]; addOps?: Op[]; removeOps?: string[]; forget?: [RecordKind, string][]; meta?: Partial<Meta> }
export interface Storage { load(): Promise<{ records: DataRecord[]; ops: Op[]; meta: Partial<Meta> }>; save(change: StorageChange): Promise<void>; wipe(): Promise<void> }
export interface SyncStatus { online: boolean | null; syncing: boolean; waiting: number; lastSync: number | null; signedOut: boolean }
export interface Client {
  init(userId: string): Promise<void>; sync(): Promise<boolean>;
  /** `about`: the task whose reminder this answers, so that "tomorrow at 5" alone moves that task. */
  sendMessage(text: string, options?: { about?: string | null }): Promise<Message | null>; tasks: TaskEngine;
  settings(): Settings; setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void; messages(): Message[]; clearChat(): void;
  /** The id of the reply whose changes the message "undo" would take back, or null. */
  undoable(): string | null;
  /** The Undo button: takes that reply's changes back, as a message would. Steps changed again by hand since are passed over. */
  undo(): Promise<Message | null>;
  /** Carries out actions from the fixed list (a suggestion the person accepted). The reply lands in the messages, and "undo" takes it back. */
  act(actions: Action[]): Message | null;
  /** What there is to offer right now, from the person's own tasks. Often nothing. */
  notices(at?: Date): Notice[];
  /** "Not now": this suggestion is not made again. */
  decline(key: string): void;
  /** The proposal that waits for a yes today, or null. Nothing in it has been done. */
  offer(): Offer | null;
  /** Yes: carries out the proposal's lines, except those in `skip` (positions in `actions`), as one step that can be undone. No: drops it. */
  answerOffer(yes: boolean, skip?: number[]): Message | null;
  /** Asks the server's model for a plan for today and keeps it as the open proposal. Null without a connection, a model or anything to plan. */
  plan(): Promise<Offer | null>;
  /**
   * Reads a shared text, or a photo of one (base64), for things to do and keeps them as the open proposal. Nothing is added before a yes.
   * `why`: 'nothing' when there was nothing to do in it, 'unavailable' when it could not be read (a photo without a model or a connection).
   */
  read(input: { text: string } | { image: string; type: string }): Promise<{ offer: Offer | null; why: 'found' | 'nothing' | 'unavailable' }>;
  /** The next morning message to keep ready as a notification, or null. */
  morning(at?: Date): MorningMessage | null;
  /** Whether to ask for a plan without being asked: once a day, in the morning, when the day is full, and not after two "Not now" in a row. */
  planDue(at?: Date): boolean;
  status(): SyncStatus; version(): number; onChange(fn: () => void): () => void; setOnline(online: boolean): void; signedIn(): Promise<boolean>; flush(): Promise<void>; stop(): Promise<void>; wipe(): Promise<void>;
}
export const MAX_READ: number;
export function createClient(options: { storage: Storage; api: Pick<Api, 'sync' | 'message'> & Partial<Pick<Api, 'plan' | 'read'>>; language?: string; now?: () => number; timeZone?: () => string; locale?: () => string | null; autoSync?: boolean }): Client;

export interface Replica {
  engine: TaskEngine; settings(): Settings; messages(): Message[]; stampTime(): number; capture(): Op[]; put(kind: RecordKind, id: string, set: object): Op; load(records: DataRecord[]): void; receive(records: DataRecord[], waiting?: Op[]): void;
  forget(kind: RecordKind, id: string): void; rebuild(): void; currentLanguage(): Language; record(kind: RecordKind, id: string): DataRecord | null; records(): DataRecord[];
}
export function createReplica(options?: { now?: () => number; language?: string }): Replica;
export const DEFAULT_SETTINGS: Settings;
export function runMessage(options: {
  replica: Replica; id: string; text?: string; context?: Context; locale?: string | null; actions?: unknown; quiet?: boolean;
  /** The reply a model wrote along with `actions`: used when every action did what it says. */
  inWords?: unknown;
  /** From a hosted model: offered to the person instead of carried out. */
  propose?: { kind: Offer['kind']; say?: unknown; actions: unknown } | null;
  /** Yes or no to the open proposal. */
  answer?: { yes: boolean; skip?: number[] } | null;
  /** The task whose reminder the message answers. */
  about?: string | null;
}): { ops: Op[]; reply: Message; context: Context; unclear: boolean; /** The message was about the whole day: "I'm sick today", "plan my day". */ intent: 'sick' | 'plan' | null; /** An answer to a reminder was kept as a new task without a day, for want of a better reading. */ loose: boolean; /** The app's own business: "undo", a yes or no to a proposal, an answer to a question the rules asked. */ own: boolean };

/** Something the assistant suggests. It waits in the context until the person answers; nothing is changed before a yes. */
export interface Offer {
  /** 'found': tasks read out of a shared text or a photo. */
  id: string; kind: 'plan' | 'sick' | 'changes' | 'found'; say: string; actions: Action[]; day: string;
  /** A typed "yes" or "no" answers it: nothing else was said since. Its buttons always do. */
  asked: boolean;
  /** It came by itself (the morning plan), not as the answer to a message. */
  unasked?: boolean;
}
export function openOffer(context: Context, now?: Date): Offer | null;
export function makeOffer(offer: Pick<Offer, 'id' | 'kind' | 'say' | 'actions'> & { day?: string; unasked?: boolean }): Offer;
/** One line of plain text, at most 200 characters. */
export function cleanSay(value: unknown): string;
/** A model's own reply to a message: a sentence or two of plain text, on one line. */
export function cleanReply(value: unknown): string;
/** 'sick' for "I'm sick today", 'plan' for "plan my day", in any of the app's languages; null for everything else. */
export function dayIntent(text: string): 'sick' | 'plan' | null;

export type RepeatChoice = Pick<Repeat, 'freq'> & Partial<Pick<Repeat, 'every' | 'days' | 'monthBy' | 'from' | 'until' | 'limit' | 'last'>>;
/** The rest of a task's form, as far as an action fills it in. `remind`: minutes before the task's time (0: at that time), or false for no reminder. `again`: ring again every so many minutes until it is done. */
export interface ActionForm { notes?: string; priority?: Priority; category?: string; remind?: number | false; alarm?: boolean; again?: number }
/** A day and/or time the assistant thinks the person meant, shown to them with a yes. */
export interface Suggestion { date?: string; time?: string }
export type Action =
  | ({ do: 'add'; title: string; date?: string | null; time?: string | null; repeat?: RepeatChoice | null; draft?: string; /** Found in a text or photo: the words it came from. */ said?: string; /** The parts the text did not say. */ guessed?: ('date' | 'time')[]; /** The words could not be read for certain: asked before it is added. */ unsure?: boolean; /** A day or time the person seemed to mean: offered to them, not set. */ suggest?: Suggestion } & ActionForm)
  | { do: 'done' | 'reopen' | 'delete'; id: string }
  | { do: 'move'; id: string; date?: string | null; time?: string | null; /** The new day or time is the assistant's own choice. */ guess?: boolean; /** Offered, not done. Alone (no date or time), nothing moves unless the person says yes. */ suggest?: Suggestion }
  | { do: 'draft'; id: string; text: string }
  | { do: 'rename'; id: string; title: string }
  | { do: 'repeat'; id: string; repeat: RepeatChoice; date?: string | null; /** Moves it to this time as well. */ time?: string }
  | ({ do: 'set'; id: string } & ActionForm)
  | { do: 'none'; why: 'talk' | 'unclear' | 'empty' }
  /** About the person, not a task: something lasting they said about themselves, or (by its id) one such thing to drop. */
  | { do: 'remember' | 'forget'; fact: string };
export const MAX_ACTIONS: number;
/** New tasks out of one message. */
export const MAX_NEW: number;
/** Changing more tasks than this at once is shown first and waits for a yes. */
export const SWEEP: number;
export const MAX_OFFER: number;
export const MAX_FOUND: number;
/** Without a model: a shared text as one task to offer, named after its first line. Null when there is nothing to name it after. */
export function foundByRules(text: string): Action[] | null;
/** The sentence above tasks found in a text or photo: "I found 3 things to do. One more I couldn't read for certain." */
export function foundSay(actions: Action[], lang: string): string;
/** A clean copy of a list of actions; throws when anything in it is not allowed. `ids`: the tasks that may be changed. */
/** Each { do: 'all', … } as one action per task it covers, picked from the whole list; a group with none in it as { do: 'none', why: 'empty' }. */
export function expandAll(actions: unknown, tasks: Task[], now?: Date): unknown;
export function checkActions(raw: unknown, ids: string[], max?: number, /** The ids of what is remembered about the person, which may be forgotten. */ facts?: string[]): Action[];
/** A time the person gave. A time that a plan suggested is not fixed: it can be planned again, and can wait. */
export function hasFixedTime(task: Pick<Task, 'dueTime' | 'guessed'>): boolean;
/** What a proposal of this kind may hold, out of a suggested list: the rest is dropped. Empty when nothing is left. */
export function offerActions(kind: Offer['kind'], raw: unknown, tasks: Task[], now?: Date): Action[];
/** The open tasks a plan for today is about (`due`), and those of them a plan may give a time (`free`). */
export function planScope(tasks: Task[], now?: Date): { due: Task[]; free: Task[] };
export function sickActions(tasks: Task[], now?: Date): Action[];
export function planDue(tasks: Task[], settings: Pick<Settings, 'plan'>, now?: Date): boolean;
/** `n` things are due on `day`; `first` is the earliest of them with a fixed time. */
export interface MorningMessage { at: Date; day: string; n: number; first: Task | null }
export function morningMessage(tasks: Task[], settings: Partial<Pick<Settings, 'plan' | 'morning' | 'defaultReminderTime'>>, now?: Date): MorningMessage | null;
export const PLAN_DECLINES: number;
export const MAX_DRAFT: number;
/** A drafted message as it is stored: plain text, or null when nothing is left. */
export function cleanDraft(value: unknown): string | null;
export type Notice =
  | { kind: 'waiting'; key: string; taskId: string; title: string }
  | { kind: 'repeat'; key: string; taskId: string | null; title: string; n: number; repeat: RepeatChoice; date: string; time: string | null };
export function notices(tasks: Task[], settings: Pick<Settings, 'declined'>, now?: Date): Notice[];
export function isWaiting(task: Pick<Task, 'title'>): boolean;
export function replyId(messageId: string): string;
export function userMessage(text: string, lang: string, createdAt: string): Omit<Message, 'id'>;
export const MAX_MESSAGE: number;
/** Characters of JSON in a context. */
export const MAX_CONTEXT: number;
export function undoableReply(context: Context, replica?: Replica | null): string | null;

export function checkOp(op: unknown): Op;
export function mergeOp(record: DataRecord | null | undefined, op: Op): DataRecord;
export function keyOf(kind: string, id: string): string;
export function canonical(value: unknown): string;
export function isDeleted(record: DataRecord | null): boolean;
export function lastChange(record: DataRecord | null): number;
export const LANGUAGES: Language[];
export function generateId(): string;
export function deriveId(text: string): string;

export class TaskError extends Error { code: string }
export const PRIORITIES: Priority[]; export const ALERT_REPEATS: number[]; export const STAGE_COLORS: string[]; export const LOCKED_STAGES: string[]; export const TODO_STAGE: string; export const DONE_STAGE: string; export const MAX_STAGES: number;

export function setLocale(locale: string | null | undefined): void; export function getLocale(): string | undefined;
export const WEEKDAYS: string[];
export function pad2(n: number): string; export function toDateKey(d?: Date): string; export function toTimeKey(d?: Date): string; export function todayKey(now?: Date): string;
export function isValidDateKey(v: unknown): boolean; export function isValidTimeKey(v: unknown): boolean; export function normalizeTime(v: string): string | null; export function parseDateKey(key: string): Date | null; export function combineDateTime(date: string, time: string | null): Date | null;
export function addDays(d: Date, n: number): Date; export function startOfDay(d: Date): Date; export function dayDiff(key: string, now?: Date): number; export function dueDateTime(t: Pick<Task, 'dueDate' | 'dueTime'>): Date | null; export function isOverdue(t: Task, now?: Date): boolean;
export function dayWord(diff: number): string; export function formatTime(time: string): string; export function relativeDayLabel(key: string, now?: Date): string; export function formatDueLabel(t: Pick<Task, 'dueDate' | 'dueTime'>, now?: Date): string; export function formatLongDate(d?: Date): string; export function formatChatTime(iso: string, now?: Date): string; export function getTimeZone(): string;
export function nthOfMonth(d: Date): number; export function isLastOfMonth(d: Date): boolean; export function nextOccurrence(rule: Repeat, after: string): string | null; /** Hourly rules: the time that follows this one, the same day or the first one of the day after. */ export function nextSlot(rule: Pick<Repeat, 'every' | 'first' | 'last'>, date: string, time: string): { date: string; time: string }; export function normalizeRepeat(raw: unknown, anchor?: string | null): { ok: boolean; value: Repeat | null; error?: string };
export const MAX_EVERY: number; export const MAX_HOURS: number; export const MAX_LIMIT: number;

export function translate(lang: string, key: string, params?: Record<string, string | number | null | undefined>): string;
/** A counted text with the right plural form for the language. */
export function plural(lang: string, key: string, n: number, params?: Record<string, string | number | null | undefined>): string;
export function formatNumber(n: number, lang: string): string;
export function offsetLabel(minutes: number | null, lang: string): string;
export function repeatLabel(rule: Partial<Repeat> | null, lang: string, options?: { short?: boolean }): string;
export function weekdayName(day: number, lang: string, style?: 'long' | 'short' | 'narrow'): string;
export function unitName(unit: 'hour' | 'day' | 'week' | 'month' | 'year', lang: string): string;
export function capital(text: string, lang: string): string;
export function span(n: number, unit: 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year', lang: string): string;
export function stageNames(lang: string): Record<string, string>;
export function isRTL(lang: string): boolean;
export function pickLanguage(preferred?: (string | null | undefined)[]): Language;
export const LANGUAGE_LIST: { code: Language; name: string }[];
export function detectLanguage(text: string, appLanguage?: string): { lang: string; replyLang: Language };
