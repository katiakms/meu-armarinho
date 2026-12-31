// Guarda o site no aparelho para abrir sem internet. Com conexão, busca sempre a versão nova.
const CACHE = "armarinho-v1";
const ARQUIVOS = [
  "./", "index.html", "estilo.css", "app.js", "dados.js", "firebase-config.js", "manifest.webmanifest",
  "vendor/firebase-app.js", "vendor/firebase-auth.js", "vendor/firebase-firestore.js",
  "fonts/titulo.woff2", "fonts/texto.woff2", "fonts/texto-negrito.woff2",
  "icons/icone-180.png", "icons/icone-192.png", "icons/icone-512.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith("armarinho-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
