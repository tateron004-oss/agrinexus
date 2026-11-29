"use strict";
module.exports = Object.freeze({
  code: "mx",
  name: "Mexico",
  adjective: "Mexican",
  currency: "MXN",
  checkedOn: "29 November 2026",
  sources: {
    seNew: { name: "Secretaría de Economía (Ventanilla MIPYMES): Nueva empresa", url: "https://ventanillamipymes.economia.gob.mx/nueva-empresa/" },
    seSas: { name: "Secretaría de Economía (Ventanilla MIPYMES): Constituir una Sociedad por Acciones Simplificada (SAS)", url: "https://ventanillamipymes.economia.gob.mx/constituir-una-sociedad-por-acciones-simplificada-sas/" },
    lgsm: { name: "Cámara de Diputados: Ley General de Sociedades Mercantiles", url: "https://www.diputados.gob.mx/LeyesBiblio/pdf/LGSM.pdf" },
    dofSas: { name: "Diario Oficial de la Federación: 2026 income limit for a Sociedad por Acciones Simplificada", url: "https://dof.gob.mx/nota_detalle.php?codigo=5777134&fecha=26%2F12%2F2025" },
    satRfc: { name: "SAT: Realiza tu inscripción en el RFC persona física", url: "https://wwwmat.sat.gob.mx/tramites/82714/realiza-tu-inscripcion-en-el-rfc-persona-fisica" },
    satResico: { name: "SAT: ¿Sabes a quién beneficiará el nuevo Régimen Simplificado de Confianza?", url: "https://www.gob.mx/sat/articulos/sabes-a-quien-beneficiara-el-nuevo-regimen-simplificado-de-confianza?idiom=es" },
    satResicoRules: { name: "SAT: Requisitos y obligaciones para personas físicas que busquen permanecer en el RESICO", url: "https://www.gob.mx/sat/prensa/requisitos-y-obligaciones-para-personas-fisicas-que-busquen-permanecer-en-el-resico-003-2024" },
    satFake: { name: "SAT: Sitios web falsos", url: "https://www.gob.mx/sat/acciones-y-programas/sitioswebfalsos" },
    sare: { name: "CONAMER: Sistema de Apertura Rápida de Empresas (SARE)", url: "https://www.gob.mx/conamer/documentos/sistema-de-apertura-rapida-de-empresas-sare" },
    seGrow: { name: "Secretaría de Economía (Ventanilla MIPYMES): Fortalecer empresa, persona física", url: "https://ventanillamipymes.economia.gob.mx/fortalecer-empresa/?persona-fisica" },
    imssAgents: { name: "IMSS: Advierte sobre falsos gestores", url: "https://www.gob.mx/imss/prensa/advierte-imss-sobre-falsos-gestores-recuerda-que-todos-los-tramites-ante-el-instituto-son-gratuitos" },
    mipymes: { name: "Secretaría de Economía: MIPYMES.MX", url: "https://mipymes.economia.gob.mx/" },
    prodecon: { name: "PRODECON: Qué hacemos", url: "https://www.gob.mx/prodecon/que-hacemos" },
    nafinHelp: { name: "Nacional Financiera: Promotorías NAFIN", url: "https://www.nafin.com/portalnf/content/financiamiento/promotorias-nafin.html" },
    nafinMicro: { name: "Nacional Financiera: Micronegocio Pyme", url: "https://www.nafin.com/portalnf/content/financiamiento/micronegocio-pyme.html" },
    nafinWomen: { name: "Nacional Financiera: Mujeres Empresarias", url: "https://www.gob.mx/nafin/acciones-y-programas/mujeres-empresarias-432297" },
    nafinPlan: { name: "Nacional Financiera: Plan México", url: "https://www.gob.mx/nafin/acciones-y-programas/plan-mexico-421359" }
  },
  register: {
    text: "Forms include persona física con actividad empresarial (you trade in your own name) and companies such as the Sociedad Anónima, Sociedad de Responsabilidad Limitada, cooperative, and Sociedad por Acciones Simplificada (SAS: one or more owners, who must be people).\nOwn name: sign up with the tax office (SAT) for your RFC tax number.\nSAS: every owner needs an e.firma (SAT electronic signature). Get the company name approved by the Secretaría de Economía, then set it up online at sas.economia.gob.mx. No notary is required. A SAS may not earn over MXN 7,678,849.94 a year (2026 limit). Owners may not also control certain other companies.\nMost other companies: sign before a notary or public broker, enter the company in the Registro Público de Comercio (commerce register), then get its RFC.",
    fees: "RFC sign-up with the SAT: free. SAS: name approval and setting up the company are free. Other companies: you pay the notary or broker, plus a registry fee. The Secretaría de Economía page shows MXN 2,302 as the minimum Registro Público de Comercio fee, using Mexico City in 2024 as its example. Each state sets its own fee.",
    sources: ["lgsm", "dofSas", "seNew", "seSas"]
  },
  tax: {
    text: "The tax office is the SAT. Your tax number is the RFC, and signing up is free. A person goes to a SAT office with an appointment, booked at citas.sat.gob.mx. Bring your CURP (personal ID code), photo ID and proof of address. Sign up within one month of the day you become required to. SAT phone help: 55 6272 2728, option 2.\nA simpler plan, the Régimen Simplificado de Confianza (RESICO), began in 2022. It covers people with business, professional, rental or farm income under MXN 3.5 million a year. Income tax is 1% to 2.5% of income, and you cannot deduct expenses. You need an active e.firma, an active Buzón Tributario (SAT online mailbox) and taxes up to date. Company shareholders and partners are generally left out. Ask the SAT what other taxes apply to you.",
    sources: ["satRfc", "seNew", "satResico", "satResicoRules", "satFake"]
  },
  licence: {
    text: "Ask your town or city hall (municipio) which operating licence (licencia de funcionamiento) and other permits you need. A 2019 federal page describes SARE, a quick-opening system: where a town uses it, a low-risk business gets a decision within 3 working days.\nHealth notice: restaurants, taco shops, bakeries, butchers, tortilla shops, water purifying shops, ice cream shops, cafés, hairdressers, beauty salons and spas, among others, file an Aviso de Funcionamiento with COFEPRIS (federal health risk agency). It is free and online (DIGIPRiS). You need ID and an e.firma. COFEPRIS phone: 800 033 5050.\nIf you hire workers, register as an employer with the IMSS (social security).",
    sources: ["sare", "seGrow", "seNew", "imssAgents"]
  },
  support: [
    { name: "MIPYMES.MX (Secretaría de Economía)", what: "Government website with business courses, such as basic bookkeeping and online selling, and self-check tools. I could not confirm that everything on it is free.", who: "Micro, small and medium businesses.", source: "mipymes" },
    { name: "PRODECON (taxpayer defence office)", what: "Free tax guidance, advice, complaints and legal defence in matters with federal tax authorities. Email: atencionalcontribuyente@prodecon.gob.mx", who: "Taxpayers with questions or problems about federal taxes.", source: "prodecon" },
    { name: "Promotorías NAFIN", what: "Consultants approved by Nacional Financiera, a government development bank, give free help with its loans and your application. Phone 800 623 4672, Monday to Friday, 8:00 to 19:00.", who: "Micro, small and medium businesses across Mexico.", source: "nafinHelp" }
  ],
  funding: [
    { name: "Micronegocio Pyme (NAFIN)", what: "Bank loan up to MXN 500,000, fixed rate up to 15% a year, up to 36 months. Apply at Banamex (its account holders), Banorte or Mifel. The bank decides. No closing date shown.", who: "Legally set-up small firms or people trading in their own name, with good credit history, proof they can repay and a guarantor.", source: "nafinMicro" },
    { name: "Mujeres Empresarias (NAFIN)", what: "Loan up to MXN 3 million, fixed rate up to 14.50% a year, up to 60 months, no mortgage guarantee. Through listed banks. Page dated December 2025; no closing date shown.", who: "Women's businesses, including sole traders. Companies need at least 51% women ownership and women in charge. Good credit history needed.", source: "nafinWomen" },
    { name: "Plan México financing (NAFIN)", what: "Loan up to MXN 20 million, rate up to 14.5% a year, up to 84 months, through listed banks. Page dated March 2026; no closing date shown.", who: "Only some industries: medicines and medical devices, textiles and shoes, chemicals and petrochemicals, consumer goods. Good credit history needed.", source: "nafinPlan" }
  ],
  scamWarning: "The SAT says its only official sites are sat.gob.mx and gob.mx/sat, and warns against bank transfers to fake sites. The IMSS says its procedures are free and warns people to avoid so-called agents (gestores) who offer to arrange them for money.",
  unconfirmed: [
    "Town licence fees and rules: check with your municipio",
    "Whether SARE still operates in your town (the page read is from 2019)",
    "Today's notary fees and your state's registry fee: check with a notary and the Registro Público de Comercio",
    "Any 2027 tax changes, VAT (IVA) and state taxes: check with the SAT and your state",
    "Whether loan money is still available: check with NAFIN or the bank"
  ]
});
