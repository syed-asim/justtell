import { View } from 'react-native';
import { formatDueLabel, formatTime, isOverdue, repeatLabel, todayKey, type Task } from '@justtell/core';
import { useApp, useData } from '../state/app';
import { Icon, type IconName } from '../ui/icons';
import { T, Tap, buzz } from '../ui/kit';
import { useOverlay } from '../ui/overlay';
import { hairline, useTheme, type Colors } from '../ui/theme';

/** Ticking tasks off and on again, with undo. */
export function useTaskActions() {
  const client = useData();
  const { t } = useApp();
  const { notify } = useOverlay();
  const engine = client.tasks;
  const undo = (run: () => void) => ({ label: t('undo'), run });
  const completed = (task: Task) => {
    const done = engine.completeTask(task.id);
    buzz();
    notify({
      text: done.nextDueDate ? t('tasks.next', { when: formatDueLabel({ dueDate: done.nextDueDate, dueTime: task.dueTime }) }) : t('tasks.completed'),
      action: undo(() => { if (done.repeated) engine.undoRepeatCompletion(done.id); else { engine.reopenTask(task.id); if (task.stage !== 'done') engine.setTaskStage(task.id, task.stage); } }),
    });
  };
  return {
    toggle(task: Task) { if (task.status === 'completed') engine.reopenTask(task.id); else completed(task); },
    move(task: Task, stage: string) { if (stage === task.stage) return; if (stage === 'done') completed(task); else engine.setTaskStage(task.id, stage); },
    remove(tasks: Task[]) { const ids = tasks.map((x) => x.id); engine.deleteTasks(ids); notify({ text: t('tasks.deleted'), action: undo(() => engine.restoreTasks(ids)) }); },
  };
}

export function CheckCircle({ task, size = 24, onPress }: { task: Task; size?: number; onPress: () => void }) {
  const { c } = useTheme();
  const { t } = useApp();
  const done = task.status === 'completed';
  const ring = task.priority === 'high' ? c.high : c.borderStrong;
  return (
    <Tap testID={`check-${task.title}`} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={`${done ? t('tasks.markOpen') : t('tasks.markDone')}: ${task.title}`} hitSlop={{ top: 4, bottom: 4 }} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: done ? 0 : 2, borderColor: ring, backgroundColor: done ? c.success : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {done ? <Icon name="check" size={size * 0.62} color={c.surface} stroke={3} /> : null}
      </View>
    </Tap>
  );
}

function Meta({ icon, text, color = 'muted' }: { icon?: IconName; text?: string; color?: keyof Colors }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
      {icon ? <Icon name={icon} size={13} color={c[color]} /> : null}
      {text ? <T kind="small" color={color} numberOfLines={1} style={{ flexShrink: 1 }}>{text}</T> : null}
    </View>
  );
}

/** One task in a list. `grouped`: under a day heading, so only the time is repeated. */
export function TaskRow({ task, now, onOpen, onMove, grouped, last, showStage }: { task: Task; now: Date; onOpen: () => void; onMove?: () => void; grouped?: boolean; last?: boolean; showStage?: boolean }) {
  const { c, stage: stageColor } = useTheme();
  const { t, language } = useApp();
  const client = useData();
  const { toggle } = useTaskActions();
  const done = task.status === 'completed';
  const late = !done && isOverdue(task, now);
  const due = task.dueDate ? (grouped && !late ? (task.dueTime ? formatTime(task.dueTime) : '') : formatDueLabel(task, now)) : '';
  const stage = showStage && task.stage !== 'todo' && task.stage !== 'done' ? client.tasks.getStage(task.stage) : null;
  const alarm = !done && task.reminderEnabled && task.alarmSound;
  const meta = [
    due ? <Meta key="due" icon={late ? 'clock' : undefined} text={due} color={late ? 'text2' : task.dueDate === todayKey(now) && !done ? 'accentInk' : 'muted'} /> : null,
    task.priority === 'high' && !done ? <Meta key="high" icon="flag" text={t('priority.high')} color="dangerInk" /> : null,
    task.repeat && !done ? <Meta key="repeat" icon="repeat" text={repeatLabel(task.repeat, language, { short: true })} /> : null,
    alarm ? <Meta key="alarm" icon="alarm" /> : null,
    stage ? <View key="stage" style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: stageColor(stage.color) }} /><T kind="small" color="muted" numberOfLines={1}>{stage.name}</T></View> : null,
    task.draft && !done ? <Meta key="draft" icon="message" text={t('draft.ready')} color="accentInk" /> : null,
    task.category ? <Meta key="category" icon="tag" text={task.category} /> : null,
    task.description ? <Meta key="notes" icon="notes" /> : null,
  ].filter(Boolean);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingStart: 6 }}>
      <CheckCircle task={task} onPress={() => toggle(task)} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', borderBottomWidth: last ? 0 : hairline, borderBottomColor: c.borderStrong }}>
        <Tap testID={`task-${task.title}`} onPress={onOpen} accessibilityLabel={[task.title, due, late ? t('filter.overdue') : ''].filter(Boolean).join(', ')} accessibilityHint={t('edit')} style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingTop: 10, paddingBottom: 11, paddingEnd: 16, gap: 3 }}>
          <T style={[{ fontSize: 15.5 }, done && { textDecorationLine: 'line-through' }]} color={done ? 'muted' : 'text'} numberOfLines={3}>{task.title}</T>
          {meta.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2, alignItems: 'center' }}>{meta}</View> : null}
        </Tap>
        {onMove ? <Tap testID={`move-${task.title}`} onPress={onMove} accessibilityLabel={`${t('tasks.moveTo')}: ${task.title}`} style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name="move" size={18} color={c.muted} /></Tap> : null}
      </View>
    </View>
  );
}
