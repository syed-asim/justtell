export default {
  units: { minute: ['{n} 分钟'], hour: ['{n} 小时'], day: ['{n} 天'], week: ['{n} 周'], month: ['{n} 个月'], year: ['{n} 年'] },

  'tab.assistant': '助手', 'tab.tasks': '任务', 'tab.settings': '设置',
  ok: '好', cancel: '取消', delete: '删除', save: '保存', done: '完成', back: '返回', close: '关闭', edit: '编辑', add: '添加', undo: '撤销', retry: '重试',

  'auth.tagline': '说出要做的事，它就会变成任务。',
  'auth.google': '使用 Google 继续', 'auth.googleSoon': 'Google 登录尚未设置。', 'auth.or': '或',
  'auth.emailOrPhone': '邮箱或手机号', 'auth.email': '邮箱', 'auth.continue': '继续', 'auth.hint': '我们会发送验证码，无需密码。',
  'auth.codeTitle': '输入验证码', 'auth.codeSent': '我们已向 {to} 发送 6 位验证码。', 'auth.code': '6 位验证码', 'auth.resend': '重新发送验证码', 'auth.resendIn': '{n} 秒后可重新发送', 'auth.change': '使用其他邮箱或号码', 'auth.newCodeSent': '新验证码已发送。',
  'auth.nameTitle': '怎么称呼你？', 'auth.name': '你的名字', 'auth.start': '开始使用',
  'auth.expired': '你已退出登录。重新登录即可同步，任务仍保存在这部手机上。', 'auth.again': '登录',

  'err.offline': '没有网络连接。请检查网络后重试。', 'err.wrong_code': '验证码不正确，请重试。', 'err.code_expired': '验证码已过期，请重新获取。', 'err.too_many': '尝试次数过多，请过几分钟再试。',
  'err.bad_destination': '请检查邮箱地址或手机号。', 'err.phone_country': '请以 + 和国家代码开头输入号码。', 'err.phone_off': '暂时不能用手机号登录，请使用邮箱。', 'err.email_off': '暂时不能用邮箱登录。', 'err.send_failed': '验证码发送失败，请重试。',
  'err.google_failed': 'Google 登录失败，请重试。', 'err.name': '请输入你的名字。', 'err.generic': '出了点问题，请重试。',

  'chat.hello': '你好，{name}', 'chat.intro': '有什么要做的？', 'chat.placeholder': '告诉我要做什么…', 'chat.send': '发送', 'chat.clear': '清空对话', 'chat.clearAsk': '清空这个对话？任务会保留。', 'chat.thinking': '稍等…', 'chat.showAll': '显示全部：{n}',
  'ex.1': '提醒我明天下午5点给妈妈打电话', 'ex.2': '每周一早上7点去健身', 'ex.3': '我今天有什么任务？',

  'sync.offline': '离线。更改已保存在这部手机上。', 'sync.waiting': '等待同步：{n}', 'sync.syncing': '正在同步…', 'sync.done': '已同步', 'sync.failed': '同步失败，稍后会自动重试。', 'sync.now': '立即同步',

  'tasks.list': '列表', 'tasks.board': '看板', 'tasks.search': '搜索任务', 'tasks.new': '新任务', 'tasks.empty': '这里还什么都没有', 'tasks.emptyBody': '添加任务，或直接告诉助手。', 'tasks.noMatch': '没有匹配的任务', 'tasks.clearFilters': '清除筛选', 'tasks.allCategories': '所有分类', 'tasks.noCategory': '无分类',
  'tasks.clearDone': '清除已完成', 'tasks.clearDoneAsk': '删除所有已完成的任务？', 'tasks.showDone': '显示已完成', 'tasks.hideDone': '隐藏已完成', 'tasks.moveTo': '移到', 'tasks.markDone': '标记为完成', 'tasks.markOpen': '标记为未完成', 'tasks.deleted': '任务已删除', 'tasks.completed': '任务已完成', 'tasks.saved': '任务已保存', 'tasks.next': '下一次：{when}', 'tasks.stageEmpty': '这个阶段没有任务', 'tasks.from': '从', 'tasks.to': '到',
  'filter.any': '任何日期', 'filter.overdue': '已逾期', 'filter.today': '今天', 'filter.tomorrow': '明天', 'filter.week': '本周', 'filter.month': '本月', 'filter.nodate': '无日期', 'filter.custom': '选择日期', 'filter.completed': '已完成', 'filter.upcoming': '即将到来',

  'form.new': '新任务', 'form.edit': '编辑任务', 'form.title': '标题', 'form.titleHint': '要做什么？', 'form.titleNeeded': '请填写任务标题。', 'form.notes': '备注', 'form.date': '日期', 'form.time': '时间', 'form.none': '无', 'form.priority': '优先级', 'form.category': '分类', 'form.newCategory': '新分类', 'form.stage': '阶段', 'form.reminder': '提醒', 'form.remindAt': '提醒时间', 'form.alarm': '闹钟声音', 'form.alarmHint': '比普通通知响得更久、更大声。', 'form.again': '持续提醒', 'form.againNone': '一次', 'form.againEvery': '每 {span}', 'form.more': '更多选项', 'form.discardAsk': '放弃更改？', 'form.discard': '放弃', 'form.keep': '继续编辑', 'form.deleteAsk': '删除这个任务？', 'form.clearDate': '移除日期', 'form.clearTime': '移除时间', 'form.previousMonth': '上个月', 'form.nextMonth': '下个月',
  'priority.low': '低', 'priority.medium': '中', 'priority.high': '高',

  'repeat.title': '重复', 'repeat.none': '不重复', 'repeat.custom': '自定义', 'repeat.day': '每天', 'repeat.week': '每周', 'repeat.month': '每月', 'repeat.hour': '每小时', 'repeat.year': '每年', 'repeat.lastAt': '最后一次 {time}', 'repeat.workdays': '周一至周五', 'repeat.weekends': '每个周末', 'repeat.n': '每 {span}', 'repeat.every': '每', 'repeat.days': '星期', 'repeat.onDay': '{n} 日', 'repeat.sameDate': '相同日期', 'repeat.sameWeekday': '相同星期', 'repeat.weekNumber': '第 {n} 周', 'repeat.lastWeek': '最后一周', 'repeat.after': '完成后 {span}', 'repeat.fromDone': '从完成那天算起', 'repeat.ends': '结束', 'repeat.never': '永不', 'repeat.onDate': '在某个日期', 'repeat.afterTimes': '重复若干次后', 'repeat.until': '直到 {date}',
  'offset.none': '到期时', 'offset.before': '提前 {span}', 'offset.custom': '选择时间',

  'stage.todo': '待办', 'stage.in_progress': '进行中', 'stage.done': '已完成',
  'stages.title': '看板阶段', 'stages.hint': '重命名、添加、隐藏或排列看板的列。', 'stages.add': '添加阶段', 'stages.name': '阶段名称', 'stages.color': '颜色', 'stages.show': '在看板上显示', 'stages.up': '上移', 'stages.down': '下移', 'stages.deleteAsk': '删除这个阶段？其中的任务会移到“{name}”。',
  'error.stageName': '请填写阶段名称。', 'error.stageTaken': '已有同名阶段。', 'error.stageLimit': '阶段数量已达上限。', 'error.reminderDate': '请选择提醒的日期和时间。', 'error.invalid': '无法保存，请检查内容。', 'error.gone': '该任务已不存在。',

  'set.account': '账号', 'set.name': '名字', 'set.language': '语言', 'set.appearance': '外观', 'set.system': '跟随手机', 'set.light': '浅色', 'set.dark': '深色', 'set.reminders': '提醒', 'set.reminderTime': '默认提醒时间', 'set.reminderTimeHint': '用于有日期但没有时间的任务。', 'set.snooze': '稍后提醒间隔', 'set.notifications': '通知', 'set.notificationsOn': '已允许', 'set.notificationsOff': '已关闭。打开后才能收到提醒。', 'set.turnOn': '打开', 'set.notificationsWeb': '提醒功能在手机应用中可用。', 'set.data': '你的数据', 'set.export': '导出我的数据', 'set.signOut': '退出登录', 'set.signOutAsk': '要在这部手机上退出登录吗？', 'set.signOutLost': '尚未同步的更改将会丢失：{n}', 'set.deleteAccount': '删除账号', 'set.deleteAccountAsk': '删除你的账号？所有任务和消息将被永久删除。', 'set.deleteForGood': '永久删除', 'set.restart': '应用将重新启动以更改文字方向。', 'set.version': '版本 {v}',

  'notify.channel': '提醒', 'notify.alarmChannel': '闹钟', 'notify.done': '完成', 'notify.snooze': '稍后提醒', 'notify.due': '到期：{when}', 'notify.now': '提醒',

  'log.ADDED': '已添加', 'log.UPDATED': '已更新', 'log.COMPLETED': '已完成', 'log.REOPENED': '已重新打开', 'log.DELETED': '已删除', 'log.RESTORED': '已恢复',
  'sum.completed': '今天完成', 'sum.today': '今天到期', 'sum.overdue': '已逾期', 'sum.open': '未完成', 'sum.next': '接下来：{title}',

  'tab.today': '今天', 'today.count': ['今天有{n}件事。'], 'today.first': '第一件：{title}，{time}。', 'today.none': '今天没有安排。', 'today.earlier': '之前剩下的：{n}', 'today.noDay': '还没有日期', 'today.youSaid': '你说：{text}', 'today.allTasks': '全部任务', 'today.basic': '基础模式', 'today.basicHint': '助手现在没有使用 AI。你仍然可以通过打字来添加、修改和完成任务。', 'today.conversation': '对话', 'notice.waiting': '“{title}”有消息了吗？', 'notice.waitingYes': '有了，已完成', 'notice.waitingNo': '还没有', 'notice.waitingLater': '我明天再问你。', 'notice.repeat': '你经常做这件事。要让它自动重复吗？', 'notice.repeatYes': '重复', 'notice.notNow': '暂时不用', 'did.title': '我做了什么', 'did.intro': '我改动的每一处，以及原因。你可以撤销改动，从最近的开始。', 'did.empty': '还没有。我替你改动内容后会显示在这里。', 'did.suggestion': '你接受的一条建议', 'task.noDay': '没有日期', 'task.anyTime': '任意时间', 'task.reminder': '提醒：{when}', 'task.noReminder': '不提醒', 'task.guess': '虚线部分是我猜的。点一下可以修改。', 'task.allSettings': '全部设置',
  'a.hello': '你好！告诉我要做什么，我会帮你记住。',
  'a.help': '告诉我任务和时间。你也可以告诉我进展，比如“报告做完了”“水龙头在进行中”“把它改到周五”，或者问有哪些安排。说“撤销”可以取消上一次更改。',
  'a.anytime': '不客气！', 'a.okay': '好的。', 'a.failed': '没有成功，换个说法试试。', 'a.askWhat': '要添加什么？',
  'a.notUnderstood': '我没听懂。我可以添加、修改、查找和完成任务。', 'a.notFound': '找不到名为“{title}”的任务。', 'a.whichTask': '你指的是哪个任务？', 'a.whichOne': '你指的是哪一个？',
  'a.guessedDay': '日期是我猜的。', 'a.already': '“{title}”已经在你的清单里了。', 'a.alreadyWhen': '“{title}”已经在你的清单里了：{when}。', 'a.alreadyNow': '“{title}”本来就在你的清单里，现在是：{when}。', 'a.nothingAdded': '好的。我没有添加任何内容。',
  'a.added': '已添加“{title}”。', 'a.addedWhen': '已添加“{title}”：{when}。', 'a.addedMany': '已添加任务：{n}', 'a.repeats': '重复：{detail}。', 'a.reminderSet': '提醒：{when}。',
  'a.completed': '做得好！“{title}”已完成。', 'a.next': '下一次：{when}。', 'a.alreadyDone': '“{title}”已经完成了。', 'a.alreadyOpen': '“{title}”已经在列表里了。', 'a.restored': '“{title}”已回到列表。', 'a.deleted': '已删除“{title}”。说“撤销”可以恢复。',
  'a.updated': '已更新“{title}”：{detail}。', 'a.moved': '已更改“{title}”：{when}。', 'a.reminderOn': '我会提醒你“{title}”：{when}。', 'a.reminderOff': '不再提醒“{title}”。', 'a.askWhen': '“{title}”安排在什么时候？', 'a.timePassed': '那个时间已经过了。',
  'a.summary': '这是你今天的情况。', 'a.found': '找到了这些。', 'a.noneOverdue': '没有逾期的任务。', 'a.noneCompleted': '还没有完成的任务。', 'a.listEmpty': '列表是空的。', 'a.nothingPlanned': '没有安排。', 'a.startWith': '先做“{title}”（{why}）。',
  'a.list.today': '今天：{n}', 'a.list.tomorrow': '明天：{n}', 'a.list.overdue': '已逾期：{n}', 'a.list.upcoming': '即将到来：{n}', 'a.list.completed': '已完成：{n}', 'a.list.pending': '未完成的任务：{n}',
  'a.statusIs': '“{title}”：{stage}。', 'a.confirmDone': '“{title}”完成了吗？', 'a.confirm': '你是指“{title}”吗？', 'a.confirmMany': '这会更改多个任务：{n}。继续吗？', 'a.deleteMany': '这会删除多个任务：{n}。继续吗？', 'a.addIt': '找不到名为“{title}”的任务。要添加吗？', 'a.noStage': '没有名为“{name}”的阶段。要添加吗？', 'a.stageAdded': '已添加阶段：{name}。', 'a.changedMany': '好了。更改：{n}', 'a.skipped': '我不确定怎么处理“{text}”。', 'a.nothingToChange': '没有需要更改的内容。', 'a.undone': '已撤销：“{title}”。', 'a.undoneMany': '已撤销。更改：{n}', 'a.nothingToUndo': '没有可以撤销的操作。',
  'a.planSay': '今天可以这样安排。', 'a.planned': '今天安排好了。', 'a.sickSay': '早日康复。要把可以等的事挪到明天吗？', 'a.sickNone': '早日康复。今天没有需要挪动的事。', 'a.cleared': '今天空出来了。好好休息。', 'a.clearedSome': '可以等的事已经挪到明天。好好休息。', 'a.offerLeft': '好的。一切保持原样。', 'a.offerGone': '没有需要更改的了。', 'a.suggestSay': '要按下面这样设置吗？', 'a.drafted': '我为“{title}”写了一条消息。', 'a.draftReady': '消息已备好，随时可以发送。', 'a.draftsReady': '消息都已备好，随时可以发送。',
  'offer.usePlan': '就按这个计划', 'offer.clearDay': '清空我的今天', 'offer.yes': '好，就这样', 'offer.tip': '点一行可以把它排除。', 'offer.dotted': '虚线表示是我猜的。', 'offer.message': '一条待发送的消息', 'offer.planStopped': '我不会再主动建议计划了。想要时说“{say}”就行。', 'ex.plan': '帮我安排今天',
  'draft.ready': '消息已备好', 'draft.title': '一条可以发送的消息', 'draft.hint': '在你自己发送之前，不会发出任何内容。', 'draft.copy': '复制', 'draft.share': '发送…', 'draft.copied': '已复制', 'draft.remove': '移除消息', 'draft.removed': '消息已移除', 'ex.done': '“{title}”做完了', 'ex.doing': '开始做“{title}”了',
  'voice.talk': '说话', 'voice.listening': '正在听', 'voice.hint': '说说哪些做完了、哪些有变化、还有什么新的事。', 'voice.done': '说完了', 'voice.working': '稍等，正在理解你说的话…', 'voice.none': '我什么都没听到。请靠近手机再试一次。', 'voice.denied': 'JustTell 没有使用麦克风的权限。你可以在手机设置里更改。', 'voice.failed': '我没听清这段录音。请再试一次，或者直接输入。', 'voice.sample': '示例录音',
  'read.more': '从照片或文字添加', 'read.camera': '拍照', 'read.library': '选择照片', 'read.paste': '粘贴文字', 'read.pasteHint': '一封邮件、一条消息、一份清单…', 'read.go': '找出要做的事', 'read.reading': '正在读…', 'read.failed': '我没能读出来。请再试一次。', 'read.private': '只读一次，不会保存。在你同意之前不会添加任何内容。', 'read.noPhoto': '现在无法读取照片。', 'read.sample': '示例：此预览无法识别照片。',
  'a.foundSay': ['我找到{n}件要做的事。'], 'a.foundAsk': ['还有{n}个问题。'], 'a.foundOnlyAsk': ['我不确定有没有读对。'], 'a.foundPlain': '我可以把它存成一个任务。', 'a.foundNone': '我没在里面找到要做的事。', 'a.foundAdded': ['已添加{n}个任务。'],
  'offer.addN': ['添加{n}个任务'], 'offer.isThis': '这里写的是“{title}”吗？', 'offer.itIs': '是', 'offer.skip': '跳过', 'offer.fromText': '每个任务下面是它的出处。',
  'camera.denied': 'JustTell 没有使用相机的权限。你可以在手机设置里更改。', 'notify.morning': ['今天有{n}件事'], 'notify.morningAsk': '要我安排一下今天吗？', 'notify.morningChannel': '早间消息', 'notify.replyChannel': '回复', 'notify.tell': '回复', 'notify.tellHint': '告诉 JustTell…', 'notify.tellSend': '发送', 'set.morning': '早间消息', 'set.morningHint': '在事情多的日子，赶在提醒之前。',
  // What the assistant remembers about the person (memory.js), and the page in Settings that shows it.
  'a.remembered': '我会记住：{fact}', 'a.forgotten': '我已经忘掉了。', 'a.memoryOff': '记忆功能已关闭。可以在设置中打开。', 'a.memoryFull': '我最多只能记住 {n} 件事。请先在设置中删除一件。', 'a.memoryFirst': '可以在设置中查看和删除我记住的内容。', 'memory.title': 'JustTell 了解我的内容', 'memory.switch': '记住我说的关于自己的事', 'memory.hint': '比如你的工作时间或休息日，这样回答才会适合你的一天。这些会随你的消息一起发送给助手。', 'memory.told': '你告诉它的', 'memory.none': '还没有。说一句“我上夜班”之类的话，它就会记住。', 'memory.seen': '从你的任务看出的', 'memory.seenNone': '带时间的任务还不够多。', 'memory.hours': '你的任务大多在 {from} 到 {to} 之间。', 'memory.lead': '你通常希望{span}收到提醒。', 'memory.offAsk': '要关闭吗？JustTell 记住的关于你的内容将被删除。', 'memory.off': '关闭', 'memory.forget': '忘掉',
  // The language task titles are written in (a setting).
  'set.titles': '任务使用的语言', 'set.titlesSpoken': '我说的语言', 'set.titlesHint': '无论你说哪种语言，清单都保持同一种语言。',
};
