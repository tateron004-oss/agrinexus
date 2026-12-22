"use strict";
// The learning dashboard by voice (every tool is reached by voice too): "show my learning dashboard", "how long have I studied?", "create a learning group called Evening Class",
// "join group AB12CD34" (Kyro first says what the group will see; "I agree, join group AB12CD34" joins), "leave group AB12CD34". Kyro's sentences are in all ten languages.
//
//   dashboardRequest(text) -> null | { kind: "seats", code, seats, days, perLearner } | { kind: "pilot", code, picks, seats, days } | { kind: "show" } | { kind: "create", name } | { kind: "join", code, agreed } | { kind: "leave", code } | { kind: "groups" }
//   dashboardText(lang, key, values), minutesText(lang, n), dashboardUrl(env)

const fold = text => String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[ً-ٰٟ]/g, "").toLowerCase().replace(/ƙ/g, "k").replace(/ɗ/g, "d").replace(/ɓ/g, "b").replace(/ƴ/g, "y").replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
// (a join code said aloud comes back spelled out, "a b 1 2 c d 3 4": single letters and digits are joined)
function codeIn(text) {
  const SPOKEN = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };
  const pieces = String(text || "").toLowerCase().split(/[\s,.;:!?#"'()-]+/).filter(Boolean);
  const whole = pieces.find(piece => /^[a-z0-9]{8}$/.test(piece) && /\d/.test(piece) && /[a-z]/.test(piece));
  if (whole) return whole.toUpperCase();
  let run = "";
  for (const piece of pieces) {
    const one = SPOKEN[piece] || (/^[a-z0-9]$/.test(piece) || (/^[a-z0-9]{2,7}$/.test(piece) && /\d/.test(piece)) ? piece : null);
    run = one ? run + one : "";
    if (run.length > 8) run = one;
    if (run.length === 8 && /\d/.test(run) && /[a-z]/.test(run)) return run.toUpperCase();
  }
  return null;
}

// (Arabic here is written the way fold() leaves it: fold drops the hamza, so أوافق arrives as اوافق and أنشئ as انشي. A test checks every Arabic word in these patterns survives fold.)
// (ቡድ[ንኑኔኖ]: "ቡድኔ", my group, is a different letter from "ቡድን", group, so both are listed)
const GROUP = /\b(?:groups?|grupos?|groupes?|kikundi|vikundi|kungiya\w*|egbe|otu)\b|مجموع\S*|ቡድ[ንኑኔኖ]\S*/;
const CREATE = /\b(?:create|start|make|set up|crea|crear|cree|creer|creez|cria|criar|crie|anzisha|unda|kafa|da sile|malite)\b|انشي|ፍጠር/;
const JOIN = /\b(?:join|add me to|unirme|unete|rejoindre|rejoins|entrar|jiunge|nijiunge|shiga|darapo|sonye)\b|انضم|ተቀላቀል/;
const LEAVE = /\b(?:leave|quit|exit|salir|quitter|sair|ondoka|fita|jade|puo)\b|غادر|ውጣ/;
const AGREE = /\b(?:i agree|agree|acepto|j'accepte|concordo|nakubali|na yarda|mo gba|ekwenyere m)\b|اوافق|እስማማለሁ/;
const NAMED = /\b(?:called|named|llamado|llamada|appele|appelee|chamado|chamada|inayoitwa|kinachoitwa|mai suna|ti a n pe ni|akpọrọ|akporo)\b|باسم|የሚባል/;
const MY_GROUPS = /\b(?:my (?:learning |study )?groups?|mis grupos|mes groupes|meus grupos|vikundi vyangu|kungiyoyina|awon egbe mi|otu m)\b|مجموعاتي|ቡድኖቼ/;
const SHOW = /\b(?:(?:learning|study|progress|my|kyro|koach learn) dashboard|my learning|study time|how long (?:have|did) i (?:study|studied|learn|learned)|how much (?:have|did) i (?:study|studied)|time (?:i )?(?:spent )?(?:studying|learning)|mi aprendizaje|tiempo de estudio|panel de aprendizaje|mon apprentissage|temps d'etude|mon tableau de bord|minha aprendizagem|tempo de estudo|meu painel|masomo yangu|muda wa kusoma|dashibodi|karatuna|lokacin karatu|eko mi|akoko ikekoo|mmuta m|oge omumu)\b|تعلمي|وقت الدراسة|لوحة التعلم|ትምህርቴ|የጥናት ጊዜ/;

// The language of a dashboard request, from its own words ("muéstrame mi aprendizaje" is Spanish, though "mi" alone is also Yoruba); null when they do not say.
const HINTS = [["es", /\b(?:aprendizaje|tiempo de estudio|muestrame|grupo de aprendizaje|unirme|salir del grupo|acepto|llamado)\b/], ["fr", /\b(?:apprentissage|temps d'etude|tableau de bord|rejoindre|quitter|j'accepte|appele)\b/],
  ["pt", /\b(?:aprendizagem|tempo de estudo|painel|entrar no grupo|sair do grupo|concordo|chamado)\b/], ["sw", /\b(?:masomo yangu|muda wa kusoma|kikundi|vikundi|jiunge|ondoka|nakubali)\b/],
  ["ha", /\b(?:karatuna|lokacin karatu|kungiya\w*|na yarda)\b/], ["yo", /\b(?:eko mi|akoko ikekoo|egbe|darapo|mo gba)\b/], ["ig", /\b(?:mmuta m|oge omumu|otu mmuta|sonye|ekwenyere m)\b/],
  ["ar", /[؀-ۿ]/], ["am", /[ሀ-፿]/]];
function langHint(text) {
  const folded = fold(text);
  const hit = HINTS.find(([, pattern]) => pattern.test(folded));
  return hit ? hit[0] : null;
}

function dashboardRequest(text) {
  const said = String(text || "").trim();
  if (!said || said.length > 200) return null;
  const folded = fold(said);
  // "Make group AB12CD34 a pilot with numbers 1, 2 and 3" (for Koach Learn's own team; the numbers are from the course list Kyro last showed). Optional: "for 15 learners", "for 20 days".
  if (/\bpilot\b/.test(folded) && /\b(?:make|turn|set up|start|create)\b/.test(folded) && /\bgroup\b/.test(folded)) return pilotRequest(said, folded);
  // "Add 600 seats to group AB12CD34" (Koach Learn's own team, after an organization or a sponsor has paid). Optional: "for 365 days" / "for 2 years" / "for 6 months", "2 courses each".
  if (/\bseats?\b/.test(folded) && /\b(?:add|give|put|top up)\b/.test(folded) && /\bgroup\b/.test(folded)) return seatsRequest(said, folded);
  // (only a learning group: "join group AB12CD34" with its code, or a group named as a learning or study group; never a food group, a WhatsApp group or a group chat)
  const learningGroup = /\b(?:learning|study|class|aprendizaje|estudio|apprentissage|aprendizagem|kujifunza|karatu|ikekoo|mmuta)\b|التعلم|تعلم|የትምህርት/.test(folded) || Boolean(codeIn(said));
  const notLearning = /\b(?:food|blood|age|whatsapp|facebook|support) groups?\b|\bgroup (?:chat|call|message|text)\b/.test(folded);
  // "How is my group doing?", "Evening Class group progress", "report for group AB12CD34": the leader hears how the group is going (a member is told only their own)
  const ownGroup = /\b(?:my|our|mi|nuestro|mon|notre|meu|nosso)\s+(?:\w+\s+)?(?:groups?|grupo|groupe)\b|\bkikundi (?:changu|chetu)\b|\bkungiyata\b|\begbe (?:mi|wa)\b|\botu (?:m|anyi)\b|مجموعتي|ቡድኔ/.test(folded);
  if (GROUP.test(folded) && !notLearning && (learningGroup || ownGroup) && /\b(?:progress|doing|report|going|progreso|progres|progresso|maendeleo|ci gaba|ilosiwaju|oganihu)\b|تقدم|እድገት/.test(folded)) return { kind: "report", code: codeIn(said) };
  if (GROUP.test(folded) && learningGroup && !notLearning) {
    if (LEAVE.test(folded)) return { kind: "leave", code: codeIn(said) };
    if (JOIN.test(folded)) return { kind: "join", code: codeIn(said), agreed: AGREE.test(folded) };
    if (CREATE.test(folded)) {
      const named = NAMED.exec(folded);
      // (the words after "called", as they were said: folding keeps the words, so they are counted)
      const skip = named ? folded.slice(0, named.index + named[0].length).split(" ").filter(Boolean).length : 0;
      // (Amharic puts the name BEFORE የሚባል: "የምሽት ክፍል የሚባል የትምህርት ቡድን ፍጠር")
      const before = named && named[0] === "የሚባል" && said.includes("የሚባል");
      const trimName = text => text.replace(/^[\s:,"'“”«»]+|[\s."'“”«»!?]+$/g, "");
      const name = before ? trimName(said.slice(0, said.indexOf("የሚባል"))) : named ? trimName(said.split(/\s+/).slice(skip).join(" ")) : "";
      return { kind: "create", name: name.slice(0, 80) };
    }
    if (MY_GROUPS.test(folded)) return { kind: "groups" };
  }
  // ("join group" with no code yet: Kyro asks for it)
  if (GROUP.test(folded) && JOIN.test(folded) && /^\W*(?:please )?(?:i want to |i'd like to |can i )?join (?:a |the |my )?(?:learning |study )?group\W*$/.test(folded)) return { kind: "join", code: null, agreed: false };
  if (SHOW.test(folded)) return { kind: "show" };
  return null;
}

function seatsRequest(said, folded) {
  const seats = /\b(\d{1,3}(?:,\d{3})*|\d{1,6})\s+(?:more\s+)?(?:paid\s+)?(?:course\s+)?seats?\b/.exec(folded);
  const days = /\bfor (\d{1,3}) days?\b/.exec(folded); const months = /\bfor (\d{1,2}) months?\b/.exec(folded); const years = /\bfor (one|two|1|2) years?\b|\bfor a year\b/.exec(folded);
  const each = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) courses? (?:each|per learner|per person|per student|a learner|a person)\b/.exec(folded);
  const count = word => (/^\d+$/.test(word) ? Number(word) : NUMBER_WORDS[word]);
  return { kind: "seats", code: codeIn(said), seats: seats ? Number(seats[1].replace(/,/g, "")) : null,
    days: days ? Number(days[1]) : months ? Number(months[1]) * 30 : years ? (years[1] ? count(years[1]) : 1) * 365 : null, perLearner: each ? count(each[1]) : null };
}

const NUMBER_WORDS = Object.freeze({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, first: 1, second: 2, third: 3, fourth: 4, fifth: 5 });
function pilotRequest(said, folded) {
  const seats = /\bfor (\d{1,3}) (?:learners|students|people|places|seats)\b/.exec(folded);
  const days = /\b(?:for )?(\d{1,2}) days\b/.exec(folded);
  let rest = folded.replace(/\bfor \d{1,3} (?:learners|students|people|places|seats)\b/, " ").replace(/\b(?:for )?\d{1,2} days\b/, " ");
  const at = rest.search(/\b(?:numbers?|courses?)\b/);
  const picks = [];
  if (at >= 0) for (const word of rest.slice(at).split(/[\s,.;:!?#]+/)) {
    const n = /^\d{1,2}$/.test(word) ? Number(word) : NUMBER_WORDS[word];
    if (n >= 1 && n <= 20 && !picks.includes(n)) picks.push(n);
  }
  return { kind: "pilot", code: codeIn(said), picks, seats: seats ? Number(seats[1]) : null, days: days ? Number(days[1]) : null };
}

const TEXT = Object.freeze({
  en: { summary: "In the last 7 days you studied {week} with Kyro, and {total} in all. You have started {started} courses, finished all the lessons of {finished}, and earned {certs} certificates.", nothing: "You have no study time with Kyro yet. Say \"find me a course on\" and a topic, then \"help me study number 1\".", page: "Your learning dashboard shows each course, your test scores and when you studied.", button: "My learning",
    made: "Your learning group {name} is ready. Its join code is {code}. Your learners join by telling Kyro \"join group {code}\", or on the My learning page, where you follow their progress.", askName: "What should the group be called? Say, for example, \"create a learning group called Evening Class\".",
    consent: "Before you join {name}: its leaders will see your name, email, courses, test scores, certificates and study time. You can leave at any time. To join, say \"I agree, join group {code}\".", joined: "You joined {name}. Its leaders can now follow your progress. Say \"leave group {code}\" any time to leave.", already: "You are already in {name}.",
    noCode: "No group has that code. A join code is 8 letters and numbers; please say it again.", askCode: "Which group? Say its 8-letter join code, for example \"join group AB12CD34\".", left: "You left {name}. Its leaders no longer see your progress.", notMember: "You are not in a group with that code.",
    groups: "Your learning groups: {list}.", noGroups: "You are not in a learning group yet. A leader can say \"create a learning group called\" and a name; a learner joins with the group's code.", lead: "you lead it", member: "you are a member", min: "{n} minutes", hours: "{h} hours {m} minutes" },
  es: { summary: "En los últimos 7 días estudiaste {week} con Kyro, y {total} en total. Has empezado {started} cursos, terminado todas las lecciones de {finished} y obtenido {certs} certificados.", nothing: "Todavía no tienes tiempo de estudio con Kyro. Di «búscame un curso sobre» y un tema, y luego «ayúdame a estudiar el número 1».", page: "Tu panel de aprendizaje muestra cada curso, tus notas de examen y cuándo estudiaste.", button: "Mi aprendizaje",
    made: "Tu grupo de aprendizaje {name} está listo. Su código es {code}. Tus estudiantes se unen diciéndole a Kyro «unirme al grupo {code}», o en la página Mi aprendizaje, donde sigues su progreso.", askName: "¿Cómo se llamará el grupo? Di, por ejemplo, «crea un grupo de aprendizaje llamado Clase de la tarde».",
    consent: "Antes de unirte a {name}: sus líderes verán tu nombre, correo, cursos, notas de examen, certificados y tiempo de estudio. Puedes salir cuando quieras. Para unirte, di «acepto, unirme al grupo {code}».", joined: "Te uniste a {name}. Sus líderes ya pueden seguir tu progreso. Di «salir del grupo {code}» cuando quieras salir.", already: "Ya estás en {name}.",
    noCode: "Ningún grupo tiene ese código. Un código tiene 8 letras y números; dilo otra vez, por favor.", askCode: "¿Qué grupo? Di su código de 8 caracteres, por ejemplo «unirme al grupo AB12CD34».", left: "Saliste de {name}. Sus líderes ya no ven tu progreso.", notMember: "No estás en un grupo con ese código.",
    groups: "Tus grupos de aprendizaje: {list}.", noGroups: "Todavía no estás en un grupo de aprendizaje. Un líder puede decir «crea un grupo de aprendizaje llamado» y un nombre; un estudiante se une con el código del grupo.", lead: "eres líder", member: "eres miembro", min: "{n} minutos", hours: "{h} horas {m} minutos" },
  fr: { summary: "Ces 7 derniers jours, vous avez étudié {week} avec Kyro, et {total} au total. Vous avez commencé {started} cours, terminé toutes les leçons de {finished} et obtenu {certs} certificats.", nothing: "Vous n'avez pas encore de temps d'étude avec Kyro. Dites « trouve-moi un cours sur » et un sujet, puis « aide-moi à étudier le numéro 1 ».", page: "Votre tableau de bord montre chaque cours, vos notes d'examen et quand vous avez étudié.", button: "Mon apprentissage",
    made: "Votre groupe d'apprentissage {name} est prêt. Son code est {code}. Vos apprenants le rejoignent en disant à Kyro « rejoindre le groupe {code} », ou sur la page Mon apprentissage, où vous suivez leurs progrès.", askName: "Comment s'appellera le groupe ? Dites par exemple « crée un groupe d'apprentissage appelé Cours du soir ».",
    consent: "Avant de rejoindre {name} : ses responsables verront votre nom, votre e-mail, vos cours, vos notes d'examen, vos certificats et votre temps d'étude. Vous pouvez partir à tout moment. Pour rejoindre, dites « j'accepte, rejoindre le groupe {code} ».", joined: "Vous avez rejoint {name}. Ses responsables peuvent maintenant suivre vos progrès. Dites « quitter le groupe {code} » quand vous voulez partir.", already: "Vous êtes déjà dans {name}.",
    noCode: "Aucun groupe n'a ce code. Un code a 8 lettres et chiffres ; redites-le, s'il vous plaît.", askCode: "Quel groupe ? Dites son code de 8 caractères, par exemple « rejoindre le groupe AB12CD34 ».", left: "Vous avez quitté {name}. Ses responsables ne voient plus vos progrès.", notMember: "Vous n'êtes pas dans un groupe avec ce code.",
    groups: "Vos groupes d'apprentissage : {list}.", noGroups: "Vous n'êtes pas encore dans un groupe d'apprentissage. Un responsable peut dire « crée un groupe d'apprentissage appelé » et un nom ; un apprenant rejoint avec le code du groupe.", lead: "vous êtes responsable", member: "vous êtes membre", min: "{n} minutes", hours: "{h} heures {m} minutes" },
  pt: { summary: "Nos últimos 7 dias você estudou {week} com o Kyro, e {total} no total. Você começou {started} cursos, terminou todas as lições de {finished} e ganhou {certs} certificados.", nothing: "Você ainda não tem tempo de estudo com o Kyro. Diga \"me encontre um curso sobre\" e um tema, depois \"me ajude a estudar o número 1\".", page: "Seu painel de aprendizagem mostra cada curso, suas notas de prova e quando você estudou.", button: "Minha aprendizagem",
    made: "Seu grupo de aprendizagem {name} está pronto. O código é {code}. Seus alunos entram dizendo ao Kyro \"entrar no grupo {code}\", ou na página Minha aprendizagem, onde você acompanha o progresso deles.", askName: "Qual será o nome do grupo? Diga, por exemplo, \"crie um grupo de aprendizagem chamado Turma da noite\".",
    consent: "Antes de entrar em {name}: os líderes verão seu nome, e-mail, cursos, notas de prova, certificados e tempo de estudo. Você pode sair quando quiser. Para entrar, diga \"concordo, entrar no grupo {code}\".", joined: "Você entrou em {name}. Os líderes agora podem acompanhar seu progresso. Diga \"sair do grupo {code}\" quando quiser sair.", already: "Você já está em {name}.",
    noCode: "Nenhum grupo tem esse código. Um código tem 8 letras e números; diga de novo, por favor.", askCode: "Qual grupo? Diga o código de 8 caracteres, por exemplo \"entrar no grupo AB12CD34\".", left: "Você saiu de {name}. Os líderes não veem mais seu progresso.", notMember: "Você não está em um grupo com esse código.",
    groups: "Seus grupos de aprendizagem: {list}.", noGroups: "Você ainda não está em um grupo de aprendizagem. Um líder pode dizer \"crie um grupo de aprendizagem chamado\" e um nome; um aluno entra com o código do grupo.", lead: "você é líder", member: "você é membro", min: "{n} minutos", hours: "{h} horas {m} minutos" },
  ar: { summary: "في آخر 7 أيام درست {week} مع كيرو، و{total} في المجموع. بدأت {started} دورات، وأنهيت كل دروس {finished}، وحصلت على {certs} شهادات.", nothing: "ليس لديك وقت دراسة مع كيرو بعد. قل «ابحث لي عن دورة في» وموضوعًا، ثم «ساعدني في دراسة رقم 1».", page: "تعرض لوحة تعلّمك كل دورة ودرجات اختباراتك ومتى درست.", button: "تعلّمي",
    made: "مجموعة التعلّم {name} جاهزة. رمز الانضمام هو {code}. ينضم متعلّموك بقولهم لكيرو «انضم إلى المجموعة {code}»، أو من صفحة تعلّمي، حيث تتابع تقدّمهم.", askName: "ما اسم المجموعة؟ قل مثلًا «أنشئ مجموعة تعلّم باسم صف المساء».",
    consent: "قبل أن تنضم إلى {name}: سيرى قادتها اسمك وبريدك الإلكتروني ودوراتك ودرجات اختباراتك وشهاداتك ووقت دراستك. يمكنك المغادرة في أي وقت. للانضمام قل «أوافق، انضم إلى المجموعة {code}».", joined: "انضممت إلى {name}. يمكن لقادتها الآن متابعة تقدّمك. قل «غادر المجموعة {code}» متى أردت المغادرة.", already: "أنت بالفعل في {name}.",
    noCode: "لا توجد مجموعة بهذا الرمز. الرمز 8 حروف وأرقام؛ قله مرة أخرى من فضلك.", askCode: "أي مجموعة؟ قل رمزها المكوّن من 8 خانات، مثلًا «انضم إلى المجموعة AB12CD34».", left: "غادرت {name}. لم يعد قادتها يرون تقدّمك.", notMember: "لست في مجموعة بهذا الرمز.",
    groups: "مجموعات تعلّمك: {list}.", noGroups: "لست في مجموعة تعلّم بعد. يمكن للقائد أن يقول «أنشئ مجموعة تعلّم باسم» واسمًا؛ وينضم المتعلّم برمز المجموعة.", lead: "أنت القائد", member: "أنت عضو", min: "{n} دقيقة", hours: "{h} ساعة و{m} دقيقة" },
  sw: { summary: "Katika siku 7 zilizopita umesoma {week} na Kyro, na {total} kwa jumla. Umeanza kozi {started}, umemaliza masomo yote ya kozi {finished}, na umepata vyeti {certs}.", nothing: "Bado huna muda wa kusoma na Kyro. Sema \"nitafutie kozi kuhusu\" na mada, kisha \"nisaidie kusoma namba 1\".", page: "Dashibodi yako ya masomo inaonyesha kila kozi, alama zako za mitihani na ulipojifunza.", button: "Masomo yangu",
    made: "Kikundi chako cha kujifunza {name} kiko tayari. Msimbo wake ni {code}. Wanafunzi wako wanajiunga kwa kumwambia Kyro \"jiunge na kikundi {code}\", au kwenye ukurasa wa Masomo yangu, ambapo unafuatilia maendeleo yao.", askName: "Kikundi kiitwe nini? Sema, kwa mfano, \"anzisha kikundi cha kujifunza kinachoitwa Darasa la Jioni\".",
    consent: "Kabla ya kujiunga na {name}: viongozi wake wataona jina lako, barua pepe, kozi, alama za mitihani, vyeti na muda wako wa kusoma. Unaweza kuondoka wakati wowote. Ili kujiunga, sema \"nakubali, jiunge na kikundi {code}\".", joined: "Umejiunga na {name}. Viongozi wake sasa wanaweza kufuatilia maendeleo yako. Sema \"ondoka kwenye kikundi {code}\" wakati wowote kuondoka.", already: "Tayari uko katika {name}.",
    noCode: "Hakuna kikundi chenye msimbo huo. Msimbo una herufi na namba 8; tafadhali useme tena.", askCode: "Kikundi gani? Sema msimbo wake wa herufi 8, kwa mfano \"jiunge na kikundi AB12CD34\".", left: "Umeondoka {name}. Viongozi wake hawaoni tena maendeleo yako.", notMember: "Haumo katika kikundi chenye msimbo huo.",
    groups: "Vikundi vyako vya kujifunza: {list}.", noGroups: "Bado haumo katika kikundi cha kujifunza. Kiongozi anaweza kusema \"anzisha kikundi cha kujifunza kinachoitwa\" na jina; mwanafunzi anajiunga kwa msimbo wa kikundi.", lead: "wewe ni kiongozi", member: "wewe ni mwanachama", min: "dakika {n}", hours: "saa {h} na dakika {m}" },
  ha: { summary: "A kwanaki 7 da suka wuce ka yi karatu {week} tare da Kyro, da {total} gaba ɗaya. Ka fara darussa {started}, ka gama dukkan karatuttukan darussa {finished}, kuma ka sami takardun shaida {certs}.", nothing: "Ba ka da lokacin karatu tare da Kyro tukuna. Ka ce \"nemo mini darasi game da\" da wani batu, sannan \"taimake ni in yi karatun lamba 1\".", page: "Allon karatunka yana nuna kowane darasi, makin jarrabawarka da lokacin da ka yi karatu.", button: "Karatuna",
    made: "Ƙungiyar karatunka {name} ta shirya. Lambar shigarta ita ce {code}. Ɗalibanka suna shiga ta hanyar gaya wa Kyro \"shiga ƙungiya {code}\", ko a shafin Karatuna, inda kake bibiyar ci gabansu.", askName: "Me za a kira ƙungiyar? Ka ce, misali, \"kafa ƙungiyar karatu mai suna Ajin Yamma\".",
    consent: "Kafin ka shiga {name}: shugabanninta za su ga sunanka, imel ɗinka, darussanka, makin jarrabawarka, takardun shaidarka da lokacin karatunka. Kana iya fita a kowane lokaci. Don shiga, ka ce \"na yarda, shiga ƙungiya {code}\".", joined: "Ka shiga {name}. Shugabanninta yanzu za su iya bibiyar ci gabanka. Ka ce \"fita daga ƙungiya {code}\" a kowane lokaci don ka fita.", already: "Kana cikin {name} tuni.",
    noCode: "Babu ƙungiyar da ke da wannan lambar. Lambar shiga haruffa da lambobi 8 ce; da fatan ka sake faɗa.", askCode: "Wace ƙungiya? Ka faɗi lambar shigarta ta haruffa 8, misali \"shiga ƙungiya AB12CD34\".", left: "Ka fita daga {name}. Shugabanninta ba sa ganin ci gabanka yanzu.", notMember: "Ba ka cikin ƙungiyar da ke da wannan lambar.",
    groups: "Ƙungiyoyin karatunka: {list}.", noGroups: "Ba ka cikin ƙungiyar karatu tukuna. Shugaba zai iya cewa \"kafa ƙungiyar karatu mai suna\" da suna; ɗalibi yana shiga da lambar ƙungiyar.", lead: "kai ne shugaba", member: "kai memba ne", min: "minti {n}", hours: "awa {h} da minti {m}" },
  am: { summary: "ባለፉት 7 ቀናት ከኪሮ ጋር {week} አጥንተዋል፣ በአጠቃላይ ደግሞ {total}። {started} ኮርሶችን ጀምረዋል፣ የ{finished} ኮርሶችን ሁሉንም ትምህርቶች ጨርሰዋል፣ {certs} የምስክር ወረቀቶችንም አግኝተዋል።", nothing: "ገና ከኪሮ ጋር የጥናት ጊዜ የለዎትም። «ስለ … ኮርስ ፈልግልኝ» ብለው ርዕስ ይናገሩ፣ ከዚያ «ቁጥር 1ን እንዳጠና እርዳኝ» ይበሉ።", page: "የትምህርት ዳሽቦርድዎ እያንዳንዱን ኮርስ፣ የፈተና ውጤቶችዎን እና ያጠኑበትን ጊዜ ያሳያል።", button: "ትምህርቴ",
    made: "የትምህርት ቡድንዎ {name} ዝግጁ ነው። የመቀላቀያ ኮዱ {code} ነው። ተማሪዎችዎ ኪሮን «ቡድን {code} ተቀላቀል» በማለት ወይም በ«ትምህርቴ» ገጽ ላይ ይቀላቀላሉ፤ እዚያም እድገታቸውን ይከታተላሉ።", askName: "ቡድኑ ምን ይባል? ለምሳሌ «የምሽት ክፍል የሚባል የትምህርት ቡድን ፍጠር» ይበሉ።",
    consent: "{name}ን ከመቀላቀልዎ በፊት፦ መሪዎቹ ስምዎን፣ ኢሜልዎን፣ ኮርሶችዎን፣ የፈተና ውጤቶችዎን፣ የምስክር ወረቀቶችዎን እና የጥናት ጊዜዎን ያያሉ። በማንኛውም ጊዜ መውጣት ይችላሉ። ለመቀላቀል «እስማማለሁ፣ ቡድን {code} ተቀላቀል» ይበሉ።", joined: "{name}ን ተቀላቅለዋል። መሪዎቹ አሁን እድገትዎን መከታተል ይችላሉ። ለመውጣት በማንኛውም ጊዜ «ከቡድን {code} ውጣ» ይበሉ።", already: "አስቀድመው በ{name} ውስጥ ነዎት።",
    noCode: "ይህ ኮድ ያለው ቡድን የለም። የመቀላቀያ ኮድ 8 ፊደላትና ቁጥሮች ነው፤ እባክዎ እንደገና ይናገሩት።", askCode: "የትኛው ቡድን? ባለ 8 ፊደል የመቀላቀያ ኮዱን ይናገሩ፣ ለምሳሌ «ቡድን AB12CD34 ተቀላቀል»።", left: "ከ{name} ወጥተዋል። መሪዎቹ ከእንግዲህ እድገትዎን አያዩም።", notMember: "ይህ ኮድ ባለው ቡድን ውስጥ አይደሉም።",
    groups: "የትምህርት ቡድኖችዎ፦ {list}።", noGroups: "ገና በትምህርት ቡድን ውስጥ አይደሉም። መሪ «… የሚባል የትምህርት ቡድን ፍጠር» ማለት ይችላል፤ ተማሪ በቡድኑ ኮድ ይቀላቀላል።", lead: "እርስዎ መሪ ነዎት", member: "እርስዎ አባል ነዎት", min: "{n} ደቂቃ", hours: "{h} ሰዓት ከ{m} ደቂቃ" },
  yo: { summary: "Ní ọjọ́ 7 sẹ́yìn, o kẹ́kọ̀ọ́ fún {week} pẹ̀lú Kyro, àti {total} lápapọ̀. O ti bẹ̀rẹ̀ kọ́ọ̀sì {started}, o parí gbogbo ẹ̀kọ́ kọ́ọ̀sì {finished}, o sì gba ìwé-ẹ̀rí {certs}.", nothing: "O kò tíì ní àkókò ìkẹ́kọ̀ọ́ pẹ̀lú Kyro. Sọ pé \"wá kọ́ọ̀sì kan fún mi nípa\" àti kókó kan, lẹ́yìn náà \"ràn mí lọ́wọ́ láti kẹ́kọ̀ọ́ nọ́ńbà 1\".", page: "Pátákó ẹ̀kọ́ rẹ ń fi kọ́ọ̀sì kọ̀ọ̀kan hàn, máàkì ìdánwò rẹ àti ìgbà tí o kẹ́kọ̀ọ́.", button: "Ẹ̀kọ́ mi",
    made: "Ẹgbẹ́ ìkẹ́kọ̀ọ́ rẹ {name} ti ṣetán. Kóòdù ìdarapọ̀ rẹ̀ ni {code}. Àwọn akẹ́kọ̀ọ́ rẹ ń darapọ̀ nípa sísọ fún Kyro pé \"darapọ̀ mọ́ ẹgbẹ́ {code}\", tàbí lójú-ìwé Ẹ̀kọ́ mi, níbi tí o ti ń tẹ̀lé ìlọsíwájú wọn.", askName: "Kí ni orúkọ ẹgbẹ́ náà? Fún àpẹẹrẹ, sọ pé \"dá sílẹ̀ ẹgbẹ́ ìkẹ́kọ̀ọ́ tí a ń pè ní Kíláàsì Ìrọ̀lẹ́\".",
    consent: "Kí o tó darapọ̀ mọ́ {name}: àwọn olórí rẹ̀ yóò rí orúkọ rẹ, ímeèlì rẹ, àwọn kọ́ọ̀sì rẹ, máàkì ìdánwò rẹ, àwọn ìwé-ẹ̀rí rẹ àti àkókò ìkẹ́kọ̀ọ́ rẹ. O lè jáde nígbàkígbà. Láti darapọ̀, sọ pé \"mo gbà, darapọ̀ mọ́ ẹgbẹ́ {code}\".", joined: "O ti darapọ̀ mọ́ {name}. Àwọn olórí rẹ̀ lè máa tẹ̀lé ìlọsíwájú rẹ báyìí. Sọ pé \"jáde kúrò nínú ẹgbẹ́ {code}\" nígbàkígbà láti jáde.", already: "O ti wà nínú {name} tẹ́lẹ̀.",
    noCode: "Kò sí ẹgbẹ́ tó ní kóòdù yẹn. Kóòdù ìdarapọ̀ jẹ́ lẹ́tà àti nọ́ńbà 8; jọ̀wọ́ tún un sọ.", askCode: "Ẹgbẹ́ wo? Sọ kóòdù ìdarapọ̀ rẹ̀ oní-lẹ́tà 8, fún àpẹẹrẹ \"darapọ̀ mọ́ ẹgbẹ́ AB12CD34\".", left: "O ti jáde kúrò nínú {name}. Àwọn olórí rẹ̀ kò rí ìlọsíwájú rẹ mọ́.", notMember: "O kò sí nínú ẹgbẹ́ tó ní kóòdù yẹn.",
    groups: "Àwọn ẹgbẹ́ ìkẹ́kọ̀ọ́ rẹ: {list}.", noGroups: "O kò tíì wà nínú ẹgbẹ́ ìkẹ́kọ̀ọ́ kankan. Olórí lè sọ pé \"dá ẹgbẹ́ ìkẹ́kọ̀ọ́ tí a ń pè ní\" àti orúkọ kan sílẹ̀; akẹ́kọ̀ọ́ ń darapọ̀ pẹ̀lú kóòdù ẹgbẹ́ náà.", lead: "ìwọ ni olórí", member: "ìwọ jẹ́ ọmọ ẹgbẹ́", min: "ìṣẹ́jú {n}", hours: "wákàtí {h} àti ìṣẹ́jú {m}" },
  ig: { summary: "N'ime ụbọchị 7 gara aga, ị mụrụ ihe {week} na Kyro, na {total} n'ozuzu. Ịmalitela kọọs {started}, mechaa ihe ọmụmụ niile nke kọọs {finished}, ma nweta asambodo {certs}.", nothing: "Ị nwebeghị oge ọmụmụ na Kyro. Kwuo \"chọtara m kọọs gbasara\" na isiokwu, wee kwuo \"nyere m aka ịmụ nọmba 1\".", page: "Dashboard mmụta gị na-egosi kọọs ọ bụla, akara ule gị na mgbe ị mụrụ ihe.", button: "Mmụta m",
    made: "Otu mmụta gị {name} adịla njikere. Koodu isonye ya bụ {code}. Ụmụ akwụkwọ gị na-esonye site n'ịgwa Kyro \"sonye n'otu {code}\", ma ọ bụ na peeji Mmụta m, ebe ị na-eso ọganihu ha.", askName: "Gịnị ka a ga-akpọ otu ahụ? Dịka ọmụmaatụ, kwuo \"malite otu mmụta akpọrọ Klas Mgbede\".",
    consent: "Tupu ị sonye na {name}: ndị ndu ya ga-ahụ aha gị, email gị, kọọs gị, akara ule gị, asambodo gị na oge ọmụmụ gị. Ị nwere ike ịpụ n'oge ọ bụla. Iji sonye, kwuo \"ekwenyere m, sonye n'otu {code}\".", joined: "Ị sonyela {name}. Ndị ndu ya nwere ike ịso ọganihu gị ugbu a. Kwuo \"pụọ n'otu {code}\" n'oge ọ bụla iji pụọ.", already: "Ị nọlarị na {name}.",
    noCode: "Ọ dịghị otu nwere koodu ahụ. Koodu isonye bụ mkpụrụedemede na nọmba 8; biko kwuo ya ọzọ.", askCode: "Otu ole? Kwuo koodu isonye ya nwere mkpụrụedemede 8, dịka \"sonye n'otu AB12CD34\".", left: "Ị pụọla na {name}. Ndị ndu ya anaghịzi ahụ ọganihu gị.", notMember: "Ị nọghị n'otu nwere koodu ahụ.",
    groups: "Otu mmụta gị: {list}.", noGroups: "Ị nọbeghị n'otu mmụta ọ bụla. Onye ndu nwere ike ikwu \"malite otu mmụta akpọrọ\" na aha; nwa akwụkwọ na-esonye site na koodu otu ahụ.", lead: "ị bụ onye ndu", member: "ị bụ onye otu", min: "nkeji {n}", hours: "awa {h} na nkeji {m}" }
});

// A group's progress, said to its leaders: how many learners, who studied this week and for how long, lessons finished, certificates, and who has not studied for a week (by name, a few).
const REPORT = Object.freeze({
  en: { report: "{name} has {members} learners. In the last 7 days {active} of them studied, {minutes} in all. {finished} have finished all the lessons of a course, and {certs} certificates have been earned.", quiet: "Not studied in the last 7 days: {names}.", allActive: "Everyone studied this week.", emptyGroup: "No one has joined {name} yet. Share its join code, {code}.", notLeader: "Only a group's leaders hear how the group is doing. Your own progress: say \"show my learning dashboard\".", more: "and {n} more" },
  es: { report: "{name} tiene {members} estudiantes. En los últimos 7 días estudiaron {active} de ellos, {minutes} en total. {finished} han terminado todas las lecciones de un curso y se han obtenido {certs} certificados.", quiet: "Sin estudiar en los últimos 7 días: {names}.", allActive: "Todos estudiaron esta semana.", emptyGroup: "Nadie se ha unido a {name} todavía. Comparte su código, {code}.", notLeader: "Solo los líderes de un grupo escuchan cómo va el grupo. Para tu propio progreso, di «muéstrame mi aprendizaje».", more: "y {n} más" },
  fr: { report: "{name} compte {members} apprenants. Ces 7 derniers jours, {active} d'entre eux ont étudié, {minutes} au total. {finished} ont terminé toutes les leçons d'un cours, et {certs} certificats ont été obtenus.", quiet: "Pas d'étude ces 7 derniers jours : {names}.", allActive: "Tout le monde a étudié cette semaine.", emptyGroup: "Personne n'a encore rejoint {name}. Partagez son code, {code}.", notLeader: "Seuls les responsables d'un groupe entendent comment il avance. Pour vos propres progrès, dites « montre mon apprentissage ».", more: "et {n} autres" },
  pt: { report: "{name} tem {members} alunos. Nos últimos 7 dias, {active} deles estudaram, {minutes} no total. {finished} terminaram todas as lições de um curso, e {certs} certificados foram conquistados.", quiet: "Sem estudar nos últimos 7 dias: {names}.", allActive: "Todos estudaram esta semana.", emptyGroup: "Ninguém entrou em {name} ainda. Compartilhe o código, {code}.", notLeader: "Só os líderes de um grupo ouvem como o grupo está indo. Para o seu próprio progresso, diga \"mostre minha aprendizagem\".", more: "e mais {n}" },
  ar: { report: "في {name} {members} متعلّمين. في آخر 7 أيام درس {active} منهم، {minutes} في المجموع. أنهى {finished} كل دروس دورة، وحصلوا على {certs} شهادات.", quiet: "لم يدرسوا في آخر 7 أيام: {names}.", allActive: "درس الجميع هذا الأسبوع.", emptyGroup: "لم ينضم أحد إلى {name} بعد. شارك رمزها، {code}.", notLeader: "قادة المجموعة وحدهم يسمعون كيف تسير المجموعة. لتقدّمك أنت، قل «اعرض لوحة تعلّمي».", more: "و{n} آخرون" },
  sw: { report: "{name} kina wanafunzi {members}. Katika siku 7 zilizopita, {active} kati yao walisoma, {minutes} kwa jumla. {finished} wamemaliza masomo yote ya kozi, na vyeti {certs} vimepatikana.", quiet: "Hawajasoma katika siku 7 zilizopita: {names}.", allActive: "Kila mtu alisoma wiki hii.", emptyGroup: "Bado hakuna aliyejiunga na {name}. Shiriki msimbo wake, {code}.", notLeader: "Viongozi wa kikundi pekee ndio husikia jinsi kikundi kinavyoendelea. Kwa maendeleo yako mwenyewe, sema \"nionyeshe masomo yangu\".", more: "na wengine {n}" },
  ha: { report: "{name} tana da ɗalibai {members}. A kwanaki 7 da suka wuce, {active} daga cikinsu sun yi karatu, {minutes} gaba ɗaya. {finished} sun gama dukkan karatuttukan wani darasi, kuma an sami takardun shaida {certs}.", quiet: "Ba su yi karatu ba a kwanaki 7 da suka wuce: {names}.", allActive: "Kowa ya yi karatu a wannan makon.", emptyGroup: "Babu wanda ya shiga {name} tukuna. Raba lambar shigarta, {code}.", notLeader: "Shugabannin ƙungiya kaɗai ke jin yadda ƙungiyar ke tafiya. Don ci gabanka, ka ce \"nuna min karatuna\".", more: "da wasu {n}" },
  am: { report: "{name} {members} ተማሪዎች አሉት። ባለፉት 7 ቀናት ከእነሱ {active}ቱ አጥንተዋል፣ በአጠቃላይ {minutes}። {finished}ቱ የአንድ ኮርስ ሁሉንም ትምህርቶች ጨርሰዋል፣ {certs} የምስክር ወረቀቶችም ተገኝተዋል።", quiet: "ባለፉት 7 ቀናት ያላጠኑ፦ {names}።", allActive: "በዚህ ሳምንት ሁሉም አጥንተዋል።", emptyGroup: "እስካሁን ማንም {name}ን አልተቀላቀለም። ኮዱን {code} ያጋሩ።", notLeader: "ቡድኑ እንዴት እየሄደ እንደሆነ የሚሰሙት የቡድኑ መሪዎች ብቻ ናቸው። ለራስዎ እድገት «ትምህርቴን አሳየኝ» ይበሉ።", more: "እና ሌሎች {n}" },
  yo: { report: "{name} ní akẹ́kọ̀ọ́ {members}. Ní ọjọ́ 7 sẹ́yìn, {active} nínú wọn kẹ́kọ̀ọ́, {minutes} lápapọ̀. {finished} ti parí gbogbo ẹ̀kọ́ kọ́ọ̀sì kan, wọ́n sì ti gba ìwé-ẹ̀rí {certs}.", quiet: "Àwọn tí kò kẹ́kọ̀ọ́ ní ọjọ́ 7 sẹ́yìn: {names}.", allActive: "Gbogbo ènìyàn kẹ́kọ̀ọ́ lọ́sẹ̀ yìí.", emptyGroup: "Kò sí ẹni tó tíì darapọ̀ mọ́ {name}. Pín kóòdù rẹ̀, {code}.", notLeader: "Àwọn olórí ẹgbẹ́ nìkan ló ń gbọ́ bí ẹgbẹ́ ṣe ń lọ. Fún ìlọsíwájú tìrẹ, sọ pé \"fi ẹ̀kọ́ mi hàn mí\".", more: "àti {n} míì" },
  ig: { report: "{name} nwere ụmụ akwụkwọ {members}. N'ime ụbọchị 7 gara aga, {active} n'ime ha mụrụ ihe, {minutes} n'ozuzu. {finished} emechala ihe ọmụmụ niile nke otu kọọs, e nwetakwala asambodo {certs}.", quiet: "Ndị na-amụghị ihe n'ime ụbọchị 7 gara aga: {names}.", allActive: "Onye ọ bụla mụrụ ihe n'izu a.", emptyGroup: "Ọ dịbeghị onye sonyere na {name}. Kesaa koodu ya, {code}.", notLeader: "Ọ bụ naanị ndị ndu otu na-anụ ka otu ahụ si aga. Maka ọganihu nke gị, kwuo \"gosi m mmụta m\".", more: "na {n} ndị ọzọ" }
});

// A free pilot (koachlearn-groups.js): what a learner hears when joining one, when it is full or over, and when a course is not theirs in it; and the leader's report line.
// pilotMade / pilotPick / pilotTooMany / pilotAlready / pilotTooBig / pilotNoGroup are said to Koach Learn's own team (an admin) only, in English.
const PILOT_TEXT = Object.freeze({
  en: { pilotConsent: "It is a free pilot until {date}, with {free} places left. Its courses: {courses}. The first of them you study becomes your pilot course.", pilotFull: "{name} is a free pilot, and all its {seats} places are taken.",
    pilotEnded: "The free pilot of {name} ended on {date}. Your progress and certificates are kept.", pilotSoon: "The free pilot of {name} starts on {date}.",
    pilotJoined: "Your free pilot runs until {date}. Choose one of its courses: {courses}.", pilotOther: "Your free pilot with {name} covers one course for you: {course}. Say \"continue my course\" to go on with it.",
    pilotNotIn: "Your free pilot with {name} covers these courses: {courses}. The first of them you study becomes your pilot course.", pilotReport: "{name} is a free pilot: {used} of {seats} places taken, until {date}.",
    pilotMade: "{name} ({code}) is now a free pilot: up to {seats} learners, until {date}, with these courses: {courses}. You are one of its leaders, so \"how is my group doing?\" covers it.",
    pilotPick: "Which courses? First say \"find me courses on\" and a topic, then \"make group {code} a pilot with numbers 1, 2 and 3\". A pilot has 1 to 3 courses.",
    pilotTooMany: "{running} pilots are already running, the most at one time. One has to end first.", pilotAlready: "{name} is already a pilot, until {date}.",
    pilotTooBig: "{name} already has {members} members, more than a pilot's places.", pilotNoGroup: "No group has that code. Say \"make group\", its 8-letter code, \"a pilot\"." },
  es: { pilotConsent: "Es un piloto gratuito hasta el {date}, con {free} plazas libres. Sus cursos: {courses}. El primero que estudies será tu curso del piloto.", pilotFull: "{name} es un piloto gratuito y sus {seats} plazas están ocupadas.",
    pilotEnded: "El piloto gratuito de {name} terminó el {date}. Tu progreso y tus certificados se conservan.", pilotSoon: "El piloto gratuito de {name} empieza el {date}.",
    pilotJoined: "Tu piloto gratuito dura hasta el {date}. Elige uno de sus cursos: {courses}.", pilotOther: "Tu piloto gratuito con {name} incluye un curso para ti: {course}. Di «continuar mi curso» para seguir con él.",
    pilotNotIn: "Tu piloto gratuito con {name} incluye estos cursos: {courses}. El primero que estudies será tu curso del piloto.", pilotReport: "{name} es un piloto gratuito: {used} de {seats} plazas ocupadas, hasta el {date}." },
  fr: { pilotConsent: "C'est un pilote gratuit jusqu'au {date}, avec {free} places libres. Ses cours : {courses}. Le premier que vous étudiez devient votre cours du pilote.", pilotFull: "{name} est un pilote gratuit et ses {seats} places sont prises.",
    pilotEnded: "Le pilote gratuit de {name} s'est terminé le {date}. Vos progrès et vos certificats sont conservés.", pilotSoon: "Le pilote gratuit de {name} commence le {date}.",
    pilotJoined: "Votre pilote gratuit dure jusqu'au {date}. Choisissez un de ses cours : {courses}.", pilotOther: "Votre pilote gratuit avec {name} comprend un cours pour vous : {course}. Dites « continuer mon cours » pour le poursuivre.",
    pilotNotIn: "Votre pilote gratuit avec {name} comprend ces cours : {courses}. Le premier que vous étudiez devient votre cours du pilote.", pilotReport: "{name} est un pilote gratuit : {used} places prises sur {seats}, jusqu'au {date}." },
  pt: { pilotConsent: "É um piloto gratuito até {date}, com {free} vagas livres. Seus cursos: {courses}. O primeiro que você estudar será o seu curso do piloto.", pilotFull: "{name} é um piloto gratuito e as suas {seats} vagas estão preenchidas.",
    pilotEnded: "O piloto gratuito de {name} terminou em {date}. Seu progresso e seus certificados ficam guardados.", pilotSoon: "O piloto gratuito de {name} começa em {date}.",
    pilotJoined: "Seu piloto gratuito vai até {date}. Escolha um dos cursos: {courses}.", pilotOther: "Seu piloto gratuito com {name} inclui um curso para você: {course}. Diga \"continuar meu curso\" para seguir com ele.",
    pilotNotIn: "Seu piloto gratuito com {name} inclui estes cursos: {courses}. O primeiro que você estudar será o seu curso do piloto.", pilotReport: "{name} é um piloto gratuito: {used} de {seats} vagas preenchidas, até {date}." },
  ar: { pilotConsent: "إنها تجربة مجانية حتى {date}، وبقي فيها {free} مقاعد. دوراتها: {courses}. أول دورة منها تدرسها تصبح دورتك في التجربة.", pilotFull: "{name} تجربة مجانية، وكل مقاعدها الـ{seats} مشغولة.",
    pilotEnded: "انتهت التجربة المجانية لـ{name} في {date}. تقدّمك وشهاداتك محفوظة.", pilotSoon: "تبدأ التجربة المجانية لـ{name} في {date}.",
    pilotJoined: "تجربتك المجانية مستمرة حتى {date}. اختر إحدى دوراتها: {courses}.", pilotOther: "تجربتك المجانية مع {name} تشمل دورة واحدة لك: {course}. قل \"تابع دورتي\" لتكمل فيها.",
    pilotNotIn: "تجربتك المجانية مع {name} تشمل هذه الدورات: {courses}. أول دورة منها تدرسها تصبح دورتك في التجربة.", pilotReport: "{name} تجربة مجانية: {used} من {seats} مقاعد مشغولة، حتى {date}." },
  sw: { pilotConsent: "Hili ni jaribio la bure hadi {date}, lenye nafasi {free} zilizobaki. Kozi zake: {courses}. Ya kwanza utakayosoma itakuwa kozi yako ya jaribio.", pilotFull: "{name} ni jaribio la bure, na nafasi zake zote {seats} zimejaa.",
    pilotEnded: "Jaribio la bure la {name} liliisha tarehe {date}. Maendeleo yako na vyeti vyako vimehifadhiwa.", pilotSoon: "Jaribio la bure la {name} linaanza tarehe {date}.",
    pilotJoined: "Jaribio lako la bure linaendelea hadi {date}. Chagua moja ya kozi zake: {courses}.", pilotOther: "Jaribio lako la bure na {name} lina kozi moja kwako: {course}. Sema \"endelea na kozi yangu\" kuendelea nayo.",
    pilotNotIn: "Jaribio lako la bure na {name} lina kozi hizi: {courses}. Ya kwanza utakayosoma itakuwa kozi yako ya jaribio.", pilotReport: "{name} ni jaribio la bure: nafasi {used} kati ya {seats} zimechukuliwa, hadi {date}." },
  ha: { pilotConsent: "Gwaji ne na kyauta har zuwa {date}, da sauran gurare {free}. Darussansa: {courses}. Na farko da ka karanta zai zama darasinka na gwajin.", pilotFull: "{name} gwaji ne na kyauta, kuma duk gurarensa {seats} sun cika.",
    pilotEnded: "Gwajin kyauta na {name} ya ƙare a {date}. An ajiye ci gabanka da takardun shaidarka.", pilotSoon: "Gwajin kyauta na {name} zai fara a {date}.",
    pilotJoined: "Gwajinka na kyauta zai ci gaba har zuwa {date}. Zaɓi ɗaya daga cikin darussansa: {courses}.", pilotOther: "Gwajinka na kyauta da {name} yana da darasi ɗaya a gare ka: {course}. Ka ce \"ci gaba da darasina\" don ci gaba da shi.",
    pilotNotIn: "Gwajinka na kyauta da {name} yana da waɗannan darussan: {courses}. Na farko da ka karanta zai zama darasinka na gwajin.", pilotReport: "{name} gwaji ne na kyauta: gurare {used} daga {seats} sun cika, har zuwa {date}." },
  am: { pilotConsent: "እስከ {date} ድረስ ነፃ ሙከራ ነው፣ {free} ቦታዎች ቀርተዋል። ኮርሶቹ፦ {courses}። መጀመሪያ የምታጠናው የሙከራ ኮርስህ ይሆናል።", pilotFull: "{name} ነፃ ሙከራ ነው፣ ሁሉም {seats} ቦታዎቹ ተይዘዋል።",
    pilotEnded: "የ{name} ነፃ ሙከራ በ{date} አልቋል። እድገትህና የምስክር ወረቀቶችህ ተቀምጠዋል።", pilotSoon: "የ{name} ነፃ ሙከራ በ{date} ይጀምራል።",
    pilotJoined: "ነፃ ሙከራህ እስከ {date} ይቆያል። ከኮርሶቹ አንዱን ምረጥ፦ {courses}።", pilotOther: "ከ{name} ጋር ያለህ ነፃ ሙከራ ለአንተ አንድ ኮርስ ይሸፍናል፦ {course}። ለመቀጠል \"ኮርሴን ቀጥል\" በል።",
    pilotNotIn: "ከ{name} ጋር ያለህ ነፃ ሙከራ እነዚህን ኮርሶች ይሸፍናል፦ {courses}። መጀመሪያ የምታጠናው የሙከራ ኮርስህ ይሆናል።", pilotReport: "{name} ነፃ ሙከራ ነው፦ ከ{seats} ቦታዎች {used} ተይዘዋል፣ እስከ {date}።" },
  yo: { pilotConsent: "Ìdánwò ọ̀fẹ́ ni títí di {date}, pẹ̀lú àyè {free} tó kù. Àwọn kọ́ọ̀sì rẹ̀: {courses}. Èyí àkọ́kọ́ tí o bá kọ́ ni yóò jẹ́ kọ́ọ̀sì ìdánwò rẹ.", pilotFull: "{name} jẹ́ ìdánwò ọ̀fẹ́, gbogbo àyè {seats} rẹ̀ sì ti kún.",
    pilotEnded: "Ìdánwò ọ̀fẹ́ {name} parí ní {date}. A tọ́jú ìlọsíwájú rẹ àti àwọn ìwé-ẹ̀rí rẹ.", pilotSoon: "Ìdánwò ọ̀fẹ́ {name} yóò bẹ̀rẹ̀ ní {date}.",
    pilotJoined: "Ìdánwò ọ̀fẹ́ rẹ yóò máa lọ títí di {date}. Yan ọ̀kan nínú àwọn kọ́ọ̀sì rẹ̀: {courses}.", pilotOther: "Ìdánwò ọ̀fẹ́ rẹ pẹ̀lú {name} ní kọ́ọ̀sì kan fún ọ: {course}. Sọ pé \"tẹ̀síwájú kọ́ọ̀sì mi\" láti máa bá a lọ.",
    pilotNotIn: "Ìdánwò ọ̀fẹ́ rẹ pẹ̀lú {name} ní àwọn kọ́ọ̀sì wọ̀nyí: {courses}. Èyí àkọ́kọ́ tí o bá kọ́ ni yóò jẹ́ kọ́ọ̀sì ìdánwò rẹ.", pilotReport: "{name} jẹ́ ìdánwò ọ̀fẹ́: àyè {used} nínú {seats} ti kún, títí di {date}." },
  ig: { pilotConsent: "Ọ bụ nnwale n'efu ruo {date}, ebe {free} fọdụrụ. Kọọs ya: {courses}. Nke mbụ ị mụrụ ga-abụ kọọs nnwale gị.", pilotFull: "{name} bụ nnwale n'efu, ebe {seats} ya niile ejupụtala.",
    pilotEnded: "Nnwale n'efu nke {name} kwụsịrị na {date}. Edebere ọganihu gị na asambodo gị.", pilotSoon: "Nnwale n'efu nke {name} ga-amalite na {date}.",
    pilotJoined: "Nnwale n'efu gị ga-aga ruo {date}. Họrọ otu n'ime kọọs ya: {courses}.", pilotOther: "Nnwale n'efu gị na {name} nwere otu kọọs maka gị: {course}. Kwuo \"gaa n'ihu na kọọs m\" ka ị gaa n'ihu na ya.",
    pilotNotIn: "Nnwale n'efu gị na {name} nwere kọọs ndị a: {courses}. Nke mbụ ị mụrụ ga-abụ kọọs nnwale gị.", pilotReport: "{name} bụ nnwale n'efu: ebe {used} n'ime {seats} ejupụtala, ruo {date}." }
});
// Paid course seats (koachlearn-groups.js addSeats): what a learner hears when the seats their group paid for are used up, already theirs, or over, and the leader's report line.
// seatsMade / seatsToppedUp / seatsAsk / seatsNoGroup are said to Koach Learn's own team (an admin) only, in English. Machine-drafted in each language, like the rest of Kyro's sentences here.
const SEATS_TEXT = Object.freeze({ "en": { "seatsUsedUp": "The course places {name} paid for are all used. Ask your group leader about more.", "seatsLimit": "Your place with {name} is already used for: {courses}. Ask your group leader about more.", "seatsEnded": "The course places {name} paid for ended on {date}. Your progress and certificates are kept.", "seatsReport": "{name} has paid course places: {used} of {seats} used, until {date}.", "seatsMade": "{name} ({code}) now has {seats} paid course seats, {used} used, up to {each} course(s) for each learner, until {date}. You are one of its leaders, so \"how is my group doing?\" covers it.", "seatsToppedUp": "Added {added} seats to {name} ({code}): {seats} in all, {used} used, up to {each} course(s) for each learner, until {date}.", "seatsAsk": "How many seats? Say, for example, \"add 600 seats to group AB12CD34\". You can add \"for 365 days\" and \"2 courses each\".", "seatsNoGroup": "No group has that code. Say \"add\", the number of seats, \"seats to group\" and its 8-letter code." }, "es": { "seatsUsedUp": "Las plazas de curso que pagó {name} ya están todas usadas. Pregunta a quien dirige tu grupo si hay más.", "seatsLimit": "Tu plaza con {name} ya se usó para: {courses}. Pregunta a quien dirige tu grupo si hay más.", "seatsEnded": "Las plazas de curso que pagó {name} terminaron el {date}. Tu progreso y tus certificados se conservan.", "seatsReport": "{name} tiene plazas de curso pagadas: {used} de {seats} usadas, hasta el {date}." }, "fr": { "seatsUsedUp": "Les places de cours payées par {name} sont toutes utilisées. Demandez au responsable de votre groupe s'il y en a d'autres.", "seatsLimit": "Votre place avec {name} a déjà servi pour : {courses}. Demandez au responsable de votre groupe s'il y en a d'autres.", "seatsEnded": "Les places de cours payées par {name} ont pris fin le {date}. Vos progrès et vos certificats sont conservés.", "seatsReport": "{name} a des places de cours payées : {used} utilisées sur {seats}, jusqu'au {date}." }, "pt": { "seatsUsedUp": "As vagas de curso pagas por {name} já foram todas usadas. Pergunte a quem lidera o seu grupo se há mais.", "seatsLimit": "A sua vaga com {name} já foi usada para: {courses}. Pergunte a quem lidera o seu grupo se há mais.", "seatsEnded": "As vagas de curso pagas por {name} terminaram em {date}. Seu progresso e seus certificados ficam guardados.", "seatsReport": "{name} tem vagas de curso pagas: {used} de {seats} usadas, até {date}." }, "ar": { "seatsUsedUp": "استُخدمت كل مقاعد الدورات المدفوعة لـ{name}. اسأل قائد مجموعتك عن مقاعد أخرى.", "seatsLimit": "مقعدك مع {name} استُخدم بالفعل لـ: {courses}. اسأل قائد مجموعتك عن مقاعد أخرى.", "seatsEnded": "انتهت مقاعد الدورات المدفوعة لـ{name} في {date}. تقدّمك وشهاداتك محفوظة.", "seatsReport": "لدى {name} مقاعد دورات مدفوعة: {used} من {seats} مستخدمة، حتى {date}." }, "sw": { "seatsUsedUp": "Nafasi za kozi zilizolipiwa na {name} zimetumika zote. Muulize kiongozi wa kikundi chako kuhusu nafasi zaidi.", "seatsLimit": "Nafasi yako na {name} imeshatumika kwa: {courses}. Muulize kiongozi wa kikundi chako kuhusu nafasi zaidi.", "seatsEnded": "Nafasi za kozi zilizolipiwa na {name} ziliisha tarehe {date}. Maendeleo yako na vyeti vyako vimehifadhiwa.", "seatsReport": "{name} ina nafasi za kozi zilizolipiwa: {used} kati ya {seats} zimetumika, hadi {date}." }, "ha": { "seatsUsedUp": "An yi amfani da duk guraren darussa da aka biya na {name}. Ka tambayi shugaban ƙungiyarka game da ƙarin gurare.", "seatsLimit": "An riga an yi amfani da gurbinka a {name} don: {courses}. Ka tambayi shugaban ƙungiyarka game da ƙarin gurare.", "seatsEnded": "Guraren darussa da aka biya na {name} sun ƙare a {date}. An ajiye ci gabanka da takardun shaidarka.", "seatsReport": "Akwai guraren darussa da aka biya a {name}: an yi amfani da {used} daga {seats}, har zuwa {date}." }, "am": { "seatsUsedUp": "{name} የከፈለባቸው የኮርስ ቦታዎች በሙሉ ተይዘዋል። ተጨማሪ ቦታ ካለ የቡድንህን መሪ ጠይቅ።", "seatsLimit": "ከ{name} ጋር ያለህ ቦታ አስቀድሞ ተይዟል፦ {courses}። ተጨማሪ ቦታ ካለ የቡድንህን መሪ ጠይቅ።", "seatsEnded": "{name} የከፈለባቸው የኮርስ ቦታዎች በ{date} አብቅተዋል። እድገትህና የምስክር ወረቀቶችህ ተቀምጠዋል።", "seatsReport": "{name} የተከፈለባቸው የኮርስ ቦታዎች አሉት፦ ከ{seats} {used} ተይዘዋል፣ እስከ {date}።" }, "yo": { "seatsUsedUp": "Gbogbo àyè kọ́ọ̀sì tí {name} sanwó fún ni a ti lò tán. Bi olórí ẹgbẹ́ rẹ nípa àyè míì.", "seatsLimit": "A ti lo àyè rẹ pẹ̀lú {name} fún: {courses}. Bi olórí ẹgbẹ́ rẹ nípa àyè míì.", "seatsEnded": "Àwọn àyè kọ́ọ̀sì tí {name} sanwó fún parí ní {date}. A tọ́jú ìlọsíwájú rẹ àti àwọn ìwé-ẹ̀rí rẹ.", "seatsReport": "{name} ní àyè kọ́ọ̀sì tí a sanwó fún: {used} nínú {seats} ni a ti lò, títí di {date}." }, "ig": { "seatsUsedUp": "Ejirila ebe kọọs niile {name} kwụrụ ụgwọ ha. Jụọ onye ndu otu gị maka ebe ndị ọzọ.", "seatsLimit": "Ejirila ebe gị na {name} mee: {courses}. Jụọ onye ndu otu gị maka ebe ndị ọzọ.", "seatsEnded": "Ebe kọọs {name} kwụrụ ụgwọ ha kwụsịrị na {date}. Edebere ọganihu gị na asambodo gị.", "seatsReport": "{name} nwere ebe kọọs a kwụrụ ụgwọ ha: ejirila {used} n'ime {seats}, ruo {date}." } });
const LOCALES = Object.freeze({ en: "en-US", es: "es", fr: "fr", pt: "pt-BR", ar: "ar", sw: "sw", ha: "ha", am: "am", yo: "yo", ig: "ig" });
// (a pilot's date, as a day and a month in the learner's language where the device knows it)
function dateText(lang, iso) {
  const when = new Date(iso);
  if (!Number.isFinite(when.getTime())) return "";
  try { return when.toLocaleDateString(LOCALES[lang] || "en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); } catch { return when.toISOString().slice(0, 10); }
}

function dashboardText(lang, key, values = {}) {
  const table = { ...(TEXT[lang] || TEXT.en), ...(REPORT[lang] || REPORT.en), ...(PILOT_TEXT[lang] || PILOT_TEXT.en), ...(SEATS_TEXT[lang] || SEATS_TEXT.en) };
  const fallback = TEXT.en[key] != null ? TEXT.en[key] : REPORT.en[key] != null ? REPORT.en[key] : PILOT_TEXT.en[key] != null ? PILOT_TEXT.en[key] : SEATS_TEXT.en[key];
  return String(table[key] != null ? table[key] : fallback).replace(/\{(\w+)\}/g, (all, name) => (values[name] != null ? String(values[name]) : all));
}
function minutesText(lang, n) {
  const total = Math.max(0, Math.round(Number(n) || 0));
  return total < 60 ? dashboardText(lang, "min", { n: total }) : dashboardText(lang, "hours", { h: Math.floor(total / 60), m: total % 60 });
}
function dashboardUrl(env = process.env, lang = "en") {
  let origin = "https://nexus-genesis-certified.onrender.com";
  try { origin = new URL(env.KOACHLEARN_RETURN_ORIGIN || env.NEXUS_PUBLIC_ORIGIN || origin).origin; } catch { /* the live site */ }
  return `${origin}/learning.html?lang=${encodeURIComponent(lang)}`;
}

module.exports = Object.freeze({ dashboardRequest, langHint, dashboardText, minutesText, dashboardUrl, dateText, codeIn, TEXT, REPORT, PILOT_TEXT, SEATS_TEXT });
