"use strict";

// SAVE MY SALES, EXPENSES OR CUSTOMERS AS A SPREADSHEET (13 December 2026): a file the owner can hand to a bookkeeper. It is a CSV (opens in Excel and Google Sheets), saved as a document
// with a Download button. It holds only what the person recorded: the farm and shop books (nexus/farmwork) and the business workspace's money entries and contacts. Nothing is worked out or guessed.
//   spreadsheetRequest(text) -> { money: boolean, customers: boolean } | null
//   moneyCsv(farmRows, clients) / customersCsv(farmParties, clients) -> { text, count }

const LEAD = "^(?:(?:please|kyro|nexus|hey kyro|hey|ok|okay)[, ]+|(?:can|could|would) you\\s+(?:please\\s+)?)*";
const ONE = "(?:sales|expenses?|income|spending|costs|money(?: records?)?|books|transactions|records|customers?(?: list)?|clients?(?: list)?|buyers|leads|contacts(?: list)?)";
const WHAT = `(?:all\\s+(?:of\\s+)?)?(?:my|our|the)\\s+(?:business\\s+|shop\\s+|farm\\s+)?(${ONE}(?:(?:\\s*,\\s*|\\s+and\\s+)(?:(?:my|our|the)\\s+)?${ONE})*)`;
const SHEET = "(?:spread\\s?sheet|excel(?:\\s+(?:file|sheet))?|csv(?:\\s+file)?)";
const FOR = "(?:\\s+for\\s+(?:my|our|the)\\s+(?:accountant|bookkeeper|book keeper|tax (?:person|preparer)|records|taxes))?(?:\\s+please)?[.!?]*$";
const PATTERNS = [
  new RegExp(`${LEAD}(?:save|export|download|put|turn|get|give me|make|create)\\s+(?:me\\s+)?(?:a copy of\\s+)?${WHAT}\\s+(?:as|to|into|in|on)\\s+(?:a\\s+|an\\s+)?${SHEET}${FOR}`, "i"),
  new RegExp(`${LEAD}(?:make|create|give me|get me|send me|i need|i want)\\s+(?:me\\s+)?(?:a|an)\\s+${SHEET}\\s+(?:of|with|for|from)\\s+${WHAT}${FOR}`, "i"),
  new RegExp(`${LEAD}(?:export|download)\\s+${WHAT}${FOR}`, "i")
];

function spreadsheetRequest(text) {
  const said = String(text || "").replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  if (!said || said.length > 200) return null;
  for (const pattern of PATTERNS) {
    const found = pattern.exec(said);
    if (!found) continue;
    const what = found[1].toLowerCase();
    const customers = /customer|client|buyer|lead|contact/.test(what);
    const money = /sales|expense|income|spending|cost|money|books|transaction|record(?!s? list)/.test(what.replace(/(?:customer|client|contact)s? (?:list|records?)/g, ""));
    return { money: money || !customers, customers };
  }
  return null;
}

// The headings and the words the file adds itself, in the person's language (what they recorded stays as they said it). A first draft in the other languages: a native speaker should read each.
// money: date, type, category, item, who, amount, currency, paid, from | people: name, phone or email, type, need, stage or area, follow up, from | expense, income, yes, no, my books, my contacts, money title, people title
const WORDS = Object.freeze({
  en: ["Date,Type,Category,Item or note,Who,Amount,Currency,Paid,From", "Name,Phone or email,Type,Need or products,Stage or area,Follow up on,From", "Expense", "Sale or income", "Yes", "No", "My books", "My contacts", "Sales and expenses", "Customers"],
  es: ["Fecha,Tipo,Categoría,Artículo o nota,Quién,Importe,Moneda,Pagado,Origen", "Nombre,Teléfono o correo,Tipo,Necesidad o productos,Etapa o zona,Seguimiento,Origen", "Gasto", "Venta o ingreso", "Sí", "No", "Mis cuentas", "Mis contactos", "Ventas y gastos", "Clientes"],
  fr: ["Date,Type,Catégorie,Article ou note,Qui,Montant,Devise,Payé,Source", "Nom,Téléphone ou e-mail,Type,Besoin ou produits,Étape ou zone,Relance le,Source", "Dépense", "Vente ou revenu", "Oui", "Non", "Mes comptes", "Mes contacts", "Ventes et dépenses", "Clients"],
  pt: ["Data,Tipo,Categoria,Item ou nota,Quem,Valor,Moeda,Pago,Origem", "Nome,Telefone ou e-mail,Tipo,Necessidade ou produtos,Etapa ou área,Retornar em,Origem", "Despesa", "Venda ou receita", "Sim", "Não", "Minhas contas", "Meus contatos", "Vendas e despesas", "Clientes"],
  sw: ["Tarehe,Aina,Kundi,Bidhaa au maelezo,Nani,Kiasi,Sarafu,Imelipwa,Chanzo", "Jina,Simu au barua pepe,Aina,Hitaji au bidhaa,Hatua au eneo,Fuatilia tarehe,Chanzo", "Matumizi", "Mauzo au mapato", "Ndiyo", "Hapana", "Daftari langu", "Anwani zangu", "Mauzo na matumizi", "Wateja"],
  ar: ["التاريخ,النوع,الفئة,الصنف أو ملاحظة,من,المبلغ,العملة,مدفوع,المصدر", "الاسم,الهاتف أو البريد,النوع,الحاجة أو المنتجات,المرحلة أو المنطقة,المتابعة في,المصدر", "مصروف", "بيع أو دخل", "نعم", "لا", "دفاتري", "جهات اتصالي", "المبيعات والمصروفات", "العملاء"],
  ha: ["Kwanan wata,Iri,Rukuni,Kaya ko bayani,Wa,Adadi,Kuɗi,An biya,Daga", "Suna,Waya ko imel,Iri,Buƙata ko kaya,Mataki ko yanki,Bibiya ranar,Daga", "Kashewa", "Sayarwa ko samu", "Eh", "A'a", "Littafina", "Lambobina", "Sayarwa da kashewa", "Abokan ciniki"],
  am: ["ቀን,ዓይነት,ምድብ,ዕቃ ወይም ማስታወሻ,ማን,መጠን,ገንዘብ,ተከፍሏል,ምንጭ", "ስም,ስልክ ወይም ኢሜይል,ዓይነት,ፍላጎት ወይም ምርቶች,ደረጃ ወይም አካባቢ,ክትትል ቀን,ምንጭ", "ወጪ", "ሽያጭ ወይም ገቢ", "አዎ", "አይ", "የእኔ መዝገብ", "የእኔ አድራሻዎች", "ሽያጭ እና ወጪ", "ደንበኞች"],
  yo: ["Ọjọ́,Irú,Ìsọ̀rí,Ọjà tàbí àkíyèsí,Ta ni,Iye,Owó,Ti san,Láti", "Orúkọ,Fóònù tàbí ímeèlì,Irú,Àìní tàbí ọjà,Ìpele tàbí agbègbè,Tẹ̀lé ní,Láti", "Ìnáwó", "Títà tàbí owó wíwọlé", "Bẹ́ẹ̀ni", "Rárá", "Ìwé mi", "Àwọn olùbásọ̀rọ̀ mi", "Títà àti ìnáwó", "Àwọn oníbàárà"],
  ig: ["Ụbọchị,Ụdị,Otu,Ihe ma ọ bụ ndetu,Onye,Ego ole,Ụdị ego,Akwụọla,Site na", "Aha,Ekwentị ma ọ bụ email,Ụdị,Mkpa ma ọ bụ ngwaahịa,Ọkwa ma ọ bụ mpaghara,Soro na,Site na", "Mmefu", "Ire ma ọ bụ ego mbata", "Ee", "Mba", "Akwụkwọ m", "Ndị m na-akpọ", "Ire na mmefu", "Ndị ahịa"]
});
function wordsFor(language) {
  const [money, people, expense, income, yes, no, books, contacts, moneyTitle, peopleTitle] = WORDS[String(language || "").toLowerCase().split(/[-_]/)[0]] || WORDS.en;
  return { money: money.split(","), people: people.split(","), expense, income, yes, no, books, contacts, moneyTitle, peopleTitle };
}

// A cell a spreadsheet program would run as a formula ("=...", "+...", "@...") is written as plain text.
function cell(value) {
  let text = String(value ?? "").replace(/\r?\n/g, " ").trim();
  if (typeof value !== "number" && /^[=+\-@\t]/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text) && !/^\+\d[\d ()-]+$/.test(text)) text = `'${text}`;
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
// A saved document holds at most 50,000 characters (documents/executor.js), and a cut there would break a row in half: the newest whole rows are kept and the caller is told how many were left out.
const MAX_CHARACTERS = 49000;
function table(header, rows) {
  const head = header.map(cell).join(",");
  const lines = rows.map(row => row.map(cell).join(","));
  let size = head.length;
  let from = lines.length;
  while (from > 0 && size + lines[from - 1].length + 2 <= MAX_CHARACTERS) { size += lines[from - 1].length + 2; from -= 1; }
  return { text: [head, ...lines.slice(from)].join("\r\n"), count: rows.length - from, left: from };
}

function moneyCsv(farmRows = [], clients = [], language = "en") {
  const words = wordsFor(language);
  const rows = [];
  for (const record of farmRows) {
    const data = record?.data || {};
    rows.push([data.day || "", data.type === "expense" ? words.expense : words.income, data.category || "", data.item || data.note || "", data.party || "", Number(data.amount) || 0, data.currency || "", data.unpaid ? words.no : words.yes, words.books]);
  }
  for (const client of clients) {
    const name = client?.data?.info?.businessName || "Business";
    for (const row of client?.data?.editable?.transactions || []) rows.push([row.date || "", row.type === "expense" ? words.expense : words.income, row.category || "", row.description || "", row.donor || row.party || "", Number(row.amount) || 0, row.currency || "", words.yes, name]);
  }
  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return table(words.money, rows);
}

function customersCsv(farmParties = [], clients = [], language = "en") {
  const words = wordsFor(language);
  const rows = [];
  for (const record of farmParties) {
    const data = record?.data || {};
    rows.push([data.name || "", data.phone || "", data.role || "", data.products || "", data.area || "", "", words.contacts]);
  }
  for (const client of clients) {
    const name = client?.data?.info?.businessName || "Business";
    for (const row of client?.data?.editable?.leads || []) rows.push([row.name || "", row.contact || "", row.type || "", row.need || "", row.stage || "", row.followUpDate || "", name]);
  }
  return table(words.people, rows);
}

module.exports = Object.freeze({ spreadsheetRequest, moneyCsv, customersCsv, cell, wordsFor });
