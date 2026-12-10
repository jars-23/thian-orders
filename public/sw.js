// Service worker de Thian Orders (PWA instalable). Sin dependencias.
// - Solo atiende peticiones GET de este mismo sitio: Supabase (login, datos,
//   fotos, funciones) va siempre directo a la red.
// - Páginas: primero la red (así cada publicación se ve de inmediato); sin
//   conexión, la última copia guardada.
// - /assets/ (JS y CSS con hash en el nombre): se guardan la primera vez.
// Cambiar VERSION borra las cachés anteriores.
const VERSION = "thian-v1";
const SCOPE = self.registration.scope; // p. ej. https://…/thian-orders/

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll([SCOPE, SCOPE + "manifest.webmanifest", SCOPE + "icon-192.png"]))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(SCOPE, copy));
          }
          return res;
        })
        .catch(() => caches.match(SCOPE).then((r) => r || Response.error())),
    );
    return;
  }

  if (url.pathname.includes("/assets/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
  // Lo demás (imágenes de public/, manifiesto…): comportamiento normal del navegador.
});
