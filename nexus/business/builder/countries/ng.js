"use strict";

// Nigeria, for Build My Business. Every sentence restates the checked guide (nexus/knowledge/africa-small-business.js, the agencies' own pages, checked 10 October 2026).
const { SOURCES: S, CHECKED_ON } = require("../../../knowledge/africa-small-business.js");

module.exports = Object.freeze({
  code: "ng",
  name: "Nigeria",
  adjective: "Nigerian",
  currency: "NGN",
  checkedOn: CHECKED_ON,
  sources: { cac: S.cac, cacSite: S.cacSite, nrs: S.nrs, nrsTaxId: S.nrsTaxId, smedan: S.smedan, shop: S.smedanShop, funds: S.smedanFunds },
  register: {
    text: "The Corporate Affairs Commission (CAC) registers businesses. Its steps: search the name through your account on the CAC portal; reserve it (names are held up to 60 days, at most two options); complete pre-registration online and upload your documents; pay the filing and stamp duty fees on the portal; download your certificate. A business name has its own form asking for the name, the type of business, the start date and the main place of business. CAC also has accredited agents who can file for you.",
    fees: "I could not open the CAC fee schedule. Check the current fees on cac.gov.ng.",
    sources: ["cac", "cacSite"]
  },
  tax: {
    text: "The Nigeria Revenue Service (NRS) is the federal tax authority and has a Tax ID portal at taxid.nrs.gov.ng. Register with CAC first. Tax law was reformed recently, and published figures for the small company limit disagree, so ask NRS or a tax professional what you must file. A small company may still have to file returns even when no tax is due.",
    sources: ["nrs", "nrsTaxId"]
  },
  licence: {
    text: "Some businesses need other approvals. SMEDAN's One Stop Shop page lists agencies and their requirements, including NAFDAC for food and drugs, SON for product standards and NEPC for exports. Check with your local government about local permits. I could not confirm fees.",
    sources: ["shop"]
  },
  support: [
    { name: "SMEDAN", what: "The small business agency: registration on its portal, training, funding schemes, market links and trade fairs.", who: "Micro, small and medium businesses. Email info@smedan.gov.ng.", source: "smedan" },
    { name: "SMEDAN One Stop Shop", what: "One page listing what other agencies require.", who: "Anyone starting a business.", source: "shop" }
  ],
  funding: [
    { name: "SMEDAN funding schemes", what: "Low-interest loans and grants listed by SMEDAN, with a matching fund site. I could not confirm amounts or dates.", who: "Ask SMEDAN what is open now.", source: "funds" }
  ],
  scamWarning: "Use only the agency's own website or office, and be careful with anyone who asks for a fee to guarantee you a loan or grant.",
  unconfirmed: ["CAC fee amounts", "Current tax limits", "Which funding schemes are open now"]
});
