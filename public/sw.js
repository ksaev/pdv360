// PDV 360 — service worker.
//
// Ce qui est mis en cache :
//   • ressources statiques publiques (JS/CSS versionnés, polices, icônes, identité visuelle) ;
//   • l'« enveloppe » des écrans utilisables hors connexion (PDV Express, Centre d'aide),
//     qui ne contient AUCUNE donnée financière : les données hors ligne vivent dans
//     IndexedDB, chiffrées (voir lib/offline/store.ts).
// Ce qui n'est JAMAIS mis en cache : /api/*, reçus, vérification publique, pages de gestion.
const STATIC = "pdv360-static-v2";
const SHELL = "pdv360-shell-v2";
const OFFLINE_URL = "/offline.html";
const SHELL_PATHS = ["/express", "/aide"];
const PRECACHE = [OFFLINE_URL, "/brand/favicon/favicon.svg", "/brand/icons/icon-192.png", "/brand/icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "logout") e.waitUntil(caches.delete(SHELL));
});

function isStatic(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/brand/") ||
    /\.(?:woff2?|png|svg|ico)$/.test(url.pathname)
  );
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // jamais de cache pour les données

  if (req.mode === "navigate") {
    const shellPath = SHELL_PATHS.find((p) => url.pathname === p);
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Enveloppe hors ligne mise à jour à chaque visite en ligne (réponse privée, sans donnée financière).
          if (shellPath && res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(shellPath, copy));
          }
          return res;
        })
        .catch(async () => {
          const shell = await caches.open(SHELL);
          return (
            (shellPath && (await shell.match(shellPath))) ||
            (await shell.match("/express")) ||
            (await caches.match(OFFLINE_URL))
          );
        }),
    );
    return;
  }

  if (isStatic(url)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
