"use strict";
// Skills for work (21 December 2026). Three things for a person whose work is going, changing or gone, all about SKILLS and never a promise of a job (the owner: "we will not guarantee jobs or job placements just skills"):
//   1. A career path: "I lost my job and need new skills", "help me change careers". The three course questions of course-choice.js are asked, with a kind first line, and the answer is the courses in the order to
//      take them, with about how many hours of lessons they are, and one plain line that this builds skills and promises no job.
//   2. Skills proof: "show my skills" -> the Koach Learn courses this learner has finished and passed (their certificate numbers), said the way an employer can read them, and what those certificates are and are not.
//   3. Where to look for work with these skills: links that open a real job search for the skills, and in the United States the official American Job Center finder. Kyro does not search listings, place anyone or
//      promise anything, and says so.
// Machine-drafted in each language, like the courses and the course questions; not yet checked by a native speaker. Nothing here is saved or sent.

const MINUTES_PER_COURSE = 90; // every course includes 90 minutes of voice tutoring (nexus/billing/course-plans.js)

const TEXT = Object.freeze({
  en: {
    intro: "I am sorry things are changing. I can help you build new skills. I will ask 3 short questions to find the right courses for you. I can't promise a job, but I can help you get ready.",
    head: "Skills to build, in this order. About {hours} of lessons in all:",
    tail: "This builds skills. I can't promise a job or place you in one. To see where to look for work with these skills, say \"find work with my skills\".",
    proofHead: "Here is what you have finished on Koach Learn:",
    proofLine: "{course}, finished {date}, certificate {number}.",
    proofNote: "These certificates show you finished these courses and passed their final tests. They are not a licence and they do not promise a job. Show them to an employer, a training office or a workforce centre.",
    proofNone: "I do not see a finished course on your Koach Learn record yet. Finish a course and its final test, and it will show here.",
    proofSignUp: "Please sign in or create your free account first, then I can show your skills.",
    jobsHead: "Here is where you can look for work with these skills. I do not search listings, and I can't promise a job.",
    jobsSkills: "Your skills: {skills}.",
    jobsSearch: "Search for {skill} jobs near you",
    jobsGeneral: "Search for entry-level jobs near you",
    jobsUs: "Find your American Job Center (free help from the US Department of Labor)",
    jobsOther: "You can also ask your local employment office or a community training centre."
  },
  es: {
    intro: "Lamento que las cosas estén cambiando. Puedo ayudarte a desarrollar nuevas habilidades. Te haré 3 preguntas cortas para encontrar los cursos adecuados. No puedo prometer un empleo, pero sí ayudarte a prepararte.",
    head: "Habilidades para desarrollar, en este orden. Unas {hours} de lecciones en total:",
    tail: "Esto desarrolla habilidades. No puedo prometer un empleo ni colocarte en uno. Para ver dónde buscar trabajo con estas habilidades, di \"busca trabajo con mis habilidades\".",
    proofHead: "Esto es lo que has terminado en Koach Learn:",
    proofLine: "{course}, terminado el {date}, certificado {number}.",
    proofNote: "Estos certificados muestran que terminaste estos cursos y aprobaste sus exámenes finales. No son una licencia y no prometen un empleo. Muéstralos a un empleador, una oficina de formación o un centro de empleo.",
    proofNone: "Todavía no veo ningún curso terminado en tu registro de Koach Learn. Termina un curso y su examen final, y aparecerá aquí.",
    proofSignUp: "Primero inicia sesión o crea tu cuenta gratuita, y entonces puedo mostrarte tus habilidades.",
    jobsHead: "Aquí puedes buscar trabajo con estas habilidades. No busco ofertas y no puedo prometer un empleo.",
    jobsSkills: "Tus habilidades: {skills}.",
    jobsSearch: "Buscar empleos de {skill} cerca de ti",
    jobsGeneral: "Buscar empleos de nivel inicial cerca de ti",
    jobsUs: "Encuentra tu American Job Center (ayuda gratuita del Departamento de Trabajo de EE. UU.)",
    jobsOther: "También puedes preguntar en tu oficina de empleo local o en un centro de formación comunitario."
  },
  fr: {
    intro: "Je suis désolé que les choses changent. Je peux vous aider à acquérir de nouvelles compétences. Je vais vous poser 3 petites questions pour trouver les bons cours. Je ne peux pas promettre un emploi, mais je peux vous aider à vous préparer.",
    head: "Compétences à acquérir, dans cet ordre. Environ {hours} de leçons au total :",
    tail: "Cela développe des compétences. Je ne peux ni promettre un emploi ni vous en trouver un. Pour voir où chercher du travail avec ces compétences, dites « trouve du travail avec mes compétences ».",
    proofHead: "Voici ce que vous avez terminé sur Koach Learn :",
    proofLine: "{course}, terminé le {date}, certificat {number}.",
    proofNote: "Ces certificats montrent que vous avez terminé ces cours et réussi leurs tests finaux. Ce ne sont pas une licence et ils ne promettent pas d'emploi. Montrez-les à un employeur, à un organisme de formation ou à un centre pour l'emploi.",
    proofNone: "Je ne vois encore aucun cours terminé dans votre dossier Koach Learn. Terminez un cours et son test final, et il apparaîtra ici.",
    proofSignUp: "Connectez-vous ou créez d'abord votre compte gratuit, puis je pourrai montrer vos compétences.",
    jobsHead: "Voici où chercher du travail avec ces compétences. Je ne cherche pas d'offres et je ne peux pas promettre un emploi.",
    jobsSkills: "Vos compétences : {skills}.",
    jobsSearch: "Chercher des emplois de {skill} près de chez vous",
    jobsGeneral: "Chercher des emplois pour débutants près de chez vous",
    jobsUs: "Trouvez votre American Job Center (aide gratuite du Département du Travail des États-Unis)",
    jobsOther: "Vous pouvez aussi demander à votre agence locale pour l'emploi ou à un centre de formation de votre communauté."
  },
  pt: {
    intro: "Lamento que as coisas estejam mudando. Posso ajudar você a desenvolver novas habilidades. Vou fazer 3 perguntas curtas para encontrar os cursos certos. Não posso prometer um emprego, mas posso ajudar você a se preparar.",
    head: "Habilidades para desenvolver, nesta ordem. Cerca de {hours} de aulas no total:",
    tail: "Isto desenvolve habilidades. Não posso prometer um emprego nem colocar você em um. Para ver onde procurar trabalho com estas habilidades, diga \"procure trabalho com as minhas habilidades\".",
    proofHead: "Isto é o que você concluiu no Koach Learn:",
    proofLine: "{course}, concluído em {date}, certificado {number}.",
    proofNote: "Estes certificados mostram que você concluiu estes cursos e passou nas provas finais. Não são uma licença e não prometem um emprego. Mostre-os a um empregador, a um centro de formação ou a um centro de emprego.",
    proofNone: "Ainda não vejo nenhum curso concluído no seu registro do Koach Learn. Conclua um curso e a prova final, e ele aparecerá aqui.",
    proofSignUp: "Entre ou crie primeiro a sua conta gratuita, e então posso mostrar as suas habilidades.",
    jobsHead: "Aqui você pode procurar trabalho com estas habilidades. Não procuro vagas e não posso prometer um emprego.",
    jobsSkills: "Suas habilidades: {skills}.",
    jobsSearch: "Procurar vagas de {skill} perto de você",
    jobsGeneral: "Procurar vagas para iniciantes perto de você",
    jobsUs: "Encontre o seu American Job Center (ajuda gratuita do Departamento do Trabalho dos EUA)",
    jobsOther: "Você também pode perguntar no escritório de emprego local ou em um centro de formação da sua comunidade."
  },
  sw: {
    intro: "Pole kwa mabadiliko haya. Naweza kukusaidia kujenga ujuzi mpya. Nitakuuliza maswali 3 mafupi ili kupata kozi zinazokufaa. Siwezi kuahidi kazi, lakini naweza kukusaidia kujiandaa.",
    head: "Ujuzi wa kujenga, kwa mpangilio huu. Takriban {hours} za masomo kwa jumla:",
    tail: "Hii inajenga ujuzi. Siwezi kuahidi kazi wala kukupatia kazi. Kuona mahali pa kutafuta kazi kwa ujuzi huu, sema \"tafuta kazi kwa ujuzi wangu\".",
    proofHead: "Hiki ndicho ulichokamilisha kwenye Koach Learn:",
    proofLine: "{course}, ulikamilisha {date}, cheti {number}.",
    proofNote: "Vyeti hivi vinaonyesha ulikamilisha kozi hizi na kufaulu mitihani yake ya mwisho. Si leseni na havihaidi kazi. Vionyeshe kwa mwajiri, ofisi ya mafunzo au kituo cha ajira.",
    proofNone: "Bado sioni kozi uliyokamilisha kwenye rekodi yako ya Koach Learn. Kamilisha kozi na mtihani wake wa mwisho, nayo itaonekana hapa.",
    proofSignUp: "Tafadhali ingia au fungua akaunti yako ya bure kwanza, kisha nitakuonyesha ujuzi wako.",
    jobsHead: "Hapa unaweza kutafuta kazi kwa ujuzi huu. Sitafuti nafasi za kazi na siwezi kuahidi kazi.",
    jobsSkills: "Ujuzi wako: {skills}.",
    jobsSearch: "Tafuta kazi za {skill} karibu nawe",
    jobsGeneral: "Tafuta kazi za kuanzia karibu nawe",
    jobsUs: "Pata American Job Center yako (msaada wa bure kutoka Idara ya Kazi ya Marekani)",
    jobsOther: "Unaweza pia kuuliza ofisi ya ajira ya eneo lako au kituo cha mafunzo cha jamii."
  },
  ha: {
    intro: "Ina baƙin ciki da abubuwa suna canzawa. Zan iya taimaka maka ka gina sabbin fasahohi. Zan yi maka tambayoyi 3 gajeru don samo kwasa-kwasan da suka dace. Ba zan iya yi maka alƙawarin aiki ba, amma zan iya taimaka maka ka shirya.",
    head: "Fasahohin da za ka gina, a wannan jeri. Kusan {hours} na darussa gaba ɗaya:",
    tail: "Wannan yana gina fasaha. Ba zan iya yi maka alƙawarin aiki ko in sa ka a wurin aiki ba. Don ganin inda za ka nemi aiki da waɗannan fasahohi, ka ce \"nemo aiki da fasahata\".",
    proofHead: "Ga abin da ka kammala a Koach Learn:",
    proofLine: "{course}, an kammala {date}, takardar shaida {number}.",
    proofNote: "Waɗannan takardun shaida suna nuna ka kammala waɗannan kwasa-kwasai kuma ka ci jarabawarsu ta ƙarshe. Ba lasisi ba ne kuma ba sa yin alƙawarin aiki. Ka nuna su ga ma'aikaci, ofishin horo ko cibiyar aiki.",
    proofNone: "Ban ga wani kwas da ka kammala ba tukuna a bayanan Koach Learn naka. Ka kammala kwas da jarabawarsa ta ƙarshe, zai bayyana a nan.",
    proofSignUp: "Da fatan ka shiga ko ka buɗe asusunka na kyauta tukuna, sannan zan nuna maka fasahohinka.",
    jobsHead: "Ga inda za ka nemi aiki da waɗannan fasahohi. Ba na bincika jerin ayyuka kuma ba zan iya yin alƙawarin aiki ba.",
    jobsSkills: "Fasahohinka: {skills}.",
    jobsSearch: "Nemi ayyukan {skill} kusa da kai",
    jobsGeneral: "Nemi ayyukan masu farawa kusa da kai",
    jobsUs: "Nemo American Job Center naka (taimako kyauta daga Ma'aikatar Kwadago ta Amurka)",
    jobsOther: "Za ka iya tambayar ofishin aikin yankinka ko cibiyar horo ta al'umma."
  },
  yo: {
    intro: "Ó ṣe mí ní àánú pé nǹkan ń yípadà. Mo lè ràn ọ́ lọ́wọ́ láti kọ́ ọgbọ́n tuntun. Màá béèrè ìbéèrè kúkúrú mẹ́ta láti rí àwọn ẹ̀kọ́ tó yẹ. Mi ò lè ṣèlérí iṣẹ́, ṣùgbọ́n mo lè ràn ọ́ lọ́wọ́ láti múra sílẹ̀.",
    head: "Àwọn ọgbọ́n láti kọ́, ní ọ̀nà yìí. Nǹkan bí {hours} ẹ̀kọ́ lápapọ̀:",
    tail: "Èyí ń kọ́ ọgbọ́n. Mi ò lè ṣèlérí iṣẹ́ tàbí fi ọ́ sí ibi iṣẹ́. Láti rí ibi tí o ti lè wá iṣẹ́ pẹ̀lú àwọn ọgbọ́n wọ̀nyí, sọ pé \"wá iṣẹ́ pẹ̀lú ọgbọ́n mi\".",
    proofHead: "Èyí ni ohun tí o ti parí lórí Koach Learn:",
    proofLine: "{course}, o parí ní {date}, ìwé ẹ̀rí {number}.",
    proofNote: "Àwọn ìwé ẹ̀rí wọ̀nyí fi hàn pé o ti parí àwọn ẹ̀kọ́ wọ̀nyí o sì ti yege nínú ìdánwò ìkẹyìn wọn. Wọn kì í ṣe ìwé àṣẹ, wọn kò sì ṣèlérí iṣẹ́. Fi wọ́n han agbanisíṣẹ́, ọ́fíìsì ìkẹ́kọ̀ọ́ tàbí ibùdó iṣẹ́.",
    proofNone: "Mi ò tíì rí ẹ̀kọ́ tí o parí lórí ìwé Koach Learn rẹ. Parí ẹ̀kọ́ kan àti ìdánwò ìkẹyìn rẹ̀, yóò sì hàn níbí.",
    proofSignUp: "Jọ̀wọ́ wọlé tàbí ṣí àkọọ́lẹ̀ ọ̀fẹ́ rẹ ná, nígbà náà ni màá fi ọgbọ́n rẹ hàn ọ́.",
    jobsHead: "Èyí ni ibi tí o ti lè wá iṣẹ́ pẹ̀lú àwọn ọgbọ́n wọ̀nyí. Mi ò ń wá àtòjọ iṣẹ́, mi ò sì lè ṣèlérí iṣẹ́.",
    jobsSkills: "Àwọn ọgbọ́n rẹ: {skills}.",
    jobsSearch: "Wá iṣẹ́ {skill} nítòsí rẹ",
    jobsGeneral: "Wá iṣẹ́ àwọn tó ń bẹ̀rẹ̀ nítòsí rẹ",
    jobsUs: "Wá American Job Center rẹ (ìrànlọ́wọ́ ọ̀fẹ́ láti ọ̀dọ̀ Ẹ̀ka Iṣẹ́ ti Amẹ́ríkà)",
    jobsOther: "O tún lè béèrè ní ọ́fíìsì iṣẹ́ agbègbè rẹ tàbí ibùdó ìkẹ́kọ̀ọ́ àdúgbò."
  },
  ig: {
    intro: "Ọ dị m mwute na ihe na-agbanwe. Enwere m ike inyere gị aka iwulite nkà ọhụrụ. Aga m ajụ gị ajụjụ mkpụmkpụ atọ iji chọta ọmụmụ ihe kwesịrị gị. Enweghị m ike ịkwa ụgwọ ọrụ, mana enwere m ike inyere gị aka ịkwadebe.",
    head: "Nkà ị ga-ewulite, n'usoro a. Ihe dị ka {hours} nke ọmụmụ n'ozuzu:",
    tail: "Nke a na-ewulite nkà. Enweghị m ike ịkwa ụgwọ ọrụ ma ọ bụ ịtụnye gị n'otu. Iji hụ ebe ị ga-achọ ọrụ site na nkà ndị a, kwuo \"chọta ọrụ site na nkà m\".",
    proofHead: "Nke a bụ ihe ị rụchaala na Koach Learn:",
    proofLine: "{course}, ị rụchara {date}, asambodo {number}.",
    proofNote: "Asambodo ndị a na-egosi na ị rụchara ọmụmụ ihe ndị a ma gafee ule ikpeazụ ha. Ha abụghị ikikere, ha anaghị ekwe nkwa ọrụ. Gosi ha onye were n'ọrụ, ụlọ ọrụ ọzụzụ ma ọ bụ ebe ọrụ.",
    proofNone: "Ahụbeghị m ọmụmụ ihe ị rụchara na ndekọ Koach Learn gị. Rụchaa otu ọmụmụ ihe na ule ikpeazụ ya, ọ ga-apụta ebe a.",
    proofSignUp: "Biko banye ma ọ bụ mepee akaụntụ gị n'efu mbụ, mgbe ahụ m ga-egosi gị nkà gị.",
    jobsHead: "Nke a bụ ebe ị ga-achọ ọrụ site na nkà ndị a. Anaghị m achọ ndepụta ọrụ ma enweghị m ike ịkwa ụgwọ ọrụ.",
    jobsSkills: "Nkà gị: {skills}.",
    jobsSearch: "Chọọ ọrụ {skill} dị nso gị",
    jobsGeneral: "Chọọ ọrụ ndị na-amalite dị nso gị",
    jobsUs: "Chọta American Job Center gị (enyemaka n'efu site na Ngalaba Ọrụ nke US)",
    jobsOther: "Ị nwekwara ike ịjụ ụlọ ọrụ ọrụ mpaghara gị ma ọ bụ ebe ọzụzụ obodo."
  },
  ar: {
    intro: "يؤسفني أن الأمور تتغير. يمكنني مساعدتك على بناء مهارات جديدة. سأطرح عليك 3 أسئلة قصيرة لأجد لك الدورات المناسبة. لا أستطيع أن أعدك بوظيفة، لكن يمكنني مساعدتك على الاستعداد.",
    head: "مهارات لتبنيها، بهذا الترتيب. نحو {hours} من الدروس في المجموع:",
    tail: "هذا يبني المهارات. لا أستطيع أن أعدك بوظيفة أو أن أوظفك. لمعرفة أين تبحث عن عمل بهذه المهارات، قل \"ابحث عن عمل بمهاراتي\".",
    proofHead: "هذا ما أكملته في Koach Learn:",
    proofLine: "{course}، أكملتها في {date}، الشهادة {number}.",
    proofNote: "تُظهر هذه الشهادات أنك أكملت هذه الدورات ونجحت في اختباراتها النهائية. وهي ليست رخصة ولا تعد بوظيفة. أرها لصاحب عمل أو لمكتب تدريب أو لمركز توظيف.",
    proofNone: "لا أرى بعد أي دورة مكتملة في سجلك في Koach Learn. أكمل دورة واختبارها النهائي وستظهر هنا.",
    proofSignUp: "الرجاء تسجيل الدخول أو إنشاء حسابك المجاني أولًا، ثم أستطيع أن أعرض مهاراتك.",
    jobsHead: "هنا يمكنك البحث عن عمل بهذه المهارات. أنا لا أبحث في الإعلانات ولا أستطيع أن أعدك بوظيفة.",
    jobsSkills: "مهاراتك: {skills}.",
    jobsSearch: "ابحث عن وظائف {skill} بالقرب منك",
    jobsGeneral: "ابحث عن وظائف للمبتدئين بالقرب منك",
    jobsUs: "اعثر على مركز American Job Center القريب منك (مساعدة مجانية من وزارة العمل الأمريكية)",
    jobsOther: "ويمكنك أيضًا أن تسأل مكتب التوظيف المحلي أو مركز تدريب في مجتمعك."
  },
  am: {
    intro: "ነገሮች በመቀየራቸው አዝናለሁ። አዲስ ክህሎት እንዲያዳብሩ ልረዳዎ እችላለሁ። ትክክለኛዎቹን ኮርሶች ለማግኘት 3 አጫጭር ጥያቄዎችን እጠይቅዎታለሁ። ሥራ ማረጋገጥ አልችልም፣ ግን እንዲዘጋጁ ልረዳዎ እችላለሁ።",
    head: "ሊያዳብሯቸው የሚገቡ ክህሎቶች፣ በዚህ ቅደም ተከተል። በጠቅላላው ወደ {hours} የሚሆን ትምህርት፦",
    tail: "ይህ ክህሎትን ይገነባል። ሥራ ማረጋገጥም ሆነ ሥራ ላይ ማስቀመጥ አልችልም። በእነዚህ ክህሎቶች ሥራ የት እንደሚፈልጉ ለማየት \"በክህሎቴ ሥራ ፈልግ\" ይበሉ።",
    proofHead: "በ Koach Learn ላይ ያጠናቀቁት ይህ ነው፦",
    proofLine: "{course}፣ በ{date} ያጠናቀቁት፣ የምስክር ወረቀት {number}።",
    proofNote: "እነዚህ የምስክር ወረቀቶች እነዚህን ኮርሶች እንዳጠናቀቁና የመጨረሻ ፈተናቸውን እንዳለፉ ያሳያሉ። ፈቃድ አይደሉም፣ ሥራም አያረጋግጡም። ለአሰሪ፣ ለሥልጠና ቢሮ ወይም ለሥራ ማዕከል ያሳዩዋቸው።",
    proofNone: "በ Koach Learn መዝገብዎ ውስጥ ያጠናቀቁት ኮርስ ገና አላየሁም። አንድ ኮርስና የመጨረሻ ፈተናውን ያጠናቅቁ፣ እዚህ ይታያል።",
    proofSignUp: "እባክዎ መጀመሪያ ይግቡ ወይም ነፃ መለያዎን ይክፈቱ፣ ከዚያ ክህሎትዎን ላሳይዎ እችላለሁ።",
    jobsHead: "በእነዚህ ክህሎቶች ሥራ የሚፈልጉበት ቦታ ይህ ነው። የሥራ ማስታወቂያዎችን አልፈልግም፣ ሥራም ማረጋገጥ አልችልም።",
    jobsSkills: "ክህሎቶችዎ፦ {skills}።",
    jobsSearch: "በአቅራቢያዎ ያሉ የ{skill} ሥራዎችን ይፈልጉ",
    jobsGeneral: "በአቅራቢያዎ ያሉ ለጀማሪዎች የሚሆኑ ሥራዎችን ይፈልጉ",
    jobsUs: "የእርስዎን American Job Center ያግኙ (ከአሜሪካ የሠራተኛ ሚኒስቴር ነፃ እገዛ)",
    jobsOther: "በአካባቢዎ ያለውን የሥራ ቢሮ ወይም የማህበረሰብ ሥልጠና ማዕከል መጠየቅ ይችላሉ።"
  }
});

const fill = (template, params) => String(template).replace(/\{(\w+)\}/g, (whole, name) => (params[name] === undefined ? whole : String(params[name])));
const textFor = (lang, key, params = {}) => fill((TEXT[lang] || TEXT.en)[key] || TEXT.en[key], params);

// "about 6 hours": courses x 90 minutes, said in the person's language with the hours (half hours rounded to the nearest whole hour, at least 1)
const HOURS = Object.freeze({ en: n => `${n} ${n === 1 ? "hour" : "hours"}`, es: n => `${n} ${n === 1 ? "hora" : "horas"}`, fr: n => `${n} ${n === 1 ? "heure" : "heures"}`, pt: n => `${n} ${n === 1 ? "hora" : "horas"}`,
  sw: n => `saa ${n}`, ha: n => `awanni ${n}`, yo: n => `wákàtí ${n}`, ig: n => `awa ${n}`, ar: n => (n === 1 ? "ساعة" : n === 2 ? "ساعتين" : `${n} ساعات`), am: n => `${n} ሰዓት` });
function hoursText(lang, courseCount) {
  const hours = Math.max(1, Math.round((Math.max(1, Number(courseCount) || 1) * MINUTES_PER_COURSE) / 60));
  return (HOURS[lang] || HOURS.en)(hours);
}

// The course-choice result for a career path: the same courses, with this heading (and its hours) and this tail (skills, no promise).
function careerResult(found, lang) {
  if (!found) return null;
  return { ...found, head: textFor(lang, "head", { hours: hoursText(lang, found.courses.length) }), tail: [textFor(lang, "tail"), found.tail].filter(Boolean).join(" "), career: true };
}

// ---- skills proof ----
// Each finished course as one line, newest first: { courseName, completedAt (ISO), number }.
function proofLines(rows, lang) {
  const sorted = [...(Array.isArray(rows) ? rows : [])].sort((a, b) => String(b.completedAt || "").localeCompare(String(a.completedAt || "")));
  return sorted.map(row => textFor(lang, "proofLine", { course: row.courseName, date: String(row.completedAt || "").slice(0, 10) || "-", number: row.number || "-" }));
}

// ---- where to look for work with these skills ----
const US = /^(?:united states(?: of america)?|usa|us|u\.s\.a?\.?|america)$/i;
const isUnitedStates = country => US.test(String(country || "").trim());
const JOBS_US_URL = "https://www.careeronestop.org/LocalHelp/AmericanJobCenters/find-american-job-centers.aspx";
const searchUrl = skill => `https://www.google.com/search?q=${encodeURIComponent(`${skill} jobs near me`)}&ibp=htl;jobs`;
// Official government employment services, one per country, each opened in a real browser before it was added (21 Dec 2026). Links only; Kyro does not read their listings. A country is added here only after its
// official site has been checked. Nigeria's National Directorate of Employment site (nde.gov.ng) is left out: its security certificate was expired when checked, and people are not sent to such a page.
const COUNTRY_SERVICES = Object.freeze([
  { code: "ng", match: /^(?:nigeria|federal republic of nigeria|ng)$/i, publisher: "NELEX", url: "https://nelex.gov.ng/jobs" },
  { code: "ke", match: /^(?:kenya|republic of kenya|ke)$/i, publisher: "NEAIMS", url: "https://neaims.go.ke/" },
  { code: "gh", match: /^(?:ghana|republic of ghana|gh)$/i, publisher: "GLMIS", url: "https://www.glmis.gov.gh/Jobs/Joblistings" },
  // (South Africa's front page, essa.labour.gov.za/EssaOnline/, opens a pop-up and closes its own window; the working address is the WebBeans page)
  { code: "za", match: /^(?:south africa|republic of south africa|za|rsa)$/i, publisher: "ESSA", url: "https://essa.labour.gov.za/EssaOnline/WebBeans/" },
  // 21 Dec 2026 batch. Each opened in a real browser. "govjobs" = government vacancies only (not the whole job market); "service" = the public employment service; "youth" = a youth employment agency.
  { code: "tz", match: /^(?:tanzania|united republic of tanzania|tz)$/i, publisher: "Ajira Portal", kind: "govjobs", abbr: "Ajira", url: "https://portal.ajira.go.tz/" },
  { code: "ug", match: /^(?:uganda|republic of uganda|ug)$/i, publisher: "Public Service Commission", kind: "govjobs", abbr: "PSC", url: "https://vacancies.psc.go.ug/" },
  { code: "et", match: /^(?:ethiopia|federal democratic republic of ethiopia|et)$/i, publisher: "LMIS", kind: "service", abbr: "LMIS", url: "https://lmis.gov.et/" },
  { code: "rw", match: /^(?:rwanda|republic of rwanda|rw)$/i, publisher: "MIFOTRA", kind: "govjobs", abbr: "MIFOTRA", url: "https://recruitment.mifotra.gov.rw/" },
  // (not the bare word "Congo": that is also the Republic of the Congo, which has no entry)
  { code: "cd", match: /^(?:dr congo|drc|dem(?:ocratic)? rep(?:ublic)?\.? of (?:the )?congo|democratic republic of (?:the )?congo|congo[- ]kinshasa|rd congo|rdc|république démocratique du congo|cd)$/i, publisher: "ONEM", kind: "service", abbr: "ONEM", url: "https://onem.cd/demandeurs-demploi/offres-demploi" },
  { code: "cm", match: /^(?:cameroon|cameroun|republic of cameroon|cm)$/i, publisher: "FNE", kind: "service", abbr: "FNE", url: "https://fnecm.org/offres" },
  { code: "ci", match: /^(?:côte d['’]ivoire|cote d['’]ivoire|ivory coast|ci)$/i, publisher: "AEJ", kind: "youth", abbr: "AEJ", url: "https://agenceemploijeunes.ci/offres-emploi" },
  { code: "ao", match: /^(?:angola|republic of angola|ao)$/i, publisher: "INEFOP", kind: "service", abbr: "INEFOP", url: "https://www.inefop.gov.ao/" },
  // 21 Dec 2026, second batch. Zimbabwe: the Public Service Commission's vacancies (government jobs only). Zambia: the government's labour market information site, which links its job portal (that portal is on a
  // non-government domain, was empty when checked and shows no government branding, so it is not linked directly).
  { code: "zw", match: /^(?:zimbabwe|republic of zimbabwe|zw)$/i, publisher: "PSC Zimbabwe", kind: "govjobs", abbr: "PSC", url: "https://erecruitment.psc.gov.zw/" },
  { code: "zm", match: /^(?:zambia|republic of zambia|zm)$/i, publisher: "Zambia LMIS", kind: "lmis", abbr: "LMIS", url: "https://lmis.grz.gov.zm/" },
  // Egypt (21 Dec 2026): the Labour Ministry's own Jobs and Training page (training courses, searching for opportunities, job seeker registration), opened in a browser in both languages; the Arabic page is used for
  // Arabic. The page also lists jobs abroad, which the ministry itself offers. Not linked: careers.gov.eg (announced 20 Dec 2026, did not answer), the ministry's Jordan-only registration form, and NILEX (a .com
  // whose owner could not be confirmed).
  // Senegal (21 Dec 2026): ANPEJ's one-stop portal (the national youth employment agency), opened in a browser: services for job seekers (orientation, sign-up) and an offers page, which showed no open offers that day.
  // Not linked: anpej.sn (a placeholder site) and tabaxsenegal.sn (the name does not resolve).
  { code: "sn", match: /^(?:senegal|sénégal|sn)$/i, publisher: "ANPEJ", kind: "youth", abbr: "ANPEJ", url: "https://emploijeunes.sn/" },
  // Malawi (21 Dec 2026): the Department of Human Resource Management and Development (the public service's own HR department), opened in a browser. Its front page says "View and apply for current vacancies in the Malawi public service".
  // Its vacancies page itself returned an HTTP 500 error that day, so only the front page is linked; re-check that page. Not linked: the Education ministry's teachers-only portal.
  { code: "mw", match: /^(?:malawi|mw)$/i, publisher: "DHRMD", kind: "govjobs", abbr: "DHRMD", url: "https://dhrmd.gov.mw/" },
  { code: "eg", match: /^(?:egypt|arab republic of egypt|eg)$/i, publisher: "Ministry of Labour", kind: "service", abbr: "labour.gov.eg", url: "https://www.labour.gov.eg/en/%D9%81%D8%B1%D8%B5-%D8%A7%D9%84%D8%B9%D9%85%D9%84-%D9%88%D8%A7%D9%84%D8%AA%D8%AF%D8%B1%D9%8A%D8%A8/", urlAr: "https://www.labour.gov.eg/ar/%D9%81%D8%B1%D8%B5-%D8%A7%D9%84%D8%B9%D9%85%D9%84/" }
]);
const SERVICE_TEXT_FIRST = {
  ng: {
    en: "Nigeria's government job site (NELEX)", es: "El sitio de empleo del gobierno de Nigeria (NELEX)", fr: "Le site d'emploi du gouvernement du Nigeria (NELEX)", pt: "O site de emprego do governo da Nigéria (NELEX)",
    ar: "موقع الوظائف الحكومي في نيجيريا (NELEX)", sw: "Tovuti ya ajira ya serikali ya Nigeria (NELEX)", ha: "Shafin ayyukan gwamnatin Najeriya (NELEX)", yo: "Ojú òpó iṣẹ́ ìjọba Nàìjíríà (NELEX)",
    ig: "Webụsaịtị ọrụ gọọmentị Naịjirịa (NELEX)", am: "የናይጄሪያ መንግሥት የሥራ ድረ ገጽ (NELEX)"
  },
  ke: {
    en: "Kenya's National Employment Authority job portal (NEAIMS)", es: "El portal de empleo de la Autoridad Nacional de Empleo de Kenia (NEAIMS)", fr: "Le portail d'emploi de l'Autorité nationale de l'emploi du Kenya (NEAIMS)",
    pt: "O portal de emprego da Autoridade Nacional de Emprego do Quénia (NEAIMS)", ar: "بوابة الوظائف التابعة للهيئة الوطنية للتوظيف في كينيا (NEAIMS)", sw: "Tovuti ya ajira ya Mamlaka ya Taifa ya Ajira ya Kenya (NEAIMS)",
    ha: "Shafin ayyuka na Hukumar Ayyuka ta Kasa ta Kenya (NEAIMS)", yo: "Ojú òpó iṣẹ́ ti Àjọ Iṣẹ́ Orílẹ̀-èdè Kenya (NEAIMS)", ig: "Webụsaịtị ọrụ nke Ọchịchị Ọrụ Mba Kenya (NEAIMS)", am: "የኬንያ ብሔራዊ የቅጥር ባለሥልጣን የሥራ መተላለፊያ (NEAIMS)"
  }
};
const SERVICE_TEXT_GH = {
  en: "Ghana's government job vacancies (GLMIS)", es: "Las vacantes del gobierno de Ghana (GLMIS)", fr: "Les offres d'emploi du gouvernement du Ghana (GLMIS)", pt: "As vagas de emprego do governo do Gana (GLMIS)",
  ar: "الوظائف الشاغرة لدى حكومة غانا (GLMIS)", sw: "Nafasi za kazi za serikali ya Ghana (GLMIS)", ha: "Guraben aikin gwamnatin Ghana (GLMIS)", yo: "Àwọn iṣẹ́ tó ṣí sílẹ̀ ní ìjọba Gánà (GLMIS)",
  ig: "Ọnọdụ ọrụ gọọmentị Ghana (GLMIS)", am: "የጋና መንግሥት ክፍት የሥራ ቦታዎች (GLMIS)"
};
const SERVICE_TEXT_ZA = {
  en: "South Africa's government employment service (ESSA)", es: "El servicio de empleo del gobierno de Sudáfrica (ESSA)", fr: "Le service de l'emploi du gouvernement sud-africain (ESSA)", pt: "O serviço de emprego do governo da África do Sul (ESSA)",
  ar: "خدمة التوظيف الحكومية في جنوب أفريقيا (ESSA)", sw: "Huduma ya ajira ya serikali ya Afrika Kusini (ESSA)", ha: "Hidimar aikin gwamnatin Afirka ta Kudu (ESSA)", yo: "Iṣẹ́ ìrànlọ́wọ́ iṣẹ́ ìjọba South Africa (ESSA)",
  ig: "Ọrụ enyemaka ọrụ gọọmentị South Africa (ESSA)", am: "የደቡብ አፍሪካ መንግሥት የቅጥር አገልግሎት (ESSA)"
};
const SERVICE_TEXT = Object.freeze({ ...SERVICE_TEXT_FIRST, gh: Object.freeze(SERVICE_TEXT_GH), za: Object.freeze(SERVICE_TEXT_ZA) });
// The batch's names read "Country: kind (abbreviation)" in every language, so no country name has to fit inside a sentence.
const KIND_TEXT = Object.freeze({
  govjobs: { en: "government jobs portal", es: "portal de empleos públicos", fr: "portail des emplois publics", pt: "portal de empregos públicos", ar: "بوابة الوظائف الحكومية", sw: "tovuti ya ajira za serikali", ha: "shafin ayyukan gwamnati", yo: "ojú òpó iṣẹ́ ìjọba", ig: "webụsaịtị ọrụ gọọmentị", am: "የመንግሥት ሥራዎች ድረ ገጽ" },
  service: { en: "government employment service", es: "servicio de empleo del gobierno", fr: "service public de l'emploi", pt: "serviço público de emprego", ar: "خدمة التوظيف الحكومية", sw: "huduma ya ajira ya serikali", ha: "hidimar aikin gwamnati", yo: "iṣẹ́ ìrànlọ́wọ́ iṣẹ́ ìjọba", ig: "ọrụ enyemaka ọrụ gọọmentị", am: "የመንግሥት የቅጥር አገልግሎት" },
  lmis: { en: "labour market information site", es: "sitio de información del mercado laboral", fr: "site d'information sur le marché du travail", pt: "site de informação do mercado de trabalho", ar: "موقع معلومات سوق العمل", sw: "tovuti ya taarifa za soko la ajira", ha: "shafin bayanan kasuwar aiki", yo: "ojú òpó ìwífún ọjà iṣẹ́", ig: "webụsaịtị ozi ahịa ọrụ", am: "የሥራ ገበያ መረጃ ድረ ገጽ" },
  youth: { en: "youth employment agency", es: "agencia de empleo juvenil", fr: "agence emploi jeunes", pt: "agência de emprego jovem", ar: "وكالة تشغيل الشباب", sw: "wakala wa ajira kwa vijana", ha: "hukumar aikin matasa", yo: "àjọ iṣẹ́ àwọn ọ̀dọ́", ig: "ụlọ ọrụ ọrụ ndị ntorobịa", am: "የወጣቶች ቅጥር ኤጀንሲ" }
});
const COUNTRY_NAMES = Object.freeze({
  tz: { en: "Tanzania", es: "Tanzania", fr: "Tanzanie", pt: "Tanzânia", ar: "تنزانيا", sw: "Tanzania", ha: "Tanzaniya", yo: "Tanṣania", ig: "Tanzania", am: "ታንዛኒያ" },
  ug: { en: "Uganda", es: "Uganda", fr: "Ouganda", pt: "Uganda", ar: "أوغندا", sw: "Uganda", ha: "Uganda", yo: "Yúganda", ig: "Uganda", am: "ዩጋንዳ" },
  et: { en: "Ethiopia", es: "Etiopía", fr: "Éthiopie", pt: "Etiópia", ar: "إثيوبيا", sw: "Ethiopia", ha: "Habasha", yo: "Ítópíà", ig: "Ethiopia", am: "ኢትዮጵያ" },
  rw: { en: "Rwanda", es: "Ruanda", fr: "Rwanda", pt: "Ruanda", ar: "رواندا", sw: "Rwanda", ha: "Ruwanda", yo: "Rwanda", ig: "Rwanda", am: "ሩዋንዳ" },
  cd: { en: "DR Congo", es: "R. D. del Congo", fr: "RD Congo", pt: "RD Congo", ar: "الكونغو الديمقراطية", sw: "DR Congo", ha: "DR Congo", yo: "DR Congo", ig: "DR Congo", am: "ዲሞክራቲክ ሪፐብሊክ ኮንጎ" },
  cm: { en: "Cameroon", es: "Camerún", fr: "Cameroun", pt: "Camarões", ar: "الكاميرون", sw: "Kamerun", ha: "Kamaru", yo: "Kamẹrúùnù", ig: "Kamarun", am: "ካሜሩን" },
  ci: { en: "Côte d'Ivoire", es: "Costa de Marfil", fr: "Côte d'Ivoire", pt: "Costa do Marfim", ar: "ساحل العاج", sw: "Côte d'Ivoire", ha: "Côte d'Ivoire", yo: "Côte d'Ivoire", ig: "Côte d'Ivoire", am: "ኮት ዲቯር" },
  zm: { en: "Zambia", es: "Zambia", fr: "Zambie", pt: "Zâmbia", ar: "زامبيا", sw: "Zambia", ha: "Zambiya", yo: "Sámbíà", ig: "Zambia", am: "ዛምቢያ" },
  zw: { en: "Zimbabwe", es: "Zimbabue", fr: "Zimbabwe", pt: "Zimbábue", ar: "زيمبابوي", sw: "Zimbabwe", ha: "Zimbabwe", yo: "Sìmbábúè", ig: "Zimbabwe", am: "ዚምባብዌ" },
  sn: { en: "Senegal", es: "Senegal", fr: "Sénégal", pt: "Senegal", ar: "السنغال", sw: "Senegali", ha: "Senegal", yo: "Sẹ́nẹ́gàl", ig: "Senegal", am: "ሴኔጋል" },
  mw: { en: "Malawi", es: "Malaui", fr: "Malawi", pt: "Maláui", ar: "ملاوي", sw: "Malawi", ha: "Malawi", yo: "Màláwì", ig: "Malawi", am: "ማላዊ" },
  eg: { en: "Egypt", es: "Egipto", fr: "Égypte", pt: "Egito", ar: "مصر", sw: "Misri", ha: "Masar", yo: "Íjíbítì", ig: "Egypt", am: "ግብፅ" },
  ao: { en: "Angola", es: "Angola", fr: "Angola", pt: "Angola", ar: "أنغولا", sw: "Angola", ha: "Angola", yo: "Angola", ig: "Angola", am: "አንጎላ" }
});
const serviceName = (service, lang) => {
  const own = (SERVICE_TEXT[service.code] || {})[lang] || (SERVICE_TEXT[service.code] || {}).en;
  if (own) return own;
  const country = (COUNTRY_NAMES[service.code] || {})[lang] || COUNTRY_NAMES[service.code].en;
  const kind = (KIND_TEXT[service.kind] || {})[lang] || KIND_TEXT[service.kind].en;
  return `${country}: ${kind} (${service.abbr})`;
};
const countryService = country => COUNTRY_SERVICES.find(service => service.match.test(String(country || "").trim())) || null;
// skills: course names or words the person said (at most three, each short). Links only: Kyro does not read the listings.
function jobLinks({ skills = [], country = "", lang = "en" } = {}) {
  const terms = [...new Set((skills || []).map(s => String(s || "").replace(/\s+/g, " ").trim()).filter(s => s && s.length <= 80))].slice(0, 3);
  const links = terms.length
    ? terms.map(skill => ({ name: textFor(lang, "jobsSearch", { skill }), publisher: "Google", title: textFor(lang, "jobsSearch", { skill }), url: searchUrl(skill) }))
    : [{ name: textFor(lang, "jobsGeneral"), publisher: "Google", title: textFor(lang, "jobsGeneral"), url: searchUrl("entry level") }];
  if (isUnitedStates(country)) links.push({ name: textFor(lang, "jobsUs"), publisher: "CareerOneStop", title: textFor(lang, "jobsUs"), url: JOBS_US_URL });
  const service = countryService(country);
  if (service) { const name = serviceName(service, lang); links.push({ name, publisher: service.publisher, title: name, url: lang === "ar" && service.urlAr ? service.urlAr : service.url }); }
  return links;
}

module.exports = Object.freeze({ TEXT, textFor, hoursText, careerResult, proofLines, jobLinks, isUnitedStates, countryService, COUNTRY_SERVICES, serviceName, COUNTRY_NAMES, KIND_TEXT, searchUrl, JOBS_US_URL, MINUTES_PER_COURSE });
