/**
 * What people say about tasks they already have, in every language. "tasks" are, in this
 * order: report, milk, Ana, tap, bill; "stages" are Review and Waiting.
 *   say: [message, changes] where a change is "<task number><what>":
 *   list, second: the list, and then one of it by its place; bulk: all of a stage; but: all except one;
 *   ask: a question, which must not change anything; then: two messages about the same task.
 *     d done, p in progress, r Review, w Waiting, o reopened, t back to To do, x deleted, - nothing, +title a new task
 */
export const REPORTS = {
  en: {
    tasks: ['Write the report', 'Buy milk', 'Call Ana', 'Fix the kitchen tap', 'Pay electricity bill'], stages: ['Review', 'Waiting'],
    say: [
      ['The report is done', '1d'], ['I bought milk', '2d'], ['I called Ana and paid the electricity bill', '3d 5d'], ['I started the report', '1p'], ["I'm still working on the kitchen tap", '4p'],
      ['The report is now in review', '1r'], ['Move the report to review', '1r'], ['The report is not done yet', '-'], ["I haven't started the report", '-'],
      ["I finished the report, I'm still working on the tap, Ana is waiting, and I need to buy bread tomorrow", '1d 4p 3w +Buy bread'],
      ['I need to buy pasta and I finished the report', '+Buy pasta 1d'], ['The report and the milk are done', '1d 2d'], ['Report done, milk done, tap in progress', '1d 2d 4p'], ['The report is almost done', '1p'], ['The report was cancelled', '1x'],
    ],
    list: 'Show my tasks', second: ['The second one is done', '2d'], bulk: ['Move everything in review to done', 'r'], ask: 'Is the report done?', but: 'Everything is done except the milk', then: ['I am working on the report', 'done'],
    undo: 'undo', yes: 'yes', no: 'no',
  },
  es: {
    tasks: ['Escribir el informe', 'Comprar leche', 'Llamar a Ana', 'Arreglar el grifo', 'Pagar la luz'], stages: ['Revisión', 'En espera'],
    say: [
      ['El informe está listo', '1d'], ['Compré leche', '2d'], ['Llamé a Ana y pagué la luz', '3d 5d'], ['He empezado el informe', '1p'], ['Sigo trabajando en el grifo', '4p'],
      ['El informe está en revisión', '1r'], ['Pasa el informe a revisión', '1r'], ['El informe todavía no está terminado', '-'], ['No he empezado el informe', '-'],
      ['He terminado el informe, sigo trabajando en el grifo, Ana está en espera y tengo que comprar pan mañana', '1d 4p 3w +Comprar pan'],
      ['Tengo que comprar pasta y ya terminé el informe', '+Comprar pasta 1d'], ['El informe y la leche están listos', '1d 2d'], ['Estoy escribiendo el informe', '1p'], ['El informe está casi terminado', '1p'], ['El informe se canceló', '1x'],
    ],
    list: 'Muéstrame mis tareas', second: ['La segunda está hecha', '2d'], bulk: ['Mueve todo lo que está en revisión a hecho', 'r'], ask: '¿Está listo el informe?', but: 'Todo está hecho menos la leche', then: ['Estoy trabajando en el informe', 'ya está'],
    undo: 'deshacer', yes: 'sí', no: 'no',
  },
  fr: {
    tasks: ['Écrire le rapport', 'Acheter du lait', 'Appeler Ana', 'Réparer le robinet', 'Payer la facture d’électricité'], stages: ['Révision', 'En attente'],
    say: [
      ['Le rapport est fini', '1d'], ['J’ai acheté du lait', '2d'], ['J’ai appelé Ana et j’ai payé la facture d’électricité', '3d 5d'], ['J’ai commencé le rapport', '1p'], ['Je travaille encore sur le robinet', '4p'],
      ['Le rapport est en révision', '1r'], ['Passe le rapport en révision', '1r'], ['Le rapport n’est pas encore fini', '-'], ['Je n’ai pas encore commencé le rapport', '-'],
      ['J’ai fini le rapport, je travaille encore sur le robinet, Ana est en attente et je dois acheter du pain demain', '1d 4p 3w +Acheter du pain'],
      ['Je dois acheter des pâtes et j’ai fini le rapport', '+Acheter des pâtes 1d'], ['Le rapport et le lait sont faits', '1d 2d'], ['Je suis en train d’écrire le rapport', '1p'], ['Le rapport est presque fini', '1p'], ['Le rapport est annulé', '1x'],
    ],
    list: 'Montre-moi mes tâches', second: ['La deuxième est faite', '2d'], bulk: ['Passe tout ce qui est en révision en fait', 'r'], ask: 'Où en est le rapport ?', but: 'Tout est fait sauf le lait', then: ['Je travaille sur le rapport', 'c’est fait'],
    undo: 'annuler', yes: 'oui', no: 'non',
  },
  pt: {
    tasks: ['Escrever o relatório', 'Comprar leite', 'Ligar para a Ana', 'Consertar a torneira', 'Pagar a conta de luz'], stages: ['Revisão', 'Em espera'],
    say: [
      ['O relatório está pronto', '1d'], ['Comprei leite', '2d'], ['Liguei para a Ana e paguei a conta de luz', '3d 5d'], ['Comecei o relatório', '1p'], ['Ainda estou trabalhando na torneira', '4p'],
      ['O relatório está em revisão', '1r'], ['Mova o relatório para revisão', '1r'], ['O relatório ainda não está pronto', '-'], ['Ainda não comecei o relatório', '-'],
      ['Terminei o relatório, ainda estou trabalhando na torneira, a Ana está em espera e preciso comprar pão amanhã', '1d 4p 3w +Comprar pão'],
      ['Preciso comprar massa e já terminei o relatório', '+Comprar massa 1d'], ['O relatório e o leite estão prontos', '1d 2d'], ['Estou escrevendo o relatório', '1p'], ['O relatório está quase pronto', '1p'], ['O relatório foi cancelado', '1x'],
    ],
    list: 'Mostre minhas tarefas', second: ['A segunda está feita', '2d'], bulk: ['Mova tudo que está em revisão para feito', 'r'], ask: 'O relatório está pronto?', but: 'Tudo está feito menos o leite', then: ['Estou trabalhando no relatório', 'pronto'],
    undo: 'desfazer', yes: 'sim', no: 'não',
  },
  de: {
    tasks: ['Bericht schreiben', 'Milch kaufen', 'Ana anrufen', 'Wasserhahn reparieren', 'Stromrechnung bezahlen'], stages: ['Prüfung', 'Wartet'],
    say: [
      ['Der Bericht ist fertig', '1d'], ['Ich habe Milch gekauft', '2d'], ['Ich habe Ana angerufen und die Stromrechnung bezahlt', '3d 5d'], ['Ich habe mit dem Bericht angefangen', '1p'], ['Ich arbeite noch am Wasserhahn', '4p'],
      ['Der Bericht ist in Prüfung', '1r'], ['Verschiebe den Bericht in Prüfung', '1r'], ['Der Bericht ist noch nicht fertig', '-'], ['Ich habe mit dem Bericht noch nicht angefangen', '-'],
      ['Ich habe den Bericht erledigt, ich arbeite noch am Wasserhahn, Ana wartet, und ich muss morgen Brot kaufen', '1d 4p 3w +Brot kaufen'],
      ['Ich muss Nudeln kaufen und der Bericht ist fertig', '+Nudeln kaufen 1d'], ['Der Bericht und die Milch sind erledigt', '1d 2d'], ['Der Bericht ist in Arbeit', '1p'], ['Der Bericht ist fast fertig', '1p'], ['Der Bericht ist abgesagt', '1x'],
    ],
    list: 'Zeig mir meine Aufgaben', second: ['Die zweite ist erledigt', '2d'], bulk: ['Verschiebe alles in Prüfung auf erledigt', 'r'], ask: 'Ist der Bericht fertig?', but: 'Alles ist erledigt außer der Milch', then: ['Ich arbeite am Bericht', 'fertig'],
    undo: 'rückgängig', yes: 'ja', no: 'nein',
  },
  id: {
    tasks: ['Menulis laporan', 'Beli susu', 'Telepon Ana', 'Perbaiki keran', 'Bayar tagihan listrik'], stages: ['Tinjauan', 'Menunggu'],
    say: [
      ['Laporan sudah selesai', '1d'], ['Saya sudah beli susu', '2d'], ['Saya sudah telepon Ana dan sudah bayar tagihan listrik', '3d 5d'], ['Saya mulai mengerjakan laporan', '1p'], ['Saya masih mengerjakan keran', '4p'],
      ['Laporan sekarang di tinjauan', '1r'], ['Pindahkan laporan ke tinjauan', '1r'], ['Laporan belum selesai', '-'], ['Saya belum mulai laporan', '-'],
      ['Saya sudah selesai laporan, masih mengerjakan keran, Ana masih menunggu, dan saya harus beli roti besok', '1d 4p 3w +Beli roti'],
      ['Saya harus beli mi dan laporan sudah selesai', '+Beli mi 1d'], ['Laporan dan susu sudah selesai', '1d 2d'], ['Saya sedang menulis laporan', '1p'], ['Laporan hampir selesai', '1p'], ['Laporan sudah dibatalkan', '1x'],
    ],
    list: 'Tampilkan tugasku', second: ['Yang kedua sudah selesai', '2d'], bulk: ['Pindahkan semua yang di tinjauan ke selesai', 'r'], ask: 'Apakah laporan sudah selesai?', but: 'Semua sudah selesai kecuali susu', then: ['Saya sedang mengerjakan laporan', 'selesai'],
    undo: 'urungkan', yes: 'ya', no: 'tidak',
  },
  ru: {
    tasks: ['Написать отчёт', 'Купить молоко', 'Позвонить Ане', 'Починить кран', 'Оплатить счёт за свет'], stages: ['Проверка', 'Ожидание'],
    say: [
      ['Отчёт готов', '1d'], ['Я купил молоко', '2d'], ['Я позвонил Ане и оплатил счёт за свет', '3d 5d'], ['Я начал отчёт', '1p'], ['Я ещё работаю над краном', '4p'],
      ['Отчёт на проверке', '1r'], ['Перенеси отчёт на проверку', '1r'], ['Отчёт ещё не готов', '-'], ['Я ещё не начал отчёт', '-'],
      ['Я закончил отчёт, ещё работаю над краном, Аня в ожидании, и мне нужно купить хлеб завтра', '1d 4p 3w +Купить хлеб'],
      ['Мне нужно купить макароны, и отчёт уже готов', '+Купить макароны 1d'], ['Отчёт и молоко готовы', '1d 2d'], ['Отчёт в работе', '1p'], ['Отчёт почти готов', '1p'], ['Отчёт отменён', '1x'],
    ],
    list: 'Покажи мои задачи', second: ['Вторая готова', '2d'], bulk: ['Перенеси всё на проверке в готово', 'r'], ask: 'Отчёт готов?', but: 'Всё готово кроме молока', then: ['Я работаю над отчётом', 'готово'],
    undo: 'отменить', yes: 'да', no: 'нет',
  },
  ar: {
    tasks: ['كتابة التقرير', 'شراء الحليب', 'الاتصال بآنا', 'إصلاح الصنبور', 'دفع فاتورة الكهرباء'], stages: ['المراجعة', 'الانتظار'],
    say: [
      ['التقرير جاهز', '1d'], ['اشتريت الحليب', '2d'], ['اتصلت بآنا ودفعت فاتورة الكهرباء', '3d 5d'], ['بدأت العمل على التقرير', '1p'], ['ما زلت أعمل على الصنبور', '4p'],
      ['التقرير في المراجعة', '1r'], ['انقل التقرير إلى المراجعة', '1r'], ['التقرير لم يكتمل بعد', '-'], ['لم أبدأ التقرير بعد', '-'],
      ['أنهيت التقرير، وما زلت أعمل على الصنبور، وآنا في الانتظار، ويجب أن أشتري الخبز غدا', '1d 4p 3w +أشتري الخبز'],
      ['يجب أن أشتري المعكرونة، وأنهيت التقرير', '+أشتري المعكرونة 1d'], ['أنهيت التقرير والحليب', '1d 2d'], ['التقرير قيد التنفيذ', '1p'], ['التقرير شبه جاهز', '1p'], ['ألغيت التقرير', '1x'],
    ],
    list: 'أرني مهامي', second: ['الثانية منجزة', '2d'], bulk: ['انقل كل ما هو في المراجعة إلى منجزة', 'r'], ask: 'هل انتهى التقرير؟', but: 'كل شيء جاهز ما عدا الحليب', then: ['بدأت التقرير', 'انتهيت'],
    undo: 'تراجع', yes: 'نعم', no: 'لا',
  },
  ur: {
    tasks: ['رپورٹ لکھنی ہے', 'دودھ خریدنا', 'آنا کو فون کرنا', 'نلکا ٹھیک کرنا', 'بجلی کا بل بھرنا'], stages: ['جائزہ', 'انتظار'],
    say: [
      ['رپورٹ مکمل ہو گئی', '1d'], ['میں نے دودھ خرید لیا', '2d'], ['میں نے آنا کو فون کر لیا اور بجلی کا بل بھر دیا', '3d 5d'], ['میں نے رپورٹ شروع کر دی', '1p'], ['میں ابھی نلکے پر کام کر رہا ہوں', '4p'],
      ['رپورٹ اب جائزہ میں ہے', '1r'], ['رپورٹ کو جائزہ میں ڈال دو', '1r'], ['رپورٹ ابھی مکمل نہیں ہوئی', '-'], ['میں نے رپورٹ ابھی شروع نہیں کی', '-'],
      ['رپورٹ مکمل ہو گئی، نلکے پر کام کر رہا ہوں، آنا انتظار میں ہے اور مجھے کل روٹی خریدنی ہے', '1d 4p 3w +روٹی خریدنی'],
      ['مجھے پاستا خریدنا ہے اور رپورٹ مکمل ہو گئی', '+پاستا خریدنا 1d'], ['رپورٹ اور دودھ ہو گئے', '1d 2d'], ['میں رپورٹ لکھ رہا ہوں', '1p'], ['رپورٹ تقریباً مکمل ہے', '1p'], ['رپورٹ منسوخ ہو گئی', '1x'],
    ],
    list: 'میرے کام دکھاؤ', second: ['دوسرا والا ہو گیا', '2d'], bulk: ['جائزہ میں سب کچھ مکمل کر دو', 'r'], ask: 'کیا رپورٹ مکمل ہو گئی؟', but: 'دودھ کے علاوہ سب ہو گیا', then: ['رپورٹ پر کام کر رہا ہوں', 'ہو گیا'],
    undo: 'واپس کرو', yes: 'ہاں', no: 'نہیں',
  },
  hi: {
    tasks: ['रिपोर्ट लिखना', 'दूध खरीदना', 'आना को फोन करना', 'नल ठीक करना', 'बिजली का बिल भरना'], stages: ['समीक्षा', 'इंतजार'],
    say: [
      ['रिपोर्ट पूरी हो गई', '1d'], ['मैंने दूध खरीद लिया', '2d'], ['मैंने आना को फोन कर लिया और बिजली का बिल भर दिया', '3d 5d'], ['मैंने रिपोर्ट शुरू कर दी', '1p'], ['मैं अभी नल पर काम कर रहा हूं', '4p'],
      ['रिपोर्ट अब समीक्षा में है', '1r'], ['रिपोर्ट को समीक्षा में डाल दो', '1r'], ['रिपोर्ट अभी पूरी नहीं हुई', '-'], ['मैंने रिपोर्ट अभी शुरू नहीं की', '-'],
      ['रिपोर्ट पूरी हो गई, नल पर काम कर रहा हूं, आना इंतजार में है और मुझे कल रोटी खरीदनी है', '1d 4p 3w +रोटी खरीदनी'],
      ['मुझे पास्ता खरीदना है और रिपोर्ट पूरी हो गई', '+पास्ता खरीदना 1d'], ['रिपोर्ट और दूध हो गए', '1d 2d'], ['मैं रिपोर्ट लिख रहा हूं', '1p'], ['रिपोर्ट लगभग पूरी है', '1p'], ['रिपोर्ट रद्द हो गई', '1x'],
    ],
    list: 'मेरे काम दिखाओ', second: ['दूसरा वाला हो गया', '2d'], bulk: ['समीक्षा में सब कुछ पूरा कर दो', 'r'], ask: 'क्या रिपोर्ट पूरी हो गई?', but: 'दूध को छोड़कर सब हो गया', then: ['रिपोर्ट पर काम कर रहा हूं', 'हो गया'],
    undo: 'वापस करो', yes: 'हां', no: 'नहीं',
  },
  bn: {
    tasks: ['রিপোর্ট লেখা', 'দুধ কেনা', 'আনাকে ফোন করা', 'কল ঠিক করা', 'বিদ্যুৎ বিল দেওয়া'], stages: ['পর্যালোচনা', 'অপেক্ষা'],
    say: [
      ['রিপোর্ট শেষ হয়েছে', '1d'], ['আমি দুধ কিনেছি', '2d'], ['আমি আনাকে ফোন করেছি এবং বিদ্যুৎ বিল দিয়েছি', '3d 5d'], ['আমি রিপোর্ট শুরু করেছি', '1p'], ['আমি এখনো কল নিয়ে কাজ করছি', '4p'],
      ['রিপোর্ট এখন পর্যালোচনায় আছে', '1r'], ['রিপোর্ট পর্যালোচনায় নিয়ে যাও', '1r'], ['রিপোর্ট এখনো শেষ হয়নি', '-'], ['আমি রিপোর্ট এখনো শুরু করিনি', '-'],
      ['রিপোর্ট শেষ হয়েছে, কল নিয়ে কাজ করছি, আনা অপেক্ষায় আছে এবং আমাকে কাল রুটি কিনতে হবে', '1d 4p 3w +রুটি কিনতে'],
      ['আমাকে পাস্তা কিনতে হবে এবং রিপোর্ট শেষ হয়েছে', '+পাস্তা কিনতে 1d'], ['রিপোর্ট আর দুধ হয়ে গেছে', '1d 2d'], ['আমি রিপোর্ট লিখছি', '1p'], ['রিপোর্ট প্রায় শেষ', '1p'], ['রিপোর্ট বাতিল হয়ে গেছে', '1x'],
    ],
    list: 'আমার কাজ দেখাও', second: ['দ্বিতীয়টা হয়ে গেছে', '2d'], bulk: ['পর্যালোচনায় সব কিছু শেষ করো', 'r'], ask: 'রিপোর্ট কি শেষ হয়েছে?', but: 'দুধ ছাড়া সব শেষ হয়েছে', then: ['আমি রিপোর্ট নিয়ে কাজ করছি', 'হয়ে গেছে'],
    undo: 'ফিরিয়ে আনো', yes: 'হ্যাঁ', no: 'না',
  },
  zh: {
    tasks: ['写报告', '买牛奶', '给安娜打电话', '修水龙头', '交电费'], stages: ['审核', '等待'],
    say: [
      ['报告做完了', '1d'], ['我买了牛奶', '2d'], ['我给安娜打了电话，电费也交了', '3d 5d'], ['我开始写报告了', '1p'], ['我还在修水龙头', '4p'],
      ['报告现在在审核', '1r'], ['把报告移到审核', '1r'], ['报告还没做完', '-'], ['我还没开始写报告', '-'],
      ['报告写完了，我还在修水龙头，安娜在等待，我明天要买面包', '1d 4p 3w +买面包'],
      ['我要买意面，报告已经做完了', '+买意面 1d'], ['报告和牛奶都做完了', '1d 2d'], ['报告正在进行', '1p'], ['报告快写完了', '1p'], ['报告取消了', '1x'],
    ],
    list: '显示我的任务', second: ['第二个做完了', '2d'], bulk: ['把审核中的所有任务标记为完成', 'r'], ask: '报告写完了吗？', but: '除了牛奶都做完了', then: ['我在写报告', '做完了'],
    undo: '撤销', yes: '好的', no: '不用',
  },
  roman: {
    tasks: ['Report likhna', 'Doodh khareedna', 'Ana ko call karna', 'Nalka theek karna', 'Bijli ka bill bharna'], stages: ['Review', 'Waiting'],
    say: [
      ['Report mukammal ho gayi', '1d'], ['Maine doodh khareed liya', '2d'], ['Maine Ana ko call kar liya aur bijli ka bill bhar diya', '3d 5d'], ['Maine report shuru kar di', '1p'], ['Main abhi nalke par kaam kar raha hoon', '4p'],
      ['Report ab review mein hai', '1r'], ['Report ko review mein daal do', '1r'], ['Report abhi mukammal nahi hui', '-'], ['Maine report abhi shuru nahi ki', '-'],
      ['Report ho gayi, nalke par kaam kar raha hoon, Ana waiting mein hai aur mujhe kal roti khareedni hai', '1d 4p 3w +Roti khareedni'],
      ['Mujhe pasta khareedna hai aur report ho gayi', '+Pasta khareedna 1d'], ['Report aur doodh ho gaye', '1d 2d'], ['Main report likh raha hoon', '1p'], ['Report taqreeban mukammal hai', '1p'], ['Report cancel ho gayi', '1x'],
    ],
    list: 'Mere kaam dikhao', second: ['Doosra wala ho gaya', '2d'], bulk: ['Review mein sab kuch done kar do', 'r'], ask: 'Kya report ho gayi?', but: 'Doodh ke ilawa sab ho gaya', then: ['Report par kaam kar raha hoon', 'ho gaya'],
    undo: 'wapas karo', yes: 'haan', no: 'nahi',
  },
};
