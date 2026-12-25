/** Hindi, Bengali, and Hindi/Urdu written in Latin letters. */
export const hi = {
  strong: [1, 2, 3], strongTail: [1, 2],
  numbers: { 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'छे': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'ग्यारह': 11, 'बारह': 12, 'पंद्रह': 15, 'बीस': 20, 'तीस': 30 },
  hourWords: true,
  units: { minute: 'मिनट|मिनटों', hour: 'घंटे|घंटा|घंटों|घण्टे', day: 'दिन|दिनों', week: 'हफ्ते|हफ़्ते|हफ्ता|सप्ताह', month: 'महीने|महीना', year: 'साल|वर्ष' },
  weekdays: ['रविवार|इतवार|संडे', 'सोमवार|मंडे', 'मंगलवार|मंगल', 'बुधवार|बुध', 'गुरुवार|गुरूवार|बृहस्पतिवार|वीरवार', 'शुक्रवार|फ्राइडे', 'शनिवार|सैटरडे'], weekdayLead: '(?:अगले |इस |आने वाले )?',
  months: ['जनवरी', 'फरवरी|फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर|सितम्बर', 'अक्टूबर|अक्तूबर', 'नवंबर|नवम्बर', 'दिसंबर|दिसम्बर'],
  parts: { morning: 'सुबह|सवेरे', noon: 'दोपहर', evening: 'शाम', night: 'रात' }, partLead: 'आज|इस', and: 'और', beforeDate: 'अगले|इस', afterDate: 'को|तक|के लिए|से पहले|के दिन|में|पर|की(?= (?:सुबह|दोपहर|शाम|रात))',
  when: {
    inAmount: '{n} {unit} (?:में|बाद|के बाद|के अंदर)', halfHour: 'आधे घंटे (?:में|बाद)', dayAfter: 'परसों|परसो', tomorrow: 'कल', tonight: 'आज रात|आज शाम', today: 'आज',
    endOfMonth: 'महीने के (?:अंत|आखिर)(?: (?:में|तक))?', weekend: '(?:इस )?(?:वीकेंड|सप्ताहांत)', nextWeek: 'अगले (?:हफ्ते|हफ़्ते|सप्ताह)', nextMonth: 'अगले महीने', midnight: 'आधी रात',
  },
  times: ['(?:{part} (?:को |के )?)?(?:(?<half>साढ़े)|(?<quarter>सवा)|(?<less>पौने)) {h} बजे', '(?:{part} (?:को |के )?)?(?:(?<t230>ढाई)|(?<t130>डेढ़)) बजे', '(?:{part} (?:को |के )?)?{h}(?::{mi})?_बजे', '{part} (?:को |के )?{h}:{mi}'], dates: ['{d} {month}(?: (?<y>\\d{4}))?'], monthDays: ['{d} तारीख'],
  repeat: {
    monthDay: ['हर महीने(?: की)? {d}(?: तारीख)?', 'हर {d} तारीख'], workdays: '(?:हर )?(?:कार्यदिवस|वर्किंग डे|काम के दिन)|सोमवार से शुक्रवार', weekends: 'हर (?:वीकेंड|सप्ताहांत)', onDays: 'हर {wds}', everyN: 'हर {n} {unit}(?: बाद)?', daily: 'हर रोज|हर रोज़|रोज|रोज़|रोजाना|रोज़ाना|हर दिन|प्रतिदिन', weekly: 'हर (?:हफ्ते|हफ़्ते|सप्ताह)|साप्ताहिक', monthly: 'हर महीने|मासिक', yearly: 'हर साल|सालाना',
  },
  offset: '(?:मुझे )?{n} {unit} पहले(?: याद (?:दिलाना|दिला देना|कराना))?', alarm: 'अलार्म के साथ', high: '(?:बहुत )?(?:जरूरी|ज़रूरी|महत्वपूर्ण|अर्जेंट)(?: है)?', low: 'कम (?:जरूरी|ज़रूरी|प्राथमिकता)|जल्दी नहीं', noReminder: 'बिना रिमाइंडर(?: के)?',
  lead: ['कृपया|प्लीज|प्लीज़', '(?:मुझे )?याद (?:दिलाओ|दिलाएं|दिलाना|कराना|रखना|दिलाइए)(?: कि)?', '(?:मत भूलना|भूलना मत)', '(?:नया |एक )?(?:काम|टास्क|कार्य)(?: जोड़ो| जोड़ें)?:', '(?:मुझे|मुझको|मैंने|हमें)', 'को|तक|और|भी|कि|मेरा|मेरी|मेरे'],
  tail: ['प्लीज|प्लीज़|धन्यवाद', '(?:मुझे )?(?:की |का |के लिए )?याद (?:दिलाओ|दिलाएं|दिलाना|दिला देना|कराना|करा देना|दिलाइए)', '(?:जोड़ो|जोड़ें|जोड़ दो|लिख लो|नोट करो)', '(?:है|हैं|होगा|हो)', 'चाहिए|पड़ेगा', 'को|तक|और|में'],
  commands: {
    stopRepeat: ['{x} (?:को )?दोहराना बंद (?:करो|करें|कर दो)'], reminderOff: ['{x} (?:का |की )?(?:रिमाइंडर|याद) (?:बंद|हटा) (?:करो|करें|कर दो|दो)'],
    complete: ['{x} (?:को )?(?:पूरा|पूरी|हो गया|हो गई|कर लिया|कर ली|खत्म|ख़त्म|कंप्लीट)(?: (?:करो|करें|कर दो|हो गया|हो गई|है|कर लिया|कर दिया|मार्क करो))?'],
    did: ['{x} (?:भर|कर|दे|ले|भेज|खरीद) (?:दिया|दी|लिया|ली)(?: है)?'],
    delete: ['{x} (?:को )?(?:डिलीट|कैंसल|रद्द)(?: (?:करो|करें|कर दो|कर दें))?', '{x} (?:को )?(?:हटाओ|हटा दो|हटाएं|हटा दें|मिटाओ|मिटा दो|निकाल दो)'],
    priorityHigh: ['{x} (?:बहुत )?(?:जरूरी|ज़रूरी|महत्वपूर्ण|अर्जेंट) (?:है|बनाओ|कर दो)'], move: ['{x} (?:को )?(?=.*(?:कर दो|करो|करें|कर दें|रखो|रख दो|ले जाओ|शिफ्ट)){w}'], postpone: ['{x} (?:को )?(?:टाल दो|टालो|आगे बढ़ाओ|आगे कर दो|आगे करो)'],
  },
  say: { hello: '(?:नमस्ते|नमस्कार|हैलो|हेलो|हाय)', help: '(?:मदद|तुम क्या कर सकते हो|आप क्या कर सकते हैं|यह कैसे काम करता है)', undo: '(?:वापस (?:लाओ|ले आओ|करो)|अनडू|पूर्ववत(?: करें)?)', thanks: '(?:बहुत )?(?:धन्यवाद|शुक्रिया)|बढ़िया|ठीक है|अच्छा|ठीक', yes: 'हां|हाँ|जी|जी हां|ठीक है|जरूर', no: 'नहीं|नहीं धन्यवाद|रहने दो|छोड़ो|कुछ नहीं' },
  ask: { start: 'क्या|कौन|कितने|कितनी|कब|कहां|कहाँ|दिखाओ|दिखाएं|बताओ|सूची', summary: 'सारांश|मेरा दिन', overdue: 'देर|लेट|बकाया|छूट गए|छूटे', completed: 'पूरे (?:हुए|किए)|पूरा किया|हो चुके|खत्म', next: 'पहले क्या|सबसे पहले|शुरू|सबसे (?:जरूरी|ज़रूरी)', upcoming: 'इस (?:हफ्ते|हफ़्ते|सप्ताह)|आने वाले|आगे', tasks: 'काम|कामों|टास्क|कार्य|सूची|करना|बाकी|दिखाओ|शेड्यूल' },
  askAnywhere: 'क्या|कौन सा|कौन से|कौन|कितने|कितनी|कब|दिखाओ|दिखाएं|बताओ', pronoun: '(?:यह|वह|वो|ये|उसे|इसे|उस|इस|यह काम|वह काम|आखिरी)', stop: 'को का की के में से पर और मेरा मेरी मेरे काम वाला वाली है',
};

export const bn = {
  strong: [1, 2, 3], strongTail: [1, 2],
  numbers: { 'এক': 1, 'দুই': 2, 'দু': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5, 'ছয়': 6, 'ছয়': 6, 'সাত': 7, 'আট': 8, 'নয়': 9, 'দশ': 10, 'এগারো': 11, 'বারো': 12, 'পনেরো': 15, 'বিশ': 20, 'ত্রিশ': 30 },
  hourWords: true,
  units: { minute: 'মিনিট', hour: 'ঘণ্টা|ঘন্টা', day: 'দিন', week: 'সপ্তাহ', month: 'মাস', year: 'বছর' },
  weekdays: ['রবিবার(?:ে|ের)?', 'সোমবার(?:ে|ের)?', 'মঙ্গলবার(?:ে|ের)?', 'বুধবার(?:ে|ের)?', 'বৃহস্পতিবার(?:ে|ের)?', 'শুক্রবার(?:ে|ের)?', 'শনিবার(?:ে|ের)?'], weekdayLead: '(?:আগামী |এই |পরের )?',
  months: ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'],
  parts: { morning: 'সকালে|সকাল|ভোরে|ভোর', noon: 'দুপুরে|দুপুর', afternoon: 'বিকেলে|বিকেল|বিকালে|বিকাল', evening: 'সন্ধ্যায়|সন্ধ্যা', night: 'রাতে|রাত' }, partLead: 'আজ|এই', and: 'এবং|ও|আর', beforeDate: 'আগামী|এই', afterDate: 'তারিখে|মধ্যে|এর মধ্যে|পর্যন্ত|জন্য|এর জন্য|দিন',
  when: {
    inAmount: '{n}_(?:টি|টা)?_{unit}_(?:পরে|পর|এর মধ্যে|র মধ্যে)', halfHour: 'আধা? ঘ(?:ণ্|ন্)টা (?:পরে|পর)', dayAfter: 'পরশু(?: দিন)?', tomorrow: 'আগামীকাল|আগামী কাল|কালকে|কাল', tonight: 'আজ রাতে|আজ সন্ধ্যায়', today: 'আজকে|আজকের|আজ',
    endOfMonth: 'মাসের শেষে?', weekend: '(?:এই )?(?:সপ্তাহান্তে|উইকএন্ডে?)', nextWeek: '(?:আগামী|পরের) সপ্তাহে?', nextMonth: '(?:আগামী|পরের) মাসে?', midnight: 'মধ্যরাতে?|মাঝরাতে?',
  },
  times: ['(?:{part} )?(?:(?<half>সাড়ে)|(?<quarter>সোয়া)|(?<less>পৌনে)) {h}_(?:টায়|টা|টার সময়)', '(?:{part} )?(?:(?<t230>আড়াই)|(?<t130>দেড়))_(?:টায়|টা)', '(?:{part} )?{h}(?::{mi})?_(?:টায়|টার সময়|টায|টা|টে)', '{part} {h}:{mi}'], dates: ['{d}_(?:ই|শে|লা|রা|ঠা)?_{month}(?: (?<y>\\d{4}))?'], monthDays: ['{d}_(?:ই|শে|লা|রা|ঠা)?_তারিখে?'],
  repeat: {
    monthDay: '(?:প্রতি|প্রত্যেক) মাসের {d}_(?:ই|শে|লা|রা|ঠা)?(?: তারিখে?)?', workdays: '(?:প্রতি )?(?:কর্মদিবসে?|কাজের দিনে?)', weekends: '(?:প্রতি|প্রত্যেক) (?:সপ্তাহান্তে?|উইকএন্ডে?)', onDays: '(?:প্রতি|প্রত্যেক) {wds}', everyN: '(?:প্রতি|প্রত্যেক) {n} {unit}(?: (?:পর পর|অন্তর|পরপর))?', daily: 'প্রতিদিন|রোজ|প্রত্যেক দিন', weekly: '(?:প্রতি|প্রত্যেক) সপ্তাহে?|সাপ্তাহিক', monthly: '(?:প্রতি|প্রত্যেক) মাসে?|মাসিক', yearly: '(?:প্রতি|প্রত্যেক) বছরে?|বার্ষিক',
  },
  offset: '(?:আমাকে )?{n} {unit} আগে(?: মনে (?:করিয়ে দিও|করিয়ে দাও|করাবে))?', alarm: 'অ্যালার্ম সহ|এলার্ম সহ', high: '(?:খুব )?(?:জরুরি|জরুরী|গুরুত্বপূর্ণ)', low: 'কম (?:জরুরি|গুরুত্বপূর্ণ)|তাড়া নেই', noReminder: 'রিমাইন্ডার ছাড়া',
  lead: ['দয়া করে|প্লিজ', '(?:আমাকে )?মনে (?:করিয়ে দাও|করিয়ে দিও|করিয়ে দিন|রেখো)(?: যে)?', '(?:ভুলো না|ভুলবে না)', '(?:নতুন )?(?:কাজ|টাস্ক)(?: যোগ করো)?:', '(?:আমাকে|আমার|আমি|আমাদের)', 'এবং|ও|আর|যে'],
  tail: ['প্লিজ|ধন্যবাদ', '(?:আমাকে )?(?:এর )?(?:কথা )?মনে (?:করিয়ে দাও|করিয়ে দিও|করিয়ে দিন|করাও)', '(?:যোগ করো|যোগ করুন|লিখে রাখো)', '(?:হবে|আছে|লাগবে|দরকার)', 'এবং|ও|আর'],
  commands: {
    stopRepeat: ['{x} (?:আর )?(?:পুনরাবৃত্তি|রিপিট) বন্ধ (?:করো|করুন)'], reminderOff: ['{x} (?:এর )?রিমাইন্ডার বন্ধ (?:করো|করুন|করে দাও)'],
    complete: ['{x} (?:কে )?(?:শেষ|সম্পন্ন|সম্পূর্ণ|হয়ে গেছে|করেছি|করে ফেলেছি)(?: (?:করো|করুন|হয়েছে|হয়ে গেছে|করেছি|করে ফেলেছি|হিসেবে চিহ্নিত করো))?'], delete: ['{x} (?:কে )?(?:ডিলিট|বাতিল)(?: (?:করো|করুন|করে দাও))?', '{x} (?:কে )?মুছে (?:দাও|ফেলো|ফেলুন|দিন)'], remove: ['{x} (?:কে )?(?:সরাও|সরিয়ে দাও)'],
    priorityHigh: ['{x} (?:খুব )?(?:জরুরি|জরুরী|গুরুত্বপূর্ণ)(?: করো)?'], move: ['{x} (?:কে )?(?=.*(?:সরাও|সরিয়ে দাও|নিয়ে যাও|করো|করে দাও|পিছিয়ে দাও)){w}'], postpone: ['{x} (?:কে )?(?:পিছিয়ে দাও|পেছাও)'],
  },
  say: { hello: '(?:হ্যালো|নমস্কার|আসসালামু আলাইকুম|হাই|সালাম)', help: '(?:সাহায্য|তুমি কী করতে পারো|আপনি কী করতে পারেন|এটা কীভাবে কাজ করে)', undo: '(?:ফিরিয়ে আনো|ফেরত আনো|আনডু|পূর্বাবস্থায় ফেরাও)', thanks: '(?:অনেক )?ধন্যবাদ|দারুণ|ঠিক আছে|আচ্ছা|ভালো', yes: 'হ্যাঁ|জি|ঠিক আছে|অবশ্যই', no: 'না|না ধন্যবাদ|থাক|বাদ দাও|কিছু না' },
  ask: { start: 'কী|কি|কোন|কতগুলো|কতটি|কখন|কোথায়|দেখাও|দেখান|বলো|তালিকা', summary: 'সারাংশ|আমার দিন', overdue: 'বকেয়া|দেরি|মেয়াদোত্তীর্ণ', completed: 'সম্পন্ন|শেষ হয়েছে|শেষ করেছি', next: 'আগে কী|প্রথমে|শুরু|সবচেয়ে (?:জরুরি|গুরুত্বপূর্ণ)', upcoming: 'এই সপ্তাহে|আসন্ন|সামনে', tasks: 'কাজ(?:গুলো)?|টাস্ক|তালিকা|করতে|বাকি|দেখাও' },
  askAnywhere: 'কী|কি|কোন|কতগুলো|কতটি|কখন|দেখাও|দেখান', pronoun: '(?:এটা|ওটা|এটি|সেটা|ওই কাজটা|এই কাজটা|শেষেরটা)', stop: 'কে এর এ তে ও আর এবং আমার কাজ টা টি',
};

/** "kal doctor ko call karna hai": Hindi and Urdu as many people type them. */
export const roman = {
  strong: [1, 2, 3], strongTail: [1, 2],
  numbers: { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, chay: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, pandrah: 15, bees: 20, tees: 30 },
  hourWords: true,
  units: { minute: 'minutes?|mint|min', hour: 'ghant[ea]|ghanton|hours?', day: 'din|dino|dinon|days?|roz', week: 'haft[ea]|hafton|weeks?', month: 'mahin[ea]|months?', year: 'saal|sal|years?' },
  weekdays: ['itwaar|itwar|ravivaar|ravivar|sunday', 'peer|pir|somwaar|somvaar|somvar|somwar|monday', 'mangal(?:waar|war|vaar|var)?|tuesday', 'budh(?:waar|war|vaar|var)?|wednesday', 'jumerat|jumairaat|guruvaar|guruvar|guruwar|thursday', 'jumma|juma|jumah|jumay|shukrvaar|shukravar|shukrawar|friday', 'hafta(?! (?:baad|pehle))|shanivaar|shanivar|shaniwar|saturday'], weekdayLead: '(?:agle |agli |is |iss )?',
  months: ['january|jan', 'february|feb', 'march|mar', 'april|apr', 'may', 'june|jun', 'july|jul', 'august|aug', 'september|sept?', 'october|oct', 'november|nov', 'december|dec'],
  parts: { morning: 'subah|subha|savere|sawere', noon: 'dopahar|dopeher|dopehar|dupehar', evening: 'shaam|sham', night: 'raat|rat' }, partLead: 'aaj|aj|is', and: 'aur|or|and', beforeDate: 'agle|agli|is|on', afterDate: 'ko|tak|ke liye|ke liay|se pehle|ke din|mein|me|par|ki(?= (?:subah|subha|dopahar|dopeher|shaam|sham|raat|rat))',
  when: {
    inAmount: '{n} {unit} (?:mein|me|main|baad|bad|ke baad|ke andar)', halfHour: 'aadh[ea] ghant[ea] (?:mein|me|baad)', dayAfter: 'parson|parso', tomorrow: 'kal|tomorrow', tonight: '(?:aaj|aj) (?:raat|rat|shaam|sham)', today: 'aaj|aj|today',
    endOfMonth: 'mahin[ea] ke (?:aakhir|akhir|end)(?: (?:mein|me|tak))?', weekend: '(?:is )?weekend', nextWeek: 'agle haft[ea]', nextMonth: 'agle mahin[ea]', midnight: 'aadhi raat',
  },
  times: ['(?:{part} (?:ko |ke )?)?(?:(?<half>saadh?e|sadhe|sarhe|saarhe)|(?<quarter>sawa|sava)|(?<less>paune|pone)) {h} (?:baje|bajay|bje)', '(?:{part} (?:ko |ke )?)?(?:(?<t230>dhai|dhaai|arhai)|(?<t130>dedh|derh)) (?:baje|bajay|bje)', '(?:{part} (?:ko |ke )?)?{h}(?::{mi})?_(?:baje|bajay|bje)', '{part} (?:ko |ke )?{h}:{mi}'], dates: ['{d} {month}(?: (?<y>\\d{4}))?'], monthDays: ['{d} (?:tareekh|tarikh)'],
  repeat: {
    monthDay: ['har mahin[ea](?: ki)? {d}(?: (?:tareekh|tarikh))?', 'har {d} (?:tareekh|tarikh)'], workdays: '(?:har )?(?:working day|kaam ke din|weekdays?)|(?:peer|monday) se (?:jumma|juma|friday)', weekends: 'har weekend', onDays: 'har {wds}', everyN: 'har {n} {unit}(?: baad)?', daily: 'har roz|rozana|rozaana|roz|har din|daily', weekly: 'har haft[ea]|weekly', monthly: 'har mahin[ea]|monthly', yearly: 'har saal|yearly',
  },
  offset: '(?:mujhe )?{n} {unit} (?:pehle|pahle|phle)(?: yaad (?:dilana|dila dena|karana|karwana))?', alarm: 'alarm ke (?:saath|sath)|with alarm', high: '(?:bahut |bohat |bohot )?(?:zaroori|zaruri|zaroori|jaruri|jaroori|urgent|important|aham)(?: hai)?', low: 'kam (?:zaroori|zaruri)|jaldi nahi', noReminder: 'bina reminder|baghair reminder(?: ke)?',
  lead: ['please|plz', '(?:mujhe |mujhay )?(?:yaad|yad) (?:dilao|dilana|dila dena|karana|rakhna|karwana|dilaen)(?: ke| k| ki)?', '(?:mat bhoolna|bhoolna mat|bhulna mat)', '(?:naya |ek )?(?:kaam|task)(?: add karo)?:', '(?:mujhe|mujhay|mjhe|mene|maine|hamein)', 'ko|tak|aur|bhi|ke|mera|meri|mere'],
  tail: ['please|plz|shukriya|thanks', '(?:mujhe )?(?:ki |ka |ke liye )?(?:yaad|yad) (?:dilao|dilana|dila dena|dila do|karana|kara dena|karwana)', '(?:add karo|add kar do|add krdo|likh lo|note karo)', '(?:hai|hain|he|h|hoga|ho ga)', 'chahiye|chahie|parega|padega', 'ko|tak|aur|mein|me'],
  commands: {
    stopRepeat: ['{x} (?:ko )?repeat (?:karna )?band (?:karo|kar do|krdo)'], reminderOff: ['{x} (?:ka |ki )?reminder (?:band|off|hata|khatam) ?(?:karo|kar do|krdo|do)?'.replace(' ?(?:karo', '_(?:karo')],
    complete: ['{x} (?:ko )?(?:ho gaya|ho gayi|hogaya|hogayi|ho gya|kar liya|kar li|krliya|complete|poora|pura|mukammal|khatam|done)(?: (?:karo|kar do|krdo|ho gaya|ho gayi|hogaya|hai|kar liya|kar diya|mark karo))?'],
    did: ['{x} (?:bhar|kar|de|le|bhej|khareed|kharid) (?:diya|di|liya|li)(?: hai)?'],
    delete: ['{x} (?:ko )?(?:delete|cancel|remove)(?: (?:karo|kar do|krdo|kar dein|kardo))?', '{x} (?:ko )?(?:hatao|hata do|hatado|mita do|nikal do)', '(?:delete|cancel|remove) {x}'],
    priorityHigh: ['{x} (?:bahut |bohat |bohot )?(?:zaroori|zaruri|jaruri|urgent|important) (?:hai|he|kar do|karo|banao)'], move: ['{x} (?:ko )?(?=.*(?:kar do|karo|krdo|kardo|kar dein|rakho|rakh do|le jao|shift)){w}'], postpone: ['{x} (?:ko )?(?:taal do|postpone karo|aage karo|aage kar do)'],
  },
  say: { hello: '(?:salam|assalam ?o ?alaikum|assalamualaikum|namaste|hello|hi)'.replace(/ \?/g, '_'), help: '(?:madad|help|tum kya kar sakte ho|aap kya kar sakte hain)', undo: '(?:wapas (?:lao|le aao|karo)|undo)', thanks: '(?:bahut |bohat )?shukriya|dhanyavaad|zabardast|theek hai|thik hai|acha|ok', yes: 'haan|han|ji|jee|ji haan|theek hai|zaroor', no: 'nahi|nahin|nai|rehne do|chhoro|choro|kuch nahi' },
  ask: { start: 'kya|kaun|kon|kitne|kitni|kab|kahan|dikhao|dikhaen|batao|list', summary: 'summary|mera din', overdue: 'late|der|overdue|reh gaye|reh gaya', completed: 'ho chuke|poore|complete|khatam|kar liye', next: 'pehle kya|sab ?se pehle|shuru|sab ?se (?:zaroori|zaruri)'.replace(/ \?/g, '_'), upcoming: 'is haft[ea]|aane wale|aage', tasks: 'kaam|kam|tasks?|list|karna|baaki|baki|dikhao|schedule' },
  askAnywhere: 'kya|kaun sa|kon sa|konsa|kaunsa|kitne|kitni|kab|dikhao|batao', pronoun: '(?:ye|yeh|wo|woh|isse|ise|usse|use|is|us|ye kaam|wo kaam|aakhri)', stop: 'ko ka ki ke mein me se par aur mera meri mere kaam wala wali hai',
};
