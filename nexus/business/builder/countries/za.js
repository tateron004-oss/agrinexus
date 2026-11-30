"use strict";
module.exports = Object.freeze({
  code: "za",
  name: "South Africa",
  adjective: "South African",
  currency: "ZAR",
  checkedOn: "29 November 2026",
  sources: {
    cipcAbout: { name: "Companies and Intellectual Property Commission: About Registering a Business", url: "https://www.cipc.co.za/?page_id=10462" },
    cipcEnterprise: { name: "Companies and Intellectual Property Commission: Enterprise Registration", url: "https://www.cipc.co.za/?page_id=149" },
    cipcHome: { name: "Companies and Intellectual Property Commission: Home page", url: "https://www.cipc.co.za/" },
    cipcReturns: { name: "Companies and Intellectual Property Commission: Reminder to file Annual Returns", url: "https://www.cipc.co.za/?p=19610" },
    bizportal: { name: "BizPortal (CIPC): Home page", url: "https://www.bizportal.gov.za/" },
    bizportalReg: { name: "BizPortal (CIPC): Company registration sign-in", url: "https://www.bizportal.gov.za/company_reg.aspx" },
    sarsGuide: { name: "South African Revenue Service: Small Business Essential Tax Guide", url: "https://www.sars.gov.za/wp-content/uploads/Docs/SmallBusiness/Small-business-leaflet-English-2026_updated-2-April-2026.pdf" },
    sarsTurnover: { name: "South African Revenue Service: Turnover Tax", url: "https://www.sars.gov.za/types-of-tax/turnover-tax/" },
    sarsExcluded: { name: "South African Revenue Service: Who does not qualify for Turnover Tax", url: "https://www.sars.gov.za/faq/faq-who-does-not-qualify-to-be-registered-for-turnover-tax/" },
    sarsVat: { name: "South African Revenue Service: Register for VAT", url: "https://www.sars.gov.za/types-of-tax/value-added-tax/register-for-vat/" },
    sarsScams: { name: "South African Revenue Service: Scams and Phishing", url: "https://www.sars.gov.za/targeting-tax-crime/scams-and-phishing/" },
    sarsSmall: { name: "South African Revenue Service: Small Businesses", url: "https://www.sars.gov.za/businesses-and-employers/small-businesses-taxpayers/" },
    knysna: { name: "Knysna Municipality: How do I apply for a business licence?", url: "https://www.knysna.gov.za/how-do-i/how-do-i-apply-for-a-business-licence/" },
    langeberg: { name: "Langeberg Municipality: How to apply for a Business License", url: "https://www.langeberg.gov.za/all-news/item/how-to-apply-for-a-business-license.html" },
    foodRules: { name: "Department of Health: Hygiene regulations for food premises (R638 of 2018)", url: "https://www.health.gov.za/wp-content/uploads/2024/10/Regulations-governing-general-hygiene-requirements-for-food-premises-the-transport-of-food-and-related-matters-R638-of-2018.pdf" },
    spazaGuide: { name: "SAnews (government news agency): Guideline to apply for R500 million spaza support fund", url: "https://www.sanews.gov.za/south-africa/guideline-apply-r500-million-spaza-support-fund" },
    spazaUpdate: { name: "SAnews (government news agency): Government approves R179.6 million for spaza shop support", url: "https://www.sanews.gov.za/south-africa/government-approves-r1796-million-spaza-shop-support" },
    spazaScam: { name: "SAnews (government news agency): Beware of fake spaza fund application assistants", url: "https://www.sanews.gov.za/south-africa/beware-fake-spaza-fund-application-assistants" },
    sedfaHome: { name: "Small Enterprise Development and Finance Agency: Home page", url: "https://www.sedfa.org.za/" },
    sedfaFinance: { name: "Small Enterprise Development and Finance Agency: Financial Support", url: "https://www.sedfa.org.za/financial-support/" },
    sedfaTrep: { name: "Small Enterprise Development and Finance Agency: Township and Rural Entrepreneurship Programme", url: "https://www.sedfa.org.za/trep/" },
    nydaWarning: { name: "South African Government: NYDA warns against misinformation and fraudulent online behaviour", url: "https://www.gov.za/news/media-statements/nyda-warns-against-misinformation-and-fraudulent-online-behaviour-26-aug-2025" },
    nydaNews: { name: "SAnews (government news agency): NYDA shifts focus from grants to broader youth development agenda", url: "https://www.sanews.gov.za/south-africa/nyda-shifts-focus-grants-broader-youth-development-agenda" }
  },
  register: {
    text: "The Companies and Intellectual Property Commission (CIPC) registers companies and co-operatives. A sole trader (one owner) or a partnership does not have to register with CIPC. A basic co-operative needs at least five people, or two organisations. Steps for a company: 1. Sign up as a CIPC customer, using your ID number. Without a South African ID, you can get a CIPC customer code. 2. Choose a name (you can offer up to four choices), or register without one. 3. Apply on BizPortal (bizportal.gov.za) or CIPC e-Services online. 4. The company is then registered for income tax with the tax office automatically. 5. Every year, file an annual return with CIPC, within 30 business days after the company's anniversary date. If you keep failing to file, the company can be removed from the register.",
    fees: "Private company: R125 without a name, or R175 including a name. Name reservation on its own: R50 per application, not refunded; a reserved name lasts 6 months. I could not confirm co-operative fees or the yearly annual return fee; check with CIPC.",
    sources: ["cipcAbout", "cipcEnterprise", "cipcHome", "cipcReturns", "bizportal", "bizportalReg", "sarsGuide"]
  },
  tax: {
    text: "The South African Revenue Service (SARS) collects tax. Sole traders and partners register for personal income tax on SARS eFiling (online) and declare business income each year. They must also register for provisional tax (paying in advance, twice a year), unless on Turnover Tax. Companies get a tax number automatically after CIPC registration, then register on eFiling. Turnover Tax is an optional simple tax for yearly sales of R2.3 million or less; SARS says this limit took effect on 1 April 2026. The first R600,000 is taxed at 0%, with rates of 1% to 3% above that. Some businesses cannot use it, for example if over 20% of money received is from professional services. VAT (tax on sales): you must register if taxable sales pass R2.3 million in any 12 months. If you must register for PAYE (staff tax), do it within 21 business days of becoming an employer.",
    sources: ["sarsGuide", "sarsTurnover", "sarsExcluded", "sarsVat", "sarsScams"]
  },
  licence: {
    text: "Municipalities give business licences under the Businesses Act of 1991. Municipal pages say you need one to sell meals, take-aways or perishable food (such as milk, meat or fish), including selling food from a vehicle or movable stall. Some health and entertainment businesses, such as massage services, night-clubs and cinemas, need one too. Food: national rules say no one may handle food on food premises without a valid Certificate of Acceptability. Apply in writing to your local municipality. The certificate cannot be moved to another person or place. Spaza shops (small neighbourhood shops) must register with their municipality, and spaza fund applicants need a valid trading permit or licence. Forms, fees and local rules differ, so ask your municipality. I could not confirm permits for other kinds of business.",
    sources: ["knysna", "langeberg", "foodRules", "spazaGuide", "spazaUpdate", "spazaScam"]
  },
  support: [
    {
      name: "Small Enterprise Development and Finance Agency (SEDFA)",
      what: "One-on-one business coaching, owner training, help for new businesses and help reaching buyers. Phone 086 010 3703.",
      who: "Micro, small and medium businesses and co-operatives. I could not confirm which services are free.",
      source: "sedfaHome"
    },
    {
      name: "SARS small business help",
      what: "Tax education sessions, mobile tax units and appointments. SARS Contact Centre: 0800 007277.",
      who: "Small business owners with tax questions.",
      source: "sarsSmall"
    },
    {
      name: "National Youth Development Agency (NYDA)",
      what: "Government youth agency. It says no payment is required for any of its services or products.",
      who: "Young people. Check the age rules with the agency.",
      source: "nydaWarning"
    }
  ],
  funding: [
    {
      name: "Spaza Shop Support Fund",
      what: "A 2025 government guide says up to R300,000 per shop in grants and loans. Approvals were reported in May 2026. I found no closing date. Apply at spazashopfund.co.za.",
      who: "South African citizens (or naturalised before 1994) with a township or rural spaza shop that has a municipal permit or licence and meets other rules.",
      source: "spazaGuide"
    },
    {
      name: "Township and Rural Entrepreneurship Programme (SEDFA)",
      what: "Loan plus grant, with training. The page shows an apply option but two different maximum amounts and no closing date. Check first.",
      who: "South African-owned township or rural businesses registered with CIPC and SARS, with a business bank account and an active owner.",
      source: "sedfaTrep"
    },
    {
      name: "Amavulandlela Funding Scheme (SEDFA)",
      what: "Credit (money you must repay) from R50,000 to R15 million, at an interest rate 5 points below the prime lending rate.",
      who: "Entrepreneurs with disabilities.",
      source: "sedfaFinance"
    },
    {
      name: "NYDA grants",
      what: "Business grants for young people. A June 2026 government report shows grants being given. I could not confirm amounts or open dates.",
      who: "Young entrepreneurs. Check age and other rules with the agency.",
      source: "nydaNews"
    }
  ],
  scamWarning: "Use only official websites, such as bizportal.gov.za, cipc.co.za, sars.gov.za and sedfa.org.za. Government has warned about people who charge to help with spaza fund forms, the youth agency says its services need no payment, and SARS never asks for your password, one-time PIN or banking PIN.",
  unconfirmed: [
    "The youth agency (NYDA) website would not open (expired security certificate): current grant amounts, age rules and open dates.",
    "National Empowerment Fund programmes: its website refused the page I tried.",
    "Business licence and food certificate fees in your municipality.",
    "Co-operative registration fees and the yearly annual return fee.",
    "Whether SEDFA business support is free.",
    "The maximum amount for the township and rural programme (the page gives two figures).",
    "Whether the spaza fund has a closing date.",
    "The exact Turnover Tax start date for individuals: SARS gives 1 April 2026, but its rate table covers tax years ending from 1 March 2026."
  ]
});
