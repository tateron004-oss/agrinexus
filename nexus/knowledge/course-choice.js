"use strict";

// "I don't know what course to take" (a tester, 20 December 2026: how does a farmer, or someone who finds reading hard, choose?). Kyro asks three short questions, one at a time, and from the answers
// says which Koach Learn courses to start with. It is the person's own assessment, kept for this person on this device while they answer (see nexus/brain/planner.js, chooseTurn); nothing about them is stored.
//
//   1. What is your work, or what do you want to do?   (farming / own business / a job / leading a group / phone, computer, AI / young and in school)
//   2. Is reading easy for you?                         (easy / a little hard / I would rather listen)   -> says that Kyro can teach it by voice
//   3. Have you studied this before?                   (new / a little / I want to go further)         -> which courses come first
//
// The courses are the ones in the Koach Learn catalogue, picked by their language-neutral name (the same course in every language), shown three at a time like any other course list. No course is changed.
// Machine-drafted in each language, like the courses; the numbers work in every language.
//
//   question(lang, step) -> { text, title, items:[{name, command}] }     intro(lang)     hint(lang, step)     textFor(lang, key)
//   readWork(text) -> "farm" | "biz" | "job" | "lead" | "tech" | "youth" | null      readNumber(step, text) -> 1..3 (or 1..6 for step 1) | null
//   courseIds(answers) -> [slug]  (in the order to show them)     found(courses, answers, lang) -> a "found" result for koachLearnAnswer

const { chooseAnswer, fold } = require("../../public/kyro-koachlearn-courses.js");

const WORK = Object.freeze(["farm", "biz", "job", "lead", "tech", "youth"]);
// (course names that are the same in every language; the first three are where a new learner starts, the rest are the next steps)
const COURSES = Object.freeze({
  farm: Object.freeze({ start: ["agri-soil-health", "agri-staple-crop-husbandry", "agri-livestock-health"], next: ["agri-post-harvest", "agri-cooperatives-markets", "agri-farm-finance", "agri-irrigation-water", "agri-poultry-production", "agri-dairy-farming"], topics: [46] }),
  biz: Object.freeze({ start: ["customer-service-excellence", "bookkeeping-basics", "time-management-goals"], next: ["classic-small-business-success", "excel-spreadsheets", "smallbiz-intro-ai", "classic-entrepreneur-education"], topics: [43, 13] }),
  job: Object.freeze({ start: ["resume-linkedin-interviews", "workplace-rights-professionalism", "everyday-math"], next: ["classic-workforce-readiness", "workforce-communication-productivity", "apprenticeships-job-programs", "skilled-trades-careers", "ai-job-readiness"], topics: [15, 14] }),
  lead: Object.freeze({ start: ["lead-managing-teams", "lead-coaching-mentoring", "nonprofit-volunteer-management"], next: ["lead-inclusive-teams", "lead-change-management", "nonprofit-board-governance", "nonprofit-ai-faith-based"], topics: [11, 12] }),
  tech: Object.freeze({ start: ["basic-computer-skills", "smartphone-tablet", "internet-basics"], next: ["email-online-communication", "seniors-ai-scam-awareness", "online-shopping-banking", "intro-to-ai"], topics: [9, 5] }),
  youth: Object.freeze({ start: ["youth-what-is-ai", "youth-first-job", "youth-college-or-trade"], next: ["youth-ai-school-success", "online-safety-responsible-ai", "skilled-trades-careers"], topics: [16] })
});
const MOST = 6; // courses in a plan: two screens of three

// What a person may say for question 1 instead of a number (folded; checked in this order, so "I work on a farm" is farming and "I have a shop" is a business).
const WORK_WORDS = Object.freeze({
  farm: /farm|crop|garden|livestock|agricult|grow(?:ing)? (?:food|crops)|granja|cultiv|ganad|ferme|elevage|paysan|fazenda|lavoura|plantar|kilimo|mkulima|shamba|mifugo|kulima|noma|manomi|gona|dabbobi|ogbin|agbe|gbin|ugbo|زراع|مزارع|فلاح|እርሻ|ገበሬ|ግብርና/,
  biz: /business|shop|sell|store|trade|entrepreneur|negocio|tienda|vender|emprend|entreprise|commerce|boutique|vendre|loja|empreend|biashara|duka|kuuza|kasuwanci|sayar|okoowo|owo|tita|ahia|azumahia|تجار|مشروع|محل|بيع|ንግድ|ሱቅ|መሸጥ/,
  job: /\bjobs?\b|work|employ|career|hired|resume|empleo|trabajo|emploi|travail|emprego|trabalho|kazi|ajira|aiki|\bise\b|oru|وظيف|عمل|شغل|ሥራ|ስራ/,
  lead: /lead|team|manage|group|church|organi[sz]|nonprofit|volunteer|boss|liderar|equipo|grupo|iglesia|diriger|equipe|groupe|eglise|igreja|ongoza|timu|kikundi|kanisa|shirika|jagor|kungiya|coci|tawaga|olori|egbe|ijo|idu|otu|قياد|فريق|مجموع|كنيس|منظم|መምራት|መሪ|ቡድን|ማኅበር|ቤተ/,
  tech: /phone|computer|\bai\b|internet|smartphone|tablet|email|technolog|telefono|celular|computadora|ordenador|inteligencia|telephone|ordinateur|telefone|computador|simu|kompyuta|intaneti|waya|kwamfuta|intanet|foonu|komputa|konputa|ekwenti|هاتف|جوال|حاسوب|كمبيوتر|انترنت|ذكاء|ስልክ|ኮምፒውተር|ኢንተርኔት/,
  youth: /young|school|student|teen|kid|joven|escuela|estudiante|colegio|jeune|ecole|etudiant|eleve|lycee|jovem|escola|estudante|kijana|vijana|shule|mwanafunzi|matashi|makaranta|dalibi|odo|ile ?iwe|akeko|nwata|ulo akwukwo|akwukwo|شاب|طالب|مدرس|مراهق|ወጣት|ተማሪ|ትምህርት ቤት/
});

const TEXT = Object.freeze({
  en: { intro: "I will ask you 3 short questions to find the right courses for you.", step: "({n} of 3)", hint: "Please say or tap a number from 1 to {max}.", head: "Where I would start, for you:", tail: "I can teach each course by voice, one small step at a time.", stopped: "Okay. Say \"help me choose a course\" any time and we will start again.", unavailable: "I cannot reach the course list just now. Please try again in a moment.",
    q1: ["What is your work, or what do you want to do?", "Farming or growing food", "My own business or selling", "Finding a job", "Leading a team or a group", "Using a phone, a computer or AI", "I am young and in school"],
    q2: ["Is reading easy for you?", "Yes, it is easy", "It is a little hard", "I would rather listen"],
    q3: ["Have you studied this before?", "No, I am new to it", "A little", "Yes, I want to go further"] },
  es: { intro: "Te haré 3 preguntas cortas para encontrar los cursos adecuados para ti.", step: "({n} de 3)", hint: "Di o toca un número del 1 al {max}.", head: "Por dónde empezaría, para ti:", tail: "Puedo enseñarte cada curso con mi voz, un paso pequeño a la vez.", stopped: "De acuerdo. Di «ayúdame a elegir un curso» cuando quieras y empezamos de nuevo.", unavailable: "No puedo ver la lista de cursos en este momento. Inténtalo de nuevo en un momento.",
    q1: ["¿Cuál es tu trabajo, o qué quieres hacer?", "Agricultura o cultivar alimentos", "Mi propio negocio o vender", "Encontrar un empleo", "Dirigir un equipo o un grupo", "Usar un teléfono, una computadora o la IA", "Soy joven y estoy en la escuela"],
    q2: ["¿Te resulta fácil leer?", "Sí, es fácil", "Es un poco difícil", "Prefiero escuchar"],
    q3: ["¿Has estudiado esto antes?", "No, soy nuevo en esto", "Un poco", "Sí, quiero avanzar más"] },
  fr: { intro: "Je vais vous poser 3 petites questions pour trouver les cours qui vous conviennent.", step: "({n} sur 3)", hint: "Dites ou touchez un numéro de 1 à {max}.", head: "Par où je commencerais, pour vous :", tail: "Je peux enseigner chaque cours à voix haute, une petite étape à la fois.", stopped: "D'accord. Dites « aide-moi à choisir un cours » quand vous voulez et nous recommencerons.", unavailable: "Je n'arrive pas à voir la liste des cours pour le moment. Réessayez dans un instant.",
    q1: ["Quel est votre travail, ou que voulez-vous faire ?", "L'agriculture ou cultiver de la nourriture", "Ma propre entreprise ou vendre", "Trouver un emploi", "Diriger une équipe ou un groupe", "Utiliser un téléphone, un ordinateur ou l'IA", "Je suis jeune et à l'école"],
    q2: ["La lecture est-elle facile pour vous ?", "Oui, c'est facile", "C'est un peu difficile", "Je préfère écouter"],
    q3: ["Avez-vous déjà étudié cela ?", "Non, je débute", "Un peu", "Oui, je veux aller plus loin"] },
  pt: { intro: "Vou fazer 3 perguntas curtas para encontrar os cursos certos para você.", step: "({n} de 3)", hint: "Diga ou toque um número de 1 a {max}.", head: "Por onde eu começaria, para você:", tail: "Posso ensinar cada curso por voz, um passo pequeno de cada vez.", stopped: "Tudo bem. Diga \"me ajude a escolher um curso\" quando quiser e começamos de novo.", unavailable: "Não consigo ver a lista de cursos agora. Tente de novo daqui a pouco.",
    q1: ["Qual é o seu trabalho, ou o que você quer fazer?", "Agricultura ou plantar alimentos", "O meu próprio negócio ou vender", "Encontrar um emprego", "Liderar uma equipe ou um grupo", "Usar um telefone, um computador ou a IA", "Sou jovem e estou na escola"],
    q2: ["Ler é fácil para você?", "Sim, é fácil", "É um pouco difícil", "Prefiro ouvir"],
    q3: ["Você já estudou isto antes?", "Não, sou novo nisto", "Um pouco", "Sim, quero ir mais longe"] },
  sw: { intro: "Nitakuuliza maswali 3 mafupi ili kupata kozi zinazokufaa.", step: "({n} kati ya 3)", hint: "Tafadhali sema au gusa namba kutoka 1 hadi {max}.", head: "Hapa ndipo ningeanza, kwa ajili yako:", tail: "Naweza kufundisha kila kozi kwa sauti, hatua ndogo moja kwa wakati.", stopped: "Sawa. Sema \"nisaidie kuchagua kozi\" wakati wowote tuanze tena.", unavailable: "Siwezi kuona orodha ya kozi sasa hivi. Tafadhali jaribu tena baada ya muda mfupi.",
    q1: ["Kazi yako ni ipi, au unataka kufanya nini?", "Kilimo au kulima chakula", "Biashara yangu mwenyewe au kuuza", "Kutafuta kazi", "Kuongoza timu au kikundi", "Kutumia simu, kompyuta au AI", "Mimi ni kijana na niko shuleni"],
    q2: ["Je, kusoma ni rahisi kwako?", "Ndiyo, ni rahisi", "Ni ngumu kidogo", "Napendelea kusikiliza"],
    q3: ["Umewahi kusoma hili kabla?", "Hapana, mimi ni mgeni", "Kidogo", "Ndiyo, nataka kwenda mbele zaidi"] },
  ha: { intro: "Zan yi maka tambayoyi 3 gajeru don samo kwasa-kwasan da suka dace da kai.", step: "({n} cikin 3)", hint: "Da fatan ka faɗi ko ka taɓa lamba daga 1 zuwa {max}.", head: "Ga inda zan fara, saboda kai:", tail: "Zan iya koyar da kowane kwas da murya, ƙaramin mataki ɗaya a lokaci guda.", stopped: "To. Ka ce \"taimaka min in zaɓi kwas\" a kowane lokaci mu sake farawa.", unavailable: "Ba na iya ganin jerin kwasa-kwasan yanzu. Da fatan a sake gwadawa nan ba da jimawa ba.",
    q1: ["Menene aikinka, ko me kake so ka yi?", "Noma ko noman abinci", "Kasuwancina ko sayarwa", "Neman aiki", "Jagorantar ƙungiya ko tawaga", "Amfani da waya, kwamfuta ko AI", "Ni matashi ne kuma ina makaranta"],
    q2: ["Karatu yana da sauƙi a gare ka?", "Eh, yana da sauƙi", "Yana da ɗan wahala", "Na gwammace in saurara"],
    q3: ["Ka taɓa koyon wannan a da?", "A'a, ni sabon shiga ne", "Kaɗan", "Eh, ina so in ci gaba"] },
  yo: { intro: "Màá béèrè ìbéèrè kúkúrú mẹ́ta lọ́wọ́ rẹ láti rí àwọn ẹ̀kọ́ tó yẹ ọ́.", step: "({n} nínú 3)", hint: "Jọ̀wọ́ sọ tàbí tẹ nọ́mbà láti 1 sí {max}.", head: "Níbí ni èmi ìbá ti bẹ̀rẹ̀ fún ọ:", tail: "Mo lè kọ́ ẹ̀kọ́ kọ̀ọ̀kan pẹ̀lú ohùn, ìgbésẹ̀ kékeré kan lẹ́ẹ̀kan.", stopped: "Ó dáa. Sọ \"ràn mí lọ́wọ́ láti yan ẹ̀kọ́\" nígbàkigbà a ó sì tún bẹ̀rẹ̀.", unavailable: "Mi ò lè rí àtòjọ ẹ̀kọ́ báyìí. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i láìpẹ́.",
    q1: ["Iṣẹ́ wo ni ò ń ṣe, tàbí kí ni o fẹ́ ṣe?", "Iṣẹ́ àgbẹ̀ tàbí gbígbin oúnjẹ", "Iṣẹ́ òwò mi tàbí títà", "Wíwá iṣẹ́", "Ṣíṣe olórí ẹgbẹ́ kan", "Lílo fóònù, kọ̀ǹpútà tàbí AI", "Ọ̀dọ́ ni mí, mo sì wà ní ilé-ẹ̀kọ́"],
    q2: ["Ṣé kíkà rọrùn fún ọ?", "Bẹ́ẹ̀ ni, ó rọrùn", "Ó díẹ̀ le", "Mo fẹ́ràn láti gbọ́"],
    q3: ["Ǹjẹ́ o ti kọ́ èyí rí?", "Rárá, tuntun ni mí", "Díẹ̀", "Bẹ́ẹ̀ ni, mo fẹ́ lọ síwájú"] },
  ig: { intro: "Aga m ajụ gị ajụjụ ndị dị mkpụmkpụ atọ iji chọta ọmụmụ ihe kwesịrị gị.", step: "({n} n'ime 3)", hint: "Biko kwuo ma ọ bụ pịa nọmba site na 1 ruo {max}.", head: "Ebe m ga-amalite, maka gị:", tail: "Enwere m ike ịkụziri gị ọmụmụ ihe ọ bụla site n'olu, otu obere nzọụkwụ n'otu oge.", stopped: "Ọ dị mma. Kwuo \"nyere m aka ịhọrọ ọmụmụ ihe\" mgbe ọ bụla, anyị amalitekwa.", unavailable: "Enweghị m ike ịhụ ndepụta ọmụmụ ihe ugbu a. Biko nwaa ọzọ n'oge na-adịghị anya.",
    q1: ["Kedu ọrụ gị, ma ọ bụ gịnị ka ị chọrọ ime?", "Ọrụ ugbo ma ọ bụ ịkụ nri", "Azụmahịa m ma ọ bụ ire ahịa", "Ịchọ ọrụ", "Ịdu otu ndị mmadụ ma ọ bụ otu", "Iji ekwentị, kọmputa ma ọ bụ AI", "Abụ m nwata ma m nọ n'ụlọ akwụkwọ"],
    q2: ["Ọ dị gị mfe ịgụ akwụkwọ?", "Ee, ọ dị mfe", "Ọ siri ike ntakịrị", "Ahọrọ m ige ntị"],
    q3: ["Ị mụtabeela nke a mbụ?", "Mba, abụ m onye ọhụrụ", "Ntakịrị", "Ee, achọrọ m ịga n'ihu"] },
  ar: { intro: "سأطرح عليك 3 أسئلة قصيرة لأجد لك الدورات المناسبة.", step: "({n} من 3)", hint: "قل أو اضغط رقمًا من 1 إلى {max}.", head: "من هنا كنت سأبدأ، من أجلك:", tail: "يمكنني تدريس كل دورة بالصوت، خطوة صغيرة في كل مرة.", stopped: "حسنًا. قل «ساعدني في اختيار دورة» في أي وقت لنبدأ من جديد.", unavailable: "لا أستطيع رؤية قائمة الدورات الآن. حاول مرة أخرى بعد قليل.",
    q1: ["ما هو عملك، أو ماذا تريد أن تفعل؟", "الزراعة أو زراعة الغذاء", "مشروعي الخاص أو البيع", "البحث عن عمل", "قيادة فريق أو مجموعة", "استخدام الهاتف أو الحاسوب أو الذكاء الاصطناعي", "أنا شاب وأدرس في المدرسة"],
    q2: ["هل القراءة سهلة عليك؟", "نعم، سهلة", "صعبة قليلًا", "أفضّل الاستماع"],
    q3: ["هل درست هذا من قبل؟", "لا، أنا مبتدئ", "قليلًا", "نعم، أريد التقدم أكثر"] },
  am: { intro: "ለእርስዎ የሚስማሙ ኮርሶችን ለማግኘት 3 አጫጭር ጥያቄዎችን እጠይቅዎታለሁ።", step: "({n} ከ3)", hint: "እባክዎ ከ1 እስከ {max} ያለውን ቁጥር ይናገሩ ወይም ይንኩ።", head: "ለእርስዎ የምጀምረው ከዚህ ነው፦", tail: "እያንዳንዱን ኮርስ በድምፅ ማስተማር እችላለሁ፣ በአንድ ጊዜ አንድ ትንሽ እርምጃ።", stopped: "እሺ። በማንኛውም ጊዜ «ኮርስ እንድመርጥ እርዳኝ» ይበሉ፣ እንደገና እንጀምራለን።", unavailable: "የኮርሶችን ዝርዝር አሁን ማየት አልቻልኩም። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።",
    q1: ["ሥራዎ ምንድነው፣ ወይም ምን ማድረግ ይፈልጋሉ?", "እርሻ ወይም ምግብ ማምረት", "የራሴ ንግድ ወይም መሸጥ", "ሥራ ማግኘት", "ቡድን ወይም ማኅበር መምራት", "ስልክ፣ ኮምፒውተር ወይም AI መጠቀም", "ወጣት ነኝ፣ ትምህርት ቤት ነኝ"],
    q2: ["ማንበብ ለእርስዎ ቀላል ነው?", "አዎ፣ ቀላል ነው", "ትንሽ ከባድ ነው", "ማዳመጥ እመርጣለሁ"],
    q3: ["ይህን ከዚህ በፊት ተምረው ያውቃሉ?", "አይ፣ አዲስ ነኝ", "ትንሽ", "አዎ፣ ወደ ፊት መሄድ እፈልጋለሁ"] }
});
const textFor = (lang, key) => (TEXT[lang] || TEXT.en)[key] || TEXT.en[key];
const fill = (template, params) => String(template).replace(/\{(\w+)\}/g, (whole, name) => (params[name] === undefined ? whole : String(params[name])));
const OPTIONS = Object.freeze({ 1: 6, 2: 3, 3: 3 });

// What is asked at a step: the sentence that is said (the question and its choices) and the screen (the question as the title, each choice a button that says its number).
function question(lang, step) {
  const words = (TEXT[lang] || TEXT.en)[`q${step}`] || TEXT.en[`q${step}`];
  const title = `${words[0]} ${fill(textFor(lang, "step"), { n: step })}`;
  const choices = words.slice(1).map((name, index) => ({ name: `${index + 1}. ${name}`, command: String(index + 1) }));
  const text = [title, ...choices.map(choice => (/[.!?؟።]$/.test(choice.name) ? choice.name : `${choice.name}.`))].join(" ");
  return { text, title, items: choices, note: fill(textFor(lang, "hint"), { max: OPTIONS[step] }) };
}
const intro = lang => textFor(lang, "intro");
const hint = (lang, step) => fill(textFor(lang, "hint"), { max: OPTIONS[step] });

// The answer at a step: a number (or number word) in range, or at the first question the words for the work.
function readNumber(step, text) {
  const number = chooseAnswer(text);
  return number && number <= OPTIONS[step] ? number : null;
}
function readWork(text) {
  const number = readNumber(1, text);
  if (number) return WORK[number - 1];
  const said = fold(text).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (!said || said.length > 80) return null;
  return WORK.find(id => WORK_WORDS[id].test(said)) || null;
}

// The courses a new learner starts with, by kind of work, are ONE list for the whole of Koach Learn: koachlearn-catalog's site/starters.json, which the course pages also read for their "Start here" mark.
// `starters` is that file as read; anything missing or wrong for a kind of work falls back to the list above (so the quiz still answers when the catalogue cannot be reached, and a mistyped file cannot break it).
function startersFrom(raw) {
  const out = {};
  for (const work of WORK) {
    const given = raw && raw.start && Array.isArray(raw.start[work]) ? raw.start[work] : [];
    const ids = [...new Set(given.filter(id => typeof id === "string" && /^[a-z0-9][a-z0-9-]{1,80}$/.test(id)))].slice(0, 3);
    out[work] = ids.length ? ids : [...COURSES[work].start];
  }
  return out;
}

// The courses for these answers, in the order to show them: a new or part-way learner starts with the basics, a learner who wants to go further with the next steps; then what is left of the topic, up to six.
function courseIds({ work, level = 1 }, starters = null) {
  const set = COURSES[work];
  if (!set) return [];
  const start = starters ? startersFrom(starters)[work] : set.start;
  const ids = level >= 3 ? [...set.next, ...start] : [...start, ...set.next];
  return [...new Set(ids)].slice(0, MOST);
}
// A "found" result (nexus/knowledge/koachlearn-courses.js) of this plan's courses, by their names in the catalogue of this language; the topic's other courses make up the number when one is not in that language.
function found(courses, answers, lang, courseLang = lang, starters = null) {
  const set = COURSES[answers.work];
  const byName = new Map((Array.isArray(courses) ? courses : []).map(course => [course.g, course]));
  const chosen = courseIds(answers, starters).map(id => byName.get(id)).filter(Boolean);
  if (set && chosen.length < MOST) {
    for (const course of courses || []) {
      if (chosen.length >= MOST) break;
      if (set.topics.includes(Number(course.c)) && !chosen.includes(course)) chosen.push(course);
    }
  }
  if (!chosen.length) return null;
  const reading = Number(answers.reading) || 1;
  return { kind: "found", replyLang: lang, courseLang, terms: [], topic: "", total: chosen.length, courses: chosen, head: textFor(lang, "head"), ...(reading >= 2 ? { tail: textFor(lang, "tail") } : {}) };
}

module.exports = Object.freeze({ question, intro, hint, textFor, readNumber, readWork, courseIds, startersFrom, found, WORK, COURSES, OPTIONS, TEXT });
