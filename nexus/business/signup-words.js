"use strict";

// The words of the business sign-up form (signup.js) in the ten languages. The eight questions themselves are the ones Kyro already asks (public/kyro-intake-forms.js "frontDeskSetup").
// The words other than English are a first draft: a native speaker should read them.

const WORDS = Object.freeze({
  en: {
    language: "English", title: "Set up your business front desk", intro: "Fill this in once. Your customers get answers on your own chat page, and their messages come to your email.",
    businessName: "Business name", yourName: "Your name", email: "Your email (messages come here)", about: "About your business", plan: "Choose your plan",
    chat: "Web chat: $29 a month", starter: "Phone and web chat, 100 phone minutes: $99 a month", business: "Phone and web chat, 500 phone minutes: $249 a month", pro: "Phone and web chat, 1,500 phone minutes: $499 a month",
    extra: "Extra phone minutes are $0.35 each. We connect your phone number within 2 business days.",
    free: "I am a chamber of commerce member: my first 30 days are free. My card is needed; nothing is charged until day 31.", chamber: "Name of your chamber (only for the free month)",
    agree: "Keep these details and show my answers to my customers. My plan renews every month until I cancel. I can cancel any time from the link in my welcome email.",
    pay: "Continue to payment", secure: "You pay on Stripe's secure page.", optional: "(you may leave this empty)",
    missing: "Please fill in the boxes marked below and tick the agreement.", used: "We could not start with that email. Please write to koachlearn@gmail.com.", closed: "Sign-up is not open yet. Please write to koachlearn@gmail.com.", again: "That did not work. Please try again in a moment.", slow: "Too many tries. Please wait a while and try again.",
    doneTitle: "You are set up", doneLink: "Your chat page for customers:", doneEmail: "We sent this to your email. Customer messages will arrive there.", donePhone: "We will connect your business phone number within 2 business days and email it to you.", waiting: "Your payment is still being checked. We will email you when your page is ready.",
    inbox: "Customer messages will arrive at this email address.",
    welcome: b => `${b} is ready`, change: "To change your answers, open this private link. Keep it to yourself:", answersTitle: "Change your answers", answersIntro: "Change anything below and save. Customers see the new answers right away. Empty a box to remove that answer.", answersSave: "Save my answers", answersSaved: "Saved. Customers now see your new answers.", cancelLine: "To cancel your plan:", cancelTitle: "Cancel your plan", cancelAsk: "Your plan stays on until the end of the period you have paid for, then stops. Nothing more is charged.", cancelButton: "Yes, cancel my plan", cancelled: "Your plan is cancelled. It stays on until the end of the current period."
  },
  es: {
    language: "Español", title: "Configure la recepción de su negocio", intro: "Llene esto una sola vez. Sus clientes reciben respuestas en su propia página de chat, y sus mensajes llegan a su correo.",
    businessName: "Nombre del negocio", yourName: "Su nombre", email: "Su correo (aquí llegan los mensajes)", about: "Sobre su negocio", plan: "Elija su plan",
    chat: "Chat web: $29 al mes", starter: "Teléfono y chat, 100 minutos de teléfono: $99 al mes", business: "Teléfono y chat, 500 minutos de teléfono: $249 al mes", pro: "Teléfono y chat, 1,500 minutos de teléfono: $499 al mes",
    extra: "Cada minuto adicional cuesta $0.35. Conectamos su número en 2 días hábiles.",
    free: "Soy miembro de una cámara de comercio: mis primeros 30 días son gratis. Se necesita mi tarjeta; no se cobra nada hasta el día 31.", chamber: "Nombre de su cámara (solo para el mes gratis)",
    agree: "Guarden estos datos y muestren mis respuestas a mis clientes. Mi plan se renueva cada mes hasta que yo lo cancele. Puedo cancelarlo cuando quiera con el enlace del correo de bienvenida.",
    pay: "Continuar al pago", secure: "Usted paga en la página segura de Stripe.", optional: "(puede dejarlo vacío)",
    missing: "Llene las casillas marcadas y acepte las condiciones.", used: "No pudimos empezar con ese correo. Escriba a koachlearn@gmail.com.", closed: "La inscripción aún no está abierta. Escriba a koachlearn@gmail.com.", again: "No funcionó. Intente de nuevo en un momento.", slow: "Demasiados intentos. Espere un rato e intente de nuevo.",
    doneTitle: "Todo listo", doneLink: "Su página de chat para clientes:", doneEmail: "Le enviamos esto por correo. Los mensajes de sus clientes llegarán allí.", donePhone: "Conectaremos el número de teléfono de su negocio en 2 días hábiles y se lo enviaremos.", waiting: "Todavía estamos verificando su pago. Le escribiremos cuando su página esté lista.",
    inbox: "Los mensajes de sus clientes llegarán a este correo.",
    welcome: b => `${b} está listo`, change: "Para cambiar sus respuestas, abra este enlace privado. No lo comparta:", answersTitle: "Cambie sus respuestas", answersIntro: "Cambie lo que quiera abajo y guarde. Los clientes ven las respuestas nuevas enseguida. Deje vacía una casilla para quitar esa respuesta.", answersSave: "Guardar mis respuestas", answersSaved: "Guardado. Los clientes ya ven sus respuestas nuevas.", cancelLine: "Para cancelar su plan:", cancelTitle: "Cancelar su plan", cancelAsk: "Su plan sigue hasta el final del período que ya pagó y luego termina. No se cobra nada más.", cancelButton: "Sí, cancelar mi plan", cancelled: "Su plan está cancelado. Sigue activo hasta el final del período actual."
  },
  fr: {
    language: "Français", title: "Installez l'accueil de votre entreprise", intro: "Remplissez ceci une seule fois. Vos clients reçoivent des réponses sur votre page de discussion, et leurs messages arrivent dans votre e-mail.",
    businessName: "Nom de l'entreprise", yourName: "Votre nom", email: "Votre e-mail (les messages arrivent ici)", about: "Votre entreprise", plan: "Choisissez votre formule",
    chat: "Discussion web : 29 $ par mois", starter: "Téléphone et discussion, 100 minutes : 99 $ par mois", business: "Téléphone et discussion, 500 minutes : 249 $ par mois", pro: "Téléphone et discussion, 1 500 minutes : 499 $ par mois",
    extra: "Chaque minute en plus coûte 0,35 $. Nous branchons votre numéro sous 2 jours ouvrés.",
    free: "Je suis membre d'une chambre de commerce : mes 30 premiers jours sont gratuits. Ma carte est nécessaire ; rien n'est débité avant le 31e jour.", chamber: "Nom de votre chambre (seulement pour le mois gratuit)",
    agree: "Gardez ces informations et montrez mes réponses à mes clients. Ma formule se renouvelle chaque mois jusqu'à ce que je l'annule. Je peux l'annuler à tout moment avec le lien de l'e-mail de bienvenue.",
    pay: "Continuer vers le paiement", secure: "Vous payez sur la page sécurisée de Stripe.", optional: "(vous pouvez laisser vide)",
    missing: "Remplissez les cases indiquées et cochez votre accord.", used: "Impossible de commencer avec cet e-mail. Écrivez à koachlearn@gmail.com.", closed: "L'inscription n'est pas encore ouverte. Écrivez à koachlearn@gmail.com.", again: "Cela n'a pas marché. Réessayez dans un instant.", slow: "Trop d'essais. Attendez un peu puis réessayez.",
    doneTitle: "C'est prêt", doneLink: "Votre page de discussion pour les clients :", doneEmail: "Nous vous l'avons envoyée par e-mail. Les messages des clients y arriveront.", donePhone: "Nous brancherons le numéro de votre entreprise sous 2 jours ouvrés et vous l'enverrons.", waiting: "Votre paiement est encore en cours de vérification. Nous vous écrirons quand votre page sera prête.",
    inbox: "Les messages de vos clients arriveront à cette adresse e-mail.",
    welcome: b => `${b} est prêt`, change: "Pour changer vos réponses, ouvrez ce lien privé. Ne le partagez pas :", answersTitle: "Changez vos réponses", answersIntro: "Modifiez ce que vous voulez ci-dessous et enregistrez. Les clients voient les nouvelles réponses tout de suite. Videz une case pour retirer la réponse.", answersSave: "Enregistrer mes réponses", answersSaved: "Enregistré. Les clients voient maintenant vos nouvelles réponses.", cancelLine: "Pour annuler votre formule :", cancelTitle: "Annuler votre formule", cancelAsk: "Votre formule continue jusqu'à la fin de la période payée, puis s'arrête. Rien d'autre n'est prélevé.", cancelButton: "Oui, annuler ma formule", cancelled: "Votre formule est annulée. Elle reste active jusqu'à la fin de la période en cours."
  },
  pt: {
    language: "Português", title: "Monte a recepção do seu negócio", intro: "Preencha isto uma só vez. Os seus clientes recebem respostas na sua página de conversa, e as mensagens chegam ao seu e-mail.",
    businessName: "Nome do negócio", yourName: "O seu nome", email: "O seu e-mail (as mensagens chegam aqui)", about: "Sobre o seu negócio", plan: "Escolha o seu plano",
    chat: "Conversa na web: $29 por mês", starter: "Telefone e conversa, 100 minutos: $99 por mês", business: "Telefone e conversa, 500 minutos: $249 por mês", pro: "Telefone e conversa, 1.500 minutos: $499 por mês",
    extra: "Cada minuto extra custa $0,35. Ligamos o seu número em 2 dias úteis.",
    free: "Sou membro de uma câmara de comércio: os meus primeiros 30 dias são grátis. É preciso o meu cartão; nada é cobrado antes do dia 31.", chamber: "Nome da sua câmara (só para o mês grátis)",
    agree: "Guardem estes dados e mostrem as minhas respostas aos meus clientes. O meu plano renova-se todos os meses até eu cancelar. Posso cancelar quando quiser pela ligação no e-mail de boas-vindas.",
    pay: "Continuar para o pagamento", secure: "O pagamento é feito na página segura da Stripe.", optional: "(pode deixar vazio)",
    missing: "Preencha as caixas indicadas e aceite as condições.", used: "Não foi possível começar com esse e-mail. Escreva para koachlearn@gmail.com.", closed: "A inscrição ainda não está aberta. Escreva para koachlearn@gmail.com.", again: "Não funcionou. Tente de novo dentro de instantes.", slow: "Demasiadas tentativas. Espere um pouco e tente de novo.",
    doneTitle: "Está tudo pronto", doneLink: "A sua página de conversa para clientes:", doneEmail: "Enviámos isto para o seu e-mail. As mensagens dos clientes chegam lá.", donePhone: "Ligaremos o número de telefone do seu negócio em 2 dias úteis e enviaremos para si.", waiting: "O pagamento ainda está a ser verificado. Escreveremos quando a sua página estiver pronta.",
    inbox: "As mensagens dos clientes chegam a este e-mail.",
    welcome: b => `${b} está pronto`, change: "Para mudar as respostas, abra esta ligação privada. Não a partilhe:", answersTitle: "Mude as suas respostas", answersIntro: "Mude o que quiser abaixo e guarde. Os clientes veem logo as respostas novas. Deixe uma caixa vazia para retirar essa resposta.", answersSave: "Guardar as minhas respostas", answersSaved: "Guardado. Os clientes já veem as suas respostas novas.", cancelLine: "Para cancelar o plano:", cancelTitle: "Cancelar o seu plano", cancelAsk: "O plano continua até ao fim do período já pago e depois termina. Não é cobrado mais nada.", cancelButton: "Sim, cancelar o meu plano", cancelled: "O plano foi cancelado. Continua ativo até ao fim do período atual."
  },
  sw: {
    language: "Kiswahili", title: "Weka mapokezi ya biashara yako", intro: "Jaza hapa mara moja tu. Wateja wako watapata majibu kwenye ukurasa wako wa mazungumzo, na ujumbe wao utafika kwenye barua pepe yako.",
    businessName: "Jina la biashara", yourName: "Jina lako", email: "Barua pepe yako (ujumbe unafika hapa)", about: "Kuhusu biashara yako", plan: "Chagua mpango wako",
    chat: "Mazungumzo ya wavuti: $29 kwa mwezi", starter: "Simu na mazungumzo, dakika 100 za simu: $99 kwa mwezi", business: "Simu na mazungumzo, dakika 500 za simu: $249 kwa mwezi", pro: "Simu na mazungumzo, dakika 1,500 za simu: $499 kwa mwezi",
    extra: "Kila dakika ya ziada ni $0.35. Tunaunganisha nambari yako ndani ya siku 2 za kazi.",
    free: "Mimi ni mwanachama wa chemba ya biashara: siku zangu 30 za kwanza ni bure. Kadi yangu inahitajika; hakuna malipo hadi siku ya 31.", chamber: "Jina la chemba yako (kwa mwezi wa bure tu)",
    agree: "Hifadhini taarifa hizi na muwaonyeshe wateja wangu majibu yangu. Mpango wangu unaendelea kila mwezi hadi nitakapousitisha. Ninaweza kuusitisha wakati wowote kwa kiungo kilicho kwenye barua ya kukaribishwa.",
    pay: "Endelea kulipa", secure: "Unalipa kwenye ukurasa salama wa Stripe.", optional: "(unaweza kuacha wazi)",
    missing: "Jaza visanduku vilivyoonyeshwa na ukubali masharti.", used: "Hatukuweza kuanza kwa barua pepe hiyo. Andika kwa koachlearn@gmail.com.", closed: "Usajili bado haujafunguliwa. Andika kwa koachlearn@gmail.com.", again: "Haikufanikiwa. Jaribu tena baada ya muda mfupi.", slow: "Umejaribu mara nyingi mno. Subiri kidogo kisha ujaribu tena.",
    doneTitle: "Uko tayari", doneLink: "Ukurasa wako wa mazungumzo kwa wateja:", doneEmail: "Tumekutumia haya kwa barua pepe. Ujumbe wa wateja utafika huko.", donePhone: "Tutaunganisha nambari ya simu ya biashara yako ndani ya siku 2 za kazi na kukutumia.", waiting: "Malipo yako bado yanakaguliwa. Tutakutumia barua pepe ukurasa wako ukiwa tayari.",
    inbox: "Ujumbe wa wateja utafika kwenye barua pepe hii.",
    welcome: b => `${b} iko tayari`, change: "Ili kubadilisha majibu yako, fungua kiungo hiki cha siri. Usimpe mtu mwingine:", answersTitle: "Badilisha majibu yako", answersIntro: "Badilisha chochote hapa chini kisha uhifadhi. Wateja wanaona majibu mapya mara moja. Acha kisanduku wazi ili kuondoa jibu hilo.", answersSave: "Hifadhi majibu yangu", answersSaved: "Imehifadhiwa. Sasa wateja wanaona majibu yako mapya.", cancelLine: "Ili kusitisha mpango wako:", cancelTitle: "Sitisha mpango wako", cancelAsk: "Mpango wako unaendelea hadi mwisho wa kipindi ulicholipia, kisha unakoma. Hutatozwa zaidi.", cancelButton: "Ndiyo, sitisha mpango wangu", cancelled: "Mpango wako umesitishwa. Unaendelea hadi mwisho wa kipindi hiki."
  },
  ha: {
    language: "Hausa", title: "Kafa teburin tarbar kasuwancinka", intro: "Ka cika wannan sau ɗaya. Abokan cinikinka za su sami amsoshi a shafin hirarka, kuma saƙonninsu za su zo imel ɗinka.",
    businessName: "Sunan kasuwanci", yourName: "Sunanka", email: "Imel ɗinka (saƙonni na zuwa nan)", about: "Game da kasuwancinka", plan: "Zaɓi tsarin biyanka",
    chat: "Hirar yanar gizo: $29 a wata", starter: "Waya da hira, mintuna 100 na waya: $99 a wata", business: "Waya da hira, mintuna 500 na waya: $249 a wata", pro: "Waya da hira, mintuna 1,500 na waya: $499 a wata",
    extra: "Kowane ƙarin minti $0.35 ne. Muna haɗa lambarka cikin kwanakin aiki 2.",
    free: "Ni memba ne na ƙungiyar kasuwanci: kwanaki 30 na farko kyauta ne. Ana buƙatar katina; ba za a cire kuɗi ba sai rana ta 31.", chamber: "Sunan ƙungiyarka (don watan kyauta kawai)",
    agree: "Ku ajiye waɗannan bayanai ku nuna wa abokan cinikina amsoshina. Tsarina yana sabuntawa kowane wata har sai na soke shi. Zan iya sokewa kowane lokaci ta hanyar da ke cikin imel ɗin maraba.",
    pay: "Ci gaba zuwa biya", secure: "Kana biya a shafin Stripe mai tsaro.", optional: "(za ka iya bari fanko)",
    missing: "Ka cika akwatunan da aka nuna kuma ka amince.", used: "Ba mu iya farawa da wannan imel ba. Ka rubuta zuwa koachlearn@gmail.com.", closed: "Ba a buɗe rajista tukuna ba. Ka rubuta zuwa koachlearn@gmail.com.", again: "Bai yi aiki ba. Ka sake gwadawa nan gaba kaɗan.", slow: "An gwada sau da yawa. Ka jira kaɗan ka sake gwadawa.",
    doneTitle: "An gama kafawa", doneLink: "Shafin hirarka na abokan ciniki:", doneEmail: "Mun aika maka wannan ta imel. Saƙonnin abokan ciniki za su zo can.", donePhone: "Za mu haɗa lambar wayar kasuwancinka cikin kwanakin aiki 2 mu aiko maka.", waiting: "Har yanzu ana duba biyanka. Za mu aiko imel idan shafinka ya shirya.",
    inbox: "Saƙonnin abokan ciniki za su zo wannan imel.",
    welcome: b => `${b} ya shirya`, change: "Don canza amsoshinka, buɗe wannan hanyar sirri. Kada ka ba kowa:", answersTitle: "Canza amsoshinka", answersIntro: "Canza duk abin da kake so a ƙasa sannan ka adana. Abokan ciniki za su ga sababbin amsoshin nan take. Ka bar akwati fanko don cire amsar.", answersSave: "Adana amsoshina", answersSaved: "An adana. Yanzu abokan ciniki suna ganin sababbin amsoshinka.", cancelLine: "Don soke tsarinka:", cancelTitle: "Soke tsarinka", cancelAsk: "Tsarinka zai ci gaba har ƙarshen lokacin da ka biya, sannan ya tsaya. Ba za a ƙara cire komai ba.", cancelButton: "Eh, soke tsarina", cancelled: "An soke tsarinka. Zai ci gaba har ƙarshen wannan lokaci."
  },
  ar: {
    language: "العربية", title: "أنشئ استقبال مشروعك", intro: "املأ هذا مرة واحدة. يحصل زبائنك على الإجابات في صفحة الدردشة الخاصة بك، وتصل رسائلهم إلى بريدك الإلكتروني.",
    businessName: "اسم المشروع", yourName: "اسمك", email: "بريدك الإلكتروني (تصل الرسائل إليه)", about: "عن مشروعك", plan: "اختر خطتك",
    chat: "دردشة على الويب: 29 دولارًا في الشهر", starter: "هاتف ودردشة، 100 دقيقة هاتف: 99 دولارًا في الشهر", business: "هاتف ودردشة، 500 دقيقة هاتف: 249 دولارًا في الشهر", pro: "هاتف ودردشة، 1500 دقيقة هاتف: 499 دولارًا في الشهر",
    extra: "كل دقيقة إضافية 0.35 دولار. نوصل رقمك خلال يومي عمل.",
    free: "أنا عضو في غرفة تجارية: أول 30 يومًا مجانية. بطاقتي مطلوبة، ولا يُخصم شيء قبل اليوم الحادي والثلاثين.", chamber: "اسم غرفتك التجارية (للشهر المجاني فقط)",
    agree: "احفظوا هذه المعلومات واعرضوا إجاباتي على زبائني. تتجدد خطتي كل شهر حتى ألغيها. أستطيع إلغاءها في أي وقت من الرابط في رسالة الترحيب.",
    pay: "المتابعة إلى الدفع", secure: "تدفع في صفحة Stripe الآمنة.", optional: "(يمكنك تركه فارغًا)",
    missing: "املأ الخانات المشار إليها ووافق على الشروط.", used: "تعذر البدء بهذا البريد. اكتب إلى koachlearn@gmail.com.", closed: "التسجيل لم يُفتح بعد. اكتب إلى koachlearn@gmail.com.", again: "لم ينجح ذلك. حاول مرة أخرى بعد قليل.", slow: "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.",
    doneTitle: "كل شيء جاهز", doneLink: "صفحة الدردشة لزبائنك:", doneEmail: "أرسلنا هذا إلى بريدك. ستصلك رسائل الزبائن هناك.", donePhone: "سنوصل رقم هاتف مشروعك خلال يومي عمل ونرسله إليك.", waiting: "لا يزال التحقق من دفعتك جاريًا. سنراسلك عندما تصبح صفحتك جاهزة.",
    inbox: "ستصلك رسائل الزبائن على هذا البريد.",
    welcome: b => `${b} جاهز`, change: "لتغيير إجاباتك افتح هذا الرابط الخاص، ولا تشاركه مع أحد:", answersTitle: "غيّر إجاباتك", answersIntro: "غيّر ما تريد أدناه ثم احفظ. يرى العملاء الإجابات الجديدة فورًا. اترك الخانة فارغة لحذف تلك الإجابة.", answersSave: "احفظ إجاباتي", answersSaved: "تم الحفظ. يرى العملاء الآن إجاباتك الجديدة.", cancelLine: "لإلغاء خطتك:", cancelTitle: "إلغاء خطتك", cancelAsk: "تبقى خطتك حتى نهاية الفترة المدفوعة ثم تتوقف. لا يُخصم شيء آخر.", cancelButton: "نعم، ألغِ خطتي", cancelled: "أُلغيت خطتك. تبقى فعالة حتى نهاية الفترة الحالية."
  },
  am: {
    language: "አማርኛ", title: "የንግድዎን የእንግዳ መቀበያ ያዘጋጁ", intro: "ይህን አንድ ጊዜ ብቻ ይሙሉ። ደንበኞችዎ በራስዎ የውይይት ገጽ ላይ መልስ ያገኛሉ፤ መልእክቶቻቸውም ወደ ኢሜይልዎ ይመጣሉ።",
    businessName: "የንግዱ ስም", yourName: "ስምዎ", email: "ኢሜይልዎ (መልእክቶች እዚህ ይመጣሉ)", about: "ስለ ንግድዎ", plan: "ዕቅድዎን ይምረጡ",
    chat: "የድር ውይይት፦ በወር $29", starter: "ስልክና ውይይት፣ 100 የስልክ ደቂቃ፦ በወር $99", business: "ስልክና ውይይት፣ 500 የስልክ ደቂቃ፦ በወር $249", pro: "ስልክና ውይይት፣ 1,500 የስልክ ደቂቃ፦ በወር $499",
    extra: "እያንዳንዱ ተጨማሪ ደቂቃ $0.35 ነው። ስልክ ቁጥርዎን በ2 የሥራ ቀናት ውስጥ እናገናኛለን።",
    free: "የንግድ ምክር ቤት አባል ነኝ፦ የመጀመሪያዎቹ 30 ቀናት ነፃ ናቸው። ካርዴ ያስፈልጋል፤ እስከ 31ኛው ቀን ምንም አይከፈልም።", chamber: "የንግድ ምክር ቤትዎ ስም (ለነፃው ወር ብቻ)",
    agree: "እነዚህን መረጃዎች ያስቀምጡ፤ መልሶቼንም ለደንበኞቼ ያሳዩ። እስካልሰርዘው ድረስ ዕቅዴ በየወሩ ይታደሳል። በእንኳን ደህና መጡ ኢሜይል ባለው አገናኝ በማንኛውም ጊዜ መሰረዝ እችላለሁ።",
    pay: "ወደ ክፍያ ይቀጥሉ", secure: "የሚከፍሉት ደህንነቱ በተጠበቀው የStripe ገጽ ላይ ነው።", optional: "(ባዶ መተው ይችላሉ)",
    missing: "የተመለከቱትን ሳጥኖች ይሙሉና ስምምነቱን ምልክት ያድርጉ።", used: "በዚህ ኢሜይል መጀመር አልቻልንም። ወደ koachlearn@gmail.com ይጻፉ።", closed: "ምዝገባ ገና አልተከፈተም። ወደ koachlearn@gmail.com ይጻፉ።", again: "አልተሳካም። ከጥቂት ጊዜ በኋላ ይሞክሩ።", slow: "ብዙ ጊዜ ሞክረዋል። ትንሽ ቆይተው ይሞክሩ።",
    doneTitle: "ተዘጋጅቷል", doneLink: "ለደንበኞች የውይይት ገጽዎ፦", doneEmail: "ይህን ወደ ኢሜይልዎ ልከናል። የደንበኞች መልእክቶች እዚያ ይደርሳሉ።", donePhone: "የንግድዎን ስልክ ቁጥር በ2 የሥራ ቀናት ውስጥ አገናኝተን በኢሜይል እንልክልዎታለን።", waiting: "ክፍያዎ ገና እየተረጋገጠ ነው። ገጽዎ ሲዘጋጅ ኢሜይል እንልካለን።",
    inbox: "የደንበኞች መልእክቶች ወደዚህ ኢሜይል ይደርሳሉ።",
    welcome: b => `${b} ተዘጋጅቷል`, change: "መልሶችዎን ለመቀየር ይህን የግል አገናኝ ይክፈቱ። ለማንም አያጋሩ፦", answersTitle: "መልሶችዎን ይቀይሩ", answersIntro: "ከታች የፈለጉትን ቀይረው ያስቀምጡ። ደንበኞች አዲሶቹን መልሶች ወዲያውኑ ያያሉ። መልሱን ለማስወገድ ሳጥኑን ባዶ ይተዉት።", answersSave: "መልሶቼን አስቀምጥ", answersSaved: "ተቀምጧል። ደንበኞች አሁን አዲሶቹን መልሶችዎን ያያሉ።", cancelLine: "ዕቅድዎን ለመሰረዝ፦", cancelTitle: "ዕቅድዎን ይሰርዙ", cancelAsk: "ዕቅድዎ እስከከፈሉበት ጊዜ መጨረሻ ይቀጥላል፤ ከዚያ ይቆማል። ሌላ ምንም አይቆረጥም።", cancelButton: "አዎ፣ ዕቅዴን ሰርዝ", cancelled: "ዕቅድዎ ተሰርዟል። እስከዚህ ጊዜ መጨረሻ ይሠራል።"
  },
  yo: {
    language: "Yorùbá", title: "Ṣètò ibi ìgbàlejò iṣẹ́ rẹ", intro: "Kún èyí lẹ́ẹ̀kan péré. Àwọn oníbàárà rẹ yóò rí ìdáhùn lórí ojú-ìwé ìfọ̀rọ̀wérọ̀ rẹ, ìfiránṣẹ́ wọn yóò sì wá sí ímeèlì rẹ.",
    businessName: "Orúkọ iṣẹ́", yourName: "Orúkọ rẹ", email: "Ímeèlì rẹ (ibí ni ìfiránṣẹ́ ń wá)", about: "Nípa iṣẹ́ rẹ", plan: "Yan ètò ìsanwó rẹ",
    chat: "Ìfọ̀rọ̀wérọ̀ orí wẹ́ẹ̀bù: $29 lóṣù", starter: "Fóònù àti ìfọ̀rọ̀wérọ̀, ìṣẹ́jú 100: $99 lóṣù", business: "Fóònù àti ìfọ̀rọ̀wérọ̀, ìṣẹ́jú 500: $249 lóṣù", pro: "Fóònù àti ìfọ̀rọ̀wérọ̀, ìṣẹ́jú 1,500: $499 lóṣù",
    extra: "Ìṣẹ́jú àfikún kọ̀ọ̀kan jẹ́ $0.35. A ó so nọ́mbà rẹ pọ̀ láàárín ọjọ́ iṣẹ́ 2.",
    free: "Ọmọ ẹgbẹ́ ìgbìmọ̀ oníṣòwò ni mí: ọjọ́ 30 àkọ́kọ́ mi jẹ́ ọ̀fẹ́. A nílò káàdì mi; a kò ní gba owó títí di ọjọ́ 31.", chamber: "Orúkọ ìgbìmọ̀ oníṣòwò rẹ (fún oṣù ọ̀fẹ́ nìkan)",
    agree: "Ẹ pa àwọn àlàyé yìí mọ́, ẹ sì fi àwọn ìdáhùn mi han àwọn oníbàárà mi. Ètò mi ń tún ara rẹ̀ ṣe lóṣooṣù títí tí màá fi fagilé e. Mo lè fagilé e nígbàkúgbà láti ọ̀nà tó wà nínú ímeèlì ìkíni.",
    pay: "Tẹ̀síwájú sí ìsanwó", secure: "Orí ojú-ìwé ààbò Stripe lo ti ń sanwó.", optional: "(o lè fi sílẹ̀ lófo)",
    missing: "Kún àwọn àpótí tí a fihàn, kí o sì gbà sí àdéhùn náà.", used: "A kò lè bẹ̀rẹ̀ pẹ̀lú ímeèlì yẹn. Kọ̀wé sí koachlearn@gmail.com.", closed: "A kò tíì ṣí ìforúkọsílẹ̀. Kọ̀wé sí koachlearn@gmail.com.", again: "Kò ṣiṣẹ́. Gbìyànjú lẹ́ẹ̀kansí láìpẹ́.", slow: "Ìgbìyànjú ti pọ̀ jù. Dúró díẹ̀ kí o tún gbìyànjú.",
    doneTitle: "Ó ti ṣetán", doneLink: "Ojú-ìwé ìfọ̀rọ̀wérọ̀ rẹ fún àwọn oníbàárà:", doneEmail: "A ti fi èyí ránṣẹ́ sí ímeèlì rẹ. Ìfiránṣẹ́ àwọn oníbàárà yóò wá síbẹ̀.", donePhone: "A ó so nọ́mbà fóònù iṣẹ́ rẹ pọ̀ láàárín ọjọ́ iṣẹ́ 2, a ó sì fi ránṣẹ́ sí ọ.", waiting: "A ṣì ń ṣàyẹ̀wò ìsanwó rẹ. A ó fi ímeèlì ránṣẹ́ nígbà tí ojú-ìwé rẹ bá ṣetán.",
    inbox: "Ìfiránṣẹ́ àwọn oníbàárà yóò wá sí ímeèlì yìí.",
    welcome: b => `${b} ti ṣetán`, change: "Láti yí àwọn ìdáhùn rẹ padà, ṣí ọ̀nà ìkọ̀kọ̀ yìí. Má ṣe pín in fún ẹlòmíràn:", answersTitle: "Yí àwọn ìdáhùn rẹ padà", answersIntro: "Yí ohunkóhun tí o fẹ́ padà nísàlẹ̀ kí o sì fi pamọ́. Àwọn oníbàárà yóò rí ìdáhùn tuntun lẹ́sẹ̀kẹsẹ̀. Fi àpótí kan sílẹ̀ lófo láti yọ ìdáhùn náà kúrò.", answersSave: "Fi àwọn ìdáhùn mi pamọ́", answersSaved: "A ti fi pamọ́. Àwọn oníbàárà ti ń rí ìdáhùn tuntun rẹ báyìí.", cancelLine: "Láti fagilé ètò rẹ:", cancelTitle: "Fagilé ètò rẹ", cancelAsk: "Ètò rẹ yóò máa ṣiṣẹ́ títí di òpin àsìkò tí o ti sanwó fún, lẹ́yìn náà yóò dúró. A kò ní gba owó mọ́.", cancelButton: "Bẹ́ẹ̀ni, fagilé ètò mi", cancelled: "A ti fagilé ètò rẹ. Yóò ṣiṣẹ́ títí di òpin àsìkò yìí."
  },
  ig: {
    language: "Igbo", title: "Hazie ebe nnabata azụmahịa gị", intro: "Dejupụta nke a naanị otu ugboro. Ndị ahịa gị ga-enweta azịza na ibe mkparịta ụka gị, ozi ha ga-abịakwa na email gị.",
    businessName: "Aha azụmahịa", yourName: "Aha gị", email: "Email gị (ebe a ka ozi na-abịa)", about: "Banyere azụmahịa gị", plan: "Họrọ atụmatụ ịkwụ ụgwọ gị",
    chat: "Mkparịta ụka weebụ: $29 kwa ọnwa", starter: "Ekwentị na mkparịta ụka, nkeji 100: $99 kwa ọnwa", business: "Ekwentị na mkparịta ụka, nkeji 500: $249 kwa ọnwa", pro: "Ekwentị na mkparịta ụka, nkeji 1,500: $499 kwa ọnwa",
    extra: "Nkeji ọ bụla ọzọ bụ $0.35. Anyị ga-ejikọ nọmba gị n'ime ụbọchị ọrụ 2.",
    free: "Abụ m onye otu ụlọ ahịa na azụmahịa (chamber of commerce): ụbọchị 30 mbụ m bụ n'efu. A chọrọ kaadị m; ọ dịghị ego a ga-ewe ruo ụbọchị 31.", chamber: "Aha chamber gị (naanị maka ọnwa efu)",
    agree: "Debenụ ozi ndị a ma gosi ndị ahịa m azịza m. Atụmatụ m na-emegharị kwa ọnwa ruo mgbe m kagburu ya. Enwere m ike ịkagbu ya mgbe ọ bụla site na njikọ dị na email nnabata.",
    pay: "Gaa n'ịkwụ ụgwọ", secure: "Ị na-akwụ ụgwọ na ibe Stripe echekwara.", optional: "(ị nwere ike ịhapụ ya)",
    missing: "Dejupụta igbe ndị egosiri ma kwenye na nkwekọrịta ahụ.", used: "Anyị enweghị ike iji email ahụ malite. Degara koachlearn@gmail.com.", closed: "Emepebeghị ndebanye aha. Degara koachlearn@gmail.com.", again: "Ọ gaghị. Nwaa ọzọ n'oge na-adịghị anya.", slow: "Ị nwaala ọtụtụ ugboro. Chere ntakịrị ma nwaa ọzọ.",
    doneTitle: "Emechala nhazi", doneLink: "Ibe mkparịta ụka gị maka ndị ahịa:", doneEmail: "Anyị ezitere gị nke a na email. Ozi ndị ahịa ga-abịa ebe ahụ.", donePhone: "Anyị ga-ejikọ nọmba ekwentị azụmahịa gị n'ime ụbọchị ọrụ 2 ma zitere gị ya.", waiting: "A ka na-enyocha ịkwụ ụgwọ gị. Anyị ga-ezitere gị email mgbe ibe gị dị njikere.",
    inbox: "Ozi ndị ahịa ga-abịa na email a.",
    welcome: b => `${b} dị njikere`, change: "Iji gbanwee azịza gị, mepee njikọ nzuzo a. Enyela onye ọzọ ya:", answersTitle: "Gbanwee azịza gị", answersIntro: "Gbanwee ihe ọ bụla ịchọrọ n'okpuru wee chekwaa. Ndị ahịa ga-ahụ azịza ọhụrụ ozugbo. Hapụ igbe efu iji wepụ azịza ahụ.", answersSave: "Chekwaa azịza m", answersSaved: "Echekwala ya. Ndị ahịa na-ahụzi azịza ọhụrụ gị.", cancelLine: "Iji kagbuo atụmatụ gị:", cancelTitle: "Kagbuo atụmatụ gị", cancelAsk: "Atụmatụ gị ga-aga n'ihu ruo na njedebe oge ị kwụrụ ụgwọ ya, emesia ọ kwụsị. A gaghị ewepụkwa ego ọzọ.", cancelButton: "Ee, kagbuo atụmatụ m", cancelled: "Akagbuola atụmatụ gị. Ọ ga-arụ ruo na njedebe oge a."
  }
});

module.exports = Object.freeze({ WORDS });
