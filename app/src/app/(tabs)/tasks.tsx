/** Every task, as a list or as a board, with filters. */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, SectionList, View } from 'react-native';
import { formatNumber, parseDateKey, relativeDayLabel, capital, todayKey, type DateFilter, type Task } from '@justtell/core';
import { SyncBar } from '../../features/sync-bar';
import { TaskRow, useTaskActions } from '../../features/task-row';
import { useApp, useData, useNow } from '../../state/app';
import { kv } from '../../state/kv';
import { Calendar } from '../../ui/dates';
import { Icon } from '../../ui/icons';
import { Button, Center, Chip, ChipRow, Field, Header, IconButton, Segments, T, Tap } from '../../ui/kit';
import { Picker, Sheet, useOverlay } from '../../ui/overlay';
import { MAX_WIDTH, radius, useTheme } from '../../ui/theme';

const FILTERS = ['any', 'overdue', 'today', 'tomorrow', 'week', 'month', 'nodate'] as const;
type Layout = 'list' | 'board';

export default function TasksScreen() {
  const { t, language } = useApp();
  const { c, stage: stageColor } = useTheme();
  const { ask } = useOverlay();
  const { tasks: engine } = useData();
  const now = useNow();
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string; at?: string }>();
  const { remove, move } = useTaskActions();

  const [layout, setLayoutState] = useState<Layout>(() => (kv.get('layout') === 'board' ? 'board' : 'list'));
  const [filter, setFilter] = useState<DateFilter>({ type: 'any' });
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [column, setColumn] = useState('todo');
  const [sheet, setSheet] = useState<'dates' | 'category' | null>(null);
  const [moving, setMoving] = useState<Task | null>(null);

  const setLayout = (v: Layout) => { kv.set('layout', v); setLayoutState(v); };
  // Opened from the assistant: "Overdue", "Show all"… as a list, since the board shows one stage at a time.
  useEffect(() => { if (params.filter && FILTERS.includes(params.filter as (typeof FILTERS)[number])) { setFilter({ type: params.filter as DateFilter['type'] }); setCategory(''); setSearch(null); setLayoutState('list'); } }, [params.filter, params.at]);

  const query = search?.trim() || '';
  const options = { category, search: query };
  const counts = engine.getDateFilterCounts({ category }, now);
  const categories = engine.getCategories();
  useEffect(() => { if (category && category !== engine.NO_CATEGORY && !categories.some((x) => x.name === category)) setCategory(''); }, [category, categories, engine]);

  const sections = engine.getListSections(filter, showDone || query ? 'all' : 'open', options, now).filter((s) => s.tasks.length);
  const board = engine.getBoard(filter, options, now).filter((b) => !b.stage.hidden);
  const active = board.find((b) => b.stage.id === column) || board[0];
  const empty = layout === 'list' ? !sections.length : false;
  const filtered = filter.type !== 'any' || Boolean(category) || Boolean(query);
  const reset = () => { setFilter({ type: 'any' }); setCategory(''); setSearch(null); };
  const open = (task: Task) => router.push({ pathname: '/task', params: { id: task.id } });
  const add = () => router.push({ pathname: '/task-form', params: {
    ...(filter.type === 'today' ? { date: todayKey(now) } : filter.type === 'tomorrow' ? { date: todayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) } : {}),
    ...(category && category !== engine.NO_CATEGORY ? { category } : {}), ...(layout === 'board' && active && active.stage.id !== 'done' ? { stage: active.stage.id } : {}),
  } });
  const heading = (key: string) => (key === 'overdue' || key === 'nodate' || key === 'completed' ? t(`filter.${key}`) : capital(relativeDayLabel(key, now), language));
  const clearDone = async (list: Task[]) => { if (await ask({ title: t('tasks.clearDone'), body: t('tasks.clearDoneAsk'), confirm: t('delete'), danger: true })) remove(list); };
  const custom = filter.type === 'custom' ? [filter.from, filter.to].map((k) => (k ? parseDateKey(k)!.toLocaleDateString(language, { day: 'numeric', month: 'short' }) : '…')).join(' – ') : '';
  const doneCount = useMemo(() => engine.getTasks().filter((x) => x.status === 'completed').length, [engine, sections]);

  const bar = (
    <View style={{ gap: 10, paddingBottom: 6 }}>
      <SyncBar />
      {search !== null ? (
        <Center style={{ paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Field testID="search" autoFocus value={search} onChangeText={setSearch} placeholder={t('tasks.search')} returnKeyType="search" autoCorrect={false} box={{ flex: 1 }} style={{ minHeight: 46, paddingVertical: 8 }} />
          <IconButton icon="close" label={t('close')} onPress={() => setSearch(null)} />
        </Center>
      ) : (
        <Center>
          <ChipRow label={t('form.date')}>
            {categories.length ? <Chip testID="category-filter" icon="tag" expand label={category === engine.NO_CATEGORY ? t('tasks.noCategory') : category || t('tasks.allCategories')} on={Boolean(category)} onPress={() => setSheet('category')} /> : null}
            {FILTERS.filter((f) => f === 'any' || f === 'today' || counts[f] || filter.type === f).map((f) => (
              <Chip key={f} testID={`filter-${f}`} label={t(`filter.${f}`)} on={filter.type === f} alert={f === 'overdue'} count={counts[f] ? formatNumber(counts[f]!, language) : undefined} onPress={() => setFilter({ type: f })} />
            ))}
            <Chip testID="filter-custom" icon="calendar" label={custom || t('filter.custom')} on={filter.type === 'custom'} onPress={() => setSheet('dates')} />
          </ChipRow>
        </Center>
      )}
      {layout === 'board' ? (
        <Center>
          <ChipRow>
            {board.map((b) => <Chip key={b.stage.id} testID={`stage-${b.stage.id}`} dot={stageColor(b.stage.color)} label={b.stage.name} count={formatNumber(b.tasks.length, language)} on={b.stage.id === active?.stage.id} onPress={() => setColumn(b.stage.id)} />)}
            <Chip testID="edit-stages" icon="edit" label={t('stages.title')} onPress={() => router.push('/stages')} />
          </ChipRow>
        </Center>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('tab.tasks')} below={bar}>
        <IconButton testID="open-search" icon="search" label={t('tasks.search')} onPress={() => setSearch(search === null ? '' : null)} />
        <Segments label={`${t('tasks.list')} / ${t('tasks.board')}`} style={{ width: 96 }} value={layout} onChange={setLayout} options={[{ value: 'list', label: '', name: t('tasks.list'), icon: 'list' }, { value: 'board', label: '', name: t('tasks.board'), icon: 'board' }]} />
      </Header>

      {empty ? (
        <Center style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 60, gap: 8 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}><Icon name={filtered ? 'search' : 'tasks'} size={28} color={c.accentInk} /></View>
          <T kind="heading" center>{filtered ? t('tasks.noMatch') : t('tasks.empty')}</T>
          {filtered ? <Button kind="soft" small title={t('tasks.clearFilters')} onPress={reset} style={{ marginTop: 8 }} /> : <T color="muted" center>{t('tasks.emptyBody')}</T>}
          {!filtered && doneCount && !showDone ? <Button testID="show-done" kind="text" small title={t('tasks.showDone')} onPress={() => setShowDone(true)} /> : null}
        </Center>
      ) : layout === 'list' ? (
        <SectionList testID="list" sections={sections.map((s) => ({ key: s.key, data: s.tasks }))} keyExtractor={(x) => x.id} stickySectionHeadersEnabled={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 110, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}
          renderSectionHeader={({ section }) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 2, minHeight: 44 }}>
              <T kind="label" accessibilityRole="header" color={section.key === 'overdue' ? 'dangerInk' : 'text2'} style={{ fontSize: 14.5 }}>{heading(section.key)}</T>
              <T kind="small" color="muted">{formatNumber(section.data.length, language)}</T>
              <View style={{ flex: 1 }} />
              {section.key === 'completed' && !query ? <Tap testID="clear-done" onPress={() => clearDone(section.data)} accessibilityLabel={t('tasks.clearDone')} hitSlop={10}><T kind="label" color="muted">{t('tasks.clearDone')}</T></Tap> : null}
            </View>
          )}
          renderItem={({ item, index, section }) => <TaskRow task={item} now={now} grouped={section.key !== 'completed' && section.key !== 'overdue'} last={index === section.data.length - 1} showStage onOpen={() => open(item)} />}
          ListFooterComponent={!query && doneCount ? <View style={{ alignItems: 'center', paddingTop: 20 }}><Button testID="show-done" kind="text" small title={showDone ? t('tasks.hideDone') : t('tasks.showDone')} onPress={() => setShowDone(!showDone)} /></View> : undefined} />
      ) : (
        <ScrollView testID="board" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 110, gap: 10, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
          {active?.tasks.map((task) => (
            <View key={task.id} style={{ backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radius.l, paddingVertical: 2, boxShadow: `0 1px 2px ${c.shadow}` }}>
              <TaskRow task={task} now={now} last onOpen={() => open(task)} onMove={() => setMoving(task)} />
            </View>
          ))}
          {active && !active.tasks.length ? <T color="muted" center style={{ paddingVertical: 48 }}>{filtered ? t('tasks.noMatch') : t('tasks.stageEmpty')}</T> : null}
          {active?.stage.id === 'done' && active.tasks.length ? <Button testID="clear-done" kind="text" small title={t('tasks.clearDone')} onPress={() => clearDone(active.tasks)} /> : null}
        </ScrollView>
      )}

      <View pointerEvents="box-none" style={{ position: 'absolute', bottom: 18, start: 0, end: 0 }}>
        <Center style={{ alignItems: 'flex-end', paddingHorizontal: 20 }}>
          <Tap testID="new-task" onPress={add} accessibilityLabel={t('tasks.new')} fade={0.85} style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', boxShadow: `0 6px 20px ${c.shadow}, 0 2px 5px ${c.shadow}` }}><Icon name="plus" size={26} color={c.onAccent} stroke={2.3} /></Tap>
        </Center>
      </View>

      <Picker open={sheet === 'category'} onClose={() => setSheet(null)} title={t('form.category')} value={category} onPick={setCategory}
        options={[{ value: '', label: t('tasks.allCategories') }, ...categories.map((x) => ({ value: x.name, label: x.name, count: x.count })), { value: engine.NO_CATEGORY, label: t('tasks.noCategory') }]} />
      <Picker open={Boolean(moving)} onClose={() => setMoving(null)} title={t('tasks.moveTo')} value={moving?.stage} onPick={(id) => { if (moving) move(moving, id); }}
        options={engine.getStages().map((s) => ({ value: s.id, label: s.name, color: stageColor(s.color) }))} />
      <DateRange open={sheet === 'dates'} filter={filter} onClose={() => setSheet(null)} onPick={(from, to) => setFilter({ type: 'custom', from, to })} />
    </View>
  );
}

function DateRange({ open, filter, onClose, onPick }: { open: boolean; filter: DateFilter; onClose: () => void; onPick: (from: string, to: string) => void }) {
  const { t, language } = useApp();
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [side, setSide] = useState<'from' | 'to'>('from');
  useEffect(() => { if (open) { setFrom(filter.type === 'custom' ? filter.from || null : null); setTo(filter.type === 'custom' ? filter.to || null : null); setSide('from'); } }, [open]);
  const show = (k: string | null) => (k ? parseDateKey(k)!.toLocaleDateString(language, { day: 'numeric', month: 'short' }) : '…');
  const pick = (key: string) => { if (side === 'from') { setFrom(key); if (to && to < key) setTo(null); setSide('to'); } else setTo(key); };
  return (
    <Sheet open={open} onClose={onClose} title={t('filter.custom')}>
      <View style={{ paddingHorizontal: 20, gap: 14, paddingBottom: 8 }}>
        <Segments label={t('filter.custom')} value={side} onChange={setSide} options={[{ value: 'from', label: `${t('tasks.from')}: ${show(from)}` }, { value: 'to', label: `${t('tasks.to')}: ${show(to)}` }]} />
        <Calendar key={side} value={side === 'from' ? from : to} min={side === 'to' ? from : null} onChange={pick} />
        <Button testID="apply-dates" title={t('done')} disabled={!from} onPress={() => { onPick(from!, to || from!); onClose(); }} />
      </View>
    </Sheet>
  );
}
