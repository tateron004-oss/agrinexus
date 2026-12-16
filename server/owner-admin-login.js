"use strict";

// The owner's way back in when no Admin can sign in. Used by scripts/set-admin-login.js, which is run once, by hand, in the hosting shell.
// Everything here is pure (no database, no prompts) so it can be tested: the script does the reading, the asking and the saving.

const crypto = require("crypto");
const pgUsers = require("./pg-users.js");

// Passwords that are written in this public repository or are too easy to guess. None of them may be chosen for an Admin.
const KNOWN_PASSWORDS = new Set(["admin2026!", "user2026!", "investor2026!", "password", "password1", "password123", "123456789012", "qwertyuiop12"]);
const MIN_LENGTH = 12;

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function looksLikeEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

// Returns a plain-words reason the password cannot be used, or "" when it is fine.
function passwordProblem(password, email) {
  const text = String(password || "");
  if (text.length < MIN_LENGTH) return `The password must be at least ${MIN_LENGTH} characters.`;
  if (text !== text.trim()) return "The password must not start or end with a space.";
  const lower = text.toLowerCase();
  if (KNOWN_PASSWORDS.has(lower)) return "That password is written in public code or is too common. Pick a different one.";
  const local = normalizeEmail(email).split("@")[0];
  if (local && local.length >= 4 && lower.includes(local)) return "The password must not contain the first part of the email address.";
  if (new Set(lower).size < 5) return "The password is too repetitive. Pick a different one.";
  return "";
}

// Sets (or makes) an Admin account in the app's saved state. `passwordHash` is a real scrypt hash made by pgUsers.hashPassword.
// Returns { created, user } and changes `state` in place. Throws a plain-words Error when the account must not be touched.
function applyAdminLogin(state, { email, name, passwordHash, now = Date.now() }) {
  const key = normalizeEmail(email);
  if (!looksLikeEmail(key)) throw new Error("That does not look like an email address.");
  if (!passwordHash || !String(passwordHash).startsWith("scrypt:")) throw new Error("A hashed password is required.");
  if (!state || typeof state !== "object") throw new Error("The saved state could not be read.");
  state.users = Array.isArray(state.users) ? state.users : [];
  const existing = state.users.find(item => normalizeEmail(item.email) === key);
  if (existing) {
    if (existing.status === "deleted") throw new Error("That account was erased. Use a different email address.");
    existing.password = passwordHash;
    existing.role = "Admin";
    delete existing.status;
    delete existing.resetTokenHash;
    delete existing.resetTokenExpiresAt;
    if (name && !existing.name) existing.name = String(name).trim();
    existing.authTokensRevokedAt = now; // every sign-in this account already holds ends
    return { created: false, user: existing };
  }
  const user = {
    id: `u_${crypto.randomBytes(8).toString("hex")}`,
    name: String(name || "").trim() || key,
    email: key,
    password: passwordHash,
    role: "Admin",
    country: "Nigeria",
    language: "en",
    createdAt: new Date(now).toISOString()
  };
  state.users.push(user);
  return { created: true, user };
}

module.exports = { MIN_LENGTH, KNOWN_PASSWORDS, normalizeEmail, looksLikeEmail, passwordProblem, applyAdminLogin, hashPassword: pgUsers.hashPassword };
