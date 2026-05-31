/**
 * Main-thread SQLite interface.
 *
 * Usage:
 *   const db = createDb({ workerUrl: '/js/db-worker.js', dbName: 'myapp' })
 *   await db.init()
 *   const rows = await db.exec('SELECT * FROM users')
 *   await db.run('INSERT INTO users (email) VALUES (?)', ['a@b.com'])
 */
export function createDb({ workerUrl = '/js/db-worker.js', dbName = 'app', idbName, idbStore = 'meta', importKey = 'pending_db_import' } = {}) {
  const _idbName  = idbName || `${dbName}-meta`
  const _importKey = importKey

  let worker
  const pending = new Map()
  let nextId = 1

  function call(type, payload, transfer = []) {
    return new Promise((resolve, reject) => {
      const id = nextId++
      pending.set(id, { resolve, reject })
      worker.postMessage({ id, type, payload }, transfer)
    })
  }

  function openMetaIdb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(_idbName, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(idbStore)
      req.onsuccess = () => resolve(req.result)
      req.onerror   = () => reject(req.error)
    })
  }

  async function init() {
    worker = new Worker(workerUrl, { type: 'module' })
    worker.onerror = (e) => console.error('[bmp/db] worker load error:', e)
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id)
      if (!p) return
      pending.delete(data.id)
      if (data.error) p.reject(new Error(data.error))
      else p.resolve(data.result)
    }
    await call('init', { dbName, idbName: _idbName, idbStore, importKey: _importKey })
  }

  function exec(sql, bind = []) {
    return call('exec', { sql, bind })
  }

  function run(sql, bind = []) {
    return call('run', { sql, bind })
  }

  function exportDb() {
    return call('export', null)
  }

  async function stageImport(bytes) {
    const idb = await openMetaIdb()
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(idbStore, 'readwrite')
      tx.objectStore(idbStore).put(bytes, _importKey)
      tx.oncomplete = resolve
      tx.onerror    = () => reject(tx.error)
    })
  }

  return { init, exec, run, export: exportDb, stageImport }
}
