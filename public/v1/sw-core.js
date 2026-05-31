/**
 * Service Worker core logic.
 *
 * Apps host a thin stub at their own origin (SW must be same-origin):
 *
 *   // /sw.js
 *   import { runSW } from 'https://bmp-framework.pages.dev/v1/sw-core.js'
 *   runSW({
 *     version: 'v1',
 *     cacheName: 'myapp',
 *     precache: ['/', '/index.html', '/assets/app.css', '/sqlite/sqlite3.wasm'],
 *     bypass:   ['/auth.html'],
 *   })
 */
export function runSW({ version = 'v1', cacheName, precache = [], bypass = [] } = {}) {
  const CACHE = cacheName ? `${cacheName}-${version}` : version

  self.addEventListener('install', e => {
    e.waitUntil(
      caches.open(CACHE).then(cache => cache.addAll(precache))
    )
    self.skipWaiting()
  })

  self.addEventListener('activate', e => {
    e.waitUntil(
      caches.keys().then(keys =>
        Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
      )
    )
    self.clients.claim()
  })

  self.addEventListener('fetch', e => {
    const url = new URL(e.request.url)

    if (bypass.includes(url.pathname)) return
    if (e.request.method !== 'GET' || url.origin !== self.location.origin) return

    e.respondWith(
      caches.match(e.request).then(cached => {
        if (cached) return cached
        return fetch(e.request).then(response => {
          if (response.ok) {
            const clone = response.clone()
            caches.open(CACHE).then(cache => cache.put(e.request, clone))
          }
          return response
        }).catch(() => {
          if (e.request.mode === 'navigate') return caches.match('/index.html')
          return new Response('Network error', { status: 503 })
        })
      })
    )
  })
}
