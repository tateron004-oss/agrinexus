"use strict";
module.exports = Object.freeze({
  code: "do",
  name: "Dominican Republic",
  adjective: "Dominican",
  currency: "DOP",
  checkedOn: "29 November 2026",
  sources: {
    portalSteps: { name: "Formalízate (MICM): Paso a paso para formalizarte", url: "https://formalizate.gob.do/procesodetalladodeformalizacion/" },
    portalFaq: { name: "Formalízate (MICM): Preguntas frecuentes", url: "https://formalizate.gob.do/preguntas-frecuentes/" },
    portalCalc: { name: "Formalízate (MICM): Calculadora", url: "https://formalizate.gob.do/calculadora/" },
    law302: { name: "Cámara de Comercio y Producción de Santo Domingo: Ley 3-02 sobre Registro Mercantil", url: "https://camarasantodomingo.do/assets/documents/marco-legal/ley-3-02-registro-mercantil.pdf" },
    dgiiRnc: { name: "DGII: Inscripción al RNC de Personas Físicas", url: "https://dgii.gov.do/servicios/Documents/RNC/TRA-RNC-Incorporacion-RNC-Pers-Fisicas.pdf" },
    dgiiRst: { name: "DGII: Régimen Simplificado de Tributación (RST), February 2026", url: "https://dgii.gov.do/publicacionesOficiales/bibliotecaVirtual/contribuyentes/rst/Documents/Brochure%20RST.pdf" },
    dgiiLaw3026: { name: "DGII: Aviso 10-26, calendario de implementación de la Ley 30-26", url: "https://dgii.gov.do/publicacionesOficiales/avisosInformativos/Documents/2026/10-26.pdf" },
    dgiiCompanyTax: { name: "DGII Comunidad de Ayuda: Impuesto de Constitución de Compañías", url: "https://ayuda.dgii.gov.do/conversations/registro-nacional-de-contribuyentes-rnc/ca1564-cul-es-el-monto-que-debo-pagar-por-el-impuesto-de-constitucin-de-compaas/5f3c17618cd858ce879a663c" },
    healthPermit: { name: "Observatorio de Servicios Públicos: Permisos Sanitarios, Ministerio de Salud Pública", url: "https://observicios.gob.do/services/4062" },
    micmGuide: { name: "MICM: Creando mi empresa, cómo establecer negocios en República Dominicana (2020)", url: "https://micm.gob.do/transparencia/images/pdf/publicaciones/libros/guias/2020/Guia_Creando_mi_empresa.pdf" },
    landUse: { name: "Ayuntamiento de Santo Domingo Norte: Uso de suelo", url: "https://alcaldiasdn.gob.do/uso-de-suelo/" },
    micmCentres: { name: "MICM: Certificación Mipymes y Mipymes Mujer 2026", url: "https://micm.gob.do/wp-content/uploads/2026/03/Certificacion-mipyme-y-Mujeres-Mipyme-2026-1.pdf" },
    infotep: { name: "INFOTEP: Centro Nacional de Innovación Empresarial y Emprendimiento", url: "https://infotep.gob.do/oficinas/centro-nacional-de-innovacion-empresarial-y-emprendimiento/" },
    promipymeHome: { name: "Promipyme: home page", url: "https://promipyme.gob.do/" },
    promipymeSingle: { name: "Promipyme: Préstamo Individual", url: "https://promipyme.gob.do/servicios/servicios-promipyme/prestamo-individual" },
    promipymeSignature: { name: "Promipyme: Tu Firma es tu Garantía", url: "https://promipyme.gob.do/servicios/tu-firma-es-tu-garantia" },
    promipymeStart: { name: "Promipyme: Préstamos de Emprendimiento", url: "https://promipyme.gob.do/servicios/prestamos-de-emprendimiento" }
  },
  register: {
    text: "Cámaras de Comercio y Producción (chambers of commerce) keep the Registro Mercantil (business register). Ley 3-02 makes it compulsory for people and companies regularly in business, with renewal every two years.\nThe government portal formalizate.gob.do handles three forms: Persona Física (you trade under your own name); EIRL (one owner, business property kept separate); and SRL (limited company, 2 to 50 partners).\nTypical steps: check and register the business name with ONAPI (name and trademark office; the portal says registering a name is not compulsory); get the Registro Mercantil; get the RNC tax number from the DGII; if you have workers, register with the TSS (social security) and the Labour Ministry. An EIRL also needs a notarised founding act, legalised by the Procuraduría (attorney general's office), and a bank letter showing the money deposited.",
    fees: "Formalízate calculator, 29 November 2026: Persona Física RD$500 (chamber fee). SRL with RD$100,000 capital: RD$7,755 (ONAPI name RD$4,755, DGII tax RD$1,000, chamber RD$2,000). The portal says RD$100,000 is the minimum SRL capital: it is the business's own money, not a fee. Costs change with capital.\nThe DGII company tax is 1% of authorised capital, at least RD$1,000. DGII says EIRLs are exempt, yet the calculator charged it to an EIRL, so confirm the EIRL total. The DGII calendar for Law 30-26 shows this tax repealed from 2027.",
    sources: ["law302", "portalSteps", "portalFaq", "portalCalc", "dgiiCompanyTax", "dgiiLaw3026"]
  },
  tax: {
    text: "The tax office is the DGII. Your tax number is the RNC. For a person it is free, with an immediate listed response time. You need form RC-01, a copy of both sides of your ID card and proof of address (such as a power or phone contract, or notarised lease). Add business name and Registro Mercantil certificates if you have them. Apply on the DGII Oficina Virtual, at a DGII office or through Formalízate. Phone: 809-689-3444.\nThe simpler Régimen Simplificado de Tributación (RST, Reglamento 265-19) has 2026 yearly limits: income up to RD$12,068,181.09 (independent professionals and trades, farming, service or production companies), or purchases up to RD$55,485,890.09 (sellers of goods). Apply at least 60 days before the last working day of February. Other conditions apply. Law 30-26 brings a new RST once its rules are issued.",
    sources: ["dgiiRnc", "dgiiRst", "dgiiLaw3026"]
  },
  licence: {
    text: "Permiso Sanitario (health permit): the Public Health Ministry requires it for an establishment to operate. Apply in person at the provincial or area health office. You need, among other things, a request letter, ID, business registry and RNC papers, a staff list and staff lab tests. Listed fee: micro business RD$2,000, small RD$5,000. Average time: 15 working days.\nA 2020 ministry guide lists this permit for a colmado (corner shop) or restaurant. Restaurants serving over 100 meals a day also need an environmental authorisation.\nAsk your town hall (ayuntamiento) about land use (uso de suelo). Example: Santo Domingo Norte lists RD$3,000 for commercial use plus RD$500 inspection, asks for property papers, and takes 30 working days when all is complete. Other towns differ.",
    sources: ["healthPermit", "micmGuide", "landUse"]
  },
  support: [
    { name: "Centros Mipymes (MICM)", what: "A national network of centres giving free technical help with management, money and production. The industry ministry (MICM) lists it as a benefit of its free MIPYMES certificate.", who: "Certified micro, small and medium businesses. Ask at info@micm.gob.do about the rules and nearest centre.", source: "micmCentres" },
    { name: "INFOTEP", what: "National training institute. Its courses and services are free for the person taking part. Business innovation centre phone: 809-566-4161.", who: "People in training and micro, small and medium businesses.", source: "infotep" },
    { name: "Formalízate help desk (MICM)", what: "Help with questions about creating a business on the official portal. Call *462 or (809) 685-5171, Monday to Friday, 8:00 a.m. to 5:00 p.m.", who: "People formalising a business.", source: "portalFaq" },
    { name: "Promipyme Aula Virtual", what: "Free online courses offered by Promipyme, the government body that lends to micro and small businesses. Phone (809) 473-6089.", who: "Entrepreneurs and business owners.", source: "promipymeHome" }
  ],
  funding: [
    { name: "Promipyme individual loan", what: "Government loan for a working business. Needs a guarantor, a Banreservas bank account and cash-flow figures made with Promipyme staff. I could not confirm amount or rate.", who: "Ages 18 to 75, Dominicans or residents over 5 years, with a business open at least 3 months.", source: "promipymeSingle" },
    { name: "Tu Firma es tu Garantía (Promipyme)", what: "Loan up to RD$150,000 at a fixed 1.75% interest per month, aimed at people who find usual guarantees hard to get.", who: "Ages 18 to 75, Dominicans or residents 5+ years, business running 6+ months (need not be formal). Payment history matters.", source: "promipymeSignature" },
    { name: "Promipyme start-up loan", what: "Loan to start a new micro business. Needs a business plan made after training, proof of skills, price quotes, a guarantor and a Banreservas account. Amount not confirmed.", who: "Dominicans or residents over 5 years with know-how for the business. Age is assessed case by case.", source: "promipymeStart" }
  ],
  scamWarning: "Use official government websites (ending in gob.do), your chamber of commerce and official offices. Promipyme's pages for the signature and start-up loans list the service as free of charge, and its home page shows a complaints line: 809 745 7574.",
  unconfirmed: [
    "The EIRL total cost, and notary or legal costs: check with Formalízate, the DGII and a notary",
    "When the new RST under Law 30-26 starts: check with the DGII",
    "Land-use and other town permit fees where you live: check with your ayuntamiento",
    "Current Centro Mipymes locations (MICM), and loan amounts and rates not shown by Promipyme",
    "I found no official warning about fake agents"
  ]
});
