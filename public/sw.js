/*
 * Service worker de Sistema LV (modo sin señal).
 * Guarda SOLO la pantalla /terreno y los archivos estáticos de la app (JS, CSS,
 * fuentes, íconos). NUNCA guarda datos: ni páginas con información de clientes,
 * ni respuestas de /api, ni Supabase. Los datos del modo sin señal viven
 * cifrados en IndexedDB (ver src/lib/terreno/almacen.ts).
 */
const VERSION = "lv-terreno-v1";
const SHELL = ["/terreno", "/manifest.webmanifest", "/icons/icon-192.png", "/brand/logo-lv.jpg"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const c = await caches.open(VERSION);
      for (const url of SHELL) {
        try {
          const r = await fetch(url, { credentials: "same-origin", redirect: "follow" });
          // Si /terreno redirige al login (sin sesión) no se guarda: se intentará después.
          if (r.ok && !r.redirected) await c.put(url, r.clone());
          if (url === "/terreno" && r.ok && !r.redirected) await guardarRecursos(c, await r.text());
        } catch {}
      }
      self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

/** Guarda los JS/CSS que usa la pantalla /terreno. */
async function guardarRecursos(c, html) {
  const urls = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]);
  await Promise.all(urls.map((u) => c.add(u).catch(() => {})));
}

self.addEventListener("message", (e) => {
  if (e.data === "borrar-cache") e.waitUntil(caches.delete(VERSION));
  if (e.data === "actualizar-terreno") {
    e.waitUntil(
      (async () => {
        const c = await caches.open(VERSION);
        const r = await fetch("/terreno", { credentials: "same-origin" }).catch(() => null);
        if (r && r.ok && !r.redirected) {
          await c.put("/terreno", r.clone());
          await guardarRecursos(c, await r.text());
        }
      })(),
    );
  }
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase y otros: nunca se guardan

  // Archivos estáticos con hash: primero caché.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/brand/")) {
    e.respondWith(
      caches.open(VERSION).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        if (r.ok) c.put(req, r.clone());
        return r;
      }),
    );
    return;
  }

  // Navegación: siempre red. Sin señal, se muestra la pantalla /terreno guardada.
  if (req.mode === "navigate") {
    e.respondWith(
      (async () => {
        try {
          const r = await fetch(req);
          if (url.pathname === "/terreno" && r.ok && !r.redirected) {
            const c = await caches.open(VERSION);
            c.put("/terreno", r.clone());
          }
          return r;
        } catch {
          const c = await caches.open(VERSION);
          return (await c.match("/terreno")) || new Response("Sin conexión. Abre «Sistema LV» cuando tengas señal la primera vez.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
      })(),
    );
  }
});
