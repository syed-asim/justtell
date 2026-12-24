// Forms: one, two, 3 to 10, 11 and more.
export default {
  units: { minute: ['دقيقة واحدة', 'دقيقتين', '{n} دقائق', '{n} دقيقة'], hour: ['ساعة واحدة', 'ساعتين', '{n} ساعات', '{n} ساعة'], day: ['يوم واحد', 'يومين', '{n} أيام', '{n} يومًا'], week: ['أسبوع واحد', 'أسبوعين', '{n} أسابيع', '{n} أسبوعًا'], month: ['شهر واحد', 'شهرين', '{n} أشهر', '{n} شهرًا'], year: ['سنة واحدة', 'سنتين', '{n} سنوات', '{n} سنة'] },

  'tab.assistant': 'المساعد', 'tab.tasks': 'المهام', 'tab.settings': 'الإعدادات',
  ok: 'حسنًا', cancel: 'إلغاء', delete: 'حذف', save: 'حفظ', done: 'تم', back: 'رجوع', close: 'إغلاق', edit: 'تعديل', add: 'إضافة', undo: 'تراجع', retry: 'أعد المحاولة',

  'auth.tagline': 'قل ما عليك فعله، فيصبح مهمة.',
  'auth.google': 'المتابعة باستخدام Google', 'auth.googleSoon': 'لم يتم إعداد الدخول عبر Google بعد.', 'auth.or': 'أو',
  'auth.emailOrPhone': 'البريد الإلكتروني أو رقم الهاتف', 'auth.email': 'البريد الإلكتروني', 'auth.continue': 'متابعة', 'auth.hint': 'سنرسل لك رمزًا. لا حاجة إلى كلمة مرور.',
  'auth.codeTitle': 'أدخل الرمز', 'auth.codeSent': 'أرسلنا رمزًا من 6 أرقام إلى {to}.', 'auth.code': 'رمز من 6 أرقام', 'auth.resend': 'إرسال رمز جديد', 'auth.resendIn': 'رمز جديد بعد {n} ث', 'auth.change': 'استخدام بريد أو رقم آخر', 'auth.newCodeSent': 'تم إرسال رمز جديد.',
  'auth.nameTitle': 'ما اسمك؟', 'auth.name': 'اسمك', 'auth.start': 'ابدأ',
  'auth.expired': 'تم تسجيل خروجك. سجّل الدخول مرة أخرى للمزامنة. مهامك ما زالت على هذا الهاتف.', 'auth.again': 'تسجيل الدخول',

  'err.offline': 'لا يوجد اتصال. تحقق من الإنترنت ثم أعد المحاولة.', 'err.wrong_code': 'هذا الرمز غير صحيح. أعد المحاولة.', 'err.code_expired': 'انتهت صلاحية هذا الرمز. اطلب رمزًا جديدًا.', 'err.too_many': 'محاولات كثيرة. انتظر بضع دقائق ثم أعد المحاولة.',
  'err.bad_destination': 'تحقق من البريد الإلكتروني أو رقم الهاتف.', 'err.phone_country': 'ابدأ الرقم بعلامة + ورمز بلدك.', 'err.phone_off': 'الدخول برقم الهاتف غير متاح بعد. استخدم بريدك الإلكتروني.', 'err.email_off': 'الدخول بالبريد الإلكتروني غير متاح بعد.', 'err.send_failed': 'تعذر إرسال الرمز. أعد المحاولة.',
  'err.google_failed': 'لم ينجح الدخول عبر Google. أعد المحاولة.', 'err.name': 'أدخل اسمك.', 'err.generic': 'حدث خطأ ما. أعد المحاولة.',

  'chat.hello': 'مرحبًا {name}', 'chat.intro': 'ما الذي عليك إنجازه؟', 'chat.placeholder': 'أخبرني بما عليك فعله…', 'chat.send': 'إرسال', 'chat.clear': 'مسح المحادثة', 'chat.clearAsk': 'هل تريد مسح هذه المحادثة؟ ستبقى مهامك.', 'chat.thinking': 'لحظة…', 'chat.showAll': 'عرض الكل: {n}',
  'ex.1': 'ذكرني بالاتصال بأمي غدًا الساعة 5 مساءً', 'ex.2': 'النادي كل يوم اثنين الساعة 7 صباحًا', 'ex.3': 'ماذا لدي اليوم؟',

  'sync.offline': 'غير متصل. تُحفظ التغييرات على هذا الهاتف.', 'sync.waiting': 'بانتظار المزامنة: {n}', 'sync.syncing': 'جارٍ المزامنة…', 'sync.done': 'تمت المزامنة', 'sync.failed': 'تعذرت المزامنة. سنواصل المحاولة.', 'sync.now': 'مزامنة الآن',

  'tasks.list': 'قائمة', 'tasks.board': 'لوحة', 'tasks.search': 'البحث في المهام', 'tasks.new': 'مهمة جديدة', 'tasks.empty': 'لا شيء هنا بعد', 'tasks.emptyBody': 'أضف مهمة أو أخبر المساعد.', 'tasks.noMatch': 'لا توجد مهام مطابقة', 'tasks.clearFilters': 'مسح عوامل التصفية', 'tasks.allCategories': 'كل الفئات', 'tasks.noCategory': 'بلا فئة',
  'tasks.clearDone': 'حذف المكتملة', 'tasks.clearDoneAsk': 'هل تريد حذف كل المهام المكتملة؟', 'tasks.showDone': 'إظهار المكتملة', 'tasks.hideDone': 'إخفاء المكتملة', 'tasks.moveTo': 'نقل إلى', 'tasks.markDone': 'وضع علامة مكتملة', 'tasks.markOpen': 'وضع علامة غير مكتملة', 'tasks.deleted': 'تم حذف المهمة', 'tasks.completed': 'اكتملت المهمة', 'tasks.saved': 'تم حفظ المهمة', 'tasks.next': 'التالي: {when}', 'tasks.stageEmpty': 'لا شيء في هذه المرحلة', 'tasks.from': 'من', 'tasks.to': 'إلى',
  'filter.any': 'أي تاريخ', 'filter.overdue': 'متأخرة', 'filter.today': 'اليوم', 'filter.tomorrow': 'غدًا', 'filter.week': 'هذا الأسبوع', 'filter.month': 'هذا الشهر', 'filter.nodate': 'بلا تاريخ', 'filter.custom': 'اختيار التواريخ', 'filter.completed': 'مكتملة', 'filter.upcoming': 'قادمة',

  'form.new': 'مهمة جديدة', 'form.edit': 'تعديل المهمة', 'form.title': 'العنوان', 'form.titleHint': 'ما الذي يجب فعله؟', 'form.titleNeeded': 'اكتب عنوانًا للمهمة.', 'form.notes': 'ملاحظات', 'form.date': 'التاريخ', 'form.time': 'الوقت', 'form.none': 'بدون', 'form.priority': 'الأولوية', 'form.category': 'الفئة', 'form.newCategory': 'فئة جديدة', 'form.stage': 'المرحلة', 'form.reminder': 'تذكير', 'form.remindAt': 'ذكرني في', 'form.alarm': 'صوت المنبه', 'form.alarmHint': 'يرن لفترة أطول وبصوت أعلى من الإشعار العادي.', 'form.again': 'الاستمرار في تذكيري', 'form.againNone': 'مرة واحدة', 'form.againEvery': 'كل {span}', 'form.more': 'خيارات أخرى', 'form.discardAsk': 'هل تريد تجاهل التغييرات؟', 'form.discard': 'تجاهل', 'form.keep': 'متابعة التعديل', 'form.deleteAsk': 'هل تريد حذف هذه المهمة؟', 'form.clearDate': 'إزالة التاريخ', 'form.clearTime': 'إزالة الوقت', 'form.previousMonth': 'الشهر السابق', 'form.nextMonth': 'الشهر التالي',
  'priority.low': 'منخفضة', 'priority.medium': 'متوسطة', 'priority.high': 'عالية',

  'repeat.title': 'تكرار', 'repeat.none': 'لا يتكرر', 'repeat.custom': 'مخصص', 'repeat.day': 'كل يوم', 'repeat.week': 'كل أسبوع', 'repeat.month': 'كل شهر', 'repeat.year': 'كل سنة', 'repeat.workdays': 'من الاثنين إلى الجمعة', 'repeat.weekends': 'كل سبت وأحد', 'repeat.n': 'كل {span}', 'repeat.every': 'كل', 'repeat.days': 'الأيام', 'repeat.onDay': 'يوم {n}', 'repeat.sameDate': 'نفس التاريخ', 'repeat.sameWeekday': 'نفس يوم الأسبوع', 'repeat.weekNumber': 'الأسبوع {n}', 'repeat.lastWeek': 'الأسبوع الأخير', 'repeat.after': 'بعد {span} من الإنجاز', 'repeat.fromDone': 'الحساب من وقت إنجازها', 'repeat.ends': 'ينتهي', 'repeat.never': 'أبدًا', 'repeat.onDate': 'في تاريخ محدد', 'repeat.afterTimes': 'بعد عدد من المرات', 'repeat.until': 'حتى {date}',
  'offset.none': 'في الموعد', 'offset.before': 'قبل {span}', 'offset.custom': 'اختيار الوقت',

  'stage.todo': 'للتنفيذ', 'stage.in_progress': 'قيد التنفيذ', 'stage.done': 'منجزة',
  'stages.title': 'مراحل اللوحة', 'stages.hint': 'غيّر أسماء أعمدة اللوحة أو أضفها أو أخفها أو رتبها.', 'stages.add': 'إضافة مرحلة', 'stages.name': 'اسم المرحلة', 'stages.color': 'اللون', 'stages.show': 'إظهار في اللوحة', 'stages.up': 'نقل لأعلى', 'stages.down': 'نقل لأسفل', 'stages.deleteAsk': 'هل تريد حذف هذه المرحلة؟ ستنتقل مهامها إلى {name}.',
  'error.stageName': 'اكتب اسمًا للمرحلة.', 'error.stageTaken': 'توجد مرحلة بهذا الاسم.', 'error.stageLimit': 'وصلت إلى الحد الأقصى لعدد المراحل.', 'error.reminderDate': 'اختر تاريخ التذكير ووقته.', 'error.invalid': 'لا يمكن الحفظ. تحقق من البيانات.', 'error.gone': 'لم تعد هذه المهمة موجودة.',

  'set.account': 'الحساب', 'set.name': 'الاسم', 'set.language': 'اللغة', 'set.appearance': 'المظهر', 'set.system': 'مثل الهاتف', 'set.light': 'فاتح', 'set.dark': 'داكن', 'set.reminders': 'التذكيرات', 'set.reminderTime': 'وقت التذكير الافتراضي', 'set.reminderTimeHint': 'للمهام التي لها تاريخ بلا وقت.', 'set.snooze': 'مدة الغفوة', 'set.notifications': 'الإشعارات', 'set.notificationsOn': 'مسموح بها', 'set.notificationsOff': 'متوقفة. فعّلها لتصلك التذكيرات.', 'set.turnOn': 'تفعيل', 'set.notificationsWeb': 'تعمل التذكيرات في تطبيق الهاتف.', 'set.data': 'بياناتك', 'set.export': 'تصدير بياناتي', 'set.signOut': 'تسجيل الخروج', 'set.signOutAsk': 'هل تريد تسجيل الخروج من هذا الهاتف؟', 'set.signOutLost': 'ستفقد تغييرات لم تتم مزامنتها: {n}', 'set.deleteAccount': 'حذف الحساب', 'set.deleteAccountAsk': 'هل تريد حذف حسابك؟ ستُحذف كل مهامك ورسائلك نهائيًا.', 'set.deleteForGood': 'حذف نهائي', 'set.restart': 'سيُعاد تشغيل التطبيق لتغيير اتجاه النص.', 'set.version': 'الإصدار {v}',

  'notify.channel': 'التذكيرات', 'notify.alarmChannel': 'المنبهات', 'notify.done': 'تم', 'notify.snooze': 'غفوة', 'notify.due': 'الموعد: {when}', 'notify.now': 'تذكير',

  'log.ADDED': 'أضيفت', 'log.UPDATED': 'عُدّلت', 'log.COMPLETED': 'اكتملت', 'log.REOPENED': 'أعيد فتحها', 'log.DELETED': 'حُذفت', 'log.RESTORED': 'استُعيدت',
  'sum.completed': 'أُنجزت اليوم', 'sum.today': 'لليوم', 'sum.overdue': 'متأخرة', 'sum.open': 'متبقية', 'sum.next': 'التالي: {title}',

  'a.hello': 'مرحبًا! أخبرني بما عليك فعله وسأتولى تذكيرك.',
  'a.help': 'أخبرني عن مهمة وموعدها. يمكنك أيضًا أن تخبرني كيف تسير، مثل «أنهيت التقرير» أو «الصنبور قيد التنفيذ» أو «انقل هذه إلى الجمعة»، أو أن تسأل عمّا لديك. قل «تراجع» لإلغاء آخر تغيير.',
  'a.anytime': 'على الرحب والسعة!', 'a.okay': 'حسنًا.', 'a.failed': 'لم ينجح ذلك. حاول قولها بطريقة أخرى.', 'a.askWhat': 'ماذا أضيف؟',
  'a.notUnderstood': 'لم أفهم ذلك. يمكنني إضافة المهام وتعديلها والبحث عنها وإكمالها.', 'a.notFound': 'لا أجد مهمة باسم «{title}».', 'a.whichTask': 'أي مهمة تقصد؟', 'a.whichOne': 'أيها تقصد؟',
  'a.added': 'أضفت «{title}».', 'a.addedWhen': 'أضفت «{title}»: {when}.', 'a.addedMany': 'المهام المضافة: {n}', 'a.repeats': 'التكرار: {detail}.', 'a.reminderSet': 'التذكير: {when}.',
  'a.completed': 'أحسنت! تم إنجاز «{title}».', 'a.next': 'المرة القادمة: {when}.', 'a.alreadyDone': '«{title}» منجزة بالفعل.', 'a.alreadyOpen': '«{title}» موجودة في قائمتك بالفعل.', 'a.restored': 'عادت «{title}» إلى قائمتك.', 'a.deleted': 'حذفت «{title}». قل «تراجع» لاستعادتها.',
  'a.updated': 'تم تعديل «{title}»: {detail}.', 'a.moved': 'تم نقل «{title}»: {when}.', 'a.reminderOn': 'سأذكرك بـ «{title}»: {when}.', 'a.reminderOff': 'لا مزيد من التذكيرات لـ «{title}».', 'a.askWhen': 'متى موعد «{title}»؟', 'a.timePassed': 'لقد مضى هذا الوقت.',
  'a.summary': 'هذا هو يومك.', 'a.found': 'هذا ما وجدته.', 'a.noneOverdue': 'لا شيء متأخر.', 'a.noneCompleted': 'لم يكتمل شيء بعد.', 'a.listEmpty': 'قائمتك فارغة.', 'a.nothingPlanned': 'لا شيء مخطط له.', 'a.startWith': 'ابدأ بـ «{title}» ({why}).',
  'a.list.today': 'اليوم: {n}', 'a.list.tomorrow': 'غدًا: {n}', 'a.list.overdue': 'متأخرة: {n}', 'a.list.upcoming': 'قادمة: {n}', 'a.list.completed': 'مكتملة: {n}', 'a.list.pending': 'المهام المتبقية: {n}',
  'a.statusIs': '«{title}»: {stage}.', 'a.confirmDone': 'هل اكتملت «{title}»؟', 'a.confirm': 'هل تقصد «{title}»؟', 'a.confirmMany': 'هذا يغيّر عدة مهام: {n}. هل أتابع؟', 'a.deleteMany': 'هذا يحذف عدة مهام: {n}. هل أتابع؟', 'a.addIt': 'لا أجد مهمة باسم «{title}». هل أضيفها؟', 'a.noStage': 'لا توجد مرحلة باسم «{name}». هل أضيفها؟', 'a.stageAdded': 'أضيفت المرحلة: {name}.', 'a.changedMany': 'تم. التغييرات: {n}', 'a.skipped': 'لم أفهم ماذا أفعل بـ«{text}».', 'a.nothingToChange': 'لا يوجد ما يتغيّر.', 'a.undone': 'تم التراجع: «{title}».', 'a.undoneMany': 'تم التراجع. التغييرات: {n}', 'a.nothingToUndo': 'لا يوجد ما يمكن التراجع عنه.', 'ex.done': 'أنهيت «{title}»', 'ex.doing': 'بدأت «{title}»',
};
