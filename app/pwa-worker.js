// BUILD, VERSION and FILES are written by the standalone app build.
//
// Every build gets its own cache. A build that downloads completely and verifiably activates at once,
// with no page involved, so tabs of any older build (even ones whose code cannot ask) are freed: their
// next refresh loads the newest build. An older build's cache stays while any open window may still run
// it, so those windows keep loading their lazy files after the server has dropped them.
const scope = self.registration.scope;
const prefix = `pixiful:${scope}:`;
const cacheName = prefix + BUILD;
/** Which build each window runs ("leases"). A separate prefix: older workers delete every `prefix` cache. */
const metaName = `pixiful-meta:${scope}`;
const leaseRoot = new URL(".pixiful/lease/", scope).href;
const leaseUrl = (id) => leaseRoot + encodeURIComponent(id);
/** How long a navigation's lease holds its build before the page confirms it (pages that never start). */
const PENDING_MS = 5 * 60_000;
/** How long after a navigation the page it replaced has surely closed. */
const SETTLE_MS = 3000;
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
    // Complete and verified: take over now. Open windows keep their own build's cache (see retire).
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  // Claim pages opened before any worker existed, so their lazy files come from this build's cache too.
  event.waitUntil(self.clients.claim().then(retire));
});

/** Runs `change` alone across this scope's workers; without Web Locks, returns null (nothing is deleted). */
function exclusive(change) {
  const locks = self.navigator?.locks;
  return locks?.request ? locks.request(metaName, change) : Promise.resolve(null);
}

async function writeLease(id, lease) {
  if (!id) return;
  await exclusive(async () => {
    await (await caches.open(metaName)).put(leaseUrl(id), new Response(JSON.stringify({ ...lease, at: Date.now() })));
  });
}

async function readLease(meta, url) {
  try {
    const lease = JSON.parse(await (await meta.match(url))?.text());
    return lease && typeof lease.at === "number" ? lease : null;
  } catch {
    return null;
  }
}

/** The build caches a lease may need: its build, or every cache holding the page's entry module. */
async function cachesFor(lease, names) {
  if (typeof lease.build === "string") return [prefix + lease.build];
  const found = [];
  for (const name of names) if (await (await caches.open(name)).match(lease.entry)) found.push(name);
  return found;
}

/**
 * Deletes the caches of builds no open window can be running, and the leases of closed windows.
 * A window without a lease (a page from before leases existed) could run any older build, so while
 * one is open nothing is deleted. A newer build arriving also defers deletion to its own activation.
 */
function retire() {
  return exclusive(async () => {
    const registration = self.registration;
    if (registration.installing || registration.waiting) return;
    if (self.serviceWorker && registration.active !== self.serviceWorker) return; // only the newest build retires
    const meta = await caches.open(metaName);
    const names = (await caches.keys()).filter((name) => name.startsWith(prefix));
    const windows = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .filter((client) => client.url.startsWith(scope));
    const keep = new Set([cacheName]);
    const live = new Set();
    let unknown = false;
    for (const client of windows) {
      const url = leaseUrl(client.id);
      const lease = await readLease(meta, url);
      if (!lease) unknown = true;
      else {
        live.add(url);
        for (const name of await cachesFor(lease, names)) keep.add(name);
      }
    }
    for (const request of await meta.keys()) {
      if (!request.url.startsWith(leaseRoot) || live.has(request.url)) continue;
      const lease = await readLease(meta, request.url);
      // A navigation's window appears in matchAll only once its page runs: keep its build meanwhile.
      if (lease?.pending && Date.now() - lease.at < PENDING_MS) {
        for (const name of await cachesFor(lease, names)) keep.add(name);
      } else {
        await meta.delete(request); // the window has closed
      }
    }
    if (unknown) return;
    for (const name of names) if (!keep.has(name)) await caches.delete(name);
  });
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data?.type === "client-build") {
    // A page reports the module it started from, which names its build among the caches.
    const client = event.source;
    if (!client?.id || typeof data.entry !== "string" || !data.entry.startsWith(scope)) return;
    event.waitUntil(writeLease(client.id, { entry: data.entry }).then(retire));
  } else if (data?.type === "version") {
    event.ports[0]?.postMessage({ version: VERSION, build: BUILD });
  } else if (data?.type === "update-now" || data?.type === "SKIP_WAITING") {
    // Builds normally activate by themselves; this covers one that installed before that rule.
    event.waitUntil(self.skipWaiting());
  }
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

/** A file this build does not have: an older window's lazy code, from whichever kept build holds it. */
async function older(request) {
  for (const name of (await caches.keys()).filter((n) => n.startsWith(prefix) && n !== cacheName)) {
    const saved = await (await caches.open(name)).match(request.url);
    if (saved) return saved;
  }
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  // Other origins (AI providers, job polls) always go to the network untouched and are never cached.
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.method !== "GET") return;
  if (url.search && event.request.mode !== "navigate") return;
  const path = url.origin + url.pathname;
  const navigate = event.request.mode === "navigate";
  const file = navigate && path === scope ? index : path;
  const hash = inventory.get(file);
  if (hash && file === index) {
    event.respondWith((async () => {
      // The window this navigation creates will run this build until its page confirms the lease.
      await writeLease(event.resultingClientId, { build: BUILD, pending: true }).catch(() => {});
      // The page being replaced is still open while its successor loads: check again once it has gone.
      event.waitUntil(retire().then(() => new Promise((done) => setTimeout(done, SETTLE_MS))).then(retire).catch(() => {}));
      return serve(file, hash);
    })());
  } else if (hash) {
    event.respondWith(serve(file, hash));
  } else if (!navigate && path.startsWith(scope) && path !== new URL("sw.js", scope).href) {
    event.respondWith(older(event.request));
  }
});
