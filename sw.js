// Guarda a app no telemóvel para abrir sem internet.
// Mudar o número sempre que algum ficheiro mudar, senão o iPhone fica com a versão antiga.
const CACHE = 'gastos-v13';
const FICHEIROS = ['./', 'app.js', 'logic.js', 'manifest.webmanifest', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FICHEIROS.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()))); // a versão nova entra logo, sem esperar que se fechem todas as janelas

// Só apaga caches desta app: no GitHub Pages o domínio é partilhado com outros projetos.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(
    ks.filter(k => k.startsWith('gastos-') && k !== CACHE).map(k => caches.delete(k))))));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request)).then(r => r || fetch(e.request)));
});
