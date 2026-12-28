/** The first screen: what today holds, what the assistant has to say, and a place to tell it something. */
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PLAN_DECLINES, addDays, capital, formatNumber, formatTime, plural, relativeDayLabel, repeatLabel, toDateKey, type Action, type Message, type Notice, type Task } from '@justtell/core';
import { LogCard, Results, useSend } from '../../features/chat';
import { useReading } from '../../features/read';
import { SuggestionCard } from '../../features/suggestion-card';
import { SyncBar } from '../../features/sync-bar';
import { Tell } from '../../features/tell';
import { CheckCircle, useTaskActions } from '../../features/task-row';
import { freshReply, todayOf } from '../../features/today';
import { useApp, useData, useNow } from '../../state/app';
import { localeFor } from '../../state/device';
import { Center, IconButton, T, Tap } from '../../ui/kit';
import { useOverlay } from '../../ui/overlay';
import { useTheme } from '../../ui/theme';

/** How many of the older and the undated tasks are listed here; the rest are one tap away. */
const SHOWN = 3;
/** A plan that arrives by itself is shown only after the screen has been left alone this long, so it never moves a row from under a finger. */
const CALM_MS = 1500;
/** How long a line that answers a tap ("I won't suggest a plan…") stays at the top. */
const NOTE_MS = 60_000;
/** The morning plan is not asked for while the person is telling things: only this long after the last message. */
const PLAN_QUIET_MS = 2 * 60_000;
/** After a request for the morning plan that got no answer: not again before this. */
const PLAN_RETRY_MS = 15 * 60_000;
let planTried = 0;

export default function TodayScreen() {
  const { t, language, user, ai } = useApp();
  const { c } = useTheme();
  const client = useData();
  const now = useNow();
  const router = useRouter();
  const { text, setText, busy, send, undo: takeBack } = useSend();
  // A shared text or a photo is being read for things to do.
  const reading = useReading();
  const [sent, setSent] = useState('');
  // A friendlier line for something a suggestion did ("I'll ask again tomorrow"). `id`: the reply it stands in for; without one it stays for a minute.
  const [note, setNote] = useState<{ id: string | null; text: string; at: number } | null>(null);
  // The morning plan is on its way, or here and waiting for a quiet moment.
  const [hold, setHold] = useState(false);
  const touched = useRef(0);

  const tasks = client.tasks.getTasks();
  const day = todayOf(tasks, now);
  const messages = client.messages();
  // Tasks and messages change the moment something is said; the clock on this screen ticks only twice a minute.
  const reply = freshReply(messages, Math.max(now.getTime(), Date.now()));
  const question = reply?.replyTo ? messages.find((m) => m.id === reply.replyTo)?.text || '' : '';
  const offline = client.status().online === false;
  const basic = !ai || offline;
  const fresh = tasks.length === 0 && !reply && !busy && !reading;
  // What the assistant suggests waits here for a yes.
  const waiting = client.offer();
  const offer = waiting && !(hold && waiting.unasked) ? waiting : null;
  /** The reply at the top is the one that made the suggestion. */
  const own = Boolean(offer && reply?.id === offer.id);
  /** A suggestion nobody typed for speaks first; once something else was said, its sentence moves into the card. */
  const lead = offer?.asked && !own ? offer.say : '';

  // The morning plan: asked for once a day, when today holds several things without a time (core/src/notice.js),
  // and never in the middle of a conversation.
  const last = messages.at(-1);
  const quiet = !text && (!last || Math.max(now.getTime(), Date.now()) - Date.parse(last.createdAt) > PLAN_QUIET_MS);
  const wantsPlan = ai && !offline && !busy && !reading && quiet && client.planDue(now);
  useEffect(() => {
    if (!wantsPlan || Date.now() - planTried < PLAN_RETRY_MS) return;
    planTried = Date.now();
    setHold(true);
    void client.plan().then((made) => {
      if (!made) { setHold(false); return; }
      planTried = 0;
      const timer = setInterval(() => { if (Date.now() - touched.current > CALM_MS) { clearInterval(timer); setHold(false); } }, 250);
    }, () => setHold(false));
    // Looked at again every minute, so a request that got no answer is repeated later.
  }, [wantsPlan, client, Math.floor(now.getTime() / 60_000)]);
  const touch = () => { touched.current = Date.now(); };
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    for (const e of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(e, touch, { passive: true, capture: true });
    return () => { for (const e of ['pointerdown', 'keydown', 'wheel']) document.removeEventListener(e, touch, { capture: true }); };
  }, []);

  const submit = (value: string) => { if (!value.trim() || busy) return; setSent(value.trim()); setNote(null); void send(value); };
  const accept = (skip: number[]) => { setNote(null); client.answerOffer(true, skip); };
  const refuse = () => {
    if (!offer) return;
    client.answerOffer(false);
    const stopped = offer.unasked && offer.kind === 'plan' && (client.settings().plan?.no || 0) === PLAN_DECLINES;
    // Asked for and turned down: the question at the top is answered. A plan that came by itself just goes, unless it was the last one.
    setNote(own ? { id: reply!.id, text: t('a.offerLeft'), at: Date.now() } : stopped ? { id: null, text: t('offer.planStopped', { say: t('ex.plan') }), at: Date.now() } : null);
  };
  const open = (task: Task) => router.push({ pathname: '/task', params: { id: task.id } });
  const all = (filter: string) => router.navigate({ pathname: '/tasks', params: { filter, at: String(Date.now()) } });
  /** Carries out what a suggestion offered. `say`: what to show instead of the assistant's own sentence. */
  const act = (actions: Action[], say?: string) => { const done = client.act(actions); setNote(done && say ? { id: done.id, text: say, at: Date.now() } : null); };

  const aside = note && (note.id ? note.id === reply?.id : Math.max(now.getTime(), Date.now()) - note.at < NOTE_MS) ? note : null;
  const said = busy ? sent : reading || lead || (aside && !aside.id) ? '' : question;
  const youSaid = said ? t('today.youSaid', { text: said }) : '';
  // What an answer found or changed is shown as cards only where the lists below don't show it already.
  const listed = new Set([...day.open, ...day.done, ...day.earlier.slice(0, SHOWN), ...day.noDay.slice(0, SHOWN)].map((x) => x.id));
  const count = day.open.length;
  const headline = busy ? t('chat.thinking')
    : reading ? t('read.reading')
    : lead ? lead
    : aside ? aside.text
    : reply ? reply.text
    : fresh ? t('chat.intro')
    : count ? [plural(language, 'today.count', count, { n: formatNumber(count, language) }), day.next ? t('today.first', { title: day.next.title, time: formatTime(day.next.dueTime!) }) : ''].filter(Boolean).join(' ')
    : t('today.none');
  const hello = fresh && user?.name ? t('chat.hello', { name: user.name.split(' ')[0] || user.name }) : '';
  const date = capital(now.toLocaleDateString(localeFor(language), { weekday: 'long', day: 'numeric', month: 'long' }), language);
  const undo = reply && !busy && client.undoable() === reply.id ? reply : null;
  // Short notices ("Task completed") appear above the message box, and above the bar with Undo when it is there.
  const { lift } = useOverlay();
  const bar = Boolean(undo);
  const spoken = Boolean(busy || reading || reply || lead || aside);
  useFocusEffect(useCallback(() => { lift(bar ? 118 : 68); return () => lift(0); }, [lift, bar]));

  const buttons = (ink: 'onHero' | 'text2') => (
    <>
      <IconButton testID="open-did" icon="history" label={t('did.title')} color={ink} onPress={() => router.push('/did')} />
      <View style={{ marginEnd: -10 }}><IconButton testID="open-conversation" icon="chat" label={t('today.conversation')} color={ink} onPress={() => router.push('/conversation')} /></View>
    </>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding" enabled={Platform.OS !== 'web'} onTouchStart={touch}>
      {basic
        ? <Plain date={date} buttons={buttons('text2')} said={youSaid} line={spoken ? headline : ''} />
        : <Hero date={date} buttons={buttons('onHero')} said={youSaid || hello} headline={headline} />}
      <ScrollView testID="today" keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" onScroll={touch} scrollEventThrottle={200} contentContainerStyle={{ paddingTop: 14, paddingBottom: 12, gap: 14 }}>
        <SyncBar />
        <Center style={{ paddingHorizontal: 16, gap: 14 }}>
          {offer && !busy && !reading ? <SuggestionCard key={offer.id} offer={offer} tasks={tasks} now={now} title={lead || own ? '' : offer.say} onYes={accept} onNo={refuse} /> : null}
          {/* One thing at a time: while a suggestion waits, the smaller ones do too. */}
          {offer ? null : client.notices(now).map((n) => <Offer key={n.key} notice={n} now={now} act={act} decline={() => client.decline(n.key)} />)}
          {reply && !busy ? <Answer reply={reply} now={now} tasks={tasks} listed={listed} /> : null}
          {fresh ? <Examples onTry={setText} /> : null}
          {day.open.length || day.done.length ? (
            <View>
              {day.open.map((x) => <Line key={x.id} task={x} now={now} meta="time" onOpen={() => open(x)} />)}
              {day.done.map((x) => <Line key={x.id} task={x} now={now} meta="time" onOpen={() => open(x)} />)}
            </View>
          ) : null}
          {day.earlier.length ? (
            <Part title={t('today.earlier', { n: formatNumber(day.earlier.length, language) })} more={day.earlier.length > SHOWN ? () => all('overdue') : undefined} n={day.earlier.length}>
              {day.earlier.slice(0, SHOWN).map((x) => <Line key={x.id} task={x} now={now} meta="day" onOpen={() => open(x)} />)}
            </Part>
          ) : null}
          {day.noDay.length ? (
            <Part title={t('today.noDay')} more={day.noDay.length > SHOWN ? () => all('nodate') : undefined} n={day.noDay.length}>
              {day.noDay.slice(0, SHOWN).map((x) => <Line key={x.id} task={x} now={now} meta="none" onOpen={() => open(x)} />)}
            </Part>
          ) : null}
          {tasks.length ? <Tap testID="all-tasks" onPress={() => router.navigate('/tasks')} accessibilityRole="link" accessibilityLabel={t('today.allTasks')} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 }}><T kind="strong" color="accentInk" style={{ fontWeight: '600' }}>{t('today.allTasks')}</T></Tap> : null}
        </Center>
      </ScrollView>
      {undo ? <UndoBar reply={undo} onUndo={() => { setSent(t('undo')); setNote(null); void takeBack(); }} /> : null}
      <Tell value={text} onChange={(v) => { touch(); setText(v); }} onSend={submit} busy={busy} />
    </KeyboardAvoidingView>
  );
}

/**
 * A few words are said large. A longer answer is set smaller, and never takes more than a
 * few lines: the panel is the top of the screen, and the day belongs under it. What was
 * changed is shown as cards below, and the whole answer is in the conversation.
 */
const HEADLINE_LINES = 6;
const headlineSize = (text: string) => { const n = [...text].length; return n <= 60 ? { font: 27, line: 34 } : n <= 120 ? { font: 21, line: 28 } : { font: 18, line: 25 }; };

/** JustTell speaking: the blue panel at the top. */
function Hero({ date, buttons, said, headline }: { date: string; buttons: ReactNode; said: string; headline: string }) {
  const { c, font, tall } = useTheme();
  const insets = useSafeAreaInsets();
  const size = headlineSize(headline);
  return (
    <View style={{ width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: c.hero, paddingTop: insets.top + 6, paddingBottom: 24, paddingHorizontal: 22, borderBottomStartRadius: 28, borderBottomEndRadius: 28, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <T style={[{ flex: 1, fontSize: 15, color: c.onHeroSoft }, font(500)]} numberOfLines={1}>{date}</T>
        {buttons}
      </View>
      {said ? <T testID="you-said" style={{ fontSize: 15, color: c.onHeroSoft }} numberOfLines={3}>{said}</T> : null}
      <T testID="headline" accessibilityRole="header" accessibilityLiveRegion="polite" numberOfLines={HEADLINE_LINES} style={[{ fontSize: size.font, lineHeight: Math.round(size.line * tall), letterSpacing: tall > 1 || size.font < 27 ? 0 : -0.5, color: c.onHero }, font(600)]}>{headline}</T>
    </View>
  );
}

/** The same screen without AI: a plain title, and a note that says so. An answer takes the note's place. */
function Plain({ date, buttons, said, line }: { date: string; buttons: ReactNode; said: string; line: string }) {
  const { t } = useApp();
  const { c, font, tall } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Center style={{ paddingTop: insets.top + 6, paddingHorizontal: 22, paddingBottom: 2, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flex: 1 }}>
          <T accessibilityRole="header" style={[{ fontSize: 27, lineHeight: Math.round(34 * tall), letterSpacing: tall > 1 ? 0 : -0.5 }, font(600)]}>{t('tab.today')}</T>
          <T kind="label" color="muted" numberOfLines={1}>{date}</T>
        </View>
        {buttons}
      </View>
      <View testID="basic-note" style={{ backgroundColor: c.surface2, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, gap: 4 }}>
        {line ? (
          <>
            {said ? <T testID="you-said" kind="label" color="muted" numberOfLines={3}>{said}</T> : null}
            <T testID="headline" accessibilityLiveRegion="polite" kind="strong">{line}</T>
          </>
        ) : (
          <>
            <T kind="strong" style={{ fontWeight: '600' }}>{t('today.basic')}</T>
            <T color="text2" style={{ fontSize: 15 }}>{t('today.basicHint')}</T>
          </>
        )}
      </View>
    </Center>
  );
}

/** What an answer found or changed: the tasks themselves, as they are now. Left out when the lists below already show them. */
function Answer({ reply, now, tasks, listed }: { reply: Message; now: Date; tasks: Task[]; listed: Set<string> }) {
  const here = new Set(tasks.map((x) => x.id));
  const elsewhere = (id: string) => here.has(id) && !listed.has(id);
  const log = reply.log.some((a) => a.type !== 'DELETED' && elsewhere(a.taskId));
  const queries = reply.queries.filter((q) => q.ids.some(elsewhere));
  if (!log && !queries.length) return null;
  return (
    <View testID="answer" style={{ gap: 10 }}>
      {log ? <LogCard log={reply.log} now={now} /> : null}
      {queries.map((q, i) => <Results key={i} ids={q.ids} total={q.total} filter={q.filter} now={now} tasks={tasks} />)}
    </View>
  );
}

/** A suggestion from the person's own tasks. One main answer, and a way to say no. */
function Offer({ notice: n, now, act, decline }: { notice: Notice; now: Date; act: (actions: Action[], say?: string) => void; decline: () => void }) {
  const { t, language } = useApp();
  const { c, font } = useTheme();
  const waiting = n.kind === 'waiting';
  const yes = () => (waiting ? act([{ do: 'done', id: n.taskId }])
    : act([n.taskId ? { do: 'repeat', id: n.taskId, repeat: n.repeat, date: n.date } : { do: 'add', title: n.title, date: n.date, time: n.time, repeat: n.repeat }]));
  const no = () => (waiting ? act([{ do: 'move', id: n.taskId, date: toDateKey(addDays(now, 1)) }], t('notice.waitingLater')) : decline());
  const pill = { minHeight: 48, borderRadius: 24, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View testID={`offer-${n.kind}`} style={{ backgroundColor: c.accentSoft, borderRadius: 22, padding: 16, gap: 12 }}>
      {waiting ? <T kind="strong">{t('notice.waiting', { title: n.title })}</T> : (
        <View style={{ gap: 3 }}>
          <T kind="strong" style={font(600)} numberOfLines={2}>{n.title}</T>
          {/* Dotted: this is the assistant's guess. */}
          <T style={[{ fontSize: 15, color: c.accentInk, textDecorationLine: 'underline', textDecorationStyle: 'dotted' }, font(500)]}>{repeatLabel({ ...n.repeat, start: n.date }, language)}</T>
          <T color="text2" style={{ fontSize: 15, paddingTop: 3 }}>{t('notice.repeat')}</T>
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tap testID="offer-yes" onPress={yes} accessibilityLabel={t(waiting ? 'notice.waitingYes' : 'notice.repeatYes')} style={[pill, { flex: 1, backgroundColor: c.accent }]}><T kind="strong" center style={[{ color: c.onAccent }, font(600)]}>{t(waiting ? 'notice.waitingYes' : 'notice.repeatYes')}</T></Tap>
        <Tap testID="offer-no" onPress={no} accessibilityLabel={t(waiting ? 'notice.waitingNo' : 'notice.notNow')} style={[pill, { backgroundColor: c.surface }]}><T kind="strong" center color="accentInk" style={font(600)}>{t(waiting ? 'notice.waitingNo' : 'notice.notNow')}</T></Tap>
      </View>
    </View>
  );
}

/** A group under a small heading, with the way to the rest of it. */
function Part({ title, children, more, n }: { title: string; children: ReactNode; more?: () => void; n: number }) {
  const { t, language } = useApp();
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingHorizontal: 10 }}>
        <T kind="label" color="text2" accessibilityRole="header" style={{ flex: 1, fontSize: 15, fontWeight: '600' }}>{title}</T>
        {more ? <Tap onPress={more} accessibilityRole="link" accessibilityLabel={t('chat.showAll', { n: formatNumber(n, language) })} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}><T kind="label" color="accentInk">{t('chat.showAll', { n: formatNumber(n, language) })}</T></Tap> : null}
      </View>
      {children}
    </View>
  );
}

/** One task: a tick, its title, and one quiet line. Dotted means the assistant guessed that part. */
function Line({ task, now, meta, onOpen }: { task: Task; now: Date; meta: 'time' | 'day' | 'none'; onOpen: () => void }) {
  const { t, language } = useApp();
  const { c, font } = useTheme();
  const { toggle } = useTaskActions();
  const done = task.status === 'completed';
  const message = task.draft && !done ? t('draft.ready') : '';
  const when = meta === 'time' ? (task.dueTime ? formatTime(task.dueTime) : '') : meta === 'day' && task.dueDate ? capital(relativeDayLabel(task.dueDate, now), language) : '';
  const guessed = !done && task.guessed.includes(meta === 'time' ? 'time' : 'date') && Boolean(when);
  const again = task.repeat && !done ? repeatLabel(task.repeat, language) : '';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: c.border }}>
      <CheckCircle task={task} onPress={() => toggle(task)} />
      <Tap testID={`task-${task.title}`} onPress={onOpen} accessibilityLabel={[task.title, when, again, message].filter(Boolean).join(', ')} style={{ flex: 1, minHeight: 60, justifyContent: 'center', paddingVertical: 8, paddingEnd: 8, gap: 1 }}>
        <T style={[font(500), done && { textDecorationLine: 'line-through' }]} color={done ? 'muted' : 'text'} numberOfLines={2}>{task.title}</T>
        {when || again || message ? (
          <T style={{ fontSize: 14.5 }} color="muted" numberOfLines={1}>
            {when ? <T style={[{ fontSize: 14.5 }, guessed && { textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: c.accent }]} color="muted">{when}</T> : null}
            {when && again ? ' · ' : ''}{again}
            {(when || again) && message ? ' · ' : ''}{message ? <T style={{ fontSize: 14.5 }} color="accentInk">{message}</T> : null}
          </T>
        ) : null}
      </Tap>
    </View>
  );
}

/** For someone with no tasks yet: ways to say it. They only fill the message box. */
function Examples({ onTry }: { onTry: (text: string) => void }) {
  const { t } = useApp();
  const { c } = useTheme();
  return (
    <View style={{ gap: 10, alignItems: 'flex-start', paddingTop: 4 }}>
      {['1', '2', '3'].map((n) => <Tap key={n} testID={`example-${n}`} onPress={() => onTry(t(`ex.${n}`))} accessibilityLabel={t(`ex.${n}`)} style={{ borderWidth: 1, borderColor: c.borderStrong, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: 'center' }}><T style={{ fontSize: 15 }} color="text2">{t(`ex.${n}`)}</T></Tap>)}
    </View>
  );
}

/** What was just changed, and the way to take it back. */
function UndoBar({ reply, onUndo }: { reply: Message; onUndo: () => void }) {
  const { t } = useApp();
  const { c, font } = useTheme();
  const first = reply.log[0];
  const more = new Set(reply.log.map((a) => a.taskId)).size - 1;
  const text = first ? `${t(`log.${first.type}`)}: ${first.title}${more > 0 ? ` +${more}` : ''}` : reply.text;
  return (
    <Center style={{ paddingHorizontal: 16, paddingBottom: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, backgroundColor: c.invert, borderRadius: 16, paddingStart: 16, paddingEnd: 6 }}>
        <T style={{ flex: 1, fontSize: 15, color: c.onInvert, paddingVertical: 8 }} numberOfLines={1}>{text}</T>
        <Tap testID="undo" onPress={onUndo} accessibilityLabel={t('undo')} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}><T style={[{ fontSize: 15, color: c.onInvert, textDecorationLine: 'underline' }, font(600)]}>{t('undo')}</T></Tap>
      </View>
    </Center>
  );
}
