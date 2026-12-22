(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KyroNavigation = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  // Kyro as a GPS. "Where am I", "save this place as home", "take me to Kibera Clinic": the phone's own location, a route from the directions service,
  // and spoken turn-by-turn guidance that follows the person along it, reroutes if they leave it, and says when they have arrived.
  //
  // Privacy: the position is read only when the person asks, and only while guiding. It is sent to the directions service to plan a route and is not
  // kept by Kyro. Saved places live on this phone only. A browser cannot guide with the screen off, so the screen is kept awake while guiding.
  //
  // Everything here is plain code with the phone's location, speech, storage and the server passed in, so it runs the same in the browser and in tests.

  // ---------- plus codes (Open Location Code): a short code for any spot on earth, worked out on the phone with no signal ----------
  // Where there are no street addresses, "6GCRPR6C+X9" is something a person can read out so that anyone can find them (about 14 metres).
  const ALPHABET = "23456789CFGHJMPQRVWX";
  const PAIR_RESOLUTIONS = [20, 1, 0.05, 0.0025, 0.000125];

  function encodePlusCode(latitude, longitude, length = 10) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return "";
    const len = length > 10 ? 11 : 10;
    let lat = Math.min(90, Math.max(-90, latitude)); let lng = ((longitude + 180) % 360 + 360) % 360 - 180;
    if (lat === 90) lat -= 0.000125 / (len > 10 ? 5 : 1);
    let latVal = Math.floor(Math.round((lat + 90) * 25000000 * 1e6) / 1e6); let lngVal = Math.floor(Math.round((lng + 180) * 8192000 * 1e6) / 1e6);
    let code = "";
    if (len > 10) {
      for (let i = 0; i < 5; i += 1) { code = ALPHABET.charAt((latVal % 5) * 4 + (lngVal % 4)) + code; latVal = Math.floor(latVal / 5); lngVal = Math.floor(lngVal / 4); }
    } else { latVal = Math.floor(latVal / 3125); lngVal = Math.floor(lngVal / 1024); }
    for (let i = 0; i < 5; i += 1) { code = ALPHABET.charAt(lngVal % 20) + code; code = ALPHABET.charAt(latVal % 20) + code; latVal = Math.floor(latVal / 20); lngVal = Math.floor(lngVal / 20); }
    code = `${code.slice(0, 8)}+${code.slice(8)}`;
    return len > 10 ? code.slice(0, 12) : code.slice(0, 11);
  }

  // A full code (8 characters, "+", at least 2 more) -> its centre, or null.
  function decodePlusCode(input) {
    const code = String(input || "").trim().toUpperCase();
    if (!/^[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,7}$/.test(code)) return null;
    const digits = code.replace("+", ""); let lat = -90; let lng = -180; let latSize = 0.000125; let lngSize = 0.000125;
    for (let i = 0; i < Math.min(10, digits.length); i += 2) { const r = PAIR_RESOLUTIONS[i / 2]; lat += ALPHABET.indexOf(digits[i]) * r; lng += ALPHABET.indexOf(digits[i + 1]) * r; }
    for (let i = 10; i < digits.length; i += 1) { latSize /= 5; lngSize /= 4; const index = ALPHABET.indexOf(digits[i]); lat += Math.floor(index / 4) * latSize; lng += (index % 4) * lngSize; }
    if (digits.length < 10) { latSize = PAIR_RESOLUTIONS[Math.floor(digits.length / 2) - 1]; lngSize = latSize; }
    const lat0 = lat; const lng0 = lng;
    if (lat0 > 90 || lng0 > 180) return null;
    return { lat: lat0 + latSize / 2, lng: lng0 + lngSize / 2 };
  }

  // ---------- distances and the line a route follows ----------
  const EARTH = 6371000; const rad = value => (value * Math.PI) / 180;
  function distanceBetween(a, b) { // { lat, lng } each
    const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // The two places of a route, when a name belongs to more than one place ("Guadalajara" is Spain's before Mexico's, so "Mexico City to Guadalajara" was drawn through Spain; found by the owner's tests, 7 December 2026).
  // The best-known reading of each is used, unless that pair is too far apart to drive (over 6,000 km) and another pair of the same names is not: then the nearest such pair is the one meant.
  const DRIVABLE_METERS = 6000000;
  function pickPair(starts, ends) {
    const first = [starts[0], ends[0]];
    const apart = pair => distanceBetween({ lat: Number(pair[0].lat), lng: Number(pair[0].lng) }, { lat: Number(pair[1].lat), lng: Number(pair[1].lng) });
    if (apart(first) <= DRIVABLE_METERS) return first;
    let best = null;
    for (const a of starts) for (const b of ends) { const pair = [a, b]; if (!best || apart(pair) < apart(best)) best = pair; }
    return best && apart(best) <= DRIVABLE_METERS ? best : first;
  }
  // ---------- the words, in English and Kiswahili ----------
  // English is the fallback. The Swahili is a first draft that needs a fluent speaker to review it (see nexus/i18n/sw.js). The server words each
  // turn ("Turn left onto ..."); these are the phone's own sentences around them.
  const TEXT = {
    es: {
      fewMeters: "unos pocos metros", meters: "{n} metros", kilometer: "{n} kilómetro", kilometers: "{n} kilómetros",
      lessThanMinute: "menos de un minuto", minute: "{n} minuto", minutes: "{n} minutos", hour: "{n} hora", hours: "{n} horas", hoursMinutes: "{h} h y {m} minutos", hourMinutes: "{h} {m} minutos",
      about: "{distance}, aproximadamente {duration}", now: "Ahora, {words}.", inDistance: "En {distance}, {words}.", arrived: "Ha llegado.", willArrive: "llegará",
      denied: "No puedo ver su ubicación. Permita la ubicación para este sitio en los ajustes de su navegador y vuelva a preguntar.",
      slow: "No pude obtener su ubicación a tiempo. Vaya a un lugar donde se vea mejor el cielo e inténtelo otra vez.",
      unknown: "No pude saber dónde está. Revise que la ubicación esté encendida en su teléfono e inténtelo otra vez.",
      near: "Está cerca de {place}. ",
      where: "{near}Su posición es {lat} {ns}, {lng} {ew}, con un margen de unos {m} metros. Su código plus es {code}. Léaselo a cualquier persona y podrá encontrarle. Diga \"guardar este lugar como casa\" para guardarlo.",
      north: "N", south: "S", east: "E", west: "O",
      nameIt: "¿Qué nombre le pongo a este lugar?",
      fullPlaces: "Ya tiene cincuenta lugares guardados. Primero olvide uno, como \"olvidar lugar mercado\".",
      noStorage: "No pude guardarlo en este teléfono. Puede que la memoria esté llena o desactivada.",
      saved: "Guardé este lugar como {key}. Se queda solo en este teléfono. Diga \"lléveme {go}\" cuando necesite el camino.",
      goHome: "a casa", goTo: "a {key}",
      placesList: "Tiene {n} {word} en su lista: {names}.", placeWord: "lugar", placesWord: "lugares",
      noPlaces: "No tiene lugares guardados. Párese en un lugar y diga \"guardar este lugar como casa\".",
      noSuchPlace: "No tengo ningún lugar llamado {key}.", forgot: "Olvidé {key}.",
      stopped: "Se detuvo la navegación.", notGuiding: "Ahora no le estoy guiando a ningún lado.",
      off: "Se salió de la ruta. Estoy buscando un camino nuevo.", newRoute: "Ruta nueva, {about}.",
      noConnection: "No puedo hacer una ruta nueva sin conexión. Regrese hacia la ruta y volveré a guiarle.",
      askWhere: "¿A dónde quiere ir? Diga \"lléveme a\" y el lugar, o \"lléveme a casa\" cuando ya haya guardado su casa.",
      noHome: "Todavía no sé dónde está su casa. Párese en su casa y diga \"guardar este lugar como casa\".",
      routeFailed: "No pude hacer la ruta. Revise su conexión e inténtelo otra vez.",
      betweenNoPlace: "No pude encontrar {place} en el mapa.",
      between: "De {from} a {to}: {about}. {steps}{more}",
      betweenMore: " Hay {n} pasos más. Para que le guíe vuelta por vuelta desde donde está, diga \"lléveme a {to}\".",
      walking: "Le llevo a pie", taking: "Le llevo", destination: "su destino",
      start: "{verb} hasta {label}: {about}. {first} Deje la pantalla encendida, porque el navegador no puede guiar con la pantalla apagada. {disclosure}Diga \"detener navegación\" para terminar.",
      disclosure: "Uso la ubicación de su teléfono solo mientras le guío y la envío a un servicio de rutas para encontrar el camino; no la guardo. ",
      toGo: "Faltan {distance}, aproximadamente {duration}.",
      panelStop: "Detener navegación", panelNext: "En {distance}: {instruction}", panelTo: "Hacia {destination}. ", panelRemaining: "Faltan {remaining}."
    }, fr: {
      fewMeters: "quelques mètres", meters: "{n} mètres", kilometer: "{n} kilomètre", kilometers: "{n} kilomètres",
      lessThanMinute: "moins d'une minute", minute: "{n} minute", minutes: "{n} minutes", hour: "{n} heure", hours: "{n} heures", hoursMinutes: "{h} et {m} minutes", hourMinutes: "{h} {m} minutes",
      about: "{distance}, environ {duration}", now: "Maintenant, {words}.", inDistance: "Dans {distance}, {words}.", arrived: "Vous êtes arrivé.", willArrive: "vous serez arrivé",
      denied: "Je ne peux pas voir votre position. Autorisez la localisation pour ce site dans les réglages de votre navigateur, puis redemandez.",
      slow: "Je n'ai pas pu obtenir votre position à temps. Allez à un endroit où le ciel est bien visible et réessayez.",
      unknown: "Je n'ai pas pu savoir où vous êtes. Vérifiez que la localisation est activée sur votre téléphone, puis réessayez.",
      near: "Vous êtes près de {place}. ",
      where: "{near}Votre position est {lat} {ns}, {lng} {ew}, à environ {m} mètres près. Votre code plus est {code}. Lisez-le à n'importe qui et on pourra vous trouver. Dites « enregistre ce lieu comme maison » pour le garder.",
      north: "N", south: "S", east: "E", west: "O",
      nameIt: "Comment dois-je appeler ce lieu ?",
      fullPlaces: "Vous avez déjà cinquante lieux enregistrés. Oubliez-en un d'abord, par exemple « oublie le lieu marché ».",
      noStorage: "Je n'ai pas pu enregistrer cela sur ce téléphone. Sa mémoire est peut-être pleine ou désactivée.",
      saved: "Ce lieu est enregistré sous le nom {key}. Il reste seulement sur ce téléphone. Dites « emmène-moi {go} » quand vous voulez le chemin.",
      goHome: "à la maison", goTo: "à {key}",
      placesList: "Vous avez {n} {word} : {names}.", placeWord: "lieu enregistré", placesWord: "lieux enregistrés",
      noPlaces: "Vous n'avez aucun lieu enregistré. Placez-vous à un endroit et dites « enregistre ce lieu comme maison ».",
      noSuchPlace: "Je n'ai pas de lieu qui s'appelle {key}.", forgot: "J'ai oublié {key}.",
      stopped: "Guidage arrêté.", notGuiding: "Je ne vous guide nulle part en ce moment.",
      off: "Vous avez quitté le chemin. Je cherche une nouvelle route.", newRoute: "Nouvelle route, {about}.",
      noConnection: "Je ne peux pas préparer une nouvelle route sans connexion. Retournez vers le chemin et je reprendrai.",
      askWhere: "Où voulez-vous aller ? Dites « emmène-moi à » et un lieu, ou « emmène-moi à la maison » quand la maison est enregistrée.",
      noHome: "Je ne sais pas encore où est votre maison. Placez-vous à la maison et dites « enregistre ce lieu comme maison ».",
      routeFailed: "Je n'ai pas pu préparer le chemin. Vérifiez votre connexion et réessayez.",
      betweenNoPlace: "Je n'ai pas trouvé {place} sur la carte.",
      between: "De {from} à {to} : {about}. {steps}{more}",
      betweenMore: " Il reste {n} étapes. Pour être guidé pas à pas depuis l'endroit où vous êtes, dites « emmène-moi à {to} ».",
      walking: "Je vous accompagne à pied", taking: "Je vous emmène", destination: "votre destination",
      start: "{verb} jusqu'à {label} : {about}. {first} Gardez l'écran allumé, car un navigateur ne peut pas vous guider quand l'écran est éteint. {disclosure}Dites « arrête la navigation » pour terminer.",
      disclosure: "J'utilise la position de votre téléphone seulement pendant que je vous guide et je l'envoie à un service d'itinéraire pour trouver le chemin ; je ne la garde pas. ",
      toGo: "Encore {distance}, environ {duration}.",
      panelStop: "Arrêter le guidage", panelNext: "Dans {distance} : {instruction}", panelTo: "Vers {destination}. ", panelRemaining: "Encore {remaining}."
    }, pt: {
      fewMeters: "poucos metros", meters: "{n} metros", kilometer: "{n} quilômetro", kilometers: "{n} quilômetros",
      lessThanMinute: "menos de um minuto", minute: "{n} minuto", minutes: "{n} minutos", hour: "{n} hora", hours: "{n} horas", hoursMinutes: "{h} h e {m} minutos", hourMinutes: "{h} {m} minutos",
      about: "{distance}, cerca de {duration}", now: "Agora, {words}.", inDistance: "Em {distance}, {words}.", arrived: "Você chegou.", willArrive: "você vai chegar",
      denied: "Não consigo ver sua localização. Permita a localização para este site nas configurações do navegador e peça de novo.",
      slow: "Não consegui pegar sua localização a tempo. Vá para um lugar onde dê para ver melhor o céu e tente de novo.",
      unknown: "Não consegui descobrir onde você está. Veja se a localização está ligada no seu telefone e tente de novo.",
      near: "Você está perto de {place}. ",
      where: "{near}Sua posição é {lat} {ns}, {lng} {ew}, com margem de uns {m} metros. Seu código plus é {code}. Leia o código para qualquer pessoa e ela poderá encontrar você. Diga \"salvar este lugar como casa\" para guardar.",
      north: "N", south: "S", east: "L", west: "O",
      nameIt: "Que nome eu dou a este lugar?",
      fullPlaces: "Você já tem cinquenta lugares salvos. Primeiro apague um, como \"esquecer lugar mercado\".",
      noStorage: "Não consegui salvar neste telefone. A memória pode estar cheia ou desligada.",
      saved: "Salvei este lugar como {key}. Ele fica só neste telefone. Diga \"me leve {go}\" sempre que precisar do caminho.",
      goHome: "para casa", goTo: "para {key}",
      placesList: "Você tem {n} {word} na sua lista: {names}.", placeWord: "lugar", placesWord: "lugares",
      noPlaces: "Você não tem lugares salvos. Fique em um lugar e diga \"salvar este lugar como casa\".",
      noSuchPlace: "Não tenho um lugar chamado {key}.", forgot: "Esqueci {key}.",
      stopped: "Navegação encerrada.", notGuiding: "Não estou guiando você para lugar nenhum agora.",
      off: "Você saiu da rota. Estou procurando um novo caminho.", newRoute: "Nova rota, {about}.",
      noConnection: "Não consigo fazer uma nova rota sem conexão. Volte na direção da rota e eu continuo guiando você.",
      askWhere: "Para onde você quer ir? Diga \"me leve para\" e o lugar, ou \"me leve para casa\" depois de salvar sua casa.",
      noHome: "Ainda não sei onde é a sua casa. Fique em casa e diga \"salvar este lugar como casa\".",
      routeFailed: "Não consegui fazer a rota. Confira sua conexão e tente de novo.",
      betweenNoPlace: "Não encontrei {place} no mapa.",
      between: "De {from} até {to}: {about}. {steps}{more}",
      betweenMore: " Há mais {n} passos. Para ser guiado curva por curva de onde você está, diga \"me leve para {to}\".",
      walking: "Vou levar você a pé", taking: "Vou levar você", destination: "o seu destino",
      start: "{verb} até {label}: {about}. {first} Deixe a tela ligada, porque o navegador não consegue guiar com a tela desligada. {disclosure}Diga \"parar navegação\" para terminar.",
      disclosure: "Uso a localização do seu telefone só enquanto estou guiando você e a envio a um serviço de rotas para achar o caminho; eu não a guardo. ",
      toGo: "Faltam {distance}, cerca de {duration}.",
      panelStop: "Parar navegação", panelNext: "Em {distance}: {instruction}", panelTo: "Indo para {destination}. ", panelRemaining: "Faltam {remaining}."
    }, ar: {
      fewMeters: "بضعة أمتار", meters: "{n} متر", kilometer: "{n} كيلومتر", kilometers: "{n} كيلومتر",
      lessThanMinute: "أقل من دقيقة", minute: "{n} دقيقة", minutes: "{n} دقيقة", hour: "{n} ساعة", hours: "{n} ساعة", hoursMinutes: "{h} و{m} دقيقة", hourMinutes: "{h} و{m} دقيقة",
      about: "{distance}، حوالي {duration}", now: "الآن، {words}.", inDistance: "بعد {distance}، {words}.", arrived: "لقد وصلت.", willArrive: "ستصل",
      denied: "لا أستطيع رؤية موقعك. اسمح بالموقع لهذا الموقع الإلكتروني من إعدادات المتصفح، ثم اطلب مرة أخرى.",
      slow: "لم أستطع معرفة موقعك في الوقت المناسب. اذهب إلى مكان ترى منه السماء بوضوح وحاول مرة أخرى.",
      unknown: "لم أستطع معرفة مكانك. تأكد من أن خدمة الموقع تعمل في هاتفك، ثم حاول مرة أخرى.",
      near: "أنت قرب {place}. ",
      where: "{near}موقعك هو {lat} {ns}، {lng} {ew}، بدقة حوالي {m} متر. رمزك المكاني (plus code) هو {code}. اقرأه لأي شخص ليتمكن من إيجادك. قل «احفظ هذا المكان باسم البيت» لتحتفظ به.",
      north: "شمالًا", south: "جنوبًا", east: "شرقًا", west: "غربًا",
      nameIt: "ماذا أسمّي هذا المكان؟",
      fullPlaces: "عندك خمسون مكانًا محفوظًا. انسَ واحدًا أولًا، مثلًا «انسَ مكان السوق».",
      noStorage: "لم أستطع حفظ ذلك في هذا الهاتف. ربما ذاكرته ممتلئة أو متوقفة.",
      saved: "حفظت هذا المكان باسم {key}. يبقى في هذا الهاتف فقط. قل «خذني {go}» متى احتجت إلى الطريق.",
      goHome: "إلى البيت", goTo: "إلى {key}",
      placesList: "عدد {word} عندك {n}: {names}.", placeWord: "الأماكن المحفوظة", placesWord: "الأماكن المحفوظة",
      noPlaces: "ليس عندك أماكن محفوظة. قف في المكان وقل «احفظ هذا المكان باسم البيت».",
      noSuchPlace: "ليس عندي مكان اسمه {key}.", forgot: "نسيت {key}.",
      stopped: "توقف الإرشاد.", notGuiding: "أنا لا أرشدك إلى أي مكان الآن.",
      off: "خرجت عن الطريق. أبحث عن طريق جديد.", newRoute: "طريق جديد، {about}.",
      noConnection: "لا أستطيع تحديد طريق جديد بدون اتصال. ارجع نحو الطريق وسأتابع معك.",
      askWhere: "إلى أين تريد أن تذهب؟ قل «خذني إلى» ثم اسم المكان، أو «خذني إلى البيت» بعد أن تحفظ البيت.",
      noHome: "لا أعرف بعد أين البيت. قف عند البيت وقل «احفظ هذا المكان باسم البيت».",
      routeFailed: "لم أستطع تحديد الطريق. تأكد من الاتصال وحاول مرة أخرى.",
      betweenNoPlace: "لم أجد {place} على الخريطة.",
      between: "من {from} إلى {to}: {about}. {steps}{more}",
      betweenMore: " بقيت خطوات أخرى عددها {n}. لأرشدك خطوة بخطوة من مكانك، قل «خذني إلى {to}».",
      walking: "أرافقك مشيًا", taking: "آخذك", destination: "وجهتك",
      start: "{verb} إلى {label}: {about}. {first} أبقِ الشاشة مضاءة، لأن المتصفح لا يستطيع إرشادك والشاشة مطفأة. {disclosure}قل «أوقف الإرشاد» للإنهاء.",
      disclosure: "أستخدم موقع هاتفك فقط أثناء إرشادك، وأرسله إلى خدمة اتجاهات لإيجاد الطريق؛ ولا أحتفظ به. ",
      toGo: "بقي {distance}، حوالي {duration}.",
      panelStop: "أوقف الإرشاد", panelNext: "بعد {distance}: {instruction}", panelTo: "إلى {destination}. ", panelRemaining: "بقي {remaining}."
    }, en: {
      fewMeters: "a few meters", meters: "{n} meters", kilometer: "{n} kilometer", kilometers: "{n} kilometers",
      lessThanMinute: "less than a minute", minute: "{n} minute", minutes: "{n} minutes", hour: "{n} hour", hours: "{n} hours", hoursMinutes: "{h} and {m} minutes", hourMinutes: "{h} {m} minutes",
      about: "{distance}, about {duration}", now: "Now, {words}.", inDistance: "In {distance}, {words}.", arrived: "You have arrived.", willArrive: "you will arrive",
      denied: "I can't see your location. Allow location for this site in your browser settings, then ask again.",
      slow: "I couldn't get your location in time. Go somewhere with a clearer view of the sky and try again.",
      unknown: "I couldn't work out where you are. Check that location is switched on for your phone, then try again.",
      near: "You are near {place}. ",
      where: "{near}Your position is {lat} {ns}, {lng} {ew}, to within about {m} meters. Your plus code is {code}. Read it to anyone and they can find you. Say \"save this place as home\" to keep it.",
      north: "N", south: "S", east: "E", west: "W",
      nameIt: "What should I call this place?",
      fullPlaces: "You have fifty saved places already. Forget one first, like \"forget place market\".",
      noStorage: "I couldn't save that on this phone. Its storage may be full or switched off.",
      saved: "Saved this place as {key}. It stays on this phone only. Say \"take me {go}\" whenever you need the way.",
      goHome: "home", goTo: "to {key}",
      placesList: "You have {n} saved {word}: {names}.", placeWord: "place", placesWord: "places",
      noPlaces: "You have no saved places. Stand at a place and say \"save this place as home\".",
      noSuchPlace: "I don't have a place called {key}.", forgot: "Forgot {key}.",
      stopped: "Navigation stopped.", notGuiding: "I'm not guiding you anywhere right now.",
      off: "You are off the route. Finding a new way.", newRoute: "New route, {about}.",
      noConnection: "I can't plan a new route without a connection. Head back toward the route and I'll pick it up again.",
      askWhere: "Where would you like to go? Say \"take me to\" and a place, or \"take me home\" once you have saved home.",
      noHome: "I don't know where home is yet. Stand at home and say \"save this place as home\".",
      routeFailed: "I couldn't plan a route. Check your connection and try again.",
      betweenNoPlace: "I couldn't find {place} on the map.",
      between: "From {from} to {to}: {about}. {steps}{more}",
      betweenMore: " There are {n} more steps. To be guided turn by turn from where you are, say \"take me to {to}\".",
      walking: "Walking", taking: "Taking", destination: "your destination",
      start: "{verb} you to {label}: {about}. {first} Keep your screen on, because a browser can't guide with the screen off. {disclosure}Say \"stop navigation\" to end.",
      disclosure: "I use your phone's location only while guiding you and send it to a directions service to find the way; I don't keep it. ",
      toGo: "{distance} to go, about {duration}.",
      panelStop: "Stop navigation", panelNext: "In {distance}: {instruction}", panelTo: "To {destination}. ", panelRemaining: "{remaining} to go."
    },
    sw: {
      fewMeters: "mita chache", meters: "mita {n}", kilometer: "kilomita {n}", kilometers: "kilomita {n}",
      lessThanMinute: "chini ya dakika moja", minute: "dakika {n}", minutes: "dakika {n}", hour: "saa {n}", hours: "saa {n}", hoursMinutes: "saa {h} na dakika {m}", hourMinutes: "saa {h} na dakika {m}",
      about: "{distance}, takriban {duration}", now: "Sasa, {words}.", inDistance: "Baada ya {distance}, {words}.", arrived: "Umefika.", willArrive: "utafika",
      denied: "Siwezi kuona eneo lako. Ruhusu eneo kwa tovuti hii kwenye mipangilio ya kivinjari chako, kisha uniulize tena.",
      slow: "Sikuweza kupata eneo lako kwa wakati. Nenda mahali penye anga wazi zaidi kisha ujaribu tena.",
      unknown: "Sikuweza kujua uko wapi. Hakikisha eneo (GPS) limewashwa kwenye simu yako, kisha ujaribu tena.",
      near: "Uko karibu na {place}. ",
      where: "{near}Nafasi yako ni {lat} {ns}, {lng} {ew}, kwa usahihi wa takriban mita {m}. Msimbo wako wa eneo (plus code) ni {code}. Umsomee mtu yeyote na anaweza kukupata. Sema \"hifadhi mahali hapa kama nyumbani\" ili kuuhifadhi.",
      north: "kaskazini", south: "kusini", east: "mashariki", west: "magharibi",
      nameIt: "Nitaite mahali hapa kwa jina gani?",
      fullPlaces: "Tayari una mahali hamsini ulipohifadhi. Sahau pamoja kwanza, kwa mfano \"sahau mahali soko\".",
      noStorage: "Sikuweza kuhifadhi hilo kwenye simu hii. Huenda hifadhi yake imejaa au imezimwa.",
      saved: "Nimehifadhi mahali hapa kama {key}. Panabaki kwenye simu hii tu. Sema \"{go}\" wakati wowote unapohitaji njia.",
      goHome: "nipeleke nyumbani", goTo: "nipeleke {key}",
      placesList: "Una {word} {n} ulipohifadhi: {names}.", placeWord: "mahali", placesWord: "mahali",
      noPlaces: "Huna mahali ulipohifadhi. Simama mahali na useme \"hifadhi mahali hapa kama nyumbani\".",
      noSuchPlace: "Sina mahali paitwapo {key}.", forgot: "Nimefuta {key}.",
      stopped: "Uelekezaji umesimamishwa.", notGuiding: "Sikuelekezi popote kwa sasa.",
      off: "Umetoka kwenye njia. Natafuta njia mpya.", newRoute: "Njia mpya, {about}.",
      noConnection: "Siwezi kupanga njia mpya bila mtandao. Rudi kuelekea njia na nitaendelea tena.",
      askWhere: "Ungependa kwenda wapi? Sema \"nipeleke\" na jina la mahali, au \"nipeleke nyumbani\" ukishahifadhi nyumbani.",
      noHome: "Bado sijui nyumbani ni wapi. Simama nyumbani na useme \"hifadhi mahali hapa kama nyumbani\".",
      routeFailed: "Sikuweza kupanga njia. Angalia mtandao wako kisha ujaribu tena.",
      betweenNoPlace: "Sikuweza kupata {place} kwenye ramani.",
      between: "Kutoka {from} hadi {to}: {about}. {steps}{more}",
      betweenMore: " Kuna hatua {n} zaidi. Ili uelekezwe hatua kwa hatua ukiwa ulipo, sema \"nipeleke {to}\".",
      walking: "Ninakutembeza hadi", taking: "Ninakupeleka hadi", destination: "unakoenda",
      start: "{verb} {label}: {about}. {first} Weka skrini iwake, kwa sababu kivinjari hakiwezi kuelekeza skrini ikiwa imezimwa. {disclosure}Sema \"acha uelekezaji\" kumaliza.",
      disclosure: "Ninatumia eneo la simu yako wakati wa kukuelekeza tu, na ninalituma kwa huduma ya maelekezo ili kupata njia; silihifadhi. ",
      toGo: "Umebaki {distance}, takriban {duration}.",
      panelStop: "Acha uelekezaji", panelNext: "Baada ya {distance}: {instruction}", panelTo: "Kwenda {destination}. ", panelRemaining: "Umebaki {remaining}."
    },
    ha: {
      fewMeters: "'yan mita kaɗan", meters: "mita {n}", kilometer: "kilomita {n}", kilometers: "kilomita {n}",
      lessThanMinute: "ƙasa da minti ɗaya", minute: "minti {n}", minutes: "minti {n}", hour: "awa {n}", hours: "awa {n}", hoursMinutes: "{h} da minti {m}", hourMinutes: "{h} minti {m}",
      about: "{distance}, kusan {duration}", now: "Yanzu, {words}.", inDistance: "Bayan {distance}, {words}.", arrived: "Ka iso.", willArrive: "za ka iso",
      denied: "Ba na ganin inda kake. Ka bar wannan shafin ya ga wurinka a saitin burauzarka, sannan ka sake tambaya.",
      slow: "Ban samu wurinka a kan lokaci ba. Je wurin da sararin sama yake a fili, sannan ka sake gwadawa.",
      unknown: "Ban gane inda kake ba. Ka duba cewa an kunna wuri (location) a wayarka, sannan ka sake gwadawa.",
      near: "Kana kusa da {place}. ",
      where: "{near}Wurinka shi ne {lat} {ns}, {lng} {ew}, kusan cikin mita {m}. Lambar wurinka (plus code) ita ce {code}. Ka karanta ta ga kowa, zai iya samunka. Ka ce \"ajiye wannan wuri a matsayin gida\" don ka riƙe shi.",
      north: "Arewa", south: "Kudu", east: "Gabas", west: "Yamma",
      nameIt: "Me zan kira wannan wuri?",
      fullPlaces: "Kana da wurare hamsin da aka ajiye tuni. Ka manta da ɗaya da farko, kamar \"manta da wurin kasuwa\".",
      noStorage: "Ban iya ajiye wannan a wayar nan ba. Wataƙila ma'ajiyarta ta cika ko an kashe ta.",
      saved: "Na ajiye wannan wuri a matsayin {key}. Yana nan a wayar nan kawai. Ka ce \"kai ni {go}\" duk lokacin da kake buƙatar hanya.",
      goHome: "gida", goTo: "zuwa {key}",
      placesList: "Kana da {word} {n} da aka ajiye: {names}.", placeWord: "wuri", placesWord: "wurare",
      noPlaces: "Ba ka da wuraren da aka ajiye. Tsaya a wani wuri ka ce \"ajiye wannan wuri a matsayin gida\".",
      noSuchPlace: "Ba ni da wani wuri mai suna {key}.", forgot: "Na manta da {key}.",
      stopped: "An dakatar da jagora.", notGuiding: "Ba na jagorantarka zuwa ko'ina yanzu.",
      off: "Ka bar hanyar. Ina neman sabuwar hanya.", newRoute: "Sabuwar hanya, {about}.",
      noConnection: "Ba zan iya tsara sabuwar hanya ba tare da intanet ba. Ka koma zuwa hanyar, zan ci gaba daga nan.",
      askWhere: "Ina kake so ka je? Ka ce \"kai ni zuwa\" da sunan wuri, ko \"kai ni gida\" idan ka riga ka ajiye gida.",
      noHome: "Ban san inda gidanka yake ba tukuna. Tsaya a gida ka ce \"ajiye wannan wuri a matsayin gida\".",
      routeFailed: "Ban iya tsara hanya ba. Ka duba intanet ɗinka ka sake gwadawa.",
      betweenNoPlace: "Ban samu {place} a taswira ba.",
      between: "Daga {from} zuwa {to}: {about}. {steps}{more}",
      betweenMore: " Akwai ƙarin matakai {n}. Don a jagorance ka mataki-mataki daga inda kake, ka ce \"kai ni zuwa {to}\".",
      walking: "Ina tafiya da kai", taking: "Ina kai ka", destination: "inda za ka",
      start: "{verb} zuwa {label}: {about}. {first} Ka bar allonka a kunne, domin burauza ba ya iya jagora idan allo a kashe yake. {disclosure}Ka ce \"dakatar da jagora\" don ka gama.",
      disclosure: "Ina amfani da wurin wayarka ne kawai lokacin da nake jagorantarka, kuma ina aika shi ga sabis na hanya don samun hanya; ba na ajiye shi. ",
      toGo: "Saura {distance}, kusan {duration}.",
      panelStop: "Dakatar da jagora", panelNext: "Bayan {distance}: {instruction}", panelTo: "Zuwa {destination}. ", panelRemaining: "Saura {remaining}."
    },
    am: {
      fewMeters: "ጥቂት ሜትሮች", meters: "{n} ሜትር", kilometer: "{n} ኪሎ ሜትር", kilometers: "{n} ኪሎ ሜትር",
      lessThanMinute: "ከአንድ ደቂቃ ያነሰ", minute: "{n} ደቂቃ", minutes: "{n} ደቂቃ", hour: "{n} ሰዓት", hours: "{n} ሰዓት", hoursMinutes: "{h} ከ{m} ደቂቃ", hourMinutes: "{h} {m} ደቂቃ",
      about: "{distance}፣ ወደ {duration} ገደማ", now: "አሁን፣ {words}።", inDistance: "በ{distance} ውስጥ፣ {words}።", arrived: "ደርሰዋል።", willArrive: "ይደርሳሉ",
      denied: "ያሉበትን ቦታ ማየት አልችልም። በአሳሽዎ ቅንብሮች ውስጥ ይህ ገጽ ቦታዎን እንዲያይ ይፍቀዱ፣ ከዚያ እንደገና ይጠይቁ።",
      slow: "ቦታዎን በጊዜ ማግኘት አልቻልኩም። ሰማዩ በደንብ ወደሚታይበት ቦታ ይሂዱና እንደገና ይሞክሩ።",
      unknown: "የት እንዳሉ ማወቅ አልቻልኩም። በስልክዎ ላይ የቦታ አገልግሎት መብራቱን ያረጋግጡ፣ ከዚያ እንደገና ይሞክሩ።",
      near: "ከ{place} አጠገብ ነዎት። ",
      where: "{near}ቦታዎ {lat} {ns}፣ {lng} {ew} ነው፣ በ{m} ሜትር ገደማ ትክክለኛነት። የቦታ ኮድዎ (plus code) {code} ነው። ለማንም ያንብቡት፣ ሊያገኙዎት ይችላሉ። ለማስቀመጥ \"ይህን ቦታ ቤት ብለህ አስቀምጥ\" ይበሉ።",
      north: "ሰሜን", south: "ደቡብ", east: "ምሥራቅ", west: "ምዕራብ",
      nameIt: "ይህን ቦታ ምን ልበለው?",
      fullPlaces: "አስቀድመው ሃምሳ የተቀመጡ ቦታዎች አሉዎት። መጀመሪያ አንዱን ያስረሱ፣ ለምሳሌ \"የገበያ ቦታን እርሳ\"።",
      noStorage: "ይህን በዚህ ስልክ ላይ ማስቀመጥ አልቻልኩም። ማከማቻው ሞልቶ ወይም ጠፍቶ ሊሆን ይችላል።",
      saved: "ይህን ቦታ {key} ብዬ አስቀምጫለሁ። በዚህ ስልክ ላይ ብቻ ይቀመጣል። መንገድ በፈለጉ ጊዜ \"{go} ውሰደኝ\" ይበሉ።",
      goHome: "ቤት", goTo: "ወደ {key}",
      placesList: "{n} የተቀመጡ {word} አሉዎት፦ {names}።", placeWord: "ቦታ", placesWord: "ቦታዎች",
      noPlaces: "የተቀመጠ ቦታ የለዎትም። በአንድ ቦታ ቆመው \"ይህን ቦታ ቤት ብለህ አስቀምጥ\" ይበሉ።",
      noSuchPlace: "{key} የሚባል ቦታ የለኝም።", forgot: "{key}ን ረሳሁት።",
      stopped: "መንገድ መምራት ቆሟል።", notGuiding: "አሁን ወደ የትም እየመራሁዎት አይደለም።",
      off: "ከመንገዱ ወጥተዋል። አዲስ መንገድ እየፈለግሁ ነው።", newRoute: "አዲስ መንገድ፣ {about}።",
      noConnection: "ያለ ኢንተርኔት አዲስ መንገድ ማቀድ አልችልም። ወደ መንገዱ ይመለሱ፣ እኔም እንደገና እቀጥላለሁ።",
      askWhere: "ወዴት መሄድ ይፈልጋሉ? \"ውሰደኝ ወደ\" ብለው የቦታ ስም ይበሉ፣ ወይም ቤትን ካስቀመጡ \"ቤት ውሰደኝ\" ይበሉ።",
      noHome: "ቤትዎ የት እንደሆነ ገና አላውቅም። ቤት ቆመው \"ይህን ቦታ ቤት ብለህ አስቀምጥ\" ይበሉ።",
      routeFailed: "መንገድ ማቀድ አልቻልኩም። ኢንተርኔትዎን ያረጋግጡና እንደገና ይሞክሩ።",
      betweenNoPlace: "{place}ን በካርታው ላይ ማግኘት አልቻልኩም።",
      between: "ከ{from} ወደ {to}፦ {about}። {steps}{more}",
      betweenMore: " ተጨማሪ {n} ደረጃዎች አሉ። ካሉበት ቦታ ደረጃ በደረጃ እንድመራዎት \"ወደ {to} ውሰደኝ\" ይበሉ።",
      walking: "በእግር እየወሰድኩዎት ነው", taking: "እየወሰድኩዎት ነው", destination: "መድረሻዎ",
      start: "{verb} ወደ {label}፦ {about}። {first} ማያ ገጽዎን አብርተው ይያዙ፣ ማያው ሲጠፋ አሳሽ መምራት አይችልም። {disclosure}ለማቆም \"መምራት አቁም\" ይበሉ።",
      disclosure: "የስልክዎን ቦታ የምጠቀመው እየመራሁዎት ሳለ ብቻ ነው፣ መንገዱን ለማግኘትም ወደ የአቅጣጫ አገልግሎት እልከዋለሁ፤ አላስቀምጠውም። ",
      toGo: "{distance} ቀርቷል፣ ወደ {duration} ገደማ።",
      panelStop: "መምራት አቁም", panelNext: "በ{distance} ውስጥ፦ {instruction}", panelTo: "ወደ {destination}። ", panelRemaining: "{remaining} ቀርቷል።"
    },
    yo: {
      fewMeters: "mítà díẹ̀", meters: "mítà {n}", kilometer: "kìlómítà {n}", kilometers: "kìlómítà {n}",
      lessThanMinute: "kò tó ìṣẹ́jú kan", minute: "ìṣẹ́jú {n}", minutes: "ìṣẹ́jú {n}", hour: "wákàtí {n}", hours: "wákàtí {n}", hoursMinutes: "{h} àti ìṣẹ́jú {m}", hourMinutes: "{h} ìṣẹ́jú {m}",
      about: "{distance}, bí {duration}", now: "Ní báyìí, {words}.", inDistance: "Lẹ́yìn {distance}, {words}.", arrived: "O ti dé.", willArrive: "o máa dé",
      denied: "Mi ò lè rí ibi tí o wà. Gba ojú-ìwé yìí láàyè láti rí ibi tí o wà nínú ètò ẹ̀rọ aṣàwákiri rẹ, lẹ́yìn náà béèrè lẹ́ẹ̀kan sí i.",
      slow: "Mi ò rí ibi tí o wà ní àkókò. Lọ sí ibi tí ojú ọ̀run ti hàn dáadáa, kí o sì tún gbìyànjú.",
      unknown: "Mi ò mọ ibi tí o wà. Ṣàyẹ̀wò pé o ti tan ìtọ́pinpin ibi (location) lórí fóònù rẹ, lẹ́yìn náà tún gbìyànjú.",
      near: "O wà nítòsí {place}. ",
      where: "{near}Ibi tí o wà ni {lat} {ns}, {lng} {ew}, láàrin bí mítà {m}. Kóòdù ibi rẹ (plus code) ni {code}. Ka á fún ẹnikẹ́ni, wọ́n á lè rí ọ. Sọ pé \"fi ibí pamọ́ bí ilé\" láti tọ́jú rẹ̀.",
      north: "Àríwá", south: "Gúúsù", east: "Ìlà-oòrùn", west: "Ìwọ̀-oòrùn",
      nameIt: "Kí ni kí n pe ibí yìí?",
      fullPlaces: "O ti ní ibi àádọ́ta tí o fi pamọ́. Kọ́kọ́ gbàgbé ọ̀kan, bíi \"gbàgbé ibi ọjà\".",
      noStorage: "Mi ò lè fi èyí pamọ́ sórí fóònù yìí. Ibi ìpamọ́ rẹ̀ lè ti kún tàbí kí wọ́n ti pa á.",
      saved: "Mo ti fi ibí yìí pamọ́ bí {key}. Orí fóònù yìí nìkan ló wà. Sọ pé \"mú mi {go}\" nígbàkígbà tí o bá nílò ọ̀nà.",
      goHome: "lọ sílé", goTo: "lọ sí {key}",
      placesList: "O ní {word} {n} tí o fi pamọ́: {names}.", placeWord: "ibi", placesWord: "àwọn ibi",
      noPlaces: "O kò ní ibi kankan tí o fi pamọ́. Dúró sí ibì kan kí o sọ pé \"fi ibí pamọ́ bí ilé\".",
      noSuchPlace: "Mi ò ní ibi tí wọ́n ń pè ní {key}.", forgot: "Mo ti gbàgbé {key}.",
      stopped: "Ìtọ́sọ́nà ọ̀nà ti dúró.", notGuiding: "Mi ò ń darí rẹ lọ síbìkan báyìí.",
      off: "O ti kúrò lójú ọ̀nà. Mò ń wá ọ̀nà tuntun.", newRoute: "Ọ̀nà tuntun, {about}.",
      noConnection: "Mi ò lè ṣètò ọ̀nà tuntun láìsí íńtánẹ́ẹ̀tì. Padà sí ọ̀nà náà, màá sì tẹ̀síwájú.",
      askWhere: "Ibo lo fẹ́ lọ? Sọ pé \"mú mi lọ sí\" àti orúkọ ibì kan, tàbí \"mú mi lọ sílé\" tí o bá ti fi ilé pamọ́.",
      noHome: "Mi ò tíì mọ ibi tí ilé rẹ wà. Dúró nílé kí o sọ pé \"fi ibí pamọ́ bí ilé\".",
      routeFailed: "Mi ò lè ṣètò ọ̀nà. Ṣàyẹ̀wò íńtánẹ́ẹ̀tì rẹ kí o tún gbìyànjú.",
      betweenNoPlace: "Mi ò rí {place} lórí máàpù.",
      between: "Láti {from} dé {to}: {about}. {steps}{more}",
      betweenMore: " Ìgbésẹ̀ {n} míì ló kù. Kí n lè darí rẹ ní ìgbésẹ̀ kọ̀ọ̀kan láti ibi tí o wà, sọ pé \"mú mi lọ sí {to}\".",
      walking: "Mò ń bá ọ rìn", taking: "Mò ń mú ọ lọ", destination: "ibi tí ò ń lọ",
      start: "{verb} sí {label}: {about}. {first} Jẹ́ kí ojú fóònù rẹ wà ní títàn, nítorí ẹ̀rọ aṣàwákiri kò lè darí ọ tí ojú fóònù bá ti pa. {disclosure}Sọ pé \"dá ìtọ́sọ́nà dúró\" láti parí.",
      disclosure: "Mo máa ń lo ibi tí fóònù rẹ wà nígbà tí mo bá ń darí rẹ nìkan, mo sì ń fi ránṣẹ́ sí iṣẹ́ ìtọ́sọ́nà ọ̀nà láti wá ọ̀nà; mi ò tọ́jú rẹ̀. ",
      toGo: "{distance} ló kù, bí {duration}.",
      panelStop: "Dá ìtọ́sọ́nà dúró", panelNext: "Lẹ́yìn {distance}: {instruction}", panelTo: "Sí {destination}. ", panelRemaining: "{remaining} ló kù."
    },
    ig: {
      fewMeters: "mita ole na ole", meters: "mita {n}", kilometer: "kilomita {n}", kilometers: "kilomita {n}",
      lessThanMinute: "erughị otu nkeji", minute: "nkeji {n}", minutes: "nkeji {n}", hour: "elekere {n}", hours: "elekere {n}", hoursMinutes: "{h} na nkeji {m}", hourMinutes: "{h} nkeji {m}",
      about: "{distance}, ihe dị ka {duration}", now: "Ugbu a, {words}.", inDistance: "Mgbe {distance} gachara, {words}.", arrived: "I eruola.", willArrive: "ị ga-eru",
      denied: "Enweghị m ike ịhụ ebe ị nọ. Kwe ka saịtị a hụ ebe ị nọ na ntọala ihe nchọgharị gị, wee jụọ ọzọ.",
      slow: "Enwetaghị m ebe ị nọ n'oge. Gaa ebe ị ga-ahụ mbara igwe nke ọma, wee nwaa ọzọ.",
      unknown: "Amataghị m ebe ị nọ. Lelee na ị gbanyere ọnọdụ ebe (location) na ekwentị gị, wee nwaa ọzọ.",
      near: "Ị nọ nso {place}. ",
      where: "{near}Ebe ị nọ bụ {lat} {ns}, {lng} {ew}, n'ime ihe dị ka mita {m}. Koodu ebe gị (plus code) bụ {code}. Gụọrọ ya onye ọ bụla, ha ga-achọta gị. Sị \"chekwaa ebe a dị ka ụlọ\" ka i debe ya.",
      north: "Ugwu", south: "Ndịda", east: "Ọwụwa Anyanwụ", west: "Ọdịda Anyanwụ",
      nameIt: "Gịnị ka m ga-akpọ ebe a?",
      fullPlaces: "I nwere ebe iri ise echekwara ugbu a. Buru ụzọ chefuo otu, dị ka \"chefuo ebe ahịa\".",
      noStorage: "Enweghị m ike ichekwa nke a na ekwentị a. Ebe nchekwa ya nwere ike ijupụta ma ọ bụ gbanyụọ.",
      saved: "Echekwara m ebe a dị ka {key}. Ọ dị naanị na ekwentị a. Sị \"kpọga m {go}\" mgbe ọ bụla ịchọrọ ụzọ.",
      goHome: "n'ụlọ", goTo: "na {key}",
      placesList: "I nwere {word} {n} echekwara: {names}.", placeWord: "ebe", placesWord: "ebe dị iche iche",
      noPlaces: "I nweghị ebe ọ bụla echekwara. Guzo n'otu ebe ma sị \"chekwaa ebe a dị ka ụlọ\".",
      noSuchPlace: "Enweghị m ebe a na-akpọ {key}.", forgot: "Echefuola m {key}.",
      stopped: "Nduzi ụzọ akwụsịla.", notGuiding: "Anaghị m eduzi gị ebe ọ bụla ugbu a.",
      off: "I si n'ụzọ pụọ. Ana m achọ ụzọ ọhụrụ.", newRoute: "Ụzọ ọhụrụ, {about}.",
      noConnection: "Enweghị m ike ịhazi ụzọ ọhụrụ na-enweghị ịntanetị. Laghachi n'ụzọ ahụ, m ga-aga n'ihu ọzọ.",
      askWhere: "Ebee ka ị chọrọ ịga? Sị \"kpọga m na\" na aha ebe, ma ọ bụ \"kpọga m n'ụlọ\" ma ọ bụrụ na i chekwala ụlọ.",
      noHome: "Amabeghị m ebe ụlọ gị dị. Guzo n'ụlọ ma sị \"chekwaa ebe a dị ka ụlọ\".",
      routeFailed: "Enweghị m ike ịhazi ụzọ. Lelee ịntanetị gị ma nwaa ọzọ.",
      betweenNoPlace: "Achọtaghị m {place} na maapụ.",
      between: "Site na {from} ruo {to}: {about}. {steps}{more}",
      betweenMore: " Nzọụkwụ {n} ọzọ fọdụrụ. Ka m duzie gị otu otu site n'ebe ị nọ, sị \"kpọga m na {to}\".",
      walking: "Ana m eso gị eje ije", taking: "Ana m akpọga gị", destination: "ebe ị na-aga",
      start: "{verb} na {label}: {about}. {first} Hapụ ihuenyo gị ka ọ na-enwu, n'ihi na ihe nchọgharị enweghị ike iduzi gị mgbe ihuenyo gbanyụrụ. {disclosure}Sị \"kwụsị nduzi\" ka ị kwụsị.",
      disclosure: "Ana m eji ebe ekwentị gị dị naanị mgbe m na-eduzi gị, ma ezigara m ya ọrụ ntụzịaka ụzọ iji chọta ụzọ; anaghị m edebe ya. ",
      toGo: "{distance} fọdụrụ, ihe dị ka {duration}.",
      panelStop: "Kwụsị nduzi", panelNext: "Mgbe {distance} gachara: {instruction}", panelTo: "Na {destination}. ", panelRemaining: "{remaining} fọdụrụ."
    }
  };
  const languageOf = value => (((code) => (["es", "fr", "pt", "ar", "sw", "ha", "am", "yo", "ig"].includes(code) ? code : "en"))(String(value || "").trim().toLowerCase().split(/[-_]/)[0]));
  const tx = (language, key, params = {}) => String(TEXT[language]?.[key] ?? TEXT.en[key]).replace(/\{(\w+)\}/g, (whole, name) => (params[name] === undefined ? whole : String(params[name])));

  function sayDistance(meters, language = "en") {
    const m = Math.max(0, Number(meters) || 0);
    if (m < 20) return tx(language, "fewMeters");
    if (m < 100) return tx(language, "meters", { n: Math.round(m / 10) * 10 });
    if (m < 1000) return tx(language, "meters", { n: Math.round(m / 50) * 50 });
    const km = m / 1000; return tx(language, km < 1.05 ? "kilometer" : "kilometers", { n: km < 10 ? Math.round(km * 10) / 10 : Math.round(km) });
  }
  function sayDuration(seconds, language = "en") {
    const minutes = Math.round((Number(seconds) || 0) / 60);
    if (minutes < 1) return tx(language, "lessThanMinute");
    if (minutes < 60) return tx(language, minutes === 1 ? "minute" : "minutes", { n: minutes });
    const hours = Math.floor(minutes / 60); const rest = minutes % 60; const hourWord = tx(language, hours === 1 ? "hour" : "hours", { n: hours });
    return rest ? (language === "sw" ? tx(language, "hoursMinutes", { h: hours, m: rest }) : `${hourWord} ${tx(language, rest === 1 ? "minute" : "minutes", { n: rest })}`) : hourWord;
  }
  const lowerFirst = text => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
  const about = (meters, seconds, language) => (Number(seconds) > 0 ? tx(language, "about", { distance: sayDistance(meters, language), duration: sayDuration(seconds, language) }) : sayDistance(meters, language));

  // Follows one route: given a position, where along it the person is, how far off it, what is next, and what to say.
  function createRouteFollower(route, { mode = "drive", language = "en" } = {}) {
    const g = route.geometry; const cum = [0];
    for (let i = 1; i < g.length; i += 1) cum.push(cum[i - 1] + distanceBetween({ lat: g[i - 1][1], lng: g[i - 1][0] }, { lat: g[i][1], lng: g[i][0] }));
    const total = cum[cum.length - 1];
    const walking = mode === "walk"; const thresholds = walking ? [150, 60, 20] : [500, 200, 60]; const arriveWithin = walking ? 15 : 30;
    const announced = new Set(); let lastSegment = 0; let offCount = 0; let arrived = false; let started = false;

    function project(position) {
      const test = i => {
        const a = { lat: g[i][1], lng: g[i][0] }; const b = { lat: g[i + 1][1], lng: g[i + 1][0] };
        const scaleX = Math.cos(rad(a.lat)) * 111320; const ax = 0; const ay = 0; const bx = (b.lng - a.lng) * scaleX; const by = (b.lat - a.lat) * 110540;
        const px = (position.lng - a.lng) * scaleX; const py = (position.lat - a.lat) * 110540; const len2 = bx * bx + by * by;
        const t = len2 ? Math.min(1, Math.max(0, ((px - ax) * bx + (py - ay) * by) / len2)) : 0;
        return { seg: i, cross: Math.hypot(px - t * bx, py - t * by), along: cum[i] + t * Math.sqrt(len2) };
      };
      let best = null;
      // near where the person last was first (a route can loop back past itself), and everywhere only if that finds nothing close
      for (let i = Math.max(0, lastSegment - 5); i <= Math.min(g.length - 2, lastSegment + 400); i += 1) { const r = test(i); if (!best || r.cross < best.cross) best = r; }
      if (!best || best.cross > 150) for (let i = 0; i <= g.length - 2; i += 1) { const r = test(i); if (!best || r.cross < best.cross - 20) best = r; }
      return best;
    }

    // Found live (workforce-matching/acceptance/navigation follow-up audit):
    // the old "+5" buffer cut off every maneuver's "upcoming" window 5 m
    // before the traveler actually reached its real position, switching to
    // the NEXT maneuver early. For a normal-length segment this is a
    // harmless few meters of slack -- but real routes commonly place two
    // maneuvers only a few meters apart (e.g. a "new name" step right after
    // a turn at the same junction, or a jog at a compact intersection), and
    // when a maneuver follows a segment shorter than 5 m, this could cut it
    // off before the vehicle had actually reached IT either -- in the worst
    // case skipping straight to "You have arrived" a few real meters before
    // the vehicle had made the final turn, let alone reached the true end
    // of the route. A tiny epsilon (not a real distance buffer) is kept
    // only to avoid re-selecting the step the traveler's own position
    // estimate is floating-point-equal to.
    const upcoming = along => route.steps.findIndex((step, index) => index > 0 && step.alongMeters > along + 0.01 && !/^exit (?:roundabout|rotary)$/.test(step.type));
    const startLine = () => `${route.steps[0].instruction}.`;

    return {
      get total() { return total; },
      // -> { along, cross, remainingMeters, remainingSeconds, next: { instruction, distanceMeters }, say: [{ text, urgent }], offRoute, arrived }
      update(fix) {
        const say = [];
        if (!started) { started = true; say.push({ text: startLine(), urgent: false }); }
        const at = project(fix); lastSegment = at.seg;
        const remaining = Math.max(0, total - at.along); const index = upcoming(at.along); const step = index >= 0 ? route.steps[index] : route.steps[route.steps.length - 1];
        const toNext = Math.max(0, step.alongMeters - at.along);
        const accuracy = Number.isFinite(fix.accuracy) ? fix.accuracy : 20;
        if (!arrived && (remaining <= arriveWithin || (index < 0 && toNext <= arriveWithin)) && at.cross <= Math.max(60, accuracy * 1.5)) { arrived = true; say.push({ text: tx(language, "arrived"), urgent: true }); }
        if (!arrived && index >= 0) {
          const due = thresholds.filter(limit => toNext <= limit && !announced.has(`${index}:${limit}`));
          if (due.length) {
            const smallest = Math.min(...due); for (const limit of due) announced.add(`${index}:${limit}`);
            const last = smallest === thresholds[thresholds.length - 1]; const arriving = step.type === "arrive";
            // The end of the route is announced ahead ("you will arrive"), and its last warning is left to the arrival itself ("You have arrived.").
            const words = arriving ? lowerFirst(step.instruction).replace(/^(?:you have arrived|umefika)/, tx(language, "willArrive")) : lowerFirst(step.instruction);
            if (!(arriving && last)) say.push({ text: last && toNext <= smallest ? tx(language, "now", { words }) : tx(language, "inDistance", { distance: sayDistance(toNext, language), words }), urgent: last });
          }
        }
        // Off the route only when the fix is trustworthy and the person stays away for a few readings in a row.
        if (accuracy <= 120 && !arrived) { const allowed = Math.max(40, Math.min(accuracy * 1.5, 120)); offCount = at.cross > allowed ? offCount + 1 : 0; }
        return { along: at.along, cross: at.cross, remainingMeters: remaining, remainingSeconds: route.durationSeconds ? Math.round(route.durationSeconds * (remaining / (total || 1))) : 0,
          next: { instruction: step.instruction, distanceMeters: toNext }, say, offRoute: offCount >= 3, arrived };
      },
      resetOffRoute() { offCount = 0; }
    };
  }

  // ---------- what the person says ----------
  const NOT_A_PLACE = /^(?:the |my )?(?:settings?|dashboard|home ?page|main ?menu|menu|profile|account|farm|health|learning|marketplace|chat|kyro|app|screen|page|section|tab|orb|voice|next (?:step|page|screen)|top|start|beginning)$/i;
  const NOT_A_PLACE_SW = /^(?:mipangilio|dashibodi|ukurasa(?: wa mwanzo)?|menyu|programu|skrini|kurasa|hatua inayofuata|mwanzo)$/i;
  const WALK_WORDS = /\b(?:walk(?:ing)?|on foot|by foot)\b/gi;
  const WALK_WORDS_SW = /\b(?:kwa miguu)\b/gi;

  // Kiswahili commands. -> the same shapes as English, with language: "sw", or null.
  function parseCommandSw(t) {
    let m;
    if (/^(?:niko wapi|tuko wapi|eneo langu|nafasi yangu|onyesha eneo langu|nionyeshe eneo langu|msimbo wangu wa eneo)$/i.test(t)) return { type: "where", language: "sw" };
    if ((m = /^(?:hifadhi|weka|kumbuka) (?:mahali hapa|hapa|eneo hili|eneo langu la sasa)(?: kama| iitwe| liitwe)\s+(?:kwangu |langu )?(.{1,40})$/i.exec(t))) return { type: "save", name: m[1], language: "sw" };
    if (/^(?:onyesha|orodhesha|nionyeshe) (?:mahali|maeneo)(?: (?:nilipohifadhi|nilivyohifadhi|yangu))?$/i.test(t) || /^ni mahali gani nimehifadhi$/i.test(t)) return { type: "places", language: "sw" };
    if ((m = /^(?:sahau|futa|ondoa) (?:mahali|eneo) (?:paitwapo |liitwalo )?(.{1,40})$/i.exec(t))) return { type: "forget", name: m[1], language: "sw" };
    if (/^(?:acha|maliza|simamisha|ghairi) (?:uelekezaji|maelekezo|kuelekeza|safari)$/i.test(t)) return { type: "stop", language: "sw" };
    if (/^(?:rudia(?: hiyo)?|sema tena|kinachofuata ni nini|geuka inayofuata)$/i.test(t)) return { type: "repeat", language: "sw" };
    if (/^(?:umbali gani|bado kiasi gani|nitafika lini|nimebakiza kiasi gani|muda gani umebaki)$/i.test(t)) return { type: "status", language: "sw" };
    if ((m = /^(?:tafadhali )?(nipeleke|nielekeze|nitembeze|nifikishe|nionyeshe njia)\b\s*(.*)$/i.exec(t))) {
      let rest = m[2]; const mode = /^nitembeze/i.test(m[1]) || WALK_WORDS_SW.test(rest) ? "walk" : "drive"; WALK_WORDS_SW.lastIndex = 0;
      rest = rest.replace(WALK_WORDS_SW, " ").replace(/\s+/g, " ").trim().replace(/^(?:hadi|kwenda|mpaka|kuelekea|kwa|kule|pale|kwenye)\s+/i, "").trim();
      if (/\bkutoka\b/i.test(rest)) return null; // "kutoka A kwenda B" is a route between two named places, handled elsewhere
      if (!rest) return { type: "go", destination: "", mode, language: "sw" };
      if (NOT_A_PLACE_SW.test(rest)) return null;
      return { type: "go", destination: /^nyumbani$/i.test(rest) ? "home" : rest, mode, language: "sw" };
    }
    return null;
  }

  // -> { type: "where" | "save" | "places" | "forget" | "go" | "stop" | "repeat" | "status", ... } or null when the words are not about the GPS.
  function parseCommand(input) {
    const t = String(input || "").replace(/\s+/g, " ").replace(/[.!?]+$/g, "").trim();
    if (!t || t.length > 140) return null;
    let m;
    if (/^(?:where am i|where are we|what(?:'s| is) my (?:current )?(?:location|position)|my location|show (?:me )?my (?:location|position)|what(?:'s| is) my plus code|my plus code)$/i.test(t)) return { type: "where" };
    if ((m = /^(?:save|remember|mark|store) (?:this|here|my (?:current )?location|this (?:place|location|spot))(?: (?:place|location|spot))?(?: as| called| named)\s+(?:my |the )?(.{1,40})$/i.exec(t))) return { type: "save", name: m[1] };
    if (/^(?:show|list|read) (?:me )?(?:my )?(?:saved )?places$/i.test(t) || /^what places have i saved$/i.test(t)) return { type: "places" };
    if ((m = /^(?:forget|delete|remove) (?:my )?(?:saved )?place (?:called |named )?(?:my |the )?(.{1,40})$/i.exec(t))) return { type: "forget", name: m[1] };
    if (/^(?:stop|end|cancel|exit|quit)(?: the)?(?: navigation| navigating| directions| guidance| route)$/i.test(t) || /^stop navigating$/i.test(t)) return { type: "stop" };
    if (/^(?:repeat(?: that)?|say (?:that )?again|what(?:'s| is) (?:the )?next(?: turn| instruction| direction)?|next turn)$/i.test(t)) return { type: "repeat" };
    if (/^(?:how (?:far|long)(?: is it)?(?: to go)?|how much (?:longer|further)|when (?:will|do) i arrive|what(?:'s| is) my eta|eta)$/i.test(t)) return { type: "status" };
    // "Give me directions from Stockton to Sacramento", "turn by turn directions from A to B", "what are the steps from A to B", "how do I get from A to B": the steps between two named places, read out (not from where the person is).
    // ("show me the route from A to B" is the map route, which the map tool draws, and is left to it.)
    if ((m = /^(?:please )?(?:(?:give me|get me|tell me|read me|what are|what is|show me|i need|i want)\s+(?:the\s+)?)?(?:(?:turn[- ]by[- ]turn|walking|driving)\s+)?(?:directions|steps|instructions|the way)\s+from\s+(.+?)\s+(?:to|towards)\s+(.+)$/i.exec(t))
        || (m = /^how (?:do|can|would|should) (?:i|we) (?:get|go|drive|walk|travel)\s+from\s+(.+?)\s+(?:to|towards)\s+(.+)$/i.exec(t))
        // ("what is the route from A to B", "give me the best route from A to B": asked as a question or with "give me", the voice model sometimes answered from memory with no map; "show me the route" is still the map tool's, above)
        || (m = /^(?:please )?(?:(?:can|could) you )?(?:what(?:'s|’s| is)|give me|tell me|get me|read me|i need|i want)\s+(?:the\s+)?(?:best |fastest |quickest |shortest |driving |walking )?route\s+from\s+(.+?)\s+(?:to|towards)\s+(.+)$/i.exec(t))) {
      const from = m[1].replace(/\s+/g, " ").trim(); const to = m[2].replace(/\s+/g, " ").trim().replace(/[.?!]+$/, "");
      const mode = /\bwalk(?:ing)?\b|\bon foot\b/i.test(t) ? "walk" : "drive";
      // "...to Kisumu, stopping at Nakuru and Kericho", "...via Naivasha": a route with stops is the map route's (it takes the stops in order); the steps read out here are between two places only
      if (/[,\s](?:via|through|stopping (?:at|by|in)|by way of|passing through)\s/i.test(" " + to)) return null;
      // "from here" is from where the person is: guidance from their own location
      if (/^(?:here|my (?:current )?location|where i am|current location|me)$/i.test(from) && to && !NOT_A_PLACE.test(to)) return { type: "go", destination: to, mode };
      if (from && to && !NOT_A_PLACE.test(from) && !NOT_A_PLACE.test(to)) return { type: "between", from, to, mode };
    }
    if ((m = /^(?:please )?(navigate|start navigation|start navigating|begin navigation|take me|drive me|guide me|walk me|lead me|directions|give me directions|show me the way)\b\s*(.*)$/i.exec(t))) {
      // "walk me through getting a seller's permit", "guide me through the steps", "take me through it": to be guided through a process, one step at a time, not to a place (found by voice-testing the walkthroughs: it answered "I can't see your location")
      if (/^through\b/i.test(m[2])) return null;
      let rest = m[2]; const mode = WALK_WORDS.test(`${m[1]} ${rest}`) || /^walk me/i.test(m[1]) ? "walk" : "drive"; WALK_WORDS.lastIndex = 0;
      rest = rest.replace(WALK_WORDS, " ").replace(/\s+/g, " ").trim().replace(/^(?:to|towards|toward|me to|for|back to|back)\s+/i, "").replace(/^(?:the )?/, match => match).trim();
      if (/\bfrom\b/i.test(rest)) return null; // "directions from A to B" is a route between two named places, handled elsewhere
      if (!rest) return { type: "go", destination: "", mode };
      if (NOT_A_PLACE.test(rest)) return null;
      return { type: "go", destination: rest, mode };
    }
    return parseCommandSw(t);
  }

  // ---------- saved places (on this phone only) ----------
  const PLACES_KEY = "kyro.places.v1"; const MAX_PLACES = 50;
  // "home" and "nyumbani" are the same place, whichever language it was saved or asked for in.
  const placeKey = name => { const key = String(name || "").toLowerCase().replace(/^(?:my|the|kwangu|langu)\s+/, "").replace(/\s+/g, " ").trim().slice(0, 40); return key === "nyumbani" || key === "nyumbani kwangu" ? "home" : key; };
  const placeName = (key, language) => (key === "home" && language === "sw" ? "nyumbani" : key);
  function readPlaces(storage) {
    try { const parsed = JSON.parse(storage?.getItem(PLACES_KEY) || "[]"); return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.name === "string" && Number.isFinite(item.lat) && Number.isFinite(item.lng)) : []; } catch { return []; }
  }
  function writePlaces(list, storage) { try { storage?.setItem(PLACES_KEY, JSON.stringify(list)); return true; } catch { return false; } }

  // ---------- the navigator: the phone's location + the server + speech, glued together ----------
  const DISCLOSED_KEY = "kyro.nav.disclosed";
  const locationProblem = (error, language) => tx(language, error?.code === 1 ? "denied" : error?.code === 3 ? "slow" : "unknown");

  // `language` is the app's language ("en" or "sw"); a Swahili command is answered in Swahili whatever the app's language is.
  function createNavigator({ geolocation, api, speak = () => {}, storage = null, ui = null, view = null, wakeLock = null, now = () => Date.now(), wait = (fn, ms) => setTimeout(fn, ms), language: appLanguage = "en" } = {}) {
    let active = null; // { route, follower, destination, mode, language, watchId, lastReroute, lastOffRouteNotice, lastFix, release }
    const appLang = languageOf(appLanguage);
    // Found live (fresh-module frontend audit): reroute() and go() each capture state, await a real routing
    // API call, then write their result straight onto `active` with no check that `active` still refers to
    // the SAME session. Two real races followed from that: (1) a person goes off-route, reroute() starts a
    // real network call, then before it resolves the person says "actually take me to X instead" -- the
    // stale reroute response for the OLD destination lands after the NEW go() already replaced `active`,
    // silently overwriting the new session's route/follower with data for the destination the person just
    // abandoned; (2) two go() calls overlap (a correction, a double-tap) and whichever route request
    // resolves last wins, regardless of which was actually issued last. sessionGeneration is bumped every
    // time a new session is claimed (go()) or ended (stopGuidance()); reroute()/go() capture it before their
    // own await and discard their result if it no longer matches afterward -- the same generation-check
    // pattern already used correctly elsewhere in this codebase (nexus-genesis-voice-runtime-manager.js's
    // processTurn).
    let sessionGeneration = 0;
    // The map and the list of steps on the screen (the page draws them); a missing or failing view never stops the spoken directions.
    const show = (name, detail) => { try { view?.[name]?.(detail); } catch { /* the voice carries on */ } };

    const locate = () => new Promise((resolve, reject) => {
      if (!geolocation?.getCurrentPosition) return reject(Object.assign(new Error("no location"), { code: 2 }));
      geolocation.getCurrentPosition(p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
    });

    async function where(language) {
      let fix; try { fix = await locate(); } catch (error) { return locationProblem(error, language); }
      const code = encodePlusCode(fix.lat, fix.lng);
      let place = ""; try { place = (await api({ action: "reverse", position: { lat: fix.lat, lng: fix.lng } }))?.place?.label || ""; } catch { /* the code and numbers are still true */ }
      return tx(language, "where", { near: place ? tx(language, "near", { place }) : "", lat: Math.abs(fix.lat).toFixed(5), ns: tx(language, fix.lat >= 0 ? "north" : "south"), lng: Math.abs(fix.lng).toFixed(5), ew: tx(language, fix.lng >= 0 ? "east" : "west"), m: Math.max(5, Math.round(fix.accuracy || 20)), code });
    }

    async function savePlace(name, language) {
      const key = placeKey(name); if (!key) return tx(language, "nameIt");
      let fix; try { fix = await locate(); } catch (error) { return locationProblem(error, language); }
      const list = readPlaces(storage).filter(item => item.name !== key);
      if (list.length >= MAX_PLACES) return tx(language, "fullPlaces");
      list.push({ name: key, lat: fix.lat, lng: fix.lng, savedAt: now() });
      if (!writePlaces(list, storage)) return tx(language, "noStorage");
      return tx(language, "saved", { key: placeName(key, language), go: key === "home" ? tx(language, "goHome") : tx(language, "goTo", { key }) });
    }
    function listPlaces(language) { const list = readPlaces(storage); return list.length ? tx(language, "placesList", { n: list.length, word: tx(language, list.length === 1 ? "placeWord" : "placesWord"), names: list.map(item => placeName(item.name, language)).join(", ") }) : tx(language, "noPlaces"); }
    function forgetPlace(name, language) { const key = placeKey(name); const list = readPlaces(storage); const kept = list.filter(item => item.name !== key); if (kept.length === list.length) return tx(language, "noSuchPlace", { key: placeName(key, language) }); writePlaces(kept, storage); return tx(language, "forgot", { key: placeName(key, language) }); }

    function stopGuidance(silent = false) {
      if (!active) return false;
      sessionGeneration += 1; // invalidate any in-flight reroute()/go() that started under the session being ended
      const language = active.language;
      try { geolocation?.clearWatch?.(active.watchId); } catch { /* already gone */ }
      try { active.release?.(); } catch { /* nothing held */ }
      ui?.hide?.(); show("stopped", {}); active = null; if (!silent) speak(tx(language, "stopped"), { interrupt: true });
      return true;
    }

    async function reroute(fix) {
      if (!active || now() - active.lastReroute < 20000) return;
      const generation = sessionGeneration;
      active.lastReroute = now(); const language = active.language;
      speak(tx(language, "off"), { interrupt: true });
      try {
        const { route } = await api({ action: "route", from: { lat: fix.lat, lng: fix.lng }, to: active.destination, mode: active.mode, language });
        if (!active || generation !== sessionGeneration) return; // a newer go()/stop() replaced this session while the reroute was in flight
        active.route = route; active.follower = createRouteFollower(route, { mode: active.mode, language }); active.follower.resetOffRoute();
        show("route", { route, from: { label: "", lat: fix.lat, lng: fix.lng }, to: active.destination, live: true, mode: active.mode, language });
        speak(tx(language, "newRoute", { about: about(route.distanceMeters, route.durationSeconds, language) }));
      } catch {
        if (active && generation === sessionGeneration && now() - active.lastOffRouteNotice > 60000) {
          active.lastOffRouteNotice = now();
          speak(tx(language, "noConnection"), { interrupt: false });
          // Found live: connectivity loss during active guidance was spoken
          // only -- a muted phone, blocked audio, or a hard-of-hearing user
          // had no way to know why rerouting stopped working.
          ui?.error?.(tx(language, "noConnection"), language);
        }
      }
    }

    function panel(language, instruction, distanceMeters, remainingMeters, remainingSeconds, destination) {
      ui?.show?.({ instruction, distance: sayDistance(distanceMeters, language), remaining: about(remainingMeters, remainingSeconds, language), destination, language });
    }

    function onFix(position) {
      if (!active) return;
      const fix = { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy }; active.lastFix = fix;
      const result = active.follower.update(fix);
      show("position", fix);
      for (const line of result.say) speak(line.text, { interrupt: line.urgent });
      panel(active.language, result.next.instruction, result.next.distanceMeters, result.remainingMeters, result.remainingSeconds, active.destination.label);
      if (result.arrived) { stopGuidance(true); ui?.hide?.(); return; }
      if (result.offRoute) reroute(fix);
    }

    // The steps between two named places, read out: neither is where the person is, so no location is read and nothing starts following them. The first steps are said; the rest are counted.
    async function between(fromText, toText, mode, language) {
      // Each place is looked up on its own, with nothing to bias it toward the other: a route request that looks the destination up "near" the start finds an "Oakland" or a "Mombasa" next door instead of the far one that was meant.
      const lookup = async text => (((await api({ action: "search", query: text, count: 6 }))?.places) || []).filter(place => Number.isFinite(Number(place?.lat)) && Number.isFinite(Number(place?.lng)));
      let starts; let ends;
      try { starts = await lookup(fromText); } catch { return tx(language, "routeFailed"); }
      if (!starts.length) return tx(language, "betweenNoPlace", { place: fromText });
      try { ends = await lookup(toText); } catch { return tx(language, "routeFailed"); }
      if (!ends.length) return tx(language, "betweenNoPlace", { place: toText });
      const [start, end] = pickPair(starts, ends);
      let route;
      try { route = (await api({ action: "route", from: { lat: Number(start.lat), lng: Number(start.lng) }, to: { lat: Number(end.lat), lng: Number(end.lng) }, mode, language })).route; }
      catch (error) { return error?.message && !/failed|network/i.test(error.message) ? error.message : tx(language, "routeFailed"); }
      const steps = Array.isArray(route?.steps) ? route.steps.filter(step => step && step.instruction) : [];
      show("route", { route, from: { label: fromText, lat: Number(start.lat), lng: Number(start.lng) }, to: { label: toText, lat: Number(end.lat), lng: Number(end.lng) }, live: false, mode, language });
      const shown = steps.slice(0, 8);
      return tx(language, "between", { from: fromText, to: toText, about: about(route.distanceMeters, route.durationSeconds, language),
        steps: shown.map((step, index) => `${index + 1}, ${step.instruction}.`).join(" "), more: steps.length > shown.length ? tx(language, "betweenMore", { n: steps.length - shown.length, to: toText }) : "" });
    }

    async function go(text, mode, language) {
      let fix; try { fix = await locate(); } catch (error) { return locationProblem(error, language); }
      let destination; const named = text ? placeKey(text) : "home";
      const saved = readPlaces(storage).find(item => item.name === named);
      const code = decodePlusCode(text);
      if (saved) destination = { lat: saved.lat, lng: saved.lng, label: placeName(saved.name, language) };
      else if (code) destination = { lat: code.lat, lng: code.lng, label: String(text).toUpperCase() };
      else if (!text) return tx(language, "askWhere");
      else if (named === "home") return tx(language, "noHome");
      else destination = { query: text };
      // Claimed before the route request, not after: a second go() (a correction, a double-tap) issued
      // while this one's request is still in flight bumps this same counter again, so whichever go() call
      // resolves first still sees a generation mismatch afterward and defers to whichever is actually last.
      sessionGeneration += 1; const generation = sessionGeneration;
      let route;
      try { route = (await api({ action: "route", from: { lat: fix.lat, lng: fix.lng }, to: destination, mode, language })).route; }
      catch (error) { return error?.message && !/failed|network/i.test(error.message) ? error.message : tx(language, "routeFailed"); }
      if (generation !== sessionGeneration) return ""; // superseded by a newer go()/stop() while this route request was in flight; the newer call speaks for itself
      if (active) stopGuidance(true);
      const target = { lat: route.destination.lat, lng: route.destination.lng, label: destination.label || route.destination.label };
      active = { route, follower: createRouteFollower(route, { mode, language }), destination: target, mode, language, watchId: null, lastReroute: 0, lastOffRouteNotice: 0, lastFix: fix, release: null };
      try { const lock = await wakeLock?.(); active.release = lock?.release ? () => lock.release() : null; } catch { /* the screen may sleep; guidance still runs while it is on */ }
      active.watchId = geolocation.watchPosition(onFix, error => {
        if (active && error?.code === 1) {
          const message = locationProblem(error, language);
          speak(message, { interrupt: true });
          // Found live: permission loss mid-guidance was spoken only -- the
          // floating panel just vanished with no visible explanation.
          // stopGuidance() unconditionally hides the panel, so the error
          // text needs a moment on screen before that happens, not an
          // immediate call right after showing it.
          ui?.error?.(message, language);
          wait(() => stopGuidance(true), 4000);
        }
      }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
      const first = active.follower.update(fix);
      show("route", { route, from: { label: "", lat: fix.lat, lng: fix.lng }, to: target, live: true, mode, language });
      show("position", fix);
      panel(language, first.next.instruction, first.next.distanceMeters, route.distanceMeters, route.durationSeconds, target.label);
      const told = storage?.getItem?.(DISCLOSED_KEY);
      try { storage?.setItem?.(DISCLOSED_KEY, "1"); } catch { /* fine */ }
      return tx(language, "start", { verb: tx(language, mode === "walk" ? "walking" : "taking"), label: target.label || tx(language, "destination"), about: about(route.distanceMeters, route.durationSeconds, language), first: first.say.map(line => line.text).join(" "), disclosure: told ? "" : tx(language, "disclosure") }).replace(/\s+/g, " ").trim();
    }

    return {
      get active() { return Boolean(active); },
      stop: stopGuidance,
      // The person's words -> what to say back (in the language they spoke, else the app's), or null when they are not about the GPS.
      async handle(text) {
        const command = parseCommand(text); if (!command) return null;
        const language = command.language || appLang;
        if (command.type === "where") return where(language);
        if (command.type === "save") return savePlace(command.name, language);
        if (command.type === "places") return listPlaces(language);
        if (command.type === "forget") return forgetPlace(command.name, language);
        if (command.type === "go") return go(command.destination, command.mode, language);
        if (command.type === "between") return between(command.from, command.to, command.mode, language);
        if (command.type === "stop") return stopGuidance(true) ? tx(language, "stopped") : tx(language, "notGuiding");
        if (!active) return null; // "repeat" and "how far" belong to whatever else was going on
        const fix = active.lastFix; const at = active.follower.update({ ...fix });
        if (command.type === "repeat") return at.next.distanceMeters > 5 ? tx(language, "inDistance", { distance: sayDistance(at.next.distanceMeters, language), words: lowerFirst(at.next.instruction) }) : `${at.next.instruction}.`;
        return tx(language, "toGo", { distance: sayDistance(at.remainingMeters, language), duration: sayDuration(at.remainingSeconds, language) });
      },
      _onFix: onFix
    };
  }

  // ---------- the browser wiring: the real location, speech, storage, screen and the on-screen panel ----------
  // `locale` is the app's language ("en", "sw"); `speechLang` is the voice to speak with ("sw-KE"). Not every phone has a Swahili voice installed.
  function forBrowser({ api, locale = "en", speechLang = "", view = null } = {}) {
    const language = languageOf(locale);
    const speakBrowser = (text, { interrupt = false } = {}) => {
      try {
        const synth = typeof speechSynthesis !== "undefined" ? speechSynthesis : null; if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
        if (interrupt) synth.cancel();
        const utterance = new SpeechSynthesisUtterance(text); utterance.lang = speechLang || locale; utterance.rate = 0.95; synth.speak(utterance);
      } catch { /* silence is better than an error while driving */ }
    };
    let panel = null;
    const ui = {
      show({ instruction, distance, remaining, destination, language: shown = language }) {
        if (typeof document === "undefined") return;
        if (!panel) {
          panel = document.createElement("div"); panel.setAttribute("role", "status"); panel.setAttribute("aria-live", "polite");
          panel.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483000;background:#0f2a26;color:#fff;border-radius:12px;padding:12px 14px;font:600 18px/1.3 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.4)";
          panel.innerHTML = '<div data-kn="instruction"></div><div data-kn="detail" style="font-weight:400;font-size:15px;opacity:.9;margin-top:4px"></div><button type="button" data-kn="stop" style="margin-top:8px;padding:8px 14px;border-radius:8px;border:0;background:#fff;color:#0f2a26;font:600 15px system-ui"></button>';
          panel.querySelector('[data-kn="stop"]').addEventListener("click", () => navigator.stop());
          document.body.appendChild(panel);
        }
        panel.querySelector('[data-kn="stop"]').textContent = tx(shown, "panelStop");
        panel.querySelector('[data-kn="instruction"]').textContent = tx(shown, "panelNext", { distance, instruction });
        panel.querySelector('[data-kn="detail"]').textContent = `${destination ? tx(shown, "panelTo", { destination }) : ""}${tx(shown, "panelRemaining", { remaining })}`;
      },
      // Found live: permission loss or connectivity loss mid-guidance was
      // spoken only (speechSynthesis), never shown as visible text -- the
      // panel just silently vanished. Reuses the same aria-live="polite"
      // panel element so a screen reader still announces it even when this
      // is called right before hide(), and works for a hard-of-hearing user
      // or a muted/blocked-audio browser either way.
      error(message, shown = language) {
        if (typeof document === "undefined") return;
        if (!panel) {
          panel = document.createElement("div"); panel.setAttribute("role", "status"); panel.setAttribute("aria-live", "polite");
          panel.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483000;background:#0f2a26;color:#fff;border-radius:12px;padding:12px 14px;font:600 18px/1.3 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.4)";
          panel.innerHTML = '<div data-kn="instruction"></div><div data-kn="detail" style="font-weight:400;font-size:15px;opacity:.9;margin-top:4px"></div><button type="button" data-kn="stop" style="margin-top:8px;padding:8px 14px;border-radius:8px;border:0;background:#fff;color:#0f2a26;font:600 15px system-ui"></button>';
          panel.querySelector('[data-kn="stop"]').addEventListener("click", () => navigator.stop());
          document.body.appendChild(panel);
        }
        panel.querySelector('[data-kn="stop"]').textContent = tx(shown, "panelStop");
        panel.querySelector('[data-kn="instruction"]').textContent = message;
        panel.querySelector('[data-kn="detail"]').textContent = "";
      },
      hide() { if (panel) { panel.remove(); panel = null; } }
    };
    const wakeLock = async () => { try { return await globalThis.navigator?.wakeLock?.request("screen"); } catch { return null; } };
    let store = null; try { store = typeof localStorage !== "undefined" ? localStorage : null; } catch { store = null; }
    const navigator = createNavigator({ geolocation: globalThis.navigator?.geolocation, api, speak: speakBrowser, storage: store, ui, view, wakeLock, language });
    return navigator;
  }

  return Object.freeze({ encodePlusCode, decodePlusCode, distanceBetween, sayDistance, sayDuration, createRouteFollower, parseCommand, createNavigator, forBrowser, readPlaces, PLACES_KEY, TEXT });
});
