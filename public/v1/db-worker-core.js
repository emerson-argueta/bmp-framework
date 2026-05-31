/**
 * SQLite worker core — runs inside a Web Worker.
 *
 * Apps host a thin stub at their own origin (required for Worker same-origin):
 *
 *   // /js/db-worker.js
 *   import { runWorker } from 'https://bmp-framework.pages.dev/v1/db-worker-core.js'
 *   import sqlite3InitModule from '/sqlite/index.mjs'
 *   runWorker({ sqlite3InitModule })
 *
 * The worker receives its config (dbName, idbName, etc.) from the first 'init'
 * message sent by db.js, so the stub needs no per-app configuration.
 */
export function runWorker({ sqlite3InitModule }) {
  const DB_BYTES_KEY = 'sqlite_db_bytes'

  let _idbName   = 'bmp-meta'
  let _idbStore  = 'meta'
  let _importKey = 'pending_db_import'
  let _dbName    = 'app.db'

  function openMetaDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(_idbName, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(_idbStore)
      req.onsuccess = () => resolve(req.result)
      req.onerror   = () => reject(req.error)
    })
  }

  async function idbGet(key) {
    const idb = await openMetaDb()
    return new Promise((resolve, reject) => {
      const tx  = idb.transaction(_idbStore, 'readonly')
      const get = tx.objectStore(_idbStore).get(key)
      get.onsuccess = () => resolve(get.result ?? null)
      get.onerror   = () => reject(get.error)
    })
  }

  async function idbPut(key, value) {
    const idb = await openMetaDb()
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(_idbStore, 'readwrite')
      tx.objectStore(_idbStore).put(value, key)
      tx.oncomplete = resolve
      tx.onerror    = () => reject(tx.error)
    })
  }

  async function consumePendingImport() {
    const idb = await openMetaDb()
    return new Promise((resolve, reject) => {
      const tx    = idb.transaction(_idbStore, 'readwrite')
      const store = tx.objectStore(_idbStore)
      const get   = store.get(_importKey)
      get.onsuccess = () => {
        if (get.result) store.delete(_importKey)
        resolve(get.result ?? null)
      }
      get.onerror = () => reject(get.error)
    })
  }

  async function retry(fn, retries = 5, delay = 100) {
    for (let i = 0; i < retries; i++) {
      try {
        return await fn()
      } catch (error) {
        console.warn(`[bmp/db-worker] attempt ${i + 1}/${retries} failed:`, error.name, error.message)
        if (i === retries - 1) throw error
        const wait = delay * (i + 1)
        await new Promise(r => setTimeout(r, wait))
      }
    }
  }

  let db
  let sqlite3
  let idbBacked = false
  let saveTimer  = null

  function scheduleSave() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveToIdb, 500)
  }

  async function saveToIdb() {
    if (!db) return
    try {
      const bytes = sqlite3.capi.sqlite3_js_db_export(db)
      await idbPut(DB_BYTES_KEY, bytes.buffer)
    } catch (e) {
      console.warn('[bmp/db-worker] IDB save failed:', e.message)
    }
  }

  function loadBytes(bytes) {
    const arr  = new Uint8Array(bytes)
    const FREEONCLOSE = sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE
    const RESIZEDB    = sqlite3.capi.SQLITE_DESERIALIZE_RESIZEDB

    // Extra headroom so SQLite can grow in-memory without mid-write realloc
    // (WebAssembly.Memory.grow fails on Safari during writes).
    const EXTRA = 32 * 1024 * 1024
    let p, szBuf
    try {
      szBuf = arr.byteLength + EXTRA
      p = sqlite3.wasm.alloc(szBuf)
    } catch {
      szBuf = arr.byteLength
      p = sqlite3.wasm.alloc(szBuf)
    }

    sqlite3.wasm.heap8().set(arr, p)
    const rc = sqlite3.capi.sqlite3_deserialize(
      db.pointer, 'main', p, arr.byteLength, szBuf,
      FREEONCLOSE | RESIZEDB
    )
    if (rc !== 0) {
      sqlite3.wasm.dealloc(p)
      throw new Error('sqlite3_deserialize rc=' + rc)
    }
  }

  async function init({ dbName, idbName, idbStore, importKey }) {
    if (dbName)    _dbName    = dbName.includes('.') ? dbName : `${dbName}.db`
    if (idbName)   _idbName   = idbName
    if (idbStore)  _idbStore  = idbStore
    if (importKey) _importKey = importKey

    const importBytes = await consumePendingImport()
    sqlite3 = await sqlite3InitModule({ print: () => {}, printErr: () => {} })

    // opfs-sahpool VFS — no SharedArrayBuffer needed (Chrome, Firefox).
    // Safari's createSyncAccessHandle() fails inside a locks.request callback,
    // so no Web Lock here. A second tab failing to open the pool falls back to IDB.
    try {
      const poolUtil = await retry(() => sqlite3.installOpfsSAHPoolVfs({ initialCapacity: 6, verbosity: 0 }))
      if (importBytes) poolUtil.importDb(`/${_dbName}`, new Uint8Array(importBytes))
      db = new sqlite3.oo1.DB({ filename: _dbName, vfs: poolUtil.vfsName })
      console.log('[bmp/db-worker] using opfs-sahpool VFS')
      return
    } catch (e) {
      console.warn('[bmp/db-worker] opfs-sahpool failed, falling back to IDB:', e.message)
    }

    // IDB-backed in-memory fallback (Safari, or when SAH pool unavailable).
    db = new sqlite3.oo1.DB(':memory:')
    const savedBytes = importBytes ?? await idbGet(DB_BYTES_KEY)
    if (savedBytes) loadBytes(savedBytes)
    if (importBytes) await saveToIdb()
    idbBacked = true
    console.log('[bmp/db-worker] using IDB-backed in-memory SQLite')
  }

  self.onmessage = async ({ data }) => {
    const { id, type, payload } = data
    try {
      let result = null
      switch (type) {
        case 'init':
          await init(payload || {})
          break
        case 'exec':
          result = db.exec(payload.sql, {
            bind: payload.bind ?? [],
            returnValue: 'resultRows',
            rowMode: 'object',
          })
          break
        case 'run':
          db.exec(payload.sql, { bind: payload.bind ?? [] })
          if (idbBacked) scheduleSave()
          break
        case 'export':
          result = sqlite3.capi.sqlite3_js_db_export(db)
          break
      }
      if (result instanceof Uint8Array) {
        self.postMessage({ id, result }, [result.buffer])
      } else {
        self.postMessage({ id, result })
      }
    } catch (e) {
      self.postMessage({ id, error: e.message })
    }
  }
}
