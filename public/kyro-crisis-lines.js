(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KyroCrisisLines = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  // Who a person in Kenya or Nigeria can talk to when they are thinking of hurting themselves, in the words of the caring crisis reply. Read from the pages named below on CHECKED_ON. No government-run suicide
  // crisis line could be confirmed in either country, so none is named: these are charities, and what each page said about hours is said here too. The emergency numbers (Kenya 999 or 112, Nigeria 112) are in
  // nexus/companion/safety.js and are not repeated. Numbers that were seen only in a search result, that two pages disagreed on, or that looked old, are NOT used (see docs/CRISIS_LINES_CHECK.md).
  //
  // linesFor(country, language) -> a sentence to add to the reply, or "" when no line was confirmed for that country.   countryFromTimeZone(zone) -> "Kenya" | "Nigeria" | "".
  // The Kiswahili is a first draft and needs a fluent speaker. The wording of the whole reply is under clinician review.

  const CHECKED_ON = "13 October 2026";

  const SOURCES = Object.freeze({
    Kenya: [
      { name: "Lifeline International: Befrienders Kenya", url: "https://www.lifeline-international.com/member/kenya/" },
      { name: "findahelpline: Kenya, suicidal thoughts", url: "https://findahelpline.com/countries/ke/topics/suicidal-thoughts" },
      { name: "Kenya Red Cross: contact us (toll-free 1199)", url: "https://www.redcross.or.ke/contact-us/" }
    ],
    Nigeria: [
      { name: "Lifeline International: SURPIN", url: "https://www.lifeline-international.com/member/nigeria-surpin/" },
      { name: "SURPIN", url: "https://surpinng.com/" },
      { name: "findahelpline: Nigeria", url: "https://findahelpline.com/countries/ng" }
    ],
    // (the 988 Suicide and Crisis Lifeline: its own page says call or text 988, or chat, free, available 24/7/365)
    "United States": [
      { name: "988 Suicide & Crisis Lifeline", url: "https://988lifeline.org/" }
    ]
  });

  // When each country's numbers were last read from the pages above.
  const CHECKED_ON_BY_COUNTRY = Object.freeze({ Kenya: CHECKED_ON, Nigeria: CHECKED_ON, "United States": "15 October 2026" });

  const LINES = Object.freeze({
    Kenya: {
      en: " You can also talk to a person: Befrienders Kenya, on +254 722 178 177, weekdays from 9 am to 5 pm, or the Kenya Red Cross toll-free line, 1199, where you can ask for counselling.",
      sw: " Unaweza pia kuzungumza na mtu: Befrienders Kenya, kwa +254 722 178 177, siku za wiki kuanzia saa tatu asubuhi hadi saa kumi na moja jioni, au laini ya bure ya Kenya Red Cross, 1199, ambapo unaweza kuomba ushauri.",
      es: " También puede hablar con una persona: Befrienders Kenya, al +254 722 178 177, de lunes a viernes de 9 de la mañana a 5 de la tarde, o la línea gratuita de la Cruz Roja de Kenia (Kenya Red Cross), 1199, donde puede pedir apoyo emocional.",
      fr: " Vous pouvez aussi parler à une personne : Befrienders Kenya, au +254 722 178 177, du lundi au vendredi de 9 h à 17 h, ou la ligne gratuite de la Croix-Rouge du Kenya (Kenya Red Cross), le 1199, où vous pouvez demander un soutien psychologique.",
      pt: " Você também pode falar com uma pessoa: Befrienders Kenya, no +254 722 178 177, de segunda a sexta, das 9h às 17h, ou a linha gratuita da Cruz Vermelha do Quênia (Kenya Red Cross), 1199, onde você pode pedir apoio psicológico.",
      ar: " يمكنك أيضًا التحدث إلى شخص: Befrienders Kenya على الرقم +254 722 178 177، في أيام العمل من 9 صباحًا إلى 5 مساءً، أو الخط المجاني للصليب الأحمر الكيني (Kenya Red Cross) على الرقم 1199، حيث يمكنك طلب الدعم النفسي.",
      ha: " Za ka kuma iya yin magana da mutum: Befrienders Kenya, a +254 722 178 177, ranakun aiki daga ƙarfe 9 na safe zuwa 5 na yamma, ko layin kyauta na Kenya Red Cross, 1199, inda za ka iya neman shawara.",
      am: " ከሰው ጋር መነጋገርም ይችላሉ፦ Befrienders Kenya፣ በ +254 722 178 177፣ ከሰኞ እስከ ዓርብ ከ9 am እስከ 5 pm፤ ወይም የ Kenya Red Cross ነፃ መስመር 1199፣ እዚያ የምክር አገልግሎት መጠየቅ ይችላሉ።",
      yo: " O tún lè bá ènìyàn kan sọ̀rọ̀: Befrienders Kenya, lórí +254 722 178 177, ní ọjọ́ iṣẹ́ láti aago 9 àárọ̀ sí aago 5 ìrọ̀lẹ́, tàbí ìlà ọ̀fẹ́ Kenya Red Cross, 1199, níbi tí o ti lè béèrè fún ìmọ̀ràn.",
      ig: " Ị nwekwara ike ịgwa mmadụ okwu: Befrienders Kenya, na +254 722 178 177, n'ụbọchị ọrụ site na elekere 9 ụtụtụ ruo 5 mgbede, ma ọ bụ akara n'efu nke Kenya Red Cross, 1199, ebe ị nwere ike ịrịọ maka ndụmọdụ."
    },
    Nigeria: {
      en: " You can also talk to a person: SURPIN, a free helpline, on 0800 078 7746, open 24 hours.",
      sw: " Unaweza pia kuzungumza na mtu: SURPIN, laini ya bure, kwa 0800 078 7746, inayopatikana saa 24.",
      es: " También puede hablar con una persona: SURPIN, una línea de ayuda gratuita, en el 0800 078 7746, abierta las 24 horas.",
      fr: " Vous pouvez aussi parler à une personne : SURPIN, une ligne d’aide gratuite, au 0800 078 7746, ouverte 24 heures sur 24.",
      pt: " Você também pode falar com uma pessoa: SURPIN, uma linha de ajuda gratuita, no 0800 078 7746, aberta 24 horas.",
      ar: " يمكنك أيضًا التحدث إلى شخص: SURPIN، وهو خط مساعدة مجاني، على الرقم 0800 078 7746، مفتوح 24 ساعة.",
      ha: " Za ka kuma iya yin magana da mutum: SURPIN, layin taimako na kyauta, a 0800 078 7746, a buɗe awa 24.",
      am: " ከሰው ጋር መነጋገርም ይችላሉ፦ SURPIN፣ ነፃ የእርዳታ መስመር፣ በ 0800 078 7746፣ 24 ሰዓት ክፍት ነው።",
      yo: " O tún lè bá ènìyàn kan sọ̀rọ̀: SURPIN, ìlà ìrànwọ́ ọ̀fẹ́, lórí 0800 078 7746, ó ṣí fún wákàtí 24.",
      ig: " Ị nwekwara ike ịgwa mmadụ okwu: SURPIN, akara enyemaka n'efu, na 0800 078 7746, na-arụ ọrụ awa 24."
    },
    "United States": {
      en: " You can also talk to a person: call or text 988, the Suicide and Crisis Lifeline, free, at any time of day or night.",
      sw: " Unaweza pia kuzungumza na mtu: piga simu au tuma ujumbe kwa 988, Suicide and Crisis Lifeline, bila malipo, saa 24 kila siku.",
      es: " También puede hablar con una persona: llame o escriba por mensaje de texto al 988, la línea de prevención del suicidio y crisis (Suicide and Crisis Lifeline), gratis, a cualquier hora del día o de la noche.",
      fr: " Vous pouvez aussi parler à une personne : appelez ou envoyez un SMS au 988, la ligne de prévention du suicide et d’aide en cas de crise (Suicide and Crisis Lifeline), gratuite, à toute heure du jour ou de la nuit.",
      pt: " Você também pode falar com uma pessoa: ligue ou mande mensagem de texto para 988, a linha de prevenção do suicídio e apoio em crises (Suicide and Crisis Lifeline), de graça, a qualquer hora do dia ou da noite.",
      ar: " يمكنك أيضًا التحدث إلى شخص: اتصل أو أرسل رسالة نصية إلى 988، خط الوقاية من الانتحار ومساعدة من يمرّون بأزمة (Suicide and Crisis Lifeline)، مجانًا، في أي وقت من الليل أو النهار.",
      ha: " Za ka kuma iya yin magana da mutum: kira ko aika saƙo zuwa 988, layin taimako na Kashe Kai da Matsananciyar Damuwa, kyauta ne, kowane lokaci dare ko rana.",
      am: " ከሰው ጋር መነጋገርም ይችላሉ፦ ወደ 988 ይደውሉ ወይም የጽሑፍ መልእክት ይላኩ፤ ራስን ስለማጥፋትና ስለ ከባድ ችግር የእርዳታ መስመር ነው፤ ነፃ ነው፤ በቀንም በሌሊትም በማንኛውም ሰዓት።",
      yo: " O tún lè bá ènìyàn kan sọ̀rọ̀: pè tàbí fi ìfiránṣẹ́ ránṣẹ́ sí 988, ìlà ìrànwọ́ fún èrò ìpara-ẹni àti wàhálà ńlá, ọ̀fẹ́ ni, nígbàkúgbà lọ́sàn-án tàbí lóru.",
      ig: " Ị nwekwara ike ịgwa mmadụ okwu: kpọọ ma ọ bụ zigara ozi na 988, akara enyemaka maka echiche igbu onwe na nsogbu siri ike, n'efu, n'oge ọ bụla n'ehihie ma ọ bụ n'abalị."
    }
  });

  function placeOf(country) {
    const value = String(country || "");
    return /kenya/i.test(value) ? "Kenya" : /nigeria/i.test(value) ? "Nigeria" : /\b(?:united states|usa|u\.s\.a?\.?)\b/i.test(value) || /^us$/i.test(value.trim()) ? "United States" : "";
  }

  function linesFor(country, language) {
    const place = placeOf(country);
    if (!place) return "";
    return LINES[place][String(language || "").toLowerCase().split(/[-_]/)[0]] || LINES[place].en;
  }

  function countryFromTimeZone(zone) {
    const value = String(zone || "");
    if (/^Africa\/Nairobi$/i.test(value)) return "Kenya";
    if (/^Africa\/Lagos$/i.test(value)) return "Nigeria";
    // (zones that are only in the United States: not America/Toronto, Mexico_City or Sao_Paulo)
    if (/^America\/(?:New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Adak|Boise|Detroit|Juneau|Sitka|Nome|Yakutat|Metlakatla|Menominee)$|^America\/(?:Indiana|Kentucky|North_Dakota)\/|^Pacific\/Honolulu$/i.test(value)) return "United States";
    return "";
  }

  return Object.freeze({ CHECKED_ON, CHECKED_ON_BY_COUNTRY, SOURCES, linesFor, countryFromTimeZone });
});
