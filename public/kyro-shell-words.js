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
    "Start without a login", "Kyro microphone control", "Choose language before sign in",
    "Nexus is idle and ready.", "I heard you, but I am unable to speak right now. I will continue in text.", "Microphone permission is blocked.", "Voice is unavailable right now. Type your request below while the microphone retry remains available.", "Workflow details for Nexus", "Press Enter to add this workflow detail. Use Shift+Enter for a new line.", "Hands-free Nexus is on while this page stays open.", "Microphone permission is blocked. Change microphone permission in your browser to speak with Nexus.", "Voice uses the secure browser microphone with OpenAI Realtime. Workflow fields appear only after Nexus opens a workflow.", "Choose the care support you need.", "Start Intake", "Choose what you need for crops or buyers.", "Choose what you want Nexus to check.", "Ask Nexus to explain, plan, or read.", "Choose what you want to review.", "My Progress", "You are online.", "I hear you. I will stop repeating. Say it again slowly, or say one word: health, medicine, crop, work, learning, map, or stop.", "Back",
    "Nexus Genesis home is audio-only. The orb is a non-interactive voice companion presence."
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
      "Empezar sin cuenta", "Control del micrófono de Kyro", "Elija el idioma antes de entrar",
      "Nexus está en espera y listo.", "Le escuché, pero ahora no puedo hablar. Seguiré por escrito.", "El permiso del micrófono está bloqueado.", "La voz no está disponible ahora. Escriba su pedido abajo mientras se puede volver a intentar el micrófono.", "Detalles de la tarea para Nexus", "Pulse Intro para añadir este detalle. Use Mayús+Intro para una línea nueva.", "Nexus sin manos está activo mientras esta página siga abierta.", "El permiso del micrófono está bloqueado. Cambie el permiso en su navegador para hablar con Nexus.", "La voz usa el micrófono seguro del navegador con OpenAI Realtime. Los campos aparecen solo cuando Nexus abre una tarea.", "Elija la atención que necesita.", "Empezar el registro", "Elija lo que necesita para cultivos o compradores.", "Elija lo que quiere que Nexus revise.", "Pida a Nexus que explique, planifique o lea.", "Elija lo que quiere revisar.", "Mi progreso", "Tiene conexión.", "Le escucho. Dejaré de repetir. Dígalo otra vez despacio, o diga una palabra: salud, medicina, cultivo, trabajo, aprender, mapa o alto.", "Atrás",
      "La pantalla principal de Nexus Genesis es solo de audio. La esfera es la presencia de un compañero de voz; no se toca."
    ],
    fr: [
      "Plateforme Kyro Genesis pour l'agriculture, la santé, l'apprentissage, l'emploi, le marché, les cartes, la préparation des prestataires et l'aide guidée de Kyro.",
      "4 pays", "4 corridors", "3 parcours d'apprentissage", "État de l'API en direct", "Aller au contenu principal", "Tapez le mot de passe", "Entrer dans la plateforme", "Niveaux d'utilisateur de démonstration", "Mot de passe requis", "Utilisateur", "Investisseur", "Administrateur",
      "Touchez pour parler à Kyro", "Touchez le micro pour parler à Kyro.", "Autorisez le micro pour parler à Kyro", "Kyro vous écoute", "Kyro ne vous entend pas. Touchez pour reconnecter", "Connexion…",
      "Kyro ne peut pas vous entendre pour le moment. Touchez le micro pour reconnecter.", "Demande d'accès au micro...", "Cette page du navigateur ne peut pas demander le micro. Utilisez HTTPS et un navigateur qui accepte le micro.",
      "La voix s'est arrêtée et n'a pas pu redémarrer seule. Touchez la sphère pour reconnecter la voix.", "La voix de Nexus est connectée et à l'écoute.", "Le micro est actif. Connexion de la voix de Nexus...",
      "Le micro est actif. Reconnexion de la voix de Nexus...", "Le micro est disponible. Cliquez sur Activer le micro pour reconnecter la voix.",
      "Le micro ne s'est pas ouvert correctement. Vérifiez les réglages du navigateur ou de l'appareil, puis réessayez.",
      "Commencer sans compte", "Commande du micro de Kyro", "Choisissez la langue avant de vous connecter",
      "Nexus est au repos et prêt.", "Je vous ai entendu, mais je ne peux pas parler pour le moment. Je continue par écrit.", "L'accès au micro est bloqué.", "La voix n'est pas disponible pour le moment. Écrivez votre demande ci-dessous pendant que l'on peut réessayer le micro.", "Détails de la tâche pour Nexus", "Appuyez sur Entrée pour ajouter ce détail. Maj+Entrée pour une nouvelle ligne.", "Nexus mains libres est actif tant que cette page reste ouverte.", "L'accès au micro est bloqué. Changez l'autorisation dans votre navigateur pour parler à Nexus.", "La voix utilise le micro sécurisé du navigateur avec OpenAI Realtime. Les champs apparaissent seulement quand Nexus ouvre une tâche.", "Choisissez le soutien santé dont vous avez besoin.", "Commencer la saisie", "Choisissez ce qu'il vous faut pour les cultures ou les acheteurs.", "Choisissez ce que Nexus doit vérifier.", "Demandez à Nexus d'expliquer, de planifier ou de lire.", "Choisissez ce que vous voulez revoir.", "Mes progrès", "Vous êtes en ligne.", "Je vous entends. J'arrête de répéter. Redites-le lentement, ou dites un seul mot : santé, médicament, culture, travail, apprendre, carte ou stop.", "Retour",
      "L'accueil de Nexus Genesis est uniquement audio. La sphère représente un compagnon vocal ; elle ne se touche pas."
    ],
    pt: [
      "Plataforma Kyro Genesis para agricultura, saúde, aprendizagem, trabalho, mercado, mapas, preparação de prestadores e ajuda guiada da Kyro.",
      "4 países", "4 corredores", "3 trilhas de aprendizagem", "Estado da API ao vivo", "Pular para o conteúdo principal", "Digite a senha", "Entrar na plataforma", "Níveis de usuário de demonstração", "Senha obrigatória", "Usuário", "Investidor", "Administrador",
      "Toque para falar com a Kyro", "Toque no microfone para falar com a Kyro.", "Permita o microfone para falar com a Kyro", "A Kyro está ouvindo", "A Kyro não consegue ouvir você. Toque para reconectar", "Conectando…",
      "A Kyro não consegue ouvir você agora. Toque no microfone para reconectar.", "Pedindo permissão para usar o microfone...", "Esta página do navegador não pode pedir o microfone. Use HTTPS e um navegador com suporte a microfone.",
      "A voz parou e não conseguiu voltar sozinha. Toque na esfera para reconectar a voz.", "A voz do Nexus está conectada e ouvindo.", "O microfone está ligado. Conectando a voz do Nexus...",
      "O microfone está ligado. Reconectando a voz do Nexus...", "O microfone está disponível. Clique em Ativar microfone para reconectar a voz.",
      "O microfone não abriu corretamente. Verifique as configurações do navegador ou do aparelho e tente de novo.",
      "Começar sem conta", "Controle do microfone da Kyro", "Escolha o idioma antes de entrar",
      "O Nexus está em espera e pronto.", "Eu ouvi você, mas não consigo falar agora. Vou continuar por escrito.", "A permissão do microfone está bloqueada.", "A voz não está disponível agora. Escreva seu pedido abaixo enquanto o microfone pode ser tentado de novo.", "Detalhes da tarefa para o Nexus", "Pressione Enter para adicionar este detalhe. Use Shift+Enter para uma nova linha.", "O Nexus sem as mãos fica ligado enquanto esta página estiver aberta.", "A permissão do microfone está bloqueada. Mude a permissão no navegador para falar com o Nexus.", "A voz usa o microfone seguro do navegador com OpenAI Realtime. Os campos só aparecem depois que o Nexus abre uma tarefa.", "Escolha o apoio de saúde de que precisa.", "Começar o cadastro", "Escolha o que precisa para plantações ou compradores.", "Escolha o que o Nexus deve verificar.", "Peça ao Nexus para explicar, planejar ou ler.", "Escolha o que quer rever.", "Meu progresso", "Você está conectado.", "Estou ouvindo. Vou parar de repetir. Diga de novo devagar, ou diga uma palavra: saúde, remédio, plantação, trabalho, aprender, mapa ou parar.", "Voltar",
      "A tela inicial do Nexus Genesis é só de áudio. A esfera é a presença de um companheiro de voz; não é para tocar."
    ],
    ar: [
      "منصة Kyro Genesis للزراعة والصحة والتعلّم والعمل والسوق والخرائط وجاهزية مقدّمي الخدمة ومساعدة Kyro خطوة بخطوة.",
      "4 دول", "4 ممرات", "3 مسارات تعلّم", "حالة الخدمة الآن", "الانتقال إلى المحتوى الرئيسي", "اكتب كلمة المرور", "دخول المنصة", "مستويات المستخدم التجريبية", "كلمة المرور مطلوبة", "مستخدم", "مستثمر", "مسؤول",
      "اضغط للتحدث مع Kyro", "اضغط على الميكروفون للتحدث مع Kyro.", "اسمح بالميكروفون للتحدث مع Kyro", "‏Kyro يستمع", "‏Kyro لا يسمعك. اضغط لإعادة الاتصال", "جارٍ الاتصال…",
      "لا يستطيع Kyro سماعك الآن. اضغط على الميكروفون لإعادة الاتصال.", "جارٍ طلب إذن الميكروفون...", "لا تستطيع هذه الصفحة طلب الميكروفون. استخدم HTTPS ومتصفحًا يدعم الميكروفون.",
      "توقف الصوت ولم يستطع العودة وحده. اضغط على الكرة لإعادة وصل الصوت.", "صوت Nexus متصل ويستمع.", "الميكروفون يعمل. جارٍ وصل صوت Nexus...",
      "الميكروفون يعمل. جارٍ إعادة وصل صوت Nexus...", "الميكروفون متاح. اضغط على تفعيل الميكروفون لإعادة وصل الصوت.",
      "لم يُفتح الميكروفون بشكل صحيح. تحقق من إعدادات المتصفح أو الجهاز ثم أعد المحاولة.",
      "ابدأ دون حساب", "التحكم بميكروفون Kyro", "اختر اللغة قبل تسجيل الدخول",
      "‏Nexus في وضع الانتظار وجاهز.", "سمعتك، لكني لا أستطيع الكلام الآن. سأكمل كتابةً.", "إذن الميكروفون محظور.", "الصوت غير متاح الآن. اكتب طلبك أدناه، ويمكن إعادة تجربة الميكروفون.", "تفاصيل المهمة لـ Nexus", "اضغط Enter لإضافة هذا التفصيل. استخدم Shift+Enter لسطر جديد.", "‏Nexus بدون يدين يعمل ما دامت هذه الصفحة مفتوحة.", "إذن الميكروفون محظور. غيّر الإذن في متصفحك لتتحدث مع Nexus.", "يستخدم الصوت ميكروفون المتصفح الآمن مع OpenAI Realtime. تظهر الحقول فقط بعد أن يفتح Nexus مهمة.", "اختر دعم الرعاية الذي تحتاجه.", "ابدأ التسجيل", "اختر ما تحتاجه للمحاصيل أو المشترين.", "اختر ما تريد أن يفحصه Nexus.", "اطلب من Nexus أن يشرح أو يخطط أو يقرأ.", "اختر ما تريد مراجعته.", "تقدّمي", "أنت متصل بالإنترنت.", "أسمعك. سأتوقف عن التكرار. قلها مرة أخرى ببطء، أو قل كلمة واحدة: صحة، دواء، محصول، عمل، تعلّم، خريطة، أو توقف.", "رجوع",
      "الشاشة الرئيسية في Nexus Genesis صوتية فقط. الكرة تمثل رفيقًا صوتيًا ولا يمكن الضغط عليها."
    ],
    sw: [
      "Jukwaa la Kyro Genesis kwa kilimo, afya, kujifunza, ajira, soko, ramani, utayari wa watoa huduma na msaada wa Kyro hatua kwa hatua.",
      "Nchi 4", "Njia 4 kuu", "Mikondo 3 ya kujifunza", "Hali ya mfumo sasa", "Ruka hadi maudhui makuu", "Andika nenosiri", "Ingia kwenye jukwaa", "Viwango vya watumiaji wa majaribio", "Nenosiri linahitajika", "Mtumiaji", "Mwekezaji", "Msimamizi",
      "Gusa uongee na Kyro", "Gusa maikrofoni uongee na Kyro.", "Ruhusu maikrofoni uongee na Kyro", "Kyro anasikiliza", "Kyro hakusikii. Gusa uunganishe tena", "Inaunganisha…",
      "Kyro hawezi kukusikia sasa. Gusa maikrofoni uunganishe tena.", "Inaomba ruhusa ya maikrofoni...", "Ukurasa huu hauwezi kuomba maikrofoni. Tumia HTTPS na kivinjari kinachokubali maikrofoni.",
      "Sauti ilisimama na haikuweza kuanza yenyewe. Gusa duara uunganishe sauti tena.", "Sauti ya Nexus imeunganishwa na inasikiliza.", "Maikrofoni imewaka. Inaunganisha sauti ya Nexus...",
      "Maikrofoni imewaka. Inaunganisha tena sauti ya Nexus...", "Maikrofoni inapatikana. Bofya Washa maikrofoni uunganishe sauti tena.",
      "Maikrofoni haikufunguka vizuri. Angalia mipangilio ya kivinjari au kifaa, kisha ujaribu tena.",
      "Anza bila akaunti", "Kidhibiti cha maikrofoni ya Kyro", "Chagua lugha kabla ya kuingia",
      "Nexus inasubiri na iko tayari.", "Nimekusikia, lakini siwezi kuongea sasa. Nitaendelea kwa maandishi.", "Ruhusa ya maikrofoni imezuiwa.", "Sauti haipatikani sasa. Andika ombi lako hapa chini wakati maikrofoni inaweza kujaribiwa tena.", "Maelezo ya kazi kwa Nexus", "Bonyeza Enter kuongeza maelezo haya. Tumia Shift+Enter kwa mstari mpya.", "Nexus bila mikono imewashwa wakati ukurasa huu umefunguliwa.", "Ruhusa ya maikrofoni imezuiwa. Badilisha ruhusa kwenye kivinjari chako ili uongee na Nexus.", "Sauti hutumia maikrofoni salama ya kivinjari na OpenAI Realtime. Sehemu za kujaza huonekana tu baada ya Nexus kufungua kazi.", "Chagua msaada wa huduma unaohitaji.", "Anza usajili", "Chagua unachohitaji kwa mazao au wanunuzi.", "Chagua unachotaka Nexus ikague.", "Muulize Nexus aeleze, apange au asome.", "Chagua unachotaka kupitia.", "Maendeleo yangu", "Uko mtandaoni.", "Nakusikia. Nitaacha kurudia. Sema tena polepole, au sema neno moja: afya, dawa, zao, kazi, kujifunza, ramani, au simama.", "Rudi",
      "Ukurasa wa mwanzo wa Nexus Genesis ni wa sauti tu. Duara ni mwenzako wa sauti; haliguswi."
    ],
    ha: [
      "Dandalin Kyro Genesis na noma, lafiya, koyo, aiki, kasuwa, taswira, shirin masu ba da sabis da taimakon Kyro mataki-mataki.",
      "Ƙasashe 4", "Hanyoyi 4", "Hanyoyin koyo 3", "Yanayin tsarin yanzu", "Tsallaka zuwa babban abun ciki", "Rubuta kalmar sirri", "Shiga dandali", "Matakan masu amfani na gwaji", "Ana buƙatar kalmar sirri", "Mai amfani", "Mai zuba jari", "Mai gudanarwa",
      "Taɓa don yin magana da Kyro", "Taɓa makirufo don yin magana da Kyro.", "Ba da izinin makirufo don yin magana da Kyro", "Kyro yana sauraro", "Kyro ba ya jin ka. Taɓa don sake haɗawa", "Ana haɗawa…",
      "Kyro ba zai iya jin ka yanzu ba. Taɓa makirufo don sake haɗawa.", "Ana neman izinin makirufo...", "Wannan shafin ba zai iya neman makirufo ba. Yi amfani da HTTPS da burauza mai tallafawa makirufo.",
      "Muryar ta tsaya kuma ba ta iya farawa da kanta ba. Taɓa ƙwallon don sake haɗa murya.", "An haɗa muryar Nexus kuma tana sauraro.", "Makirufo yana aiki. Ana haɗa muryar Nexus...",
      "Makirufo yana aiki. Ana sake haɗa muryar Nexus...", "Ana iya amfani da makirufo. Danna Kunna makirufo don sake haɗa murya.",
      "Makirufo bai buɗe daidai ba. Duba saitin burauza ko na'ura, sannan ka sake gwadawa.",
      "Fara ba tare da asusu ba", "Sarrafa makirufon Kyro", "Zaɓi harshe kafin shiga",
      "Nexus yana jira kuma a shirye.", "Na ji ka, amma ba zan iya magana yanzu ba. Zan ci gaba a rubuce.", "An toshe izinin makirufo.", "Ba a samun murya yanzu. Rubuta buƙatarka a ƙasa yayin da za a iya sake gwada makirufo.", "Bayanin aikin don Nexus", "Danna Enter don ƙara wannan bayani. Yi amfani da Shift+Enter don sabon layi.", "Nexus ba tare da hannu ba yana aiki muddin wannan shafin yana buɗe.", "An toshe izinin makirufo. Canza izinin a burauzarka don yin magana da Nexus.", "Murya tana amfani da amintaccen makirufo na burauza tare da OpenAI Realtime. Wuraren cikawa suna bayyana ne kawai bayan Nexus ya buɗe aiki.", "Zaɓi tallafin kulawa da kake buƙata.", "Fara rajista", "Zaɓi abin da kake buƙata don amfanin gona ko masu saye.", "Zaɓi abin da kake so Nexus ya duba.", "Ka ce wa Nexus ya yi bayani, ya tsara, ko ya karanta.", "Zaɓi abin da kake son dubawa.", "Ci gabana", "Kana kan layi.", "Ina jinka. Zan daina maimaitawa. Ka sake faɗa a hankali, ko ka faɗi kalma ɗaya: lafiya, magani, amfanin gona, aiki, koyo, taswira, ko tsaya.", "Koma baya",
      "Shafin farko na Nexus Genesis na murya ne kawai. Ƙwallon alama ce ta abokin murya; ba a taɓa shi."
    ],
    am: [
      "የKyro Genesis መድረክ ለግብርና፣ ለጤና፣ ለትምህርት፣ ለሥራ፣ ለገበያ፣ ለካርታ፣ ለአገልግሎት ሰጪዎች ዝግጁነት እና በKyro ደረጃ በደረጃ እገዛ።",
      "4 አገሮች", "4 መስመሮች", "3 የመማሪያ ዘርፎች", "የአሁኑ የሥርዓት ሁኔታ", "ወደ ዋናው ይዘት ይለፉ", "የይለፍ ቃል ይጻፉ", "ወደ መድረኩ ይግቡ", "የሙከራ ተጠቃሚ ደረጃዎች", "የይለፍ ቃል ያስፈልጋል", "ተጠቃሚ", "ባለሀብት", "አስተዳዳሪ",
      "ከKyro ጋር ለማውራት ይንኩ", "ከKyro ጋር ለማውራት ማይክሮፎኑን ይንኩ።", "ከKyro ጋር ለማውራት ማይክሮፎኑን ይፍቀዱ", "Kyro እያዳመጠ ነው", "Kyro አይሰማዎትም። እንደገና ለማገናኘት ይንኩ", "በማገናኘት ላይ…",
      "Kyro አሁን ሊሰማዎ አይችልም። እንደገና ለማገናኘት ማይክሮፎኑን ይንኩ።", "የማይክሮፎን ፈቃድ እየተጠየቀ ነው...", "ይህ ገጽ ማይክሮፎን መጠየቅ አይችልም። HTTPS እና ማይክሮፎን የሚደግፍ አሳሽ ይጠቀሙ።",
      "ድምፁ ቆሞ በራሱ መጀመር አልቻለም። ድምፁን እንደገና ለማገናኘት ክቡን ይንኩ።", "የNexus ድምፅ ተገናኝቶ እያዳመጠ ነው።", "ማይክሮፎኑ እየሠራ ነው። የNexus ድምፅ በመገናኘት ላይ...",
      "ማይክሮፎኑ እየሠራ ነው። የNexus ድምፅ እንደገና በመገናኘት ላይ...", "ማይክሮፎኑ ይገኛል። ድምፁን እንደገና ለማገናኘት ማይክሮፎን አንቃ የሚለውን ይጫኑ።",
      "ማይክሮፎኑ በትክክል አልተከፈተም። የአሳሹን ወይም የመሣሪያውን ቅንብር አይተው እንደገና ይሞክሩ።",
      "ያለ መለያ ይጀምሩ", "የKyro ማይክሮፎን መቆጣጠሪያ", "ከመግባትዎ በፊት ቋንቋ ይምረጡ",
      "Nexus በመጠባበቅ ላይ ነው፤ ዝግጁ ነው።", "ሰምቼዎታለሁ፣ ግን አሁን መናገር አልችልም። በጽሑፍ እቀጥላለሁ።", "የማይክሮፎን ፈቃድ ታግዷል።", "ድምፅ አሁን አይገኝም። ማይክሮፎኑን እንደገና መሞከር እስከሚቻል ድረስ ጥያቄዎን ከታች ይጻፉ።", "የሥራው ዝርዝር ለNexus", "ይህን ዝርዝር ለመጨመር Enter ይጫኑ። ለአዲስ መስመር Shift+Enter ይጠቀሙ።", "ይህ ገጽ ክፍት እስከሆነ ድረስ እጅ የማያስፈልገው Nexus በርቷል።", "የማይክሮፎን ፈቃድ ታግዷል። ከNexus ጋር ለማውራት በአሳሽዎ ውስጥ ፈቃዱን ይቀይሩ።", "ድምፅ የአሳሹን ደህንነቱ የተጠበቀ ማይክሮፎን ከOpenAI Realtime ጋር ይጠቀማል። የመሙያ ቦታዎች የሚታዩት Nexus ሥራ ከከፈተ በኋላ ብቻ ነው።", "የሚፈልጉትን የእንክብካቤ ድጋፍ ይምረጡ።", "ምዝገባ ጀምር", "ለሰብል ወይም ለገዢዎች የሚፈልጉትን ይምረጡ።", "Nexus እንዲያረጋግጥ የሚፈልጉትን ይምረጡ።", "Nexus እንዲያብራራ፣ እንዲያቅድ ወይም እንዲያነብ ይጠይቁ።", "መገምገም የሚፈልጉትን ይምረጡ።", "የእኔ እድገት", "መስመር ላይ ነዎት።", "እየሰማሁዎት ነው። መድገም አቆማለሁ። ቀስ ብለው እንደገና ይናገሩ፣ ወይም አንድ ቃል ይበሉ፦ ጤና፣ መድኃኒት፣ ሰብል፣ ሥራ፣ ትምህርት፣ ካርታ ወይም አቁም።", "ተመለስ",
      "የNexus Genesis መነሻ ገጽ በድምፅ ብቻ ነው። ክቡ የድምፅ አጋርን ይወክላል፤ አይነካም።"
    ],
    yo: [
      "Pẹpẹ Kyro Genesis fún iṣẹ́ àgbẹ̀, ìlera, ẹ̀kọ́, iṣẹ́, ọjà, àwòrán ilẹ̀, ìmúrasílẹ̀ àwọn olùpèsè àti ìrànlọ́wọ́ Kyro ní ìgbésẹ̀ kọ̀ọ̀kan.",
      "Orílẹ̀-èdè 4", "Ọ̀nà 4", "Ipa ẹ̀kọ́ 3", "Ipò ètò nísinsìnyí", "Fò lọ sí àkóónú pàtàkì", "Tẹ ọ̀rọ̀ìpamọ́", "Wọlé sí pẹpẹ", "Ipele àwọn olùlò àpẹẹrẹ", "A nílò ọ̀rọ̀ìpamọ́", "Olùlò", "Olùdókòwò", "Alábòójútó",
      "Tẹ láti bá Kyro sọ̀rọ̀", "Tẹ gbohùngbohùn láti bá Kyro sọ̀rọ̀.", "Fàyè gba gbohùngbohùn láti bá Kyro sọ̀rọ̀", "Kyro ń gbọ́", "Kyro kò gbọ́ ọ. Tẹ láti tún so pọ̀", "Ó ń so pọ̀…",
      "Kyro kò lè gbọ́ ọ báyìí. Tẹ gbohùngbohùn láti tún so pọ̀.", "À ń béèrè àṣẹ gbohùngbohùn...", "Ojúewé yìí kò lè béèrè gbohùngbohùn. Lo HTTPS àti aṣàwákiri tí ó ní gbohùngbohùn.",
      "Ohùn dúró, kò sì lè bẹ̀rẹ̀ fúnra rẹ̀. Tẹ òrùka náà láti tún so ohùn pọ̀.", "Ohùn Nexus ti so pọ̀, ó sì ń gbọ́.", "Gbohùngbohùn ń ṣiṣẹ́. À ń so ohùn Nexus pọ̀...",
      "Gbohùngbohùn ń ṣiṣẹ́. À ń tún ohùn Nexus so pọ̀...", "Gbohùngbohùn wà. Tẹ Tan gbohùngbohùn láti tún so ohùn pọ̀.",
      "Gbohùngbohùn kò ṣí dáadáa. Yẹ ètò aṣàwákiri tàbí ẹ̀rọ wò, kí o tún gbìyànjú.",
      "Bẹ̀rẹ̀ láìsí àkántì", "Ìṣàkóso gbohùngbohùn Kyro", "Yan èdè kí o tó wọlé",
      "Nexus ń dúró, ó sì ti ṣetán.", "Mo gbọ́ ọ, ṣùgbọ́n mi ò lè sọ̀rọ̀ báyìí. Màá tẹ̀síwájú ní kíkọ.", "A ti dí àṣẹ gbohùngbohùn.", "Ohùn kò sí báyìí. Kọ ìbéèrè rẹ sísàlẹ̀ nígbà tí a ṣì lè tún gbohùngbohùn gbìyànjú.", "Àlàyé iṣẹ́ fún Nexus", "Tẹ Enter láti fi àlàyé yìí kún un. Lo Shift+Enter fún ìlà tuntun.", "Nexus láìlo ọwọ́ ti tan nígbà tí ojúewé yìí bá ṣì ṣí.", "A ti dí àṣẹ gbohùngbohùn. Yí àṣẹ náà padà nínú aṣàwákiri rẹ láti bá Nexus sọ̀rọ̀.", "Ohùn ń lo gbohùngbohùn aṣàwákiri tó ní ààbò pẹ̀lú OpenAI Realtime. Àyè kíkún máa ń hàn lẹ́yìn tí Nexus bá ṣí iṣẹ́ nìkan.", "Yan ìrànlọ́wọ́ ìtọ́jú tí o nílò.", "Bẹ̀rẹ̀ ìforúkọsílẹ̀", "Yan ohun tí o nílò fún irè tàbí olùrà.", "Yan ohun tí o fẹ́ kí Nexus yẹ̀wò.", "Ní kí Nexus ṣàlàyé, ṣètò, tàbí kà.", "Yan ohun tí o fẹ́ tún wò.", "Ìtẹ̀síwájú mi", "O wà lórí ayélujára.", "Mo gbọ́ ọ. Màá dẹ́kun àtúnsọ. Tún sọ ọ́ díẹ̀díẹ̀, tàbí sọ ọ̀rọ̀ kan: ìlera, oògùn, irè, iṣẹ́, ẹ̀kọ́, àwòrán ilẹ̀, tàbí dúró.", "Padà",
      "Ojúewé ìbẹ̀rẹ̀ Nexus Genesis jẹ́ ohùn nìkan. Òrùka náà dúró fún alábàárìn olóhùn; a kì í tẹ̀ ẹ́."
    ],
    ig: [
      "Ikpo okwu Kyro Genesis maka ọrụ ugbo, ahụike, mmụta, ọrụ, ahịa, maapụ, nkwadebe ndị na-enye ọrụ na enyemaka Kyro nzọụkwụ na nzọụkwụ.",
      "Mba 4", "Ụzọ 4", "Ụzọ mmụta 3", "Ọnọdụ usoro ugbu a", "Wụga n'ọdịnaya bụ isi", "Dee paswọọdụ", "Banye n'ikpo okwu", "Ọkwa ndị ọrụ nnwale", "A chọrọ paswọọdụ", "Onye ọrụ", "Onye ntinye ego", "Onye nchịkwa",
      "Pịa ka gị na Kyro kwurịta", "Pịa igwe okwu ka gị na Kyro kwurịta.", "Kwe ka eji igwe okwu gị na Kyro kwurịta", "Kyro na-ege ntị", "Kyro anụghị gị. Pịa iji jikọọ ọzọ", "Na-ejikọ…",
      "Kyro enweghị ike ịnụ gị ugbu a. Pịa igwe okwu iji jikọọ ọzọ.", "Na-arịọ ikike igwe okwu...", "Ibe a enweghị ike ịrịọ igwe okwu. Jiri HTTPS na ihe nchọgharị nwere igwe okwu.",
      "Olu kwụsịrị, o nweghịkwa ike ịmalite n'onwe ya. Pịa okirikiri ahụ iji jikọọ olu ọzọ.", "Ejikọtala olu Nexus, ọ na-ege ntị.", "Igwe okwu na-arụ ọrụ. Na-ejikọ olu Nexus...",
      "Igwe okwu na-arụ ọrụ. Na-ejikọghachi olu Nexus...", "Igwe okwu dị. Pịa Gbanye igwe okwu iji jikọọ olu ọzọ.",
      "Igwe okwu emepeghị nke ọma. Lelee ntọala ihe nchọgharị ma ọ bụ ngwaọrụ, wee nwaa ọzọ.",
      "Malite na-enweghị akaụntụ", "Njikwa igwe okwu Kyro", "Họrọ asụsụ tupu ịbanye",
      "Nexus na-eche, ọ dịkwa njikere.", "Anụrụ m gị, ma enweghị m ike ikwu okwu ugbu a. Aga m aga n'ihu n'ide ihe.", "Egbochiri ikike igwe okwu.", "Olu adịghị ugbu a. Dee arịrịọ gị n'okpuru ka a ka nwere ike ịnwale igwe okwu ọzọ.", "Nkọwa ọrụ maka Nexus", "Pịa Enter iji tinye nkọwa a. Jiri Shift+Enter maka ahịrị ọhụrụ.", "Nexus na-ejighị aka na-arụ ọrụ mgbe ibe a ghere oghe.", "Egbochiri ikike igwe okwu. Gbanwee ikike ahụ n'ihe nchọgharị gị ka gị na Nexus kwurịta.", "Olu na-eji igwe okwu ihe nchọgharị echedoro ya na OpenAI Realtime. Oghere ndejupụta na-apụta naanị mgbe Nexus mepere ọrụ.", "Họrọ nkwado nlekọta ịchọrọ.", "Malite ndebanye", "Họrọ ihe ịchọrọ maka ihe ọkụkụ ma ọ bụ ndị na-azụ.", "Họrọ ihe ịchọrọ ka Nexus lelee.", "Gwa Nexus ka ọ kọwaa, hazie, ma ọ bụ gụọ.", "Họrọ ihe ịchọrọ ileghachi anya.", "Ọganihu m", "Ị nọ n'ịntanetị.", "Ana m anụ gị. Aga m akwụsị ikwughachi. Kwuo ya ọzọ nwayọọ, ma ọ bụ kwuo otu okwu: ahụike, ọgwụ, ihe ọkụkụ, ọrụ, mmụta, maapụ, ma ọ bụ kwụsị.", "Laghachi",
      "Ibe mbụ Nexus Genesis bụ naanị olu. Okirikiri ahụ na-anọchite onye enyi olu; anaghị apị ya."
    ]
  };
  const words = {};
  for (const [language, list] of Object.entries(THEIRS)) words[language] = Object.fromEntries(ENGLISH.map((english, index) => [english, list[index]]));
  words.ENGLISH = ENGLISH;
  words.counts = Object.fromEntries(Object.entries(THEIRS).map(([language, list]) => [language, list.length]));
  if (typeof module === "object" && module.exports) module.exports = words;
  else root.KyroShellWords = words;
})(typeof window !== "undefined" ? window : globalThis);
