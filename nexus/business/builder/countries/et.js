"use strict";
module.exports = Object.freeze({
  code: "et",
  name: "Ethiopia",
  adjective: "Ethiopian",
  currency: "ETB",
  checkedOn: "29 November 2026",
  sources: {
    forms: { name: "Ministry of Justice: Business Associations Under the New Commercial Code", url: "https://justice.gov.et/en/article/business-associations-under-the-new-commercial-code/" },
    law980: { name: "Ministry of Justice: Commercial Registration and Business Licensing Proclamation No. 980/2016", url: "https://justice.gov.et/wp-content/uploads/2025/02/%E1%8A%A0%E1%8B%8B%E1%8C%85-%E1%89%81%E1%8C%A5%E1%88%AD-980-2008-1.pdf" },
    law1150: { name: "Ministry of Justice: Commercial Registration and Business Licensing (Amendment) Proclamation No. 1150/2019", url: "https://justice.gov.et/wp-content/uploads/2025/02/%E1%8A%A0%E1%8B%8B%E1%8C%85-%E1%89%81%E1%8C%A5%E1%88%AD-1150-2011.pdf" },
    reg392: { name: "Ministry of Justice: Commercial Registration and Licensing Regulation No. 392/2016", url: "https://justice.gov.et/wp-content/uploads/2025/02/%E1%8B%B0%E1%8A%95%E1%89%A5-%E1%89%81%E1%8C%A5%E1%88%AD-392-2009.pdf" },
    reg461: { name: "Ministry of Justice: Commercial Registration and Licensing (Amendment) Regulation No. 461", url: "https://justice.gov.et/wp-content/uploads/2025/02/%E1%8B%B0%E1%8A%95%E1%89%A5-%E1%89%81%E1%8C%A5%E1%88%AD-461-2012.pdf" },
    etrade: { name: "eTrade: Online Trade Registration and License System (only the page title could be read)", url: "https://etrade.gov.et/" },
    tax983: { name: "Ministry of Justice: Federal Tax Administration Proclamation No. 983/2016", url: "https://justice.gov.et/en/?jet_download=41d8b5936fa3e2df9daf5dddbac36c3034daca4a" },
    tax1395: { name: "Ministry of Justice: Proclamation No. 1395/2025 amending the Federal Income Tax Proclamation", url: "https://justice.gov.et/wp-content/uploads/2025/12/%E1%8A%A0%E1%8B%8B%E1%8C%85-%E1%89%81%E1%8C%A5%E1%88%AD-1395-2017.pdf" },
    mor: { name: "Ministry of Revenues: home page", url: "https://www.mor.gov.et/" },
    eed: { name: "Ethiopian Enterprise Development: About", url: "https://manuf-sme.gov.et/about" },
    dbeLease: { name: "Development Bank of Ethiopia: Lease Financing", url: "https://dbe.com.et/?stm_works=lease-financing" }
  },
  register: {
    text: "Business forms include sole trader (one person), general, limited or limited liability partnership, joint venture, share company, private limited company and one-person private limited company. You must be in the commercial register before you get a business licence. Register where your head office is, at the trade office that handles registration. Sole trader steps: 1) Get a TIN, your tax number. 2) Apply with an ID (passport, driving licence and employer ID can be used), two recent passport photos, your business address, the capital you will use, and your TIN certificate. Foreigners also need an investment licence. 3) Pay the fee and get your certificate. The online system is etrade.gov.et, but I could not read its pages. I could not confirm the fee amount.",
    fees: null,
    sources: ["forms", "law980", "reg392", "reg461", "etrade"]
  },
  tax: {
    text: "Get a TIN (tax number). Federal law says to apply within 21 days of becoming liable for tax, with proof of identity, which may include biometric data such as the rules set. You need a TIN to get a licence. Federal small business tax, for income from 8 July 2025: a person (not a company or other body) with yearly sales under 2,000,000 birr pays on total sales. Up to 100,000 birr: 2%. 100,001 to 500,000: 3%. 500,001 to 1,000,000: 5%. 1,000,001 to 1,500,000: 7%. 1,500,001 to under 2,000,000: 9%. Not for VAT-registered businesses or professional work such as accounting, consulting, construction, engineering, health or law. You may choose tax on profit instead. Ask your tax office what applies in your region. Ministry of Revenues free phone: 8199.",
    sources: ["tax983", "tax1395", "mor"]
  },
  licence: {
    text: "You may not do business without a valid business licence. As a sole trader, apply with ID, photos, your commercial registration certificate, your business address and, for some kinds of business, a certificate of competence from the government office for that sector. Some sectors, such as mining, banking and telecom, are licensed by other bodies. Show your licence and prices at your business. Renew it every year: between 1 Hamle and 30 Tahsas (Ethiopian calendar), or in your registered budget year. Late renewal costs extra, and a licence not renewed can be cancelled. Trading without a valid licence is a serious offence with heavy penalties. I could not confirm local permits.",
    sources: ["law980", "law1150", "reg392", "reg461"]
  },
  support: [
    {
      name: "Ethiopian Enterprise Development",
      what: "Government body that supports making-goods businesses with training, technology, finance support, supplies and market links. I could not confirm if it is free.",
      who: "Small and medium manufacturing businesses (businesses that make goods). It works with regional and city governments.",
      source: "eed"
    },
    {
      name: "Ministry of Revenues phone line (8199)",
      what: "Free phone number shown by the tax ministry. Listed hours, local time: Monday to Friday 2:00 to 11:00, Saturday 2:00 to 6:00.",
      who: "People who need to reach the tax ministry, for example about tax or a TIN.",
      source: "mor"
    }
  ],
  funding: [
    {
      name: "Development Bank of Ethiopia lease financing",
      what: "Machines and equipment bought for your business and paid over time. No used equipment. Apply in writing. I could not confirm it is open now.",
      who: "Capital of 500,000 to 9 million birr, business plan, workplace, 20% of project cost. Citizen or person of Ethiopian origin, living there at least 1 year.",
      source: "dbeLease"
    }
  ],
  scamWarning: "Use only government offices and official websites; check the address carefully (the Development Bank uses dbe.com.et, many agencies use .gov.et). Never use false papers for registration or a licence.",
  unconfirmed: [
    "Current registration and licence fees, and how long they take; check with the trade office.",
    "Online steps on etrade.gov.et (pages stayed blank) and the Ministry of Trade site (expired security certificate).",
    "Regional and city rules, local permits, and regional tax rules.",
    "The VAT registration level; check with the Ministry of Revenues.",
    "Ministry of Labor and Skills help centres (website could not be opened).",
    "Whether Development Bank lease financing is open now, and whether support services are free.",
    "No official warning about fake agents was found."
  ]
});
