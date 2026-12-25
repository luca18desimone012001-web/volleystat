/* VolleyStat Pro Cloud — service worker.
   Tiene l'app in memoria sul dispositivo: in palestra la rete non c'è,
   e l'app deve aprirsi lo stesso. I dati restano in localStorage come sempre;
   qui si mette al sicuro solo il programma. */

const VERSIONE = 'volleystat-2.30.0-676b77a3';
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
        nomi.filter((n) => n !== VERSIONE && n !== 'volleystat-push').map((n) => caches.delete(n))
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
  if (/versione\.txt$/.test(url.pathname)) return;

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

/* ---------- notifiche (8 dicembre 2026) ----------
   Lo squillo arriva vuoto: qui si chiede il testo al foglio della
   societa', col segreto di questo dispositivo, e si mostra. */
const CONF = 'volleystat-push';
const leggiConf = () => caches.open(CONF)
  .then((c) => c.match('./__push.json'))
  .then((r) => (r ? r.json() : null)).catch(() => null);
const scriviConf = (o) => caches.open(CONF)
  .then((c) => c.put('./__push.json', new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } })));

self.addEventListener('message', (e) => {
  if (e.data && e.data.tipo === 'push-conf') {
    e.waitUntil(leggiConf().then((v) => scriviConf(Object.assign({ visti: [] }, v || {}, e.data.conf || {}))));
  }
});

const mostraGenerica = () => self.registration.showNotification('VolleyStat', {
  body: 'Ci sono novità: apri l’app per vederle.', icon: './icon-192.png', badge: './favicon-64.png', tag: 'vs-novita', data: { url: './' }
});

self.addEventListener('push', (e) => {
  let testo = null;
  try { testo = e.data ? e.data.json() : null; } catch (err) { testo = null; }
  e.waitUntil(leggiConf().then((conf) => {
    if (testo && testo.titolo) {
      return self.registration.showNotification(testo.titolo, { body: testo.testo || '', icon: './icon-192.png', badge: './favicon-64.png', data: { url: './' } });
    }
    if (!conf || !conf.url || !conf.id) return mostraGenerica();
    const u = conf.url + (conf.url.indexOf('?') < 0 ? '?' : '&') + 'op=avvisi&id=' + encodeURIComponent(conf.id) + '&tok=' + encodeURIComponent(conf.tok);
    return fetch(u, { cache: 'no-store' }).then((r) => r.json()).then((d) => {
      const visti = conf.visti || [];
      const nuovi = ((d && d.avvisi) || []).filter((a) => visti.indexOf(a.id) < 0).slice(0, 3);
      if (!nuovi.length) return mostraGenerica();
      conf.visti = visti.concat(nuovi.map((a) => a.id)).slice(-200);
      return scriviConf(conf).then(() => Promise.all(nuovi.reverse().map((a) =>
        self.registration.showNotification(a.titolo, {
          body: a.testo || '', icon: './icon-192.png', badge: './favicon-64.png', tag: 'vs-' + a.id,
          timestamp: Date.parse(a.quando) || Date.now(), data: { url: './?avviso=' + encodeURIComponent(a.id) }
        }))));
    }).catch(() => mostraGenerica());
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const dove = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    for (const c of l) {
      if ('focus' in c) { c.postMessage({ tipo: 'avviso-aperto', url: dove }); return c.focus(); }
    }
    return self.clients.openWindow(dove);
  }));
});
