"use strict";

// The United States, for Build My Business. Every sentence restates the checked small-business guide (nexus/knowledge/us-small-business.js, official SBA, IRS, SCORE and CDFI pages, checked 9 October 2026).
// A state's own filing office and fees come from nexus/knowledge/state-entities-data.js and are added per state by content.js.
const { SOURCES: S, CHECKED_ON } = require("../../../knowledge/us-small-business.js");

module.exports = Object.freeze({
  code: "us",
  name: "the United States",
  adjective: "U.S.",
  currency: "USD",
  checkedOn: CHECKED_ON,
  sources: {
    register: S.sbaRegister, taxIds: S.sbaTaxIds, ein: { name: "IRS: apply for an employer identification number (EIN)", url: "https://www.irs.gov/businesses/small-businesses-self-employed/get-an-employer-identification-number" },
    licenses: S.sbaLicenses, local: S.localAssistance, score: S.scoreFaq, loans: S.sbaLoans, cdfi: S.cdfi, bank: S.sbaBank
  },
  register: {
    text: "How and where you register depends on your business structure and place. If you work under your own legal name as a sole proprietor, you may not need to register anywhere. LLCs, corporations, partnerships and nonprofits will probably need to register with each state where they do business, usually with the Secretary of State or a business agency, and need a registered agent in that state. A trade name (DBA) is registered separately.",
    fees: "State fees differ. The SBA says registration costs are usually under $300, but they vary by state and structure.",
    sources: ["register"]
  },
  tax: {
    text: "An Employer Identification Number (EIN) is your business's federal tax ID. The SBA says you need one to pay employees, to run a corporation or partnership, and to file certain tax returns. It is free from the IRS, so do not use a website that charges for it. Whether you also need a state tax ID depends on the state taxes your business must pay.",
    sources: ["taxIds", "ein"]
  },
  licence: {
    text: "Most businesses need some licences or permits, and which ones depend on what you do and where. A few activities need federal licences, such as alcohol, firearms, aviation, broadcasting and some agriculture. States regulate more, such as restaurants, construction and retail, and cities and counties set their own rules. Check the federal list, then your state, county and city.",
    sources: ["licenses", "local"]
  },
  support: [
    { name: "Small Business Development Centers", what: "Free or low-cost advice and training, including help with your plan and records.", who: "Find yours by ZIP code at sba.gov/local-assistance.", source: "local" },
    { name: "SCORE mentors", what: "Free mentoring; you do not need a business plan or an open business first.", who: "Ask for a mentor at score.org.", source: "score" },
    { name: "Women's and Veterans business centers", what: "Advice and training through SBA's partners.", who: "Search by ZIP code at sba.gov/local-assistance.", source: "local" }
  ],
  funding: [
    { name: "SBA microloans and loans", what: "SBA does not lend directly. Microloans go up to $50,000 through nonprofit lenders; Lender Match connects you with lenders.", who: "Small businesses that meet a lender's rules.", source: "loans" },
    { name: "Community lenders (CDFIs)", what: "Local lenders listed through the CDFI Fund.", who: "Choose your state at cdfifund.gov.", source: "cdfi" }
  ],
  scamWarning: "Apply only on official government sites or through a lender you have checked. Never pay a website for an EIN, and be careful with anyone who charges a fee to guarantee funding.",
  unconfirmed: []
});
