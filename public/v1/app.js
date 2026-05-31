/**
 * App boot helper.
 *
 * Wires together DB init, migrations, auth guard, Stimulus startup,
 * and the router. Import and call boot() from your entry module.
 *
 * Usage:
 *   import { boot } from 'bmp/app'
 *   import { createDb } from 'bmp/db'
 *   import { migrations } from './migrations.js'
 *
 *   const db = createDb({ workerUrl: '/js/db-worker.js', dbName: 'myapp' })
 *
 *   boot({
 *     db,
 *     migrations,
 *     routes,
 *     controllers: { nav: NavController, billing: BillingController },
 *     shell: renderShell,           // () => void — writes to document.body
 *     authTokenKey: 'bmp_token',    // localStorage key; set to null to skip guard
 *     authUrl: '/auth.html',
 *     swUrl: '/sw.js',
 *   })
 */

export async function boot({
  db,
  migrations = [],
  routes = [],
  controllers = {},
  shell,
  authTokenKey = 'bmp_token',
  authUrl = '/auth.html',
  swUrl = '/sw.js',
  routerOptions = {},
} = {}) {
  if (swUrl) _registerSW(swUrl)

  try {
    await db.init()
    await _runMigrations(db, migrations)
  } catch (err) {
    document.body.innerHTML = `<p style="padding:2rem;font-family:monospace;color:red;">DB init failed: ${err.message}</p>`
    return
  }

  if (authTokenKey) {
    const token = localStorage.getItem(authTokenKey)
    if (!token && !location.pathname.startsWith(authUrl.replace(/\.html$/, ''))) {
      window.location.href = authUrl
      return
    }
  }

  const { Application } = await import('@hotwired/stimulus')
  const app = Application.start()
  window.Stimulus = app
  for (const [name, ctrl] of Object.entries(controllers)) {
    app.register(name, ctrl)
  }

  if (shell) shell()

  const { createRouter } = await import('./router.js')
  const { initRouter } = createRouter(routes, routerOptions)
  initRouter()
}

async function _runMigrations(db, migrations) {
  await db.run(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)`)
  const applied = await db.exec(`SELECT version FROM schema_migrations`)
  const appliedSet = new Set(applied.map(r => r.version))

  for (const m of migrations) {
    if (appliedSet.has(m.version)) continue
    await db.run(m.up)
    await db.run(`INSERT INTO schema_migrations (version) VALUES (?)`, [m.version])
  }
}

function _registerSW(url) {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.register(url).catch(e => {
    console.warn('[bmp/app] SW registration failed:', e.message)
  })
}
