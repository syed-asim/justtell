export default {
  units: { minute: ['{n} मिनट', '{n} मिनट'], hour: ['{n} घंटा', '{n} घंटे'], day: ['{n} दिन', '{n} दिन'], week: ['{n} हफ़्ता', '{n} हफ़्ते'], month: ['{n} महीना', '{n} महीने'], year: ['{n} साल', '{n} साल'] },

  'tab.assistant': 'सहायक', 'tab.tasks': 'काम', 'tab.settings': 'सेटिंग',
  ok: 'ठीक है', cancel: 'रद्द करें', delete: 'हटाएँ', save: 'सेव करें', done: 'हो गया', back: 'वापस', close: 'बंद करें', edit: 'बदलें', add: 'जोड़ें', undo: 'वापस लाएँ', retry: 'फिर से कोशिश करें',

  'auth.tagline': 'बताइए क्या करना है, वह काम बन जाएगा।',
  'auth.google': 'Google से जारी रखें', 'auth.googleSoon': 'Google से साइन इन अभी तैयार नहीं है।', 'auth.or': 'या',
  'auth.emailOrPhone': 'ईमेल या फ़ोन नंबर', 'auth.email': 'ईमेल', 'auth.continue': 'जारी रखें', 'auth.hint': 'हम आपको एक कोड भेजेंगे। पासवर्ड की ज़रूरत नहीं।',
  'auth.codeTitle': 'अपना कोड डालें', 'auth.codeSent': 'हमने {to} पर 6 अंकों का कोड भेजा है।', 'auth.code': '6 अंकों का कोड', 'auth.resend': 'नया कोड भेजें', 'auth.resendIn': 'नया कोड {n} सेकंड में', 'auth.change': 'दूसरा ईमेल या नंबर इस्तेमाल करें', 'auth.newCodeSent': 'नया कोड भेज दिया।',
  'auth.nameTitle': 'आपका नाम क्या है?', 'auth.name': 'आपका नाम', 'auth.start': 'शुरू करें',
  'auth.expired': 'आप साइन आउट हो गए हैं। सिंक करने के लिए फिर से साइन इन करें। आपके काम इसी फ़ोन में हैं।', 'auth.again': 'साइन इन करें',

  'err.offline': 'कनेक्शन नहीं है। इंटरनेट देखकर फिर कोशिश करें।', 'err.wrong_code': 'यह कोड सही नहीं है। फिर कोशिश करें।', 'err.code_expired': 'इस कोड का समय ख़त्म हो गया। नया कोड मँगाएँ।', 'err.too_many': 'बहुत ज़्यादा कोशिशें हुईं। कुछ मिनट बाद फिर कोशिश करें।',
  'err.bad_destination': 'ईमेल या फ़ोन नंबर जाँचें।', 'err.phone_country': 'नंबर + और अपने देश के कोड से शुरू करें।', 'err.phone_off': 'फ़ोन से साइन इन अभी उपलब्ध नहीं है। ईमेल इस्तेमाल करें।', 'err.email_off': 'ईमेल से साइन इन अभी उपलब्ध नहीं है।', 'err.send_failed': 'कोड नहीं भेजा जा सका। फिर कोशिश करें।',
  'err.google_failed': 'Google से साइन इन नहीं हुआ। फिर कोशिश करें।', 'err.name': 'अपना नाम लिखें।', 'err.generic': 'कुछ गड़बड़ हो गई। फिर कोशिश करें।',

  'chat.hello': 'नमस्ते {name}', 'chat.intro': 'आपको क्या काम करना है?', 'chat.placeholder': 'बताइए क्या करना है…', 'chat.send': 'भेजें', 'chat.clear': 'चैट साफ़ करें', 'chat.clearAsk': 'यह चैट साफ़ करें? आपके काम बने रहेंगे।', 'chat.thinking': 'एक पल…', 'chat.showAll': 'सभी देखें: {n}',
  'ex.1': 'कल शाम 5 बजे माँ को फ़ोन करना याद दिलाना', 'ex.2': 'हर सोमवार सुबह 7 बजे जिम', 'ex.3': 'आज क्या काम हैं?',

  'sync.offline': 'ऑफ़लाइन। बदलाव इस फ़ोन में सेव हो रहे हैं।', 'sync.waiting': 'सिंक होना बाकी: {n}', 'sync.syncing': 'सिंक हो रहा है…', 'sync.done': 'सिंक हो गया', 'sync.failed': 'सिंक नहीं हो सका। हम कोशिश करते रहेंगे।', 'sync.now': 'अभी सिंक करें',

  'tasks.list': 'सूची', 'tasks.board': 'बोर्ड', 'tasks.search': 'काम खोजें', 'tasks.new': 'नया काम', 'tasks.empty': 'यहाँ अभी कुछ नहीं है', 'tasks.emptyBody': 'काम जोड़ें या सहायक को बताएँ।', 'tasks.noMatch': 'कोई काम नहीं मिला', 'tasks.clearFilters': 'फ़िल्टर हटाएँ', 'tasks.allCategories': 'सभी श्रेणियाँ', 'tasks.noCategory': 'बिना श्रेणी',
  'tasks.clearDone': 'पूरे हुए काम हटाएँ', 'tasks.clearDoneAsk': 'पूरे हुए सभी काम हटाएँ?', 'tasks.showDone': 'पूरे हुए काम दिखाएँ', 'tasks.hideDone': 'पूरे हुए काम छिपाएँ', 'tasks.moveTo': 'यहाँ ले जाएँ', 'tasks.markDone': 'पूरा हुआ मानें', 'tasks.markOpen': 'अधूरा मानें', 'tasks.deleted': 'काम हटा दिया', 'tasks.completed': 'काम पूरा हुआ', 'tasks.saved': 'काम सेव हो गया', 'tasks.next': 'अगली बार: {when}', 'tasks.stageEmpty': 'इस चरण में कुछ नहीं है', 'tasks.from': 'से', 'tasks.to': 'तक',
  'filter.any': 'कोई भी तारीख', 'filter.overdue': 'छूटे हुए', 'filter.today': 'आज', 'filter.tomorrow': 'कल', 'filter.week': 'इस हफ़्ते', 'filter.month': 'इस महीने', 'filter.nodate': 'बिना तारीख', 'filter.custom': 'तारीखें चुनें', 'filter.completed': 'पूरे हुए', 'filter.upcoming': 'आने वाले',

  'form.new': 'नया काम', 'form.edit': 'काम बदलें', 'form.title': 'शीर्षक', 'form.titleHint': 'क्या करना है?', 'form.titleNeeded': 'काम का शीर्षक लिखें।', 'form.notes': 'नोट', 'form.date': 'तारीख', 'form.time': 'समय', 'form.none': 'कोई नहीं', 'form.priority': 'प्राथमिकता', 'form.category': 'श्रेणी', 'form.newCategory': 'नई श्रेणी', 'form.stage': 'चरण', 'form.reminder': 'रिमाइंडर', 'form.remindAt': 'याद दिलाने का समय', 'form.alarm': 'अलार्म की आवाज़', 'form.alarmHint': 'आम सूचना से ज़्यादा देर और ज़ोर से बजता है।', 'form.again': 'याद दिलाते रहें', 'form.againNone': 'एक बार', 'form.againEvery': 'हर {span} में', 'form.more': 'और विकल्प', 'form.discardAsk': 'बदलाव छोड़ दें?', 'form.discard': 'छोड़ दें', 'form.keep': 'जारी रखें', 'form.deleteAsk': 'यह काम हटाएँ?', 'form.clearDate': 'तारीख हटाएँ', 'form.clearTime': 'समय हटाएँ', 'form.previousMonth': 'पिछला महीना', 'form.nextMonth': 'अगला महीना',
  'priority.low': 'कम', 'priority.medium': 'मध्यम', 'priority.high': 'ज़्यादा',

  'repeat.title': 'दोहराएँ', 'repeat.none': 'दोहराया नहीं जाता', 'repeat.custom': 'अपने हिसाब से', 'repeat.day': 'हर दिन', 'repeat.week': 'हर हफ़्ते', 'repeat.month': 'हर महीने', 'repeat.year': 'हर साल', 'repeat.workdays': 'सोमवार से शुक्रवार', 'repeat.weekends': 'हर वीकेंड', 'repeat.n': 'हर {span} में', 'repeat.every': 'हर', 'repeat.days': 'दिन', 'repeat.onDay': '{n} तारीख', 'repeat.sameDate': 'वही तारीख', 'repeat.sameWeekday': 'हफ़्ते का वही दिन', 'repeat.weekNumber': 'हफ़्ता {n}', 'repeat.lastWeek': 'आख़िरी हफ़्ता', 'repeat.after': 'पूरा होने के {span} बाद', 'repeat.fromDone': 'पूरा होने के दिन से गिनें', 'repeat.ends': 'समाप्ति', 'repeat.never': 'कभी नहीं', 'repeat.onDate': 'किसी तारीख को', 'repeat.afterTimes': 'कुछ बार के बाद', 'repeat.until': '{date} तक',
  'offset.none': 'तय समय पर', 'offset.before': '{span} पहले', 'offset.custom': 'समय चुनें',

  'stage.todo': 'करना है', 'stage.in_progress': 'चल रहा है', 'stage.done': 'पूरा हुआ',
  'stages.title': 'बोर्ड के चरण', 'stages.hint': 'बोर्ड के कॉलम के नाम बदलें, जोड़ें, छिपाएँ या क्रम बदलें।', 'stages.add': 'चरण जोड़ें', 'stages.name': 'चरण का नाम', 'stages.color': 'रंग', 'stages.show': 'बोर्ड पर दिखाएँ', 'stages.up': 'ऊपर करें', 'stages.down': 'नीचे करें', 'stages.deleteAsk': 'यह चरण हटाएँ? इसके काम {name} में चले जाएँगे।',
  'error.stageName': 'चरण का नाम लिखें।', 'error.stageTaken': 'इस नाम का चरण पहले से है।', 'error.stageLimit': 'इससे ज़्यादा चरण नहीं जोड़े जा सकते।', 'error.reminderDate': 'रिमाइंडर की तारीख और समय चुनें।', 'error.invalid': 'सेव नहीं हो सका। जानकारी जाँचें।', 'error.gone': 'यह काम अब नहीं है।',

  'set.account': 'खाता', 'set.name': 'नाम', 'set.language': 'भाषा', 'set.appearance': 'दिखावट', 'set.system': 'फ़ोन जैसा', 'set.light': 'हल्का', 'set.dark': 'गहरा', 'set.reminders': 'रिमाइंडर', 'set.reminderTime': 'रिमाइंडर का सामान्य समय', 'set.reminderTimeHint': 'उन कामों के लिए जिनकी तारीख है पर समय नहीं।', 'set.snooze': 'कितनी देर टालें', 'set.notifications': 'सूचनाएँ', 'set.notificationsOn': 'अनुमति है', 'set.notificationsOff': 'बंद हैं। रिमाइंडर पाने के लिए चालू करें।', 'set.turnOn': 'चालू करें', 'set.notificationsWeb': 'रिमाइंडर फ़ोन ऐप में काम करते हैं।', 'set.data': 'आपका डेटा', 'set.export': 'मेरा डेटा एक्सपोर्ट करें', 'set.signOut': 'साइन आउट', 'set.signOutAsk': 'इस फ़ोन से साइन आउट करें?', 'set.signOutLost': 'कुछ बदलाव सिंक नहीं हुए हैं और मिट जाएँगे: {n}', 'set.deleteAccount': 'खाता हटाएँ', 'set.deleteAccountAsk': 'अपना खाता हटाएँ? आपके सभी काम और संदेश हमेशा के लिए मिट जाएँगे।', 'set.deleteForGood': 'हमेशा के लिए हटाएँ', 'set.restart': 'लिखावट की दिशा बदलने के लिए ऐप फिर से शुरू होगा।', 'set.version': 'संस्करण {v}',

  'notify.channel': 'रिमाइंडर', 'notify.alarmChannel': 'अलार्म', 'notify.done': 'हो गया', 'notify.snooze': 'बाद में', 'notify.due': 'समय: {when}', 'notify.now': 'रिमाइंडर',

  'log.ADDED': 'जोड़ा', 'log.UPDATED': 'बदला', 'log.COMPLETED': 'पूरा हुआ', 'log.REOPENED': 'फिर से खोला', 'log.DELETED': 'हटाया', 'log.RESTORED': 'वापस लाया',
  'sum.completed': 'आज पूरे हुए', 'sum.today': 'आज के काम', 'sum.overdue': 'छूटे हुए', 'sum.open': 'बाकी', 'sum.next': 'अगला: {title}',

  'a.hello': 'नमस्ते! बताइए क्या करना है, उसका ध्यान रखा जाएगा।',
  'a.help': 'मुझे काम और उसका समय बताइए। आप यह भी बता सकते हैं कि काम कहां तक पहुंचा, जैसे “रिपोर्ट पूरी हो गई”, “नल पर काम जारी है” या “इसे शुक्रवार को कर दो”, या पूछ सकते हैं कि आज क्या काम हैं। पिछला बदलाव वापस लेने के लिए “वापस करो” कहें।',
  'a.anytime': 'कोई बात नहीं!', 'a.okay': 'ठीक है।', 'a.failed': 'यह नहीं हो सका। दूसरे तरीके से कहकर देखें।', 'a.askWhat': 'क्या जोड़ना है?',
  'a.notUnderstood': 'बात समझ नहीं आई। यहाँ काम जोड़े, बदले, खोजे और पूरे किए जा सकते हैं।', 'a.notFound': '“{title}” नाम का कोई काम नहीं मिला।', 'a.whichTask': 'आप किस काम की बात कर रहे हैं?', 'a.whichOne': 'इनमें से कौन सा?',
  'a.added': '“{title}” जोड़ दिया।', 'a.addedWhen': '“{title}” जोड़ दिया: {when}।', 'a.addedMany': 'जोड़े गए काम: {n}', 'a.repeats': 'दोहराव: {detail}।', 'a.reminderSet': 'रिमाइंडर: {when}।',
  'a.completed': 'बहुत बढ़िया! “{title}” पूरा हुआ।', 'a.next': 'अगली बार: {when}।', 'a.alreadyDone': '“{title}” पहले ही पूरा हो चुका है।', 'a.alreadyOpen': '“{title}” पहले से आपकी सूची में है।', 'a.restored': '“{title}” फिर से आपकी सूची में है।', 'a.deleted': '“{title}” हटा दिया। वापस लाने के लिए “वापस लाओ” कहें।',
  'a.updated': '“{title}” बदल दिया: {detail}।', 'a.moved': '“{title}” का नया समय: {when}।', 'a.reminderOn': '“{title}” का रिमाइंडर: {when}।', 'a.reminderOff': '“{title}” का रिमाइंडर बंद कर दिया।', 'a.askWhen': '“{title}” कब के लिए है?', 'a.timePassed': 'यह समय निकल चुका है।',
  'a.summary': 'यह रहा आपका दिन।', 'a.found': 'यह मिला।', 'a.noneOverdue': 'कोई काम छूटा नहीं है।', 'a.noneCompleted': 'अभी कुछ पूरा नहीं हुआ।', 'a.listEmpty': 'आपकी सूची खाली है।', 'a.nothingPlanned': 'कुछ तय नहीं है।', 'a.startWith': '“{title}” से शुरू करें ({why})।',
  'a.list.today': 'आज: {n}', 'a.list.tomorrow': 'कल: {n}', 'a.list.overdue': 'छूटे हुए: {n}', 'a.list.upcoming': 'आने वाले: {n}', 'a.list.completed': 'पूरे हुए: {n}', 'a.list.pending': 'बाकी काम: {n}',
  'a.statusIs': '“{title}”: {stage}।', 'a.confirmDone': 'क्या “{title}” पूरा हो गया?', 'a.confirm': 'क्या आपका मतलब “{title}” है?', 'a.confirmMany': 'इससे कई काम बदलेंगे: {n}। कर दूं?', 'a.deleteMany': 'इससे कई काम हट जाएंगे: {n}। कर दूं?', 'a.addIt': '“{title}” नाम का कोई काम नहीं मिला। जोड़ दूं?', 'a.noStage': '“{name}” नाम का कोई चरण नहीं है। जोड़ दूं?', 'a.stageAdded': 'चरण जोड़ा गया: {name}।', 'a.changedMany': 'हो गया। बदलाव: {n}', 'a.skipped': 'समझ नहीं आया कि “{text}” का क्या करना है।', 'a.nothingToChange': 'बदलने को कुछ नहीं है।', 'a.undone': 'वापस कर दिया: “{title}”।', 'a.undoneMany': 'वापस कर दिया। बदलाव: {n}', 'a.nothingToUndo': 'वापस करने को कुछ नहीं है।', 'ex.done': '“{title}” पूरा हो गया', 'ex.doing': '“{title}” पर काम शुरू कर दिया',
};
