// The service worker pixiful.app shipped up to v0.0.82: a new build waits until every Pixiful window closes.
// Kept to test that tabs running it are freed by a newer build.
// BUILD and FILES are written by the standalone app build.
const scope = self.registration.scope;
const prefix = `pixiful:${scope}:`;
const cacheName = prefix + BUILD;
const index = new URL("index.html", scope).href;
const inventory = new Map(FILES.map(([path, hash]) => [new URL(path, scope).href, hash]));

async function download(url, expected) {
  const response = await fetch(url, { cache: "reload" });
  if (!response.ok || response.redirected) throw new Error(`Could not cache ${url}`);
  const digest = await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer());
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hash !== expected) throw new Error(`File changed while downloading ${url}`);
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    // A CDN rollout can serve the worker and files from different deployments.
    // Verify every file before making the build eligible to activate.
    const responses = await Promise.all([...inventory].map(async ([url, hash]) => [url, await download(url, hash)]));
    try {
      const cache = await caches.open(cacheName);
      await Promise.all(responses.map(([url, response]) => cache.put(url, response)));
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    if (self.registration.installing || self.registration.waiting) return;
    // Default worker lifecycle: activation waits for the old build's clients.
    await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
  })());
});

// "Update now" from a tab: activate at once when it is the only Pixiful window. Another window
// would lose the old build's files mid-session, so that tab is asked to close the others first.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "update-now") return;
  event.waitUntil((async () => {
    const windows = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .filter((client) => client.url.startsWith(scope));
    if (windows.length > 1) event.source?.postMessage({ type: "update-blocked", tabs: windows.length });
    else await self.skipWaiting();
  })());
});

async function serve(url, hash) {
  try {
    const cache = await caches.open(cacheName);
    const saved = await cache.match(url);
    if (saved) return saved;
    const response = await download(url, hash);
    await cache.put(url, response.clone());
    return response;
  } catch {
    return new Response("Pixiful’s offline files are unavailable. Reconnect and reopen Pixiful.", {
      status: 503, headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.search && event.request.mode !== "navigate") return;
  const path = url.origin + url.pathname;
  const file = event.request.mode === "navigate" && path === scope ? index : path;
  const hash = inventory.get(file);
  if (hash) event.respondWith(serve(file, hash));
});
