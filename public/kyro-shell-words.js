// The fixed lines of the sign-in page and the microphone button, which had no translation (13 December 2026). A first draft: a native speaker should read each language.
(function (root) {
  "use strict";
  const ENGLISH = [
    "Kyro Genesis access platform for agriculture, health, learning, workforce, marketplace, maps, provider readiness, and guided Kyro assistance.",
    "4 countries", "4 corridors", "3 learning tracks", "Live API state", "Skip to main content", "Type password", "Enter Platform", "Demo user levels", "Password required", "User", "Investor", "Admin",
    "Tap to talk to Kyro", "Tap the microphone to talk to Kyro.", "Allow the microphone to talk to Kyro", "Kyro is listening", "Kyro can't hear you. Tap to reconnect", "Connecting…",
    "Kyro cannot hear you right now. Tap the microphone to reconnect.", "Requesting microphone permission...", "This browser page cannot request microphone access. Use HTTPS and a browser with microphone support.",
    "Voice stopped and could not restart by itself. Tap the orb to reconnect Nexus voice.", "Nexus Realtime voice is connected and listening.", "Microphone is live. Connecting Nexus Realtime voice...",
    "Microphone is live. Reconnecting Nexus voice...", "Microphone is available. Click Enable microphone to reconnect Nexus voice.",
    "Microphone opened without exactly one live enabled audio track. Check browser or device settings, then retry.",
    "Start without a login", "Kyro microphone control", "Choose language before sign in"
  ];
  const THEIRS = {
    es: [
      "Plataforma Kyro Genesis para agricultura, salud, aprendizaje, empleo, mercado, mapas, preparación de proveedores y ayuda guiada de Kyro.",
      "4 países", "4 corredores", "3 rutas de aprendizaje", "Estado de la API en vivo", "Saltar al contenido principal", "Escriba la contraseña", "Entrar en la plataforma", "Niveles de usuario de demostración", "Se requiere contraseña", "Usuario", "Inversionista", "Administrador",
      "Toque para hablar con Kyro", "Toque el micrófono para hablar con Kyro.", "Permita el micrófono para hablar con Kyro", "Kyro está escuchando", "Kyro no le oye. Toque para reconectar", "Conectando…",
      "Kyro no puede oírle ahora. Toque el micrófono para reconectar.", "Pidiendo permiso para usar el micrófono...", "Esta página del navegador no puede pedir el micrófono. Use HTTPS y un navegador que permita micrófono.",
      "La voz se detuvo y no pudo volver a empezar sola. Toque la esfera para reconectar la voz.", "La voz de Nexus está conectada y escuchando.", "El micrófono está activo. Conectando la voz de Nexus...",
      "El micrófono está activo. Reconectando la voz de Nexus...", "El micrófono está disponible. Pulse Activar micrófono para reconectar la voz.",
      "El micrófono no se abrió correctamente. Revise los ajustes del navegador o del aparato e inténtelo otra vez.",
      "Empezar sin cuenta", "Control del micrófono de Kyro", "Elija el idioma antes de entrar"
    ],
    fr: [
      "Plateforme Kyro Genesis pour l'agriculture, la santé, l'apprentissage, l'emploi, le marché, les cartes, la préparation des prestataires et l'aide guidée de Kyro.",
      "4 pays", "4 corridors", "3 parcours d'apprentissage", "État de l'API en direct", "Aller au contenu principal", "Tapez le mot de passe", "Entrer dans la plateforme", "Niveaux d'utilisateur de démonstration", "Mot de passe requis", "Utilisateur", "Investisseur", "Administrateur",
      "Touchez pour parler à Kyro", "Touchez le micro pour parler à Kyro.", "Autorisez le micro pour parler à Kyro", "Kyro vous écoute", "Kyro ne vous entend pas. Touchez pour reconnecter", "Connexion…",
      "Kyro ne peut pas vous entendre pour le moment. Touchez le micro pour reconnecter.", "Demande d'accès au micro...", "Cette page du navigateur ne peut pas demander le micro. Utilisez HTTPS et un navigateur qui accepte le micro.",
      "La voix s'est arrêtée et n'a pas pu redémarrer seule. Touchez la sphère pour reconnecter la voix.", "La voix de Nexus est connectée et à l'écoute.", "Le micro est actif. Connexion de la voix de Nexus...",
      "Le micro est actif. Reconnexion de la voix de Nexus...", "Le micro est disponible. Cliquez sur Activer le micro pour reconnecter la voix.",
      "Le micro ne s'est pas ouvert correctement. Vérifiez les réglages du navigateur ou de l'appareil, puis réessayez.",
      "Commencer sans compte", "Commande du micro de Kyro", "Choisissez la langue avant de vous connecter"
    ],
    pt: [
      "Plataforma Kyro Genesis para agricultura, saúde, aprendizagem, trabalho, mercado, mapas, preparação de prestadores e ajuda guiada da Kyro.",
      "4 países", "4 corredores", "3 trilhas de aprendizagem", "Estado da API ao vivo", "Pular para o conteúdo principal", "Digite a senha", "Entrar na plataforma", "Níveis de usuário de demonstração", "Senha obrigatória", "Usuário", "Investidor", "Administrador",
      "Toque para falar com a Kyro", "Toque no microfone para falar com a Kyro.", "Permita o microfone para falar com a Kyro", "A Kyro está ouvindo", "A Kyro não consegue ouvir você. Toque para reconectar", "Conectando…",
      "A Kyro não consegue ouvir você agora. Toque no microfone para reconectar.", "Pedindo permissão para usar o microfone...", "Esta página do navegador não pode pedir o microfone. Use HTTPS e um navegador com suporte a microfone.",
      "A voz parou e não conseguiu voltar sozinha. Toque na esfera para reconectar a voz.", "A voz do Nexus está conectada e ouvindo.", "O microfone está ligado. Conectando a voz do Nexus...",
      "O microfone está ligado. Reconectando a voz do Nexus...", "O microfone está disponível. Clique em Ativar microfone para reconectar a voz.",
      "O microfone não abriu corretamente. Verifique as configurações do navegador ou do aparelho e tente de novo.",
      "Começar sem conta", "Controle do microfone da Kyro", "Escolha o idioma antes de entrar"
    ],
    ar: [
      "منصة Kyro Genesis للزراعة والصحة والتعلّم والعمل والسوق والخرائط وجاهزية مقدّمي الخدمة ومساعدة Kyro خطوة بخطوة.",
      "4 دول", "4 ممرات", "3 مسارات تعلّم", "حالة الخدمة الآن", "الانتقال إلى المحتوى الرئيسي", "اكتب كلمة المرور", "دخول المنصة", "مستويات المستخدم التجريبية", "كلمة المرور مطلوبة", "مستخدم", "مستثمر", "مسؤول",
      "اضغط للتحدث مع Kyro", "اضغط على الميكروفون للتحدث مع Kyro.", "اسمح بالميكروفون للتحدث مع Kyro", "‏Kyro يستمع", "‏Kyro لا يسمعك. اضغط لإعادة الاتصال", "جارٍ الاتصال…",
      "لا يستطيع Kyro سماعك الآن. اضغط على الميكروفون لإعادة الاتصال.", "جارٍ طلب إذن الميكروفون...", "لا تستطيع هذه الصفحة طلب الميكروفون. استخدم HTTPS ومتصفحًا يدعم الميكروفون.",
      "توقف الصوت ولم يستطع العودة وحده. اضغط على الكرة لإعادة وصل الصوت.", "صوت Nexus متصل ويستمع.", "الميكروفون يعمل. جارٍ وصل صوت Nexus...",
      "الميكروفون يعمل. جارٍ إعادة وصل صوت Nexus...", "الميكروفون متاح. اضغط على تفعيل الميكروفون لإعادة وصل الصوت.",
      "لم يُفتح الميكروفون بشكل صحيح. تحقق من إعدادات المتصفح أو الجهاز ثم أعد المحاولة.",
      "ابدأ دون حساب", "التحكم بميكروفون Kyro", "اختر اللغة قبل تسجيل الدخول"
    ],
    sw: [
      "Jukwaa la Kyro Genesis kwa kilimo, afya, kujifunza, ajira, soko, ramani, utayari wa watoa huduma na msaada wa Kyro hatua kwa hatua.",
      "Nchi 4", "Njia 4 kuu", "Mikondo 3 ya kujifunza", "Hali ya mfumo sasa", "Ruka hadi maudhui makuu", "Andika nenosiri", "Ingia kwenye jukwaa", "Viwango vya watumiaji wa majaribio", "Nenosiri linahitajika", "Mtumiaji", "Mwekezaji", "Msimamizi",
      "Gusa uongee na Kyro", "Gusa maikrofoni uongee na Kyro.", "Ruhusu maikrofoni uongee na Kyro", "Kyro anasikiliza", "Kyro hakusikii. Gusa uunganishe tena", "Inaunganisha…",
      "Kyro hawezi kukusikia sasa. Gusa maikrofoni uunganishe tena.", "Inaomba ruhusa ya maikrofoni...", "Ukurasa huu hauwezi kuomba maikrofoni. Tumia HTTPS na kivinjari kinachokubali maikrofoni.",
      "Sauti ilisimama na haikuweza kuanza yenyewe. Gusa duara uunganishe sauti tena.", "Sauti ya Nexus imeunganishwa na inasikiliza.", "Maikrofoni imewaka. Inaunganisha sauti ya Nexus...",
      "Maikrofoni imewaka. Inaunganisha tena sauti ya Nexus...", "Maikrofoni inapatikana. Bofya Washa maikrofoni uunganishe sauti tena.",
      "Maikrofoni haikufunguka vizuri. Angalia mipangilio ya kivinjari au kifaa, kisha ujaribu tena.",
      "Anza bila akaunti", "Kidhibiti cha maikrofoni ya Kyro", "Chagua lugha kabla ya kuingia"
    ],
    ha: [
      "Dandalin Kyro Genesis na noma, lafiya, koyo, aiki, kasuwa, taswira, shirin masu ba da sabis da taimakon Kyro mataki-mataki.",
      "Ƙasashe 4", "Hanyoyi 4", "Hanyoyin koyo 3", "Yanayin tsarin yanzu", "Tsallaka zuwa babban abun ciki", "Rubuta kalmar sirri", "Shiga dandali", "Matakan masu amfani na gwaji", "Ana buƙatar kalmar sirri", "Mai amfani", "Mai zuba jari", "Mai gudanarwa",
      "Taɓa don yin magana da Kyro", "Taɓa makirufo don yin magana da Kyro.", "Ba da izinin makirufo don yin magana da Kyro", "Kyro yana sauraro", "Kyro ba ya jin ka. Taɓa don sake haɗawa", "Ana haɗawa…",
      "Kyro ba zai iya jin ka yanzu ba. Taɓa makirufo don sake haɗawa.", "Ana neman izinin makirufo...", "Wannan shafin ba zai iya neman makirufo ba. Yi amfani da HTTPS da burauza mai tallafawa makirufo.",
      "Muryar ta tsaya kuma ba ta iya farawa da kanta ba. Taɓa ƙwallon don sake haɗa murya.", "An haɗa muryar Nexus kuma tana sauraro.", "Makirufo yana aiki. Ana haɗa muryar Nexus...",
      "Makirufo yana aiki. Ana sake haɗa muryar Nexus...", "Ana iya amfani da makirufo. Danna Kunna makirufo don sake haɗa murya.",
      "Makirufo bai buɗe daidai ba. Duba saitin burauza ko na'ura, sannan ka sake gwadawa.",
      "Fara ba tare da asusu ba", "Sarrafa makirufon Kyro", "Zaɓi harshe kafin shiga"
    ],
    am: [
      "የKyro Genesis መድረክ ለግብርና፣ ለጤና፣ ለትምህርት፣ ለሥራ፣ ለገበያ፣ ለካርታ፣ ለአገልግሎት ሰጪዎች ዝግጁነት እና በKyro ደረጃ በደረጃ እገዛ።",
      "4 አገሮች", "4 መስመሮች", "3 የመማሪያ ዘርፎች", "የአሁኑ የሥርዓት ሁኔታ", "ወደ ዋናው ይዘት ይለፉ", "የይለፍ ቃል ይጻፉ", "ወደ መድረኩ ይግቡ", "የሙከራ ተጠቃሚ ደረጃዎች", "የይለፍ ቃል ያስፈልጋል", "ተጠቃሚ", "ባለሀብት", "አስተዳዳሪ",
      "ከKyro ጋር ለማውራት ይንኩ", "ከKyro ጋር ለማውራት ማይክሮፎኑን ይንኩ።", "ከKyro ጋር ለማውራት ማይክሮፎኑን ይፍቀዱ", "Kyro እያዳመጠ ነው", "Kyro አይሰማዎትም። እንደገና ለማገናኘት ይንኩ", "በማገናኘት ላይ…",
      "Kyro አሁን ሊሰማዎ አይችልም። እንደገና ለማገናኘት ማይክሮፎኑን ይንኩ።", "የማይክሮፎን ፈቃድ እየተጠየቀ ነው...", "ይህ ገጽ ማይክሮፎን መጠየቅ አይችልም። HTTPS እና ማይክሮፎን የሚደግፍ አሳሽ ይጠቀሙ።",
      "ድምፁ ቆሞ በራሱ መጀመር አልቻለም። ድምፁን እንደገና ለማገናኘት ክቡን ይንኩ።", "የNexus ድምፅ ተገናኝቶ እያዳመጠ ነው።", "ማይክሮፎኑ እየሠራ ነው። የNexus ድምፅ በመገናኘት ላይ...",
      "ማይክሮፎኑ እየሠራ ነው። የNexus ድምፅ እንደገና በመገናኘት ላይ...", "ማይክሮፎኑ ይገኛል። ድምፁን እንደገና ለማገናኘት ማይክሮፎን አንቃ የሚለውን ይጫኑ።",
      "ማይክሮፎኑ በትክክል አልተከፈተም። የአሳሹን ወይም የመሣሪያውን ቅንብር አይተው እንደገና ይሞክሩ።",
      "ያለ መለያ ይጀምሩ", "የKyro ማይክሮፎን መቆጣጠሪያ", "ከመግባትዎ በፊት ቋንቋ ይምረጡ"
    ],
    yo: [
      "Pẹpẹ Kyro Genesis fún iṣẹ́ àgbẹ̀, ìlera, ẹ̀kọ́, iṣẹ́, ọjà, àwòrán ilẹ̀, ìmúrasílẹ̀ àwọn olùpèsè àti ìrànlọ́wọ́ Kyro ní ìgbésẹ̀ kọ̀ọ̀kan.",
      "Orílẹ̀-èdè 4", "Ọ̀nà 4", "Ipa ẹ̀kọ́ 3", "Ipò ètò nísinsìnyí", "Fò lọ sí àkóónú pàtàkì", "Tẹ ọ̀rọ̀ìpamọ́", "Wọlé sí pẹpẹ", "Ipele àwọn olùlò àpẹẹrẹ", "A nílò ọ̀rọ̀ìpamọ́", "Olùlò", "Olùdókòwò", "Alábòójútó",
      "Tẹ láti bá Kyro sọ̀rọ̀", "Tẹ gbohùngbohùn láti bá Kyro sọ̀rọ̀.", "Fàyè gba gbohùngbohùn láti bá Kyro sọ̀rọ̀", "Kyro ń gbọ́", "Kyro kò gbọ́ ọ. Tẹ láti tún so pọ̀", "Ó ń so pọ̀…",
      "Kyro kò lè gbọ́ ọ báyìí. Tẹ gbohùngbohùn láti tún so pọ̀.", "À ń béèrè àṣẹ gbohùngbohùn...", "Ojúewé yìí kò lè béèrè gbohùngbohùn. Lo HTTPS àti aṣàwákiri tí ó ní gbohùngbohùn.",
      "Ohùn dúró, kò sì lè bẹ̀rẹ̀ fúnra rẹ̀. Tẹ òrùka náà láti tún so ohùn pọ̀.", "Ohùn Nexus ti so pọ̀, ó sì ń gbọ́.", "Gbohùngbohùn ń ṣiṣẹ́. À ń so ohùn Nexus pọ̀...",
      "Gbohùngbohùn ń ṣiṣẹ́. À ń tún ohùn Nexus so pọ̀...", "Gbohùngbohùn wà. Tẹ Tan gbohùngbohùn láti tún so ohùn pọ̀.",
      "Gbohùngbohùn kò ṣí dáadáa. Yẹ ètò aṣàwákiri tàbí ẹ̀rọ wò, kí o tún gbìyànjú.",
      "Bẹ̀rẹ̀ láìsí àkántì", "Ìṣàkóso gbohùngbohùn Kyro", "Yan èdè kí o tó wọlé"
    ],
    ig: [
      "Ikpo okwu Kyro Genesis maka ọrụ ugbo, ahụike, mmụta, ọrụ, ahịa, maapụ, nkwadebe ndị na-enye ọrụ na enyemaka Kyro nzọụkwụ na nzọụkwụ.",
      "Mba 4", "Ụzọ 4", "Ụzọ mmụta 3", "Ọnọdụ usoro ugbu a", "Wụga n'ọdịnaya bụ isi", "Dee paswọọdụ", "Banye n'ikpo okwu", "Ọkwa ndị ọrụ nnwale", "A chọrọ paswọọdụ", "Onye ọrụ", "Onye ntinye ego", "Onye nchịkwa",
      "Pịa ka gị na Kyro kwurịta", "Pịa igwe okwu ka gị na Kyro kwurịta.", "Kwe ka eji igwe okwu gị na Kyro kwurịta", "Kyro na-ege ntị", "Kyro anụghị gị. Pịa iji jikọọ ọzọ", "Na-ejikọ…",
      "Kyro enweghị ike ịnụ gị ugbu a. Pịa igwe okwu iji jikọọ ọzọ.", "Na-arịọ ikike igwe okwu...", "Ibe a enweghị ike ịrịọ igwe okwu. Jiri HTTPS na ihe nchọgharị nwere igwe okwu.",
      "Olu kwụsịrị, o nweghịkwa ike ịmalite n'onwe ya. Pịa okirikiri ahụ iji jikọọ olu ọzọ.", "Ejikọtala olu Nexus, ọ na-ege ntị.", "Igwe okwu na-arụ ọrụ. Na-ejikọ olu Nexus...",
      "Igwe okwu na-arụ ọrụ. Na-ejikọghachi olu Nexus...", "Igwe okwu dị. Pịa Gbanye igwe okwu iji jikọọ olu ọzọ.",
      "Igwe okwu emepeghị nke ọma. Lelee ntọala ihe nchọgharị ma ọ bụ ngwaọrụ, wee nwaa ọzọ.",
      "Malite na-enweghị akaụntụ", "Njikwa igwe okwu Kyro", "Họrọ asụsụ tupu ịbanye"
    ]
  };
  const words = {};
  for (const [language, list] of Object.entries(THEIRS)) words[language] = Object.fromEntries(ENGLISH.map((english, index) => [english, list[index]]));
  words.ENGLISH = ENGLISH;
  words.counts = Object.fromEntries(Object.entries(THEIRS).map(([language, list]) => [language, list.length]));
  if (typeof module === "object" && module.exports) module.exports = words;
  else root.KyroShellWords = words;
})(typeof window !== "undefined" ? window : globalThis);
