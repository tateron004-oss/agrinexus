"use strict";

// Kenya, for Build My Business. Every sentence restates the checked guide (nexus/knowledge/africa-small-business.js, the agencies' own pages, checked 10 October 2026).
const { SOURCES: S, CHECKED_ON } = require("../../../knowledge/africa-small-business.js");

module.exports = Object.freeze({
  code: "ke",
  name: "Kenya",
  adjective: "Kenyan",
  currency: "KES",
  checkedOn: CHECKED_ON,
  sources: { brs: S.brs, msea: S.msea, kra: S.kra, kraTot: S.kraTot, hustler: S.hustler },
  register: {
    text: "Businesses are registered by the Business Registration Service (BRS), online through eCitizen. BRS says reserving the name and registering the business are now one step: you submit your three preferred names and the full application online. Micro and small businesses can also register or formalise through the Micro and Small Enterprises Authority (MSEA) portal, msea.ecitizen.go.ke. Ask an advocate or accountant which business type suits you.",
    fees: "I could not read the fee amounts. Check the BRS fee schedule on brs.go.ke.",
    sources: ["brs", "msea"]
  },
  tax: {
    text: "The Kenya Revenue Authority (KRA) gives you a Personal Identification Number (PIN) on its iTax portal, itax.kra.go.ke. There are separate PIN pages for individuals, companies and partnerships, and not-for-profits. KRA's turnover tax page says turnover tax is 1.5 percent of gross sales for yearly sales over Kshs 1,000,000 and up to Kshs 25,000,000. A newer Finance Act notice may have changed this, so check KRA's current page before you rely on it.",
    sources: ["kra", "kraTot"]
  },
  licence: {
    text: "I have not read the county or sector permit rules for Kenya. Ask your county government office which permit your business needs, and ask MSEA or your county office about food, health or other special permits before you start selling.",
    sources: ["msea"]
  },
  support: [
    { name: "Micro and Small Enterprises Authority (MSEA)", what: "Registration and formalisation online, programmes, shared machinery for groups in some counties, and county offices.", who: "Micro and small businesses. Phone +254 20 3340006.", source: "msea" }
  ],
  funding: [
    { name: "Hustler Fund personal loan", what: "A government mobile loan from KES 100 to KES 50,000, repaid in 14 days, at 8 percent a year (9.5 percent if late). Confirm current terms before borrowing.", who: "Kenyan citizens 18 or older with ID and mobile money.", source: "hustler" }
  ],
  scamWarning: "Use only the official site, the USSD code or an agency office, and be careful with anyone who asks for a fee to guarantee you a loan or grant.",
  unconfirmed: ["BRS fee amounts", "County permit rules"]
});
