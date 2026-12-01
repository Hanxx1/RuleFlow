// Vite replaces this with the digest and file integrity map of the complete output.
const BUILD = null;
const CACHE_PREFIX = 'zhishi-offline-build-';
const cacheName = CACHE_PREFIX + BUILD?.id;
const DEV_PROBE_TIMEOUT_MS = 2000;

async function installBuild() {
  if (!BUILD) throw new Error('Offline installation requires a production build.');
  const cache = await caches.open(cacheName);
  try {
    await cache.addAll(Object.entries(BUILD.files).map(([path, integrity]) =>
      new Request(new URL(path, self.location.origin), {cache: 'reload', credentials: 'omit', integrity})));
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}

self.addEventListener('install', event => event.waitUntil(installBuild()));

// The normal waiting lifecycle keeps already open tabs on their own build.
self.addEventListener('activate', event => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name !== cacheName
    && (name.startsWith(CACHE_PREFIX) || /^zhishi-offline-v\d+$/.test(name)))
    .map(name => caches.delete(name)));
})()));

async function fromBuild(path) {
  const cache = await caches.open(cacheName);
  return (await cache.match(path)) || Response.error();
}

async function navigate(request) {
  // A Vite development server may reuse a production preview origin.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEV_PROBE_TIMEOUT_MS);
  const online = await fetch(request, {cache: 'no-store', signal: controller.signal})
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));
  if (online?.headers.get('X-CampusWeave-Dev') === '1') return online;
  return fromBuild('/index.html');
}

self.addEventListener('fetch', event => {
  const {request} = event;
  const {origin, pathname} = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;

  const apiPath = pathname === '/api' || pathname.startsWith('/api/') || pathname === '/health';
  const appPage = pathname === '/index.html' || !pathname.split('/').pop().includes('.');
  if (request.mode === 'navigate' && appPage && !apiPath) {
    event.respondWith(navigate(request));
  } else if (Object.prototype.hasOwnProperty.call(BUILD.files, pathname)) {
    event.respondWith(fromBuild(pathname));
  }
});
