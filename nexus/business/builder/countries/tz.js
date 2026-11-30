"use strict";
module.exports = Object.freeze({
  code: "tz",
  name: "Tanzania",
  adjective: "Tanzanian",
  currency: "TZS",
  checkedOn: "29 November 2026",
  sources: {
    brelaNames: { name: "BRELA: Registration of business names (Kiswahili)", url: "https://www.brela.go.tz/services/registration-of-business-names" },
    brelaCompanies: { name: "BRELA: Registration of companies", url: "https://www.brela.go.tz/services/registration-of-companies" },
    brelaNameFees: { name: "BRELA: Business name fees (Kiswahili)", url: "https://www.brela.go.tz/pages/tozo-za-majina-ya-biashara" },
    brelaCompanyFees: { name: "BRELA: Company fees (Kiswahili)", url: "https://www.brela.go.tz/pages/tozo-za-kampuni" },
    bpra: { name: "Zanzibar Business and Property Registration Agency: Firm registration", url: "https://www.bpra.go.tz/services/firm-registration/" },
    traStart: { name: "Tanzania Revenue Authority: Starting Business", url: "https://www.tra.go.tz/page/starting-business-income-for-individuals-and-paying-taxes" },
    traIncome: { name: "Tanzania Revenue Authority: Income Tax for Individuals", url: "https://www.tra.go.tz/page/income-tax-for-individuals" },
    traVat: { name: "Tanzania Revenue Authority: Value Added Tax", url: "https://www.tra.go.tz/page/value-added-tax-vat" },
    traOnlineFaq: { name: "Tanzania Revenue Authority: Online business questions and answers", url: "https://www.tra.go.tz/ajax/faq/59" },
    brelaLicence: { name: "BRELA: Class A business licences (Kiswahili)", url: "https://www.brela.go.tz/services/patents" },
    tausi: { name: "PO-RALG (local government ministry): TAUSI portal", url: "https://tausi.tamisemi.go.tz/" },
    sidoFormal: { name: "SIDO: Formalising products and businesses (Kiswahili)", url: "https://www.sido.go.tz/pages/business-formalization" },
    sidoAdvice: { name: "SIDO: Technical advisory services (Kiswahili)", url: "https://www.sido.go.tz/pages/technical-advisory" },
    sidoLoans: { name: "SIDO: Loan services (Kiswahili)", url: "https://www.sido.go.tz/pages/loan-programs" },
    nyasa: { name: "Nyasa District Council: public notice of 14 October 2026 on group loans (home page, Kiswahili)", url: "https://nyasadc.go.tz/" }
  },
  register: {
    text: "In Mainland Tanzania, BRELA (the business registration agency) registers business names and companies. Partnerships also register there. One person may choose to register a business name. Up to 20 people can share one. Companies can be private or public. To register a name you must be Tanzanian, 18 or older, with a national ID number (NIN), your own registered phone, email, business address and owners' home address. Steps: 1) Visit bos.brela.go.tz. 2) Create an account or log in. 3) Choose online services, then business name or company. 4) Fill in details and upload documents. 5) Pay by mobile money or bank. Work starts after payment. Company owners and directors need national ID numbers; foreign directors use a passport. Directors need a TIN (tax number). Zanzibar has its own agency, BPRA.",
    fees: "BRELA business name: application TZS 15,000, plus TZS 5,000 every year. Company with share capital: TZS 95,000 for capital above 20,000 up to 1 million; TZS 175,000 above 1 million up to 5 million; TZS 260,000 above 5 million up to 20 million; more for bigger capital. Company yearly return: TZS 22,000.",
    sources: ["brelaNames", "brelaCompanies", "brelaNameFees", "brelaCompanyFees", "traStart", "bpra"]
  },
  tax: {
    text: "Tanzania Revenue Authority (TRA) gives your TIN (tax number). Apply online within 15 days of starting, with national ID, passport or voter ID, a local government letter and a lease or title deed. TRA then interviews you to estimate tax. Simple tax for a resident with only business income and yearly sales up to TZS 200 million (you may opt out): up to 4 million, nothing. Above 4 to 7 million: 100,000 without full records; with full records, 3% of sales above 4 million. Above 7 to 11 million: 250,000 without; with records, 90,000 plus 3% above 7 million. Above 11 million: 3.5% of sales. Transport has other rates. First-time TIN holders starting a business in this system can apply for 12 months without income tax. VAT registration is required at 200 million sales in 12 months or 100 million in 6; professionals have no minimum.",
    sources: ["traStart", "traIncome", "traVat", "traOnlineFaq"]
  },
  licence: {
    text: "A business licence is permission to trade. Class A is for national or international businesses, or ones guided by national policy: apply to BRELA at bos.brela.go.tz. Class B is for others: your district or municipal council issues it. The TAUSI portal (tausi.tamisemi.go.tz) lets you apply for and renew council licences; sign up with your national ID details and add your TIN. For Class A, one person needs a national ID number, TIN, proof of business premises, tax clearance (proof from TRA about your taxes) and any regulator's permit. TAUSI also lists liquor, hotel, building and fishing permits. SIDO says makers with TZS 50,000 to 75 million capital, not counting land and buildings, can get the standards bureau (TBS) quality mark free through SIDO. I could not confirm licence fees.",
    sources: ["brelaLicence", "tausi", "traStart", "sidoFormal"]
  },
  support: [
    {
      name: "SIDO (Small Industries Development Organisation)",
      what: "Technical advice on equipment, production, safety, new products and quality, at regional offices or your workplace. Call +255 22 215 1948.",
      who: "Entrepreneurs, especially people who make goods. I could not confirm which services are free.",
      source: "sidoAdvice"
    },
    {
      name: "TRA taxpayer help",
      what: "Education officers in regional offices explain taxes and registration. Free phone: 0800 750 075, 0800 780 078 or 0800 110 016. WhatsApp: 0744 233 333.",
      who: "Anyone starting or running a business, including online sellers.",
      source: "traOnlineFaq"
    },
    {
      name: "BRELA help desk",
      what: "Answers about registering names, companies and Class A licences. Phone +255 22 221 2800. Email maoni@brela.go.tz.",
      who: "People registering a business in Mainland Tanzania.",
      source: "brelaNames"
    }
  ],
  funding: [
    {
      name: "SIDO small loans (NEDF fund)",
      what: "Loans up to TZS 5 million; interest 9% a year for production, 12% for other work; repay in 6 months to 3 years. Ask SIDO if money is available now.",
      who: "Tanzanians 18+ with a registered name or licence, a study showing the project can pay, fixed premises, local leaders' backing, business bank account; guarantors and security, or group savings.",
      source: "sidoLoans"
    },
    {
      name: "SIDO bank-linked larger loans",
      what: "TZS 7 to 50 million with CRDB bank for farm-produce work, or 8 to 500 million with Azania Bank for production. I could not confirm funds now.",
      who: "People who meet SIDO loan rules and have already received SIDO loans or services.",
      source: "sidoLoans"
    },
    {
      name: "Council group loans",
      what: "Example: Nyasa District Council offered 2026/27 loan money. Its closing date, 12 November 2026, has passed. Ask your own council about its next round.",
      who: "Qualifying groups of women, youth and people with disabilities. Check full rules with your council.",
      source: "nyasa"
    }
  ],
  scamWarning: "Use only official websites ending in go.tz and official offices. The tax authority says never share the one-time code sent to your phone with anyone.",
  unconfirmed: [
    "Business licence fees, and the current Class B steps for your council.",
    "Which kinds of work cannot use the simple tax; ask TRA. The Finance Act 2026 file could not be opened.",
    "The government business portal business.go.tz (server error).",
    "The standards bureau (TBS) page (security certificate error); free quality mark terms come from SIDO only.",
    "Full rules for council group loans; the Wezesha loan portal showed a blank page.",
    "Whether SIDO and other funds have money available now.",
    "The empowerment council (NEEC) is left out: its website showed an unrelated gambling link on 29 November 2026.",
    "Zanzibar tax, licence and funding rules.",
    "No official warning about fake registration agents was found."
  ]
});
