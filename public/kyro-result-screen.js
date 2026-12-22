// Kyro result screen: the Jarvis way. You say what you want ("find a clinic near me", "show my blood pressure readings", "what is for sale"); the ANSWER fills the screen, big and clear, while Kyro
// reads it out, and then it clears and the orb is back. No menu, no tapping, no form. It is a task like any other: the task stage hides everything else, one close mark returns to the orb, and the
// quiet-spell return clears it a few seconds after Kyro has finished speaking (see kyroReturnToOrb and kyro-task-stage.js).
//
//   buildModel(result, { command, lang }) -> null | model        (pure: turns a tool's answer into what is drawn; null when there is nothing worth a screen)
//   show(doc, model, { onClose }) -> element                     (adds section[data-kyro-result]; replaces any result already shown)
//   remove(doc) -> boolean
//
// model: { kind: "places" | "list" | "text", title, headline, items: [{ name, detail, extra }], notes: [], awaiting }
//   places  a list of clinics or pharmacies from the answer's own data: name, address and distance, opening hours
//   list    "I found 3 things: a; b; c" or "Your listings: a; b" drawn as a list under its heading
//   text    one or two sentences: the first is the headline, the rest are the smaller notes
//   help    "open health": what Kyro can do and the sentences to say, as plain text (helpModel); it is not an answer, so it stays a little longer
//   awaiting  the answer ends with a question that needs a yes or a no ("Shall I save it?"): it stays on screen until answered
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KyroResultScreen = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const TEXT = {
    es: {
      close: "Cerrar", open: "Abrir", pages: "Páginas de donde salió esta respuesta", say: "Puede decir:", clinics: "Clínicas cerca de usted", mobile: "Clínicas móviles cerca de usted", pharmacies: "Farmacias cerca de usted",
      sourceNote: source => `Información de ${source}. Puede que el horario no esté al día. Esto no es una referencia médica.`,
      hours: hours => `Horario: ${hours}`
    }, fr: {
      close: "Fermer", open: "Ouvrir", pages: "Les pages derrière cette réponse", say: "Vous pouvez dire :", clinics: "Centres de santé près de vous", mobile: "Cliniques mobiles près de vous", pharmacies: "Pharmacies près de vous",
      sourceNote: source => `Source : ${source}. Les heures d'ouverture ont peut-être changé. Ce n'est pas une orientation médicale.`,
      hours: hours => `Ouvert : ${hours}`
    }, pt: {
      close: "Fechar", open: "Abrir", pages: "Páginas de onde veio esta resposta", say: "Você pode dizer:", clinics: "Clínicas perto de você", mobile: "Clínicas móveis perto de você", pharmacies: "Farmácias perto de você",
      sourceNote: source => `Informação de ${source}. O horário de atendimento pode estar desatualizado. Isto não é um encaminhamento médico.`,
      hours: hours => `Horário: ${hours}`
    }, ar: {
      close: "إغلاق", open: "افتح", pages: "الصفحات التي جاء منها هذا الجواب", say: "يمكنك أن تقول:", clinics: "عيادات قريبة منك", mobile: "عيادات متنقلة قريبة منك", pharmacies: "صيدليات قريبة منك",
      sourceNote: source => `المصدر: ${source}. قد تكون أوقات العمل قديمة. هذه ليست إحالة طبية.`,
      hours: hours => `أوقات العمل: ${hours}`
    }, en: {
      close: "Close", open: "Open", pages: "Pages behind this answer", say: "You can say:", clinics: "Clinics near you", mobile: "Mobile clinics near you", pharmacies: "Pharmacies near you",
      sourceNote: source => `From ${source}. Opening hours may be out of date. This is not a medical referral.`,
      hours: hours => `Open ${hours}`
    },
    sw: {
      close: "Funga", open: "Fungua", pages: "Kurasa nyuma ya jibu hili", say: "Unaweza kusema:", clinics: "Kliniki karibu nawe", mobile: "Kliniki zinazotembea karibu nawe", pharmacies: "Maduka ya dawa karibu nawe",
      sourceNote: source => `Kutoka ${source}. Saa za kufungua zinaweza kuwa zimepitwa na wakati. Huu si uhamisho wa kimatibabu.`,
      hours: hours => `Wazi ${hours}`
    },
    ha: {
      close: "Rufe", open: "Buɗe", pages: "Shafukan da ke bayan wannan amsa", say: "Za ka iya cewa:", clinics: "Asibitoci kusa da kai", mobile: "Asibitocin tafi-da-gidanka kusa da kai", pharmacies: "Kantunan magani kusa da kai",
      sourceNote: source => `Daga ${source}. Lokutan buɗewa na iya zama tsofaffi. Wannan ba turawa zuwa likita ba ne.`,
      hours: hours => `A buɗe ${hours}`
    },
    am: {
      close: "ዝጋ", open: "ክፈት", pages: "ከዚህ መልስ በስተጀርባ ያሉ ገጾች", say: "ማለት ይችላሉ፦", clinics: "በአቅራቢያዎ ያሉ ክሊኒኮች", mobile: "በአቅራቢያዎ ያሉ ተንቀሳቃሽ ክሊኒኮች", pharmacies: "በአቅራቢያዎ ያሉ ፋርማሲዎች",
      sourceNote: source => `ከ${source} የተገኘ። የመክፈቻ ሰዓቶች ያረጁ ሊሆኑ ይችላሉ። ይህ የሕክምና ሪፈራል አይደለም።`,
      hours: hours => `ክፍት ${hours}`
    },
    yo: {
      close: "Pa á dé", open: "Ṣí", pages: "Àwọn ojú-ìwé tó wà lẹ́yìn ìdáhùn yìí", say: "O lè sọ pé:", clinics: "Àwọn ilé-ìwòsàn nítòsí rẹ", mobile: "Àwọn ilé-ìwòsàn alágbèéká nítòsí rẹ", pharmacies: "Àwọn ilé-òògùn nítòsí rẹ",
      sourceNote: source => `Láti ${source}. Àkókò ìṣísílẹ̀ lè ti pẹ́. Èyí kì í ṣe ìtọ́kasí sí dókítà.`,
      hours: hours => `Ó ṣí ${hours}`
    },
    ig: {
      close: "Mechie", open: "Mepee", pages: "Ibe ndị dị n'azụ azịza a", say: "Ị nwere ike ịsị:", clinics: "Ụlọ ọgwụ dị nso gị", mobile: "Ụlọ ọgwụ na-agagharị dị nso gị", pharmacies: "Ụlọ ahịa ọgwụ dị nso gị",
      sourceNote: source => `Site na ${source}. Oge mmeghe nwere ike ịbụ nke ochie. Nke a abụghị ntụnye gaa n'ụlọ ọgwụ.`,
      hours: hours => `Emeghere ${hours}`
    }
  };
  const t = lang => TEXT[TEXT[lang] ? lang : "en"];

  function clean(value) { return String(value == null ? "" : value).replace(/\s+/g, " ").trim(); }

  function distanceText(meters) {
    const m = Number(meters);
    if (!Number.isFinite(m) || m < 0) return "";
    return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
  }

  // The answers that are asking for a yes or a no stay up until the person answers.
  function isAwaiting(result) {
    if (result && result.requiresConfirmation === true) return true;
    return /\b(?:shall i|should i|say yes|say or type "?yes|do you want me to|would you like me to)\b/i.test(clean(result && result.response));
  }

  function placesModel(list, title, lang, locationNote) {
    const items = list.filter(place => place && clean(place.name)).slice(0, 8).map(place => {
      // the lookup says "Address not listed in OpenStreetMap" when it has none: that is not an address to show
      const address = /not listed|not available|unknown/i.test(clean(place.address)) ? "" : clean(place.address);
      const where = clean([address, place.city && address ? "" : place.city].filter(Boolean).join(", "));
      const away = distanceText(place.distanceMeters);
      return { name: clean(place.name), detail: [where, away].filter(Boolean).join(" · "), extra: [place.openingHours ? t(lang).hours(clean(place.openingHours)) : "", clean(place.phone)].filter(Boolean).join(" · ") };
    });
    if (!items.length) return null;
    const source = clean(list.find(place => place && place.source) && list.find(place => place && place.source).source);
    // (when the lookup could not tell where the person is, it says which town it looked near: that belongs on the screen with the list)
    const notes = [clean(locationNote)].filter(Boolean).concat(source ? [t(lang).sourceNote(source)] : []);
    return { kind: "places", title, headline: "", items, notes, awaiting: false };
  }

  // The "open health" / "open the farm" / "open work" screen: not a menu. What Kyro can do, in a few plain words, and the sentences to say (they are plain text; nothing here is tapped).
  //   spec: { id, title, lines: [], choices: [{ say }] }  (from kyro-answer-card.js)
  function helpModel(spec, lang) {
    if (!spec) return null;
    const items = (spec.choices || []).map(choice => clean(choice && choice.say)).filter(Boolean).map(say => ({ name: `“${say}”`, detail: "", extra: "" }));
    return { kind: "help", id: clean(spec.id), title: clean(spec.title), headline: "", lead: items.length ? t(lang).say : "", items, notes: (spec.lines || []).map(clean).filter(Boolean), awaiting: false };
  }

  // "a (one; two) b; c" -> ["a (one; two) b", "c"]: a semicolon inside brackets belongs to its item
  function splitItems(text) {
    const items = []; let depth = 0; let current = "";
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (ch === "(") depth += 1; else if (ch === ")" && depth > 0) depth -= 1;
      if (ch === ";" && depth === 0 && /\s/.test(text[i + 1] || " ")) { items.push(current); current = ""; } else current += ch;
    }
    items.push(current);
    return items.map(part => clean(part).replace(/[.]+$/, "")).filter(Boolean);
  }

  // The things in a list are names and short phrases; a "piece" that is a whole clause is prose that happens to use semicolons.
  function shortItems(items) {
    return items.every(item => item.length <= 110);
  }

  // (the "." of a number that starts the text or follows a colon is a list number, not the end of a sentence)
  function sentences(text) {
    return clean(text).split(/(?<=[.!?])(?<!(?:^|[:：፦]\s?)\d{1,2}\.)\s+(?=[A-Z"'(])/).map(part => part.trim()).filter(Boolean);
  }

  // "Here are 3 courses: 1. A. 2. B. 3. C. I found 9 in all." written as one line: { title, items: ["1. A.", "2. B.", "3. C."], rest }, or null. Read before the text is cut into sentences, which cut at each "1."
  // and left every number at the end of the line before its item (course finder, 18 December 2026). The list starts at a number that opens the text or follows a sentence or a colon; the next is one higher,
  // or any higher one after a sentence (the steps still to do are not consecutive). One item alone counts only as "1." after a colon.
  function numberedList(text) {
    const markers = [...text.matchAll(/(?<!\S)(\d{1,2})\.(?=\s+\S)/g)];
    const before = marker => text.slice(0, marker.index).trimEnd();
    const opens = marker => !before(marker) || /[:：፦.!?።۔…؟]$/.test(before(marker));
    for (let start = 0; start < markers.length; start += 1) {
      if (!opens(markers[start])) continue;
      const chain = [markers[start]];
      for (const marker of markers.slice(start + 1)) {
        const value = Number(marker[1]); const last = Number(chain[chain.length - 1][1]);
        if (value === last + 1 || (value > last && opens(marker))) chain.push(marker);
      }
      if (chain.length < 2 && !(chain[0][1] === "1" && /[:：፦]$/.test(before(chain[0])))) continue;
      const items = chain.map((marker, i) => text.slice(marker.index, i + 1 < chain.length ? chain[i + 1].index : text.length).trim());
      // the last item ends with its first sentence; what follows is about the whole list
      const last = items[items.length - 1];
      const from = last.indexOf(".") + 1;
      const end = /[.!?።۔…؟](?=\s+[^\p{Ll}\s])/u.exec(last.slice(from));
      const cut = end ? from + end.index + 1 : last.length;
      items[items.length - 1] = last.slice(0, cut);
      return { title: before(chain[0]), items, rest: last.slice(cut).trim() };
    }
    return null;
  }

  // The pages behind an answer, to open: { label, title, url, group }, web addresses only, each address once. A live answer's citations (title, url, publisher or site), and a checked guide's sources (name, url, and the
  // group a source page puts them under). Six at most, or every one of them on the source page (result.allSources).
  function sourceLinks(result) {
    const seen = new Set(); const links = [];
    const limit = result && result.allSources === true ? 200 : 40;
    const given = [].concat(Array.isArray(result && result.citations) ? result.citations : [], Array.isArray(result && result.guideSources) ? result.guideSources : []);
    for (const citation of given) {
      const url = clean(citation && citation.url);
      if (!/^https?:\/\/[^\s]+$/i.test(url) || seen.has(url)) continue;
      seen.add(url);
      const name = clean(citation.name);
      const host = url.replace(/^https?:\/\/(?:www\.)?/i, "").split("/")[0];
      const publisher = clean(citation.publisher) || name;
      const label = publisher && publisher.length <= 40 && !/https?:|\//i.test(publisher) ? publisher : clean(citation.domain) || host;
      links.push({ label, title: (clean(citation.title) || (name && name !== label ? name : "")).slice(0, 140), url, host, group: clean(citation.group) });
      if (links.length >= limit) break;
    }
    return links;
  }

  // What Kyro offers to do next after a checked guide's answer (from the plan: see nexus/knowledge/offers.js): { id, label, command }, a few at most.
  function offerButtons(result) {
    const offers = [];
    for (const offer of Array.isArray(result && result.offers) ? result.offers : []) {
      const label = clean(offer && offer.label).slice(0, 60); const command = clean(offer && offer.command).slice(0, 240); const id = clean(offer && offer.id).replace(/[^a-z0-9-]/gi, "").slice(0, 24);
      if (label && command && id && !offers.some(item => item.id === id)) offers.push({ id, label, command, say: Array.isArray(offer.say) ? offer.say.map(phrase => clean(phrase).toLowerCase()).filter(Boolean).slice(0, 12) : [] });
      if (offers.length === 4) break;
    }
    return offers;
  }

  function buildModel(result, options = {}) {
    const model = buildBaseModel(result, options);
    if (!model) return model;
    const links = sourceLinks(result);
    const offers = offerButtons(result);
    return { ...model, ...(links.length ? { links } : {}), ...(offers.length ? { offers } : {}) };
  }

  function buildBaseModel(result, options = {}) {
    if (!result || typeof result !== "object") return null;
    // A short screen (nexus/knowledge/short-screens.js): the server says exactly what is drawn, one small piece; an item with a command is tapped to hear about it
    if (result.screen && typeof result.screen === "object") {
      const screen = result.screen;
      const items = (Array.isArray(screen.items) ? screen.items : []).map(item => ({ name: clean(item && item.name), detail: "", extra: "", command: clean(item && item.command) })).filter(item => item.name);
      const headline = String(screen.headline == null ? "" : screen.headline).split("\n").map(clean).filter(Boolean).join("\n");
      return { kind: items.length ? "list" : "text", title: clean(screen.title), headline, items, notes: [clean(screen.note)].filter(Boolean), awaiting: false, tutor: true, long: headline.length > 60 || headline.includes("\n") };
    }
    const lang = (["es", "fr", "pt", "ar", "sw", "ha", "am", "yo", "ig"].includes(options.lang) ? options.lang : "en");
    const command = clean(options.command).toLowerCase();
    // which town the lookup used when it could not tell where the person is: from the data when it has it, else the sentence the spoken answer carries
    const locationNote = clean(result.locationNote) || (/I don.t know exactly where you are[^.]*\./.exec(clean(result.response)) || [""])[0];
    const places = Array.isArray(result.mobileClinics) && result.mobileClinics.length ? result.mobileClinics : null;
    if (places) {
      const mobile = /mobile/.test(command) || places.some(place => /mobile/i.test(clean(place && place.category)));
      return placesModel(places, mobile ? t(lang).mobile : t(lang).clinics, lang, locationNote);
    }
    if (Array.isArray(result.pharmacyLocations) && result.pharmacyLocations.length) return placesModel(result.pharmacyLocations, t(lang).pharmacies, lang, locationNote);
    // Build My Business shows lists and several paragraphs: its line breaks are kept, under its own title
    if (result.tutor && result.tutor.kind === "business") {
      const keep = block => String(block).split(/\r?\n/).map(clean).filter(Boolean).join("\n");
      const body = String(result.response == null ? "" : result.response).split(/\r?\n[ \t]*\r?\n/).map(keep).filter(Boolean).join("\n\n");
      if (body.length >= 8) return { kind: "text", title: clean(result.tutor.title) || "Build My Business", headline: body, items: [], notes: [], awaiting: isAwaiting(result), tutor: true, long: true };
    }
    // A tutoring turn (nexus/tutor/tutor.js): the lesson is the screen, in type that can be read at length, and the line saying the tutor is an AI that can make mistakes (said with the first turn only) is the small print.
    if (result.tutor && typeof result.tutor === "object") {
      const paragraphs = String(result.response == null ? "" : result.response).split(/\n\s*\n/).map(clean).filter(Boolean);
      const isIntro = text => /^(?:I am an AI tutor|Mimi ni mwalimu wa AI)\b/.test(text);
      const body = paragraphs.filter(text => !isIntro(text)).join(" ");
      if (body.length >= 8) {
        const subject = clean(result.tutor.subject);
        const label = lang === "sw" ? "Mwalimu" : "Tutor";
        return { kind: "text", title: subject ? `${label}: ${subject}` : label, headline: body, items: [], notes: paragraphs.filter(isIntro), awaiting: isAwaiting(result), tutor: true };
      }
    }
    // A list written one item per line ("- Passport", "- Phone charger", as for "what should I pack for Kenya?"): each line is an item, a first line that is not an item is the title, and the other lines are the notes.
    // (clean() below joins every line into one paragraph, which showed such a list as "- Passport - Phone charger - Cash ...")
    const lines = String(result.response == null ? "" : result.response).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    // ("1. Say ..." numbered steps too, such as the steps for taking a course: kept in their order, their numbers kept)
    const isItem = line => /^(?:[-•*]|\d{1,2}[.)])\s+\S/.test(line);
    const itemLines = lines.filter(isItem);
    if (itemLines.length >= 3 && itemLines.length >= lines.length - 3) {
      const title = lines[0] && !isItem(lines[0]) ? clean(lines[0]) : "";
      const notes = lines.filter(line => !isItem(line) && clean(line) !== title).map(clean).slice(0, 5);
      return { kind: "list", title: title || (lang === "sw" ? "Orodha" : "Your list"), headline: "", items: itemLines.slice(0, 20).map(line => ({ name: clean(line.replace(/^[-•*]\s+/, "")), detail: "", extra: "" })), notes, awaiting: isAwaiting(result) };
    }
    const response = clean(result.response);
    if (response.length < 8) return null;
    // (a lesson or a practice interview that has just asked its question is waiting for the answer, so it stays up like a yes/no question; one that has ended clears as usual)
    const practice = /^conversation\.practice_(?:lesson|interview)$/.test(String(result.intent || "")) && (/\?\s*$/.test(response) || /say '?next/i.test(response));
    const awaiting = isAwaiting(result) || practice;
    // numbered items written in one line (the course finder, the steps still to do): one item to a line, each with its own number
    const numbered = numberedList(response);
    if (numbered) return { kind: "list", title: numbered.title, headline: "", items: numbered.items.map(name => ({ name, detail: "", extra: "" })), notes: sentences(numbered.rest).slice(0, 30), awaiting };
    // "Your listings: a; b; c." or "I found 8 clinic option(s): a; b; c.": a heading and a list
    const list = /^([^:]{3,120}):\s+(.+;.+)$/.exec(response);
    if (list) {
      const items = splitItems(list[2]);
      if (items.length >= 2 && shortItems(items)) return { kind: "list", title: clean(list[1]), headline: "", items: items.slice(0, 12).map(name => ({ name, detail: "", extra: "" })), notes: [], awaiting };
    }
    const parts = sentences(response);
    // A practice lesson: the lesson itself is the screen ("The letter A. A is for apple. Which letter does ... start with?"), the instructions for it are the small print.
    const hintAt = result.intent === "conversation.practice_lesson" ? parts.findIndex(part => /^Say '?next/i.test(part)) : -1;
    if (hintAt >= 0 && parts.length > hintAt + 1) {
      return { kind: "text", title: lang === "sw" ? "Somo fupi" : "Practice lesson", headline: parts.slice(hintAt + 1).join(" "), items: [], notes: [parts[hintAt]], awaiting };
    }
    // "...no checkout. Maize seed lot in A; Compost in B; Tools in C.": the sentence that is a list of things becomes the list
    // (not the "Sources: a; b; c" line of a guide, and not a sentence whose pieces are whole clauses: those are prose with semicolons, not a list of things)
    const listAt = parts.findIndex(part => !/^Sources?:/i.test(part) && splitItems(part).length >= 3 && shortItems(splitItems(part)));
    if (listAt >= 0) {
      const items = splitItems(parts[listAt]);
      const rest = parts.filter((part, i) => i !== listAt);
      return { kind: "list", title: rest[0] || "", headline: "", items: items.slice(0, 12).map(name => ({ name, detail: "", extra: "" })), notes: rest.slice(1, 30), awaiting };
    }
    // (a long answer is shown whole: the screen scrolls, and a guide's last sentence can be the one that matters, such as a help line)
    return { kind: "text", title: "", headline: parts[0] || response, items: [], notes: parts.slice(1, 30), awaiting };
  }

  const STYLE_ID = "kyro-result-screen-style";
  const STYLE = `
[data-kyro-result] { position: fixed; inset: 0; z-index: 2147482500; display: flex; flex-direction: column; gap: 18px; padding: clamp(24px, 7vw, 64px); box-sizing: border-box; overflow-y: auto; background: #080b10; color: #f1f5f9; font-family: inherit; }
[data-kyro-result]::before, [data-kyro-result]::after { content: ""; flex: 1 1 0; }
[data-kyro-result] h2 { margin: 0; font-size: clamp(1.1rem, 4vw, 1.5rem); font-weight: 600; letter-spacing: .02em; text-transform: uppercase; color: #94a3b8; }
[data-kyro-result] p.kyro-result-headline { color: #f1f5f9; margin: 0; font-size: clamp(1.7rem, 6.5vw, 2.8rem); line-height: 1.25; font-weight: 600; max-width: 22em; }
[data-kyro-result] p.kyro-result-lesson { font-size: clamp(1.3rem, 3.8vw, 1.8rem); line-height: 1.45; font-weight: 500; max-width: 32em; }
[data-kyro-result] p.kyro-result-long { white-space: pre-line; text-align: left; font-size: clamp(1.05rem, 3vw, 1.35rem); }
[data-kyro-result] .kyro-result-note { margin: 0; max-width: 34em; font-size: clamp(1rem, 3.4vw, 1.2rem); line-height: 1.5; color: #cbd5e1; }
[data-kyro-result] .kyro-result-lead { margin: 0; color: #94a3b8; font-size: clamp(.95rem, 3.2vw, 1.1rem); }
[data-kyro-result] ol, [data-kyro-result] ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 14px; max-width: 34em; }
[data-kyro-result] li { padding: 14px 18px; border-radius: 16px; background: rgba(255,255,255,.07); }
[data-kyro-result] li.kyro-result-pickable { padding: 0; }
[data-kyro-result] .kyro-result-pick { display: block; width: 100%; padding: 14px 18px; border: 0; border-radius: 16px; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
[data-kyro-result] .kyro-result-name { display: block; font-size: clamp(1.2rem, 4.4vw, 1.6rem); font-weight: 600; }
[data-kyro-result] .kyro-result-detail { display: block; margin-top: 2px; font-size: clamp(.95rem, 3.2vw, 1.1rem); color: #cbd5e1; }
[data-kyro-result] .kyro-result-extra { display: block; margin-top: 2px; font-size: clamp(.9rem, 3vw, 1rem); color: #94a3b8; }
[data-kyro-result="help"] ul { gap: 6px; }
[data-kyro-result="help"] li { padding: 0; background: none; }
[data-kyro-result="help"] .kyro-result-name { font-weight: 500; font-size: clamp(1.1rem, 4vw, 1.35rem); color: #e2e8f0; }
[data-kyro-result] .kyro-result-links { display: grid; gap: 10px; max-width: 34em; margin-top: 4px; }
[data-kyro-result] .kyro-result-links a { display: block; padding: 14px 18px; border-radius: 16px; background: #14b8a6; color: #04201c; text-decoration: none; }
[data-kyro-result] .kyro-result-group { margin: 14px 0 0; font-size: clamp(.95rem, 3.2vw, 1.1rem); font-weight: 600; color: #94a3b8; }
[data-kyro-result] .kyro-result-link-name { display: block; font-size: clamp(1.1rem, 4vw, 1.35rem); font-weight: 700; }
[data-kyro-result] .kyro-result-offers { display: flex; flex-wrap: wrap; gap: 10px; max-width: 36em; margin-top: 6px; }
[data-kyro-result] .kyro-result-offer { padding: 14px 22px; border: 0; border-radius: 14px; background: #f1f5f9; color: #080b10; font-size: clamp(1rem, 3.6vw, 1.2rem); font-weight: 700; cursor: pointer; }
[data-kyro-result] .kyro-result-link-host { display: block; margin-top: 2px; font-size: clamp(.85rem, 2.8vw, .95rem); font-weight: 600; opacity: .75; letter-spacing: .01em; }
[data-kyro-result] .kyro-result-link-title { display: block; margin-top: 2px; font-size: clamp(.9rem, 3vw, 1rem); opacity: .85; }
[data-kyro-result] .kyro-result-small { margin: 0; max-width: 34em; font-size: .9rem; color: #94a3b8; }
[data-kyro-result] .kyro-result-close { position: absolute; top: 12px; right: 12px; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; background: rgba(255,255,255,.10); color: #f1f5f9; font-size: 1.7rem; line-height: 1; cursor: pointer; }
`;

  function element(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function show(doc, model, handlers, lang) {
    if (!doc || !doc.body || !model) return null;
    remove(doc);
    if (!doc.getElementById(STYLE_ID)) {
      const style = doc.createElement("style");
      style.id = STYLE_ID; style.textContent = STYLE;
      (doc.head || doc.body).appendChild(style);
    }
    const screen = doc.createElement("section");
    screen.setAttribute("data-kyro-result", model.kind);
    screen.setAttribute("data-kyro-result-at", String(Date.now()));
    if (model.awaiting) screen.setAttribute("data-kyro-result-awaiting", "true");
    screen.setAttribute("role", "dialog");
    screen.setAttribute("aria-live", "polite");
    screen.setAttribute("aria-label", model.title || model.headline || "Answer");
    if (model.title) screen.appendChild(element(doc, "h2", "", model.title));
    if (model.id) screen.setAttribute("data-kyro-result-id", model.id);
    if (model.headline) screen.appendChild(element(doc, "p", model.tutor ? (model.long ? "kyro-result-headline kyro-result-lesson kyro-result-long" : "kyro-result-headline kyro-result-lesson") : "kyro-result-headline", model.headline));
    // "open health": what Kyro can do first, then what to say (the sentences are plain text, not buttons)
    if (model.kind === "help") for (const note of model.notes || []) screen.appendChild(element(doc, "p", "kyro-result-note", note));
    if (model.lead) screen.appendChild(element(doc, "p", "kyro-result-lead", model.lead));
    if (model.items.length) {
      const list = element(doc, model.kind === "places" ? "ol" : "ul", "");
      for (const item of model.items) {
        const li = doc.createElement("li");
        let box = li;
        if (item.command) {
          box = element(doc, "button", "kyro-result-pick");
          box.type = "button"; box.setAttribute("data-kyro-pick", item.command);
          box.addEventListener("click", () => { if (handlers && typeof handlers.onOffer === "function") handlers.onOffer({ id: "kl-pick", label: item.name, command: item.command }); });
          li.className = "kyro-result-pickable"; li.appendChild(box);
          screen.setAttribute("data-kyro-keep", "true"); // (something to tap: the screen stays until it is closed)
        }
        box.appendChild(element(doc, "span", "kyro-result-name", item.name));
        if (item.detail) box.appendChild(element(doc, "span", "kyro-result-detail", item.detail));
        if (item.extra) box.appendChild(element(doc, "span", "kyro-result-extra", item.extra));
        list.appendChild(li);
      }
      screen.appendChild(list);
    }
    if (model.kind !== "help") for (const note of model.notes || []) screen.appendChild(element(doc, "p", model.kind === "places" ? "kyro-result-small" : "kyro-result-note", note));
    // the pages behind a live answer, each one a real link to tap (a page cannot be opened for a person by voice alone: a browser only opens one when it is tapped)
    if (Array.isArray(model.links) && model.links.length) {
      const nav = element(doc, "nav", "kyro-result-links");
      nav.setAttribute("aria-label", t(lang).pages);
      let lastGroup = "";
      for (const link of model.links) {
        if (link.group && link.group !== lastGroup) { lastGroup = link.group; nav.appendChild(element(doc, "h3", "kyro-result-group", link.group)); }
        const a = doc.createElement("a");
        a.href = link.url; a.target = "_blank"; a.rel = "noopener noreferrer";
        a.setAttribute("data-kyro-source-link", "true");
        a.appendChild(element(doc, "span", "kyro-result-link-name", `${t(lang).open} ${link.label}`));
        if (link.title) a.appendChild(element(doc, "span", "kyro-result-link-title", link.title));
        if (link.host) a.appendChild(element(doc, "span", "kyro-result-link-host", link.host)); // (the website itself, so the person can see where the button goes)
        nav.appendChild(a);
      }
      screen.appendChild(nav);
      screen.setAttribute("data-kyro-keep", "true"); // (a page to tap: the screen stays until it is closed)
    }
    // what to do next: each button sends the same command the person could say ("Walk me through it", "Save the steps as a checklist")
    if (Array.isArray(model.offers) && model.offers.length) {
      const row = element(doc, "div", "kyro-result-offers");
      for (const offer of model.offers) {
        const button = element(doc, "button", "kyro-result-offer", offer.label);
        button.type = "button"; button.setAttribute("data-kyro-offer", offer.id);
        button.addEventListener("click", () => { if (handlers && typeof handlers.onOffer === "function") handlers.onOffer(offer); });
        row.appendChild(button);
      }
      screen.appendChild(row);
      screen.setAttribute("data-kyro-keep", "true"); // (a choice to make: the screen stays until it is closed)
    }
    const close = element(doc, "button", "kyro-result-close", "×");
    close.type = "button"; close.setAttribute("aria-label", t(lang).close);
    close.addEventListener("click", () => { if (handlers && typeof handlers.onClose === "function") handlers.onClose(); });
    screen.appendChild(close);
    doc.body.appendChild(screen);
    return screen;
  }

  function remove(doc) {
    if (!doc || typeof doc.querySelectorAll !== "function") return false;
    const screens = doc.querySelectorAll("[data-kyro-result]");
    for (let i = 0; i < screens.length; i += 1) screens[i].remove();
    return screens.length > 0;
  }

  return Object.freeze({ buildModel, helpModel, show, remove, isAwaiting, distanceText, sourceLinks, offerButtons, TEXT });
});
