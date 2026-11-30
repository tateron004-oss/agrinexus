"use strict";
module.exports = Object.freeze({
  code: "gh",
  name: "Ghana",
  adjective: "Ghanaian",
  currency: "GHS",
  checkedOn: "29 November 2026",
  sources: {
    orcName: { name: "Office of the Registrar of Companies: Business Registration", url: "https://orc.gov.gh/service-business-registration.php" },
    orcPartnership: { name: "Office of the Registrar of Companies: Incorporated Private Partnerships", url: "https://orc.gov.gh/service-incorporated-private-partnerships.php" },
    orcCompany: { name: "Office of the Registrar of Companies: Company Limited by Shares", url: "https://orc.gov.gh/service-incorporation-of-company-limited-by-shares.php" },
    orcFees: { name: "Office of the Registrar of Companies: Newly Approved Fees and Charges (2026)", url: "https://orc.gov.gh/forms/FINAL-FEES-AND-CHARGES-2026.pdf" },
    orcRenewal: { name: "Office of the Registrar of Companies: Business names renewal deadline 2027", url: "https://orc.gov.gh/single-blog.php?slug=orc-business-names-renewal-deadline-2027" },
    graRegistration: { name: "Ghana Revenue Authority: Tax Registration", url: "https://gra.gov.gh/domestic-tax/tax-registration/" },
    graTin: { name: "Ghana Revenue Authority: TIN Frequently Asked Questions", url: "https://gra.gov.gh/tin/tin-faq/" },
    graModified: { name: "Ghana Revenue Authority: Modified Taxation", url: "https://gra.gov.gh/modified-taxation/" },
    graAct1178: { name: "Ghana Revenue Authority: Amendments, Income Tax Act 2026 (Act 1178)", url: "https://gra.gov.gh/news/portfolio/amendments-income-tax-act-2026-act-1178/" },
    graVat: { name: "Ghana Revenue Authority: VAT", url: "https://gra.gov.gh/domestic-tax/tax-types/vat/" },
    graScam: { name: "Ghana Revenue Authority: Scam Alert (mobile money payments)", url: "https://gra.gov.gh/scam-alert/" },
    graImpostors: { name: "Ghana Revenue Authority: Scam Alert, impostors on tax re-registration", url: "https://gra.gov.gh/scam-alert-imposters-on-tax-re-registration-exercise/" },
    amaPermit: { name: "Accra Metropolitan Assembly: Business Operating Permit", url: "https://www.ama.gov.gh/bop.php" },
    gaWest: { name: "Ga West Municipal Assembly: Business Advisory Centre", url: "https://gawest.gov.gh/department-details.php?d=MTE%3D" },
    fdaHygiene: { name: "Food and Drugs Authority: Public Notice, Acquisition of FDA Hygiene Permits", url: "https://fdaghana.gov.gh/wp-content/uploads/2024/09/FDA_PUBLIC-NOTICE_13-05-2022_COLOUR_Half-PG.pdf" },
    fdaFoodService: { name: "Food and Drugs Authority: Guidelines for the Licensing of Food Service Establishments", url: "https://fdaghana.gov.gh/guideline-for-the-licensing-of-food-service-establishments/" },
    fdaFactory: { name: "Food and Drugs Authority: Guidelines for Licensing of Food Manufacturing Facility", url: "https://fdaghana.gov.gh/guidelines-for-licensing-of-food-manufacturing-facility/" },
    fdaSmall: { name: "Food and Drugs Authority: Progressive Licensing Scheme", url: "https://fdaghana.gov.gh/programmes/progressive-licensing-scheme-2/" },
    wassaBac: { name: "Wassa East District Assembly: Business Advisory", url: "https://weda.gov.gh/business-advisory/" },
    neipProgramme: { name: "National Entrepreneurship and Innovation Programme: Adwumawura Programme", url: "https://neip.gov.gh/projects/adwumawura-programme" },
    neipPortal: { name: "National Entrepreneurship and Innovation Programme: NEIP Programme Portal", url: "https://adwumawura.neip.gov.gh/" },
    masloc: { name: "Microfinance and Small Loans Centre (MASLOC): Services", url: "https://www.masloc.gov.gh/services.html" }
  },
  register: {
    text: "The Office of the Registrar of Companies (ORC) registers businesses. Choices include: a business name, also called a sole proprietorship (one owner, with no limit on what the owner may have to pay for business debts); a partnership of 2 to 20 people with a signed and stamped agreement; or a company limited by shares (at least two directors, a secretary, and an auditor's consent letter). Steps for a business name: 1. Check the name is available. 2. Fill in Form A, from the bank inside the ORC office or downloaded. 3. Submit it at the Business Names counter. 4. Pay the fee at the in-house bank. 5. ORC approves and gives you a certificate. Renew every year, at ORC or by dialling *222#. ORC says business names not renewed by 17 January 2027 will lapse. I could not confirm an online sign-up web address; check with ORC.",
    fees: "Business name: GHS 130; yearly renewal GHS 70. Partnership: GHS 270; yearly renewal GHS 100. Company limited by shares: GHS 585, plus 1% duty on stated capital (the money put into shares); yearly returns GHS 175. Faster VIP service costs extra, and ORC pages show different VIP amounts, so ask first.",
    sources: ["orcName", "orcPartnership", "orcCompany", "orcFees", "orcRenewal"]
  },
  tax: {
    text: "The Ghana Revenue Authority (GRA) collects tax. All businesses must register with it. For a person, the Ghana Card PIN is the tax number (TIN). Companies get a TIN from GRA. GRA says a TIN is free. Register at taxpayersportal.com or at a GRA Taxpayer Service Centre. Some small business owners can use the Modified Taxation Scheme. From 1 September 2026, a person with yearly sales over GHS 20,000 and up to GHS 750,000 pays 3% of sales under it. For GHS 20,000 or less, GRA describes fixed payments. VAT-registered people cannot use the scheme. Qualified professionals, owners of several businesses or outlets, and partners in registered partnerships cannot use the fixed or 3% payments. VAT (tax on sales): from 1 January 2026 the registration level for businesses selling goods is GHS 750,000. I could not confirm the level for services.",
    sources: ["graRegistration", "graTin", "graModified", "graAct1178", "graVat", "graScam", "graImpostors"]
  },
  licence: {
    text: "Your local Assembly gives business permits. For example, Accra Metropolitan Assembly expects every business in its area to have a Business Operating Permit. It asks for your registration certificate, business and owner names, location and contacts, and gives a 90-day temporary permit while it checks. Cost depends on your type of business; ask your Assembly. Food: the Food and Drugs Authority (FDA) says it is illegal to run a food service, such as a restaurant, bakery, caterer, mobile vendor or food delivery, without a Food Hygiene Permit. It lasts one year. You need business registration and health test certificates for food workers. Food factories and processors need a yearly FDA licence before they start. FDA has a step-by-step scheme for very small makers (1 to 5 production workers) of food (not water), cosmetics and household chemicals.",
    sources: ["amaPermit", "gaWest", "fdaHygiene", "fdaFoodService", "fdaFactory", "fdaSmall"]
  },
  support: [
    {
      name: "Business Advisory Centres (Ghana Enterprises Agency)",
      what: "Local offices that offer training, coaching and mentoring, and help you prepare loan or grant requests.",
      who: "Small and medium businesses and people who want to start one. Ask at your District Assembly.",
      source: "wassaBac"
    },
    {
      name: "GRA Taxpayer Service Centres",
      what: "Staff guide you through tax registration and give you the forms. GRA toll-free line: 0800 900 110.",
      who: "Anyone who needs to register a business for tax.",
      source: "graRegistration"
    },
    {
      name: "National Entrepreneurship and Innovation Programme (NEIP)",
      what: "Government programme offering business training, mentoring, advice and incubation (early-stage support).",
      who: "Young entrepreneurs. The Adwumawura Programme page says ages 18 to 35.",
      source: "neipProgramme"
    }
  ],
  funding: [
    {
      name: "NEIP SEED (Students Entrepreneurship and Enterprise Development)",
      what: "Training, mentors and seed money for student business ideas. The NEIP portal showed it as open for 2026 when checked.",
      who: "Students now enrolled at an accredited college, university or other tertiary institution in Ghana.",
      source: "neipPortal"
    },
    {
      name: "NEIP Adwumawura Programme",
      what: "Training, coaching and grant support. The programme continues, but its portal showed applications as CLOSED when checked. Look again later.",
      who: "The portal says Ghanaians aged 18 to 40 with a business idea or business. Another NEIP page says 18 to 35.",
      source: "neipPortal"
    },
    {
      name: "MASLOC small loans and group micro-loans",
      what: "Government loans for small businesses and projects, and loans for groups. I could not confirm it is taking new applications now.",
      who: "Ages 18 to 65 with a current or planned business. Group loans are for organised groups of 5 to 25 with leaders and rules.",
      source: "masloc"
    }
  ],
  scamWarning: "Use only official offices and websites, such as orc.gov.gh and gra.gov.gh. The Ghana Revenue Authority has warned people not to pay tax into private mobile money accounts, and has warned of impostors offering a fake tax re-registration.",
  unconfirmed: [
    "The Ghana Enterprises Agency website would not open (expired security certificate), so its advice centres are described from a District Assembly page.",
    "An online web address for registering a new business with ORC.",
    "The correct price of ORC's faster VIP service (ORC pages differ).",
    "The VAT registration level for businesses that sell services.",
    "Current Assembly permit fees and FDA permit and licence fees.",
    "Whether MASLOC is taking new loan applications, its loan sizes and interest.",
    "Any extra registration rules for people who are not Ghanaian.",
    "The SME Growth and Opportunity Programme page would not open."
  ]
});
