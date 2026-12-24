const CACHE_NAME = "agrinexus-pwa-__NEXUS_RELEASE_SHA__";
const BUILD_VERSION = "__NEXUS_RELEASE_SHA__";
// Files cached at install besides the page itself. The page and every script/stylesheet it names are taken from the CURRENT index.html
// (see shellUrlsFromPage), so the cache always holds one release: the index.html the server just sent and exactly the files that index.html names.
// The ?v= list below is only the fallback used when the page names no scripts at all; it is not the preferred source.
const SHELL_EXTRAS = [
  "/native-bridge.json",
  "/icons/agri-nexus-192.png",
  "/icons/agri-nexus-512.png",
  "/icons/agri-nexus-icon.svg",
  "/status.html",
  "/status.js",
  "/terms.html",
  "/privacy.html",
  "/refund.html"
];
const APP_SHELL = [
  "/manifest.webmanifest",
  `/styles.css?v=${BUILD_VERSION}`,
  `/app.js?v=${BUILD_VERSION}`,
  `/nexus-genesis-voice-runtime-manager.js?v=${BUILD_VERSION}`,
  `/nexus-os-agrinexus-deployment-profile.js?v=nexus-os-agrinexus-deployment-2`,
  `/nexus-os-health-workforce-safety-pack.js?v=nexus-os-health-workforce-safety-1`,
  `/kyro-offline-notes.js?v=kyro-offline-notes-1`,
  `/kyro-crisis-phrases.js?v=kyro-crisis-phrases-1`,
  `/kyro-feelings.js?v=kyro-feelings-3`,
  `/kyro-crisis-lines.js?v=kyro-crisis-lines-2`,
  `/kyro-community-topics.js?v=kyro-community-topics-8`,
  `/kyro-business-topics.js?v=kyro-business-topics-9`,
  `/kyro-womens-topics.js?v=kyro-womens-topics-5`,
  `/kyro-chronic-topics.js?v=kyro-chronic-topics-2`,
  `/kyro-parents-topics.js?v=kyro-parents-topics-4`,
  `/kyro-child-help.js?v=kyro-child-help-1`,
  `/kyro-memory-book.js?v=kyro-memory-book-4`,
  `/kyro-pr-topics.js?v=kyro-pr-topics-2`,
  `/kyro-church-topics.js?v=kyro-church-topics-1`,
  `/kyro-athlete-topics.js?v=kyro-athlete-topics-3`,
  `/kyro-money-topics.js?v=kyro-money-topics-2`,
  `/kyro-howto-topics.js?v=kyro-howto-topics-4`,
  `/kyro-koachlearn-courses.js?v=kyro-koachlearn-courses-6`,
  `/kyro-koachlearn-study.js?v=kyro-koachlearn-study-10`,
  `/kyro-build-business.js?v=kyro-build-business-2`,
  `/kyro-voice-idle.js?v=kyro-voice-idle-1`,
  `/kyro-technology-topics.js?v=kyro-technology-topics-1`,
  `/kyro-safety-topics.js?v=kyro-safety-topics-1`,
  `/kyro-special-ed-topics.js?v=kyro-special-ed-topics-1`,
  `/kyro-reentry-topics.js?v=kyro-reentry-topics-2`,
  `/kyro-trip-topics.js?v=kyro-trip-topics-2`,
  `/kyro-template-topics.js?v=kyro-template-topics-1`,
  `/kyro-automation-commands.js?v=kyro-automation-commands-3`,
  `/kyro-navigation.js?v=kyro-navigation-11`,
  `/kyro-slideshow.js?v=kyro-slideshow-1`,
  `/kyro-emergency.js?v=kyro-emergency-3`,
  `/kyro-voice-intake.js?v=kyro-voice-intake-6`,
  `/kyro-form-words.js?v=kyro-form-words-1`,
  `/kyro-shell-words.js?v=kyro-shell-words-2`,
  `/kyro-card-words.js?v=kyro-card-words-1`,
  `/kyro-intake-forms.js?v=kyro-intake-forms-10`,
  `/kyro-business-asks.js?v=kyro-business-asks-1`,
  `/kyro-capture.js?v=kyro-capture-3`,
  `/kyro-stall-watchdog.js?v=kyro-stall-watchdog-2`,
  `/kyro-voice-start-backoff.js?v=kyro-voice-start-backoff-1`,
  `/kyro-media-commands.js?v=kyro-media-commands-1`,
  `/kyro-dismiss-commands.js?v=kyro-dismiss-commands-2`,
  `/kyro-accessibility-commands.js?v=kyro-accessibility-commands-3`,
  `/kyro-task-stage.js?v=kyro-task-stage-1`,
  `/kyro-classroom.js?v=kyro-classroom-4`,
  `/kyro-teacher.webp?v=2`,
  `/kyro-answer-card.js?v=kyro-answer-card-3`,
  `/kyro-result-screen.js?v=kyro-result-screen-11`,
  `/kyro-live-transcript.js?v=kyro-live-transcript-5`,
  `/kyro-front-door.js?v=kyro-front-door-1`,
  `/kyro-walkthrough.js?v=kyro-walkthrough-5`,
  `/kyro-media-player.js?v=kyro-media-player-3`
];

// Local scripts, stylesheets and the manifest named by the page, exactly as the page names them (the server writes /file.js?v=<content hash>).
function shellUrlsFromPage(html) {
  const urls = new Set();
  for (const match of String(html).matchAll(/\b(?:src|href)="(\/[^"#\s]+\.(?:js|mjs|css|webmanifest)(?:\?[^"#\s]*)?)"/g)) urls.add(match[1]);
  return [...urls];
}

function sameOriginHttp(path) {
  try {
    const url = new URL(path, self.location.origin);
    return ["http:", "https:"].includes(url.protocol) && url.origin === self.location.origin;
  } catch {
    return false;
  }
}

// Fills the new release's cache. The page is always fetched from the network (it is never stored by the browser, so this is the one request that
// must reach the server); every other file is fetched with the default cache mode, so the browser answers from its own copy when the URL is a
// content-hashed one, or asks the server "has this changed?" (a 304 with no body) when it is not. An unchanged file therefore costs no download
// at install, whatever number of releases have passed since it was last fetched.
async function populateShell(cache) {
  const pageResponse = await fetch("/", { cache: "no-store" });
  if (!pageResponse.ok) throw new Error("page unavailable");
  const html = await pageResponse.clone().text();
  const pageUrls = shellUrlsFromPage(html).filter(sameOriginHttp);
  await cache.put("/", pageResponse.clone());
  await cache.put("/index.html", pageResponse);
  await cache.addAll(pageUrls.length ? pageUrls : APP_SHELL.filter(sameOriginHttp));
  // Convenience files: a missing one must not stop the release from installing.
  await Promise.allSettled(SHELL_EXTRAS.filter(sameOriginHttp).map(path => cache.add(path)));
}

async function purgeOldCaches() {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)));
}

function isCacheableApplicationRequest(request) {
  try {
    const url = new URL(request.url);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    if (url.origin !== self.location.origin) return false;
    if (request.method !== "GET") return false;
    if (url.pathname.startsWith("/api/voice/realtime/")) return false;
    if (url.pathname.startsWith("/api/voice/transcribe")) return false;
    if (url.pathname.startsWith("/api/voice/speak")) return false;
    return true;
  } catch {
    return false;
  }
}

async function safeCachePut(request, response) {
  if (!isCacheableApplicationRequest(request)) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response);
  } catch (error) {
    console.warn("[AgriNexus service worker] cache put skipped", {
      reason: error?.name || "CachePutError",
      message: error?.message || "cache put failed"
    });
  }
}

async function safeCacheMatch(request) {
  if (!isCacheableApplicationRequest(request)) return undefined;
  try {
    return await caches.match(request);
  } catch {
    return undefined;
  }
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => populateShell(cache))
      .then(() => self.skipWaiting())
      .catch(error => {
        console.warn("[AgriNexus service worker] install cache skipped", {
          reason: error?.name || "InstallCacheError",
          message: error?.message || "install cache failed"
        });
        return self.skipWaiting();
      })
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    purgeOldCaches()
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data?.type === "AGRINEXUS_PURGE_OLD_CACHES") {
    event.waitUntil(purgeOldCaches().then(() => self.skipWaiting()));
  }
});

self.addEventListener("sync", event => {
  if (event.tag !== "nexus-authoritative-sync") return;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true })
    .then(clients => clients.forEach(client => client.postMessage({ type: "NEXUS_FLUSH_AUTHORITATIVE_SYNC" }))));
});

self.addEventListener("push", event => {
  event.waitUntil((async () => {
    let payload = {};
    try { payload = event.data?.json?.() || {}; } catch { payload = { body: event.data?.text?.() || "" }; }
    if (!payload.receiptId || !payload.title) return;
    await self.registration.showNotification(payload.title, {
      body: payload.body || "Nexus has an update.",
      icon: "/icons/agri-nexus-192.png",
      badge: "/icons/agri-nexus-192.png",
      tag: payload.tag || payload.receiptId,
      data: { url: payload.url || "/", receiptId: payload.receiptId }
    });
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async clients => {
    const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
    const existing = clients.find(client => client.url === target);
    if (existing) return existing.focus();
    return self.clients.openWindow(target);
  }));
});

self.addEventListener("fetch", event => {
  if (!isCacheableApplicationRequest(event.request)) return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/")) return;
  const networkFirst = event.request.mode === "navigate"
    || ["/", "/index.html", "/app.js", "/styles.css", "/sw.js"].includes(url.pathname)
    || url.searchParams.has("v");

  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (!response || response.status !== 200 || response.type === "opaque") return response;
        safeCachePut(event.request, response.clone());
        return response;
      })
      .catch(() => safeCacheMatch(event.request).then(cached => cached || (networkFirst ? caches.match("/index.html") : caches.match("/index.html"))))
  );
});
