/* sw.js — lets the app open fast on bad signal and at all with none.
   Own pages and scripts: network first, so a deploy shows up on the next open; if the network fails, or is
   still silent after 3 s, the last copy from the cache is shown and the network answer refreshes the cache.
   supabase-js from the CDN: the URL is pinned to one version, so the cached copy is served straight away.
   Supabase itself (your data, sign-in, the Strava function) is never cached here: it always goes to the network. */
const CACHE = "health-v1";
const CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/";
const SHELL = ["./", "index.html", "food.html", "train.html", "lab.html", "weight.html", "health-setup.html",
  "ui.css", "score.js", "today-logic.js", "plan.js", "manifest.webmanifest", "icon-180.png", "icon-192.png"];
const SLOW_MS = 3000;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // One by one, so a single missing file can't stop the rest being cached.
    await Promise.all(SHELL.map(u => c.add(new Request(u, { cache: "reload" })).catch(() => {})));
    await c.add(new Request(`${CDN}dist/umd/supabase.js`, { mode: "cors" })).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (req.url.startsWith(CDN)) return e.respondWith(cacheFirst(req));
  const url = new URL(req.url);
  if (url.origin === self.location.origin && !url.pathname.endsWith("/favicon.ico")) return e.respondWith(networkFirst(req, e));
});

async function cacheFirst(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) c.put(req, res.clone());
  return res;
}

async function networkFirst(req, e) {
  const c = await caches.open(CACHE);
  // ?strava=connected and the like don't change the page, so a cached copy without them still counts.
  const opts = { ignoreSearch: req.mode === "navigate" };
  const net = fetch(req).then(res => { if (res.ok && res.type === "basic") c.put(req, res.clone()); return res; });
  e.waitUntil(net.then(() => {}, () => {}));
  try {
    const first = await Promise.race([net, new Promise(r => setTimeout(r, SLOW_MS, null))]);
    if (first) return first;
  } catch { /* offline: fall through to the cache */ }
  return (await c.match(req, opts)) || net;
}
