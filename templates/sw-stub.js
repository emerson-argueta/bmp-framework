/**
 * sw.js — copy this file to your app's public/ directory.
 *
 * Service Workers must be same-origin, so this stub lives in your app
 * and imports the shared logic from the CDN.
 *
 * Customise version, cacheName, precache, and bypass for your app.
 */
import { runSW } from 'https://bmp-framework.pages.dev/BMP_VERSION/sw-core.js'

runSW({
  version:   'v1',
  cacheName: 'myapp',
  precache: [
    '/',
    '/index.html',
    '/assets/app.css',
    '/sqlite/index.mjs',
    '/sqlite/sqlite3.wasm',
    '/sqlite/sqlite3-opfs-async-proxy.js',
    '/sqlite/sqlite3-worker1.mjs',
  ],
  bypass: ['/auth.html'],
})
