// The person's language on the pages that are written in English (business services, the calls and texts set-up page, the status page). 13 December 2026.
// Only phrases listed in /page-words/<language>.json are changed, so customer names, notes and amounts are never touched, and nothing is sent anywhere.
// A first draft: a native speaker should read each language.
(function (root) {
  "use strict";
  const LANGUAGES = ["es", "fr", "pt", "ar", "sw", "ha", "am", "yo", "ig"];
  const ATTRIBUTES = ["placeholder", "title", "aria-label", "alt"];
  const squeeze = text => String(text ?? "").replace(/\s+/g, " ").trim();
  const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // words: { "English phrase": "their phrase" }; "{0}" in a phrase stands for a name or a number that changes
  function createMatcher(words) {
    const exact = new Map(); const patterns = [];
    for (const [english, theirs] of Object.entries(words || {})) {
      if (!/\{\d\}/.test(english)) { exact.set(english, theirs); continue; }
      const fixed = english.replace(/\{\d\}/g, "");
      // a pattern with almost no words of its own would match anything, people's own words included
      if (fixed.replace(/[^A-Za-z]/g, "").length < 4) continue;
      const order = [];
      const source = english.split(/(\{\d\})/).map(part => {
        const slot = /^\{(\d)\}$/.exec(part);
        if (!slot) return escaped(part);
        order.push(Number(slot[1])); return "(.*?)";
      }).join("");
      patterns.push({ re: new RegExp(`^${source}$`), order, theirs, weight: fixed.length });
    }
    patterns.sort((a, b) => b.weight - a.weight);
    return function translate(text) {
      const said = squeeze(text);
      if (!said) return null;
      let out = exact.get(said);
      if (out === undefined) {
        for (const pattern of patterns) {
          const found = pattern.re.exec(said);
          if (!found) continue;
          out = pattern.theirs.replace(/\{(\d)\}/g, (whole, index) => {
            const at = pattern.order.indexOf(Number(index));
            if (at < 0) return whole;
            if (found[at + 1] === "s") return ""; // (the English plural ending some messages add means nothing in another language)
            return exact.get(found[at + 1]) ?? found[at + 1];
          });
          break;
        }
      }
      if (out === undefined) return null;
      return `${/^\s*/.exec(text)[0]}${out}${/\s*$/.exec(text)[0]}`;
    };
  }

  function apply(node, translate) {
    if (node.nodeType === 3) {
      const parent = node.parentNode;
      if (!parent || /^(?:SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/.test(parent.nodeName)) return;
      const out = translate(node.nodeValue);
      if (out === null || out === node.nodeValue) return;
      // an option with no value of its own sends its words: keep sending the English ones
      if (parent.nodeName === "OPTION" && !parent.hasAttribute("value")) parent.setAttribute("value", squeeze(node.nodeValue));
      node.nodeValue = out;
      return;
    }
    if (node.nodeType !== 1 || /^(?:SCRIPT|STYLE|CODE|PRE)$/.test(node.nodeName)) return;
    for (const name of ATTRIBUTES) {
      const value = node.getAttribute(name);
      const out = value ? translate(value) : null;
      if (out !== null && out !== value) node.setAttribute(name, out);
    }
    if (node.nodeName === "INPUT" && /^(?:button|submit|reset)$/.test(node.type)) {
      const out = translate(node.value);
      if (out !== null && out !== node.value) node.value = out;
    }
    for (const child of node.childNodes) apply(child, translate);
  }

  function chosenLanguage() {
    let code = "";
    try { code = new URLSearchParams(root.location.search).get("lang") || root.localStorage.getItem("agrinexusLoginLanguage") || ""; } catch { /* storage may be closed */ }
    code = String(code || root.navigator?.language || "en").toLowerCase().split(/[-_]/)[0];
    return LANGUAGES.includes(code) ? code : "en";
  }

  async function start() {
    const language = chosenLanguage();
    if (language === "en") return;
    let words;
    try {
      const response = await root.fetch(`/page-words/${language}.json`);
      if (!response.ok) return;
      words = await response.json();
    } catch { return; } // (the page stays in English)
    const translate = createMatcher(words);
    const page = root.document;
    page.documentElement.lang = language;
    page.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    page.title = translate(page.title) ?? page.title;
    apply(page.body, translate);
    new root.MutationObserver(changes => {
      for (const change of changes) {
        if (change.type === "childList") change.addedNodes.forEach(node => apply(node, translate));
        else apply(change.target, translate);
      }
    }).observe(page.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  }

  const api = { createMatcher, apply, chosenLanguage, LANGUAGES };
  if (typeof module === "object" && module.exports) module.exports = api;
  else {
    root.KyroPageTranslate = api;
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})(typeof window !== "undefined" ? window : globalThis);
