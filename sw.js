/* VolleyStat Pro Cloud — service worker.
   Tiene l'app in memoria sul dispositivo: in palestra la rete non c'è,
   e l'app deve aprirsi lo stesso. I dati restano in localStorage come sempre;
   qui si mette al sicuro solo il programma. */

const VERSIONE = 'volleystat-2.13.2-9f8d7f44';
const GUSCIO = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './favicon-64.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSIONE)
      .then((c) => c.addAll(GUSCIO))
      .catch(() => {})            /* se un file manca non blocco l'installazione */
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomi) => Promise.all(
        nomi.filter((n) => n !== VERSIONE).map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;

  /* Tutto quello che non è una lettura di un file dell'app passa dritto:
     le chiamate al foglio Google sono POST verso un altro dominio e non
     devono MAI essere intercettate, altrimenti la coda si romperebbe. */
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  e.respondWith(
    caches.match(req).then((inCache) => {
      /* prima quello che ho già: l'app si apre anche senza rete */
      const dallaRete = fetch(req).then((risposta) => {
        if (risposta && risposta.status === 200 && risposta.type === 'basic') {
          const copia = risposta.clone();
          caches.open(VERSIONE).then((c) => c.put(req, copia));
        }
        return risposta;
      }).catch(() => inCache);
      return inCache || dallaRete;
    })
  );
});

/* l'app può chiedere di passare subito alla versione nuova */
self.addEventListener('message', (e) => {
  if (e.data === 'aggiorna') self.skipWaiting();
});

// prova aggiornamento
