// Guarda o app inteiro no celular: abre na hora e funciona sem internet.
// Mudou algum arquivo? Suba o número da versão.
const VERSAO = 'contracoes-1';
const ARQUIVOS = [
  './', 'index.html', 'estilo.css', 'app.js', 'logica.js', 'github.js',
  'manifest.webmanifest', 'icones/192.png', 'icones/512.png', 'icones/512-mascara.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSAO)
      .then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(
        ks.filter((k) => k.startsWith('contracoes-') && k !== VERSAO).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSAO);
    const alvo = request.mode === 'navigate' ? './' : request;
    return (await cache.match(alvo, { ignoreSearch: true })) || fetch(request);
  })());
});
