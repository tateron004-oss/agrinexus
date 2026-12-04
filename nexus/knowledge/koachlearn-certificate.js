"use strict";
// Kyro's certificate for a Koach Learn course, given when the learner passes the course's final test with Kyro (knowledge/koachlearn-final-test.js).
// Each certificate has a number (8 letters and digits, without the easily confused 0, O, 1, I and L) that anyone can check on the certificate page:
// <site>/certificate.html#<number>, which asks GET /api/nexus/runtime/koachlearn/certificate/<number> (no sign-in; it shows only what the certificate itself says).
//
// Kept in the record store, one record per certificate (workspace koachlearn-certificate:<NUMBER>), owned by the learner: the name they chose for it, the course, the language,
// the score and the date. Nothing else about the learner.
//
//   issueCertificate(records, { tenantId, userId }, { name, course, slug, lang, right, total }) -> certificate | null
//   findCertificate(records, { tenantId }, number) -> public view | null
//   certificateUrl(number, env)

const crypto = require("crypto");

// (all of Kyro's certificates are kept in the one shared account, so a number can be checked without knowing whose it is; the learner is the record's owner)
const CERTIFICATE_TENANT = process.env.KOACHLEARN_CERTIFICATE_TENANT_ID || "00000000-0000-0000-0000-000000000001";
const RECORD = Object.freeze({ recordType: "koachlearn-kyro-certificate", workspace: number => `koachlearn-certificate:${number}` });
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newNumber = (randomBytes = crypto.randomBytes) => [...randomBytes(8)].map(byte => LETTERS[byte % LETTERS.length]).join("");
const normal = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// The name as the learner gave it: letters, spaces and the marks names use, at most 80 characters. "My name is Amina Bello" gives "Amina Bello".
function cleanName(said) {
  let name = String(said || "").normalize("NFC").replace(/\s+/g, " ").trim();
  name = name.replace(/^(?:my name is|i am|i'm|it is|it's|me llamo|mi nombre es|je m'appelle|mon nom est|meu nome é|eu sou|jina langu ni|naitwa|sunana|sunan|ni|orúkọ mi ni|orukọ mi ni|aha m bụ|aha m bu|اسمي|ስሜ)\s+/iu, "");
  name = name.replace(/[^\p{L}\p{M}\s.'’-]/gu, "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  return name.length >= 2 && name.length <= 80 ? name : "";
}

function certificateUrl(number, env = process.env) {
  let origin = "https://nexus-genesis-certified.onrender.com";
  try { origin = new URL(env.KOACHLEARN_RETURN_ORIGIN || env.NEXUS_PUBLIC_ORIGIN || origin).origin; } catch { /* the live site */ }
  return `${origin}/certificate.html#${normal(number)}`;
}

async function issueCertificate(records, { tenantId = CERTIFICATE_TENANT, userId } = {}, { name, course, slug, lang, right, total }, { now = () => new Date(), randomBytes } = {}) {
  if (!records?.upsertSingleton || !tenantId || !userId || !name || !course) return null;
  for (let tries = 0; tries < 3; tries += 1) {
    const number = newNumber(randomBytes);
    // (a number already given is never given again)
    if (await findCertificate(records, { tenantId }, number)) continue;
    const data = Object.freeze({ number, name: String(name).slice(0, 80), course: String(course).slice(0, 200), slug: String(slug || ""), lang: String(lang || "en"), right: Number(right) || 0, total: Number(total) || 0,
      issuedAt: now().toISOString(), issuer: "Koach Learn, with Kyro" });
    await records.upsertSingleton({ tenantId, ownerId: userId, workspaceId: RECORD.workspace(number), recordType: RECORD.recordType, classification: "standard", data, provenance: { source: "kyro-final-test" }, actorId: userId });
    return data;
  }
  return null;
}

async function findCertificate(records, { tenantId = CERTIFICATE_TENANT } = {}, number) {
  const wanted = normal(number);
  if (!records?.list || !tenantId || !/^[A-Z0-9]{8}$/.test(wanted)) return null;
  const rows = await records.list({ tenantId, workspaceId: RECORD.workspace(wanted), recordType: RECORD.recordType, limit: 1 }).catch(() => []);
  const data = rows && rows[0] && rows[0].data;
  if (!data || data.number !== wanted) return null;
  return Object.freeze({ number: data.number, name: data.name, course: data.course, lang: data.lang, right: data.right, total: data.total, issuedAt: data.issuedAt, issuer: data.issuer });
}

module.exports = Object.freeze({ CERTIFICATE_TENANT, issueCertificate, findCertificate, certificateUrl, cleanName, newNumber, RECORD });
