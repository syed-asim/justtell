/** Every text the app and the assistant can show. The other languages have the same keys. */
export default {
  units: { minute: ['{n} minute', '{n} minutes'], hour: ['{n} hour', '{n} hours'], day: ['{n} day', '{n} days'], week: ['{n} week', '{n} weeks'], month: ['{n} month', '{n} months'], year: ['{n} year', '{n} years'] },

  'tab.assistant': 'Assistant', 'tab.tasks': 'Tasks', 'tab.settings': 'Settings',
  ok: 'OK', cancel: 'Cancel', delete: 'Delete', save: 'Save', done: 'Done', back: 'Back', close: 'Close', edit: 'Edit', add: 'Add', undo: 'Undo', retry: 'Try again',

  'auth.tagline': 'Say what you need to do. It becomes a task.',
  'auth.google': 'Continue with Google', 'auth.googleSoon': "Google sign-in isn't set up yet.", 'auth.or': 'or',
  'auth.emailOrPhone': 'Email or phone number', 'auth.email': 'Email', 'auth.continue': 'Continue', 'auth.hint': "We'll send you a code. No password needed.",
  'auth.codeTitle': 'Enter your code', 'auth.codeSent': 'We sent a 6-digit code to {to}.', 'auth.code': '6-digit code', 'auth.resend': 'Send a new code', 'auth.resendIn': 'Send a new code in {n} s', 'auth.change': 'Use a different email or number', 'auth.newCodeSent': 'New code sent.',
  'auth.nameTitle': "What's your name?", 'auth.name': 'Your name', 'auth.start': 'Get started',
  'auth.expired': "You've been signed out. Sign in again to sync. Your tasks are still on this phone.", 'auth.again': 'Sign in',

  'err.offline': 'No connection. Check your internet and try again.', 'err.wrong_code': "That code isn't right. Try again.", 'err.code_expired': 'That code has expired. Ask for a new one.', 'err.too_many': 'Too many attempts. Wait a few minutes, then try again.',
  'err.bad_destination': 'Check the email address or phone number.', 'err.phone_country': 'Start the number with + and your country code.', 'err.phone_off': 'Phone sign-in is not available yet. Use your email.', 'err.email_off': 'Email sign-in is not available yet.', 'err.send_failed': "We couldn't send the code. Try again.",
  'err.google_failed': "Google sign-in didn't work. Try again.", 'err.name': 'Enter your name.', 'err.generic': 'Something went wrong. Try again.',

  'chat.hello': 'Hi {name}', 'chat.intro': 'What do you need to get done?', 'chat.placeholder': 'Tell me what to do…', 'chat.send': 'Send', 'chat.clear': 'Clear chat', 'chat.clearAsk': 'Clear this chat? Your tasks stay.', 'chat.thinking': 'Thinking…', 'chat.showAll': 'Show all: {n}',
  'ex.1': 'Remind me to call Mom tomorrow at 5 PM', 'ex.2': 'Gym every Monday at 7 AM', 'ex.3': 'What do I have today?',

  'sync.offline': 'Offline. Changes are saved on this phone.', 'sync.waiting': 'Waiting to sync: {n}', 'sync.syncing': 'Syncing…', 'sync.done': 'Synced', 'sync.failed': "Couldn't sync. We'll keep trying.", 'sync.now': 'Sync now',

  'tasks.list': 'List', 'tasks.board': 'Board', 'tasks.search': 'Search tasks', 'tasks.new': 'New task', 'tasks.empty': 'Nothing here yet', 'tasks.emptyBody': 'Add a task, or tell the assistant.', 'tasks.noMatch': 'No matching tasks', 'tasks.clearFilters': 'Clear filters', 'tasks.allCategories': 'All categories', 'tasks.noCategory': 'No category',
  'tasks.clearDone': 'Clear completed', 'tasks.clearDoneAsk': 'Delete all completed tasks?', 'tasks.showDone': 'Show completed', 'tasks.hideDone': 'Hide completed', 'tasks.moveTo': 'Move to', 'tasks.markDone': 'Mark as done', 'tasks.markOpen': 'Mark as not done', 'tasks.deleted': 'Task deleted', 'tasks.completed': 'Task completed', 'tasks.saved': 'Task saved', 'tasks.next': 'Next: {when}', 'tasks.stageEmpty': 'Nothing in this stage', 'tasks.from': 'From', 'tasks.to': 'To',
  'filter.any': 'Any date', 'filter.overdue': 'Overdue', 'filter.today': 'Today', 'filter.tomorrow': 'Tomorrow', 'filter.week': 'This week', 'filter.month': 'This month', 'filter.nodate': 'No date', 'filter.custom': 'Choose dates', 'filter.completed': 'Completed', 'filter.upcoming': 'Upcoming',

  'form.new': 'New task', 'form.edit': 'Edit task', 'form.title': 'Title', 'form.titleHint': 'What needs to be done?', 'form.titleNeeded': 'Give the task a title.', 'form.notes': 'Notes', 'form.date': 'Date', 'form.time': 'Time', 'form.none': 'None', 'form.priority': 'Priority', 'form.category': 'Category', 'form.newCategory': 'New category', 'form.stage': 'Stage', 'form.reminder': 'Reminder', 'form.remindAt': 'Remind me at', 'form.alarm': 'Alarm sound', 'form.alarmHint': 'Rings longer and louder than a normal notification.', 'form.again': 'Keep reminding me', 'form.againNone': 'Once', 'form.againEvery': 'Every {span}', 'form.more': 'More options', 'form.discardAsk': 'Discard your changes?', 'form.discard': 'Discard', 'form.keep': 'Keep editing', 'form.deleteAsk': 'Delete this task?', 'form.clearDate': 'Remove date', 'form.clearTime': 'Remove time', 'form.previousMonth': 'Previous month', 'form.nextMonth': 'Next month',
  'priority.low': 'Low', 'priority.medium': 'Medium', 'priority.high': 'High',

  'repeat.title': 'Repeat', 'repeat.none': "Doesn't repeat", 'repeat.custom': 'Custom', 'repeat.day': 'Every day', 'repeat.week': 'Every week', 'repeat.month': 'Every month', 'repeat.year': 'Every year', 'repeat.workdays': 'Every weekday', 'repeat.weekends': 'Every weekend', 'repeat.n': 'Every {span}', 'repeat.every': 'Every', 'repeat.days': 'Days', 'repeat.onDay': 'day {n}', 'repeat.sameDate': 'Same date', 'repeat.sameWeekday': 'Same weekday', 'repeat.weekNumber': 'week {n}', 'repeat.lastWeek': 'last week', 'repeat.after': '{span} after it is done', 'repeat.fromDone': 'Count from when I finish it', 'repeat.ends': 'Ends', 'repeat.never': 'Never', 'repeat.onDate': 'On a date', 'repeat.afterTimes': 'After a number of times', 'repeat.until': 'until {date}',
  'offset.none': 'At the due time', 'offset.before': '{span} before', 'offset.custom': 'Choose a time',

  'stage.todo': 'To do', 'stage.in_progress': 'In progress', 'stage.done': 'Done',
  'stages.title': 'Board stages', 'stages.hint': 'Rename, add, hide or reorder the columns of your board.', 'stages.add': 'Add a stage', 'stages.name': 'Stage name', 'stages.color': 'Color', 'stages.show': 'Show on board', 'stages.up': 'Move up', 'stages.down': 'Move down', 'stages.deleteAsk': 'Delete this stage? Its tasks move to {name}.',
  'error.stageName': 'Give the stage a name.', 'error.stageTaken': 'There is already a stage with this name.', 'error.stageLimit': "You've reached the maximum number of stages.", 'error.reminderDate': 'Choose a date and time for the reminder.', 'error.invalid': "That can't be saved. Check the details.", 'error.gone': 'That task no longer exists.',

  'set.account': 'Account', 'set.name': 'Name', 'set.language': 'Language', 'set.appearance': 'Appearance', 'set.system': 'Same as phone', 'set.light': 'Light', 'set.dark': 'Dark', 'set.reminders': 'Reminders', 'set.reminderTime': 'Default reminder time', 'set.reminderTimeHint': 'For tasks with a date but no time.', 'set.snooze': 'Snooze for', 'set.notifications': 'Notifications', 'set.notificationsOn': 'Allowed', 'set.notificationsOff': 'Off. Turn them on to get reminders.', 'set.turnOn': 'Turn on', 'set.notificationsWeb': 'Reminders work in the phone app.', 'set.data': 'Your data', 'set.export': 'Export my data', 'set.signOut': 'Sign out', 'set.signOutAsk': 'Sign out of this phone?', 'set.signOutLost': 'Some changes are not synced yet and will be lost: {n}', 'set.deleteAccount': 'Delete account', 'set.deleteAccountAsk': 'Delete your account? All your tasks and messages are removed for good.', 'set.deleteForGood': 'Delete for good', 'set.restart': 'The app restarts to change the text direction.', 'set.version': 'Version {v}',

  'notify.channel': 'Reminders', 'notify.alarmChannel': 'Alarms', 'notify.done': 'Done', 'notify.snooze': 'Snooze', 'notify.due': 'Due {when}', 'notify.now': 'Reminder',

  'log.ADDED': 'Added', 'log.UPDATED': 'Updated', 'log.COMPLETED': 'Completed', 'log.REOPENED': 'Reopened', 'log.DELETED': 'Deleted', 'log.RESTORED': 'Restored',
  'sum.completed': 'Done today', 'sum.today': 'Due today', 'sum.overdue': 'Overdue', 'sum.open': 'Open', 'sum.next': 'Up next: {title}',

  'a.hello': 'Hi! Tell me what you need to do, and I’ll keep track of it.',
  'a.help': 'Tell me about a task and when it is due. You can also tell me how it is going, like “I finished the report”, “the tap is in progress” or “move it to Friday”, or ask what is due. Say “undo” to take the last change back.',
  'a.anytime': 'Anytime!', 'a.okay': 'Okay.', 'a.failed': 'That didn’t work. Try saying it another way.', 'a.askWhat': 'What should I add?',
  'a.notUnderstood': 'I didn’t understand that. I can add, change, find and complete tasks.', 'a.notFound': 'I can’t find a task called “{title}”.', 'a.whichTask': 'Which task do you mean?', 'a.whichOne': 'Which one do you mean?',
  'a.added': 'Added “{title}”.', 'a.addedWhen': 'Added “{title}” for {when}.', 'a.addedMany': 'Tasks added: {n}', 'a.repeats': 'Repeats: {detail}.', 'a.reminderSet': 'Reminder: {when}.',
  'a.completed': 'Nice work! “{title}” is done.', 'a.next': 'Next time: {when}.', 'a.alreadyDone': '“{title}” is already done.', 'a.alreadyOpen': '“{title}” is already on your list.', 'a.restored': '“{title}” is back on your list.', 'a.deleted': 'Deleted “{title}”. Say “undo” to bring it back.',
  'a.updated': '“{title}” updated: {detail}.', 'a.moved': '“{title}” moved: {when}.', 'a.reminderOn': 'I’ll remind you about “{title}”: {when}.', 'a.reminderOff': 'No more reminders for “{title}”.', 'a.askWhen': 'When should “{title}” be?', 'a.timePassed': 'That time has already passed.',
  'a.summary': 'Here is your day.', 'a.found': 'Here is what I found.', 'a.noneOverdue': 'Nothing is overdue.', 'a.noneCompleted': 'Nothing completed yet.', 'a.listEmpty': 'Your list is empty.', 'a.nothingPlanned': 'Nothing planned.', 'a.startWith': 'Start with “{title}” ({why}).',
  'a.list.today': 'Today: {n}', 'a.list.tomorrow': 'Tomorrow: {n}', 'a.list.overdue': 'Overdue: {n}', 'a.list.upcoming': 'Upcoming: {n}', 'a.list.completed': 'Completed: {n}', 'a.list.pending': 'Open tasks: {n}',
  'a.statusIs': '“{title}” is in {stage}.', 'a.confirmDone': 'Is “{title}” done?', 'a.confirm': 'Do you mean “{title}”?', 'a.confirmMany': 'That changes several tasks: {n}. Go ahead?', 'a.deleteMany': 'That deletes several tasks: {n}. Go ahead?', 'a.addIt': 'I can’t find a task called “{title}”. Should I add it?', 'a.noStage': 'There is no stage called “{name}”. Should I add it?', 'a.stageAdded': 'Stage added: {name}.', 'a.changedMany': 'Done. Changes made: {n}', 'a.skipped': 'I wasn’t sure what to do with “{text}”.', 'a.nothingToChange': 'There is nothing to change.', 'a.undone': 'I’ve undone that: “{title}”.', 'a.undoneMany': 'I’ve undone that. Changes taken back: {n}', 'a.nothingToUndo': 'There is nothing to undo.', 'ex.done': 'I finished “{title}”', 'ex.doing': 'I started “{title}”',
};
