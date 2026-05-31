/**
 * Infinite-scroll paginator backed by bmp/db exec.
 *
 * Usage:
 *   import { Paginator, watchScrollSentinel } from 'bmp/paginator'
 *
 *   const pager = new Paginator({ exec: db.exec, sql: 'SELECT * FROM items WHERE ...', countSql: 'SELECT COUNT(*) AS n FROM items WHERE ...', bind: [] })
 *   const rows = await pager.next()
 *   console.log(pager.countLabel) // "1–30 of 142"
 *
 *   watchScrollSentinel('load-more', async () => {
 *     const more = await pager.next()
 *     renderMore(more)
 *   })
 */
export class Paginator {
  constructor({ exec, sql, countSql, bind = [], perPage = 30 }) {
    this._exec    = exec
    this.sql      = sql
    this.countSql = countSql
    this.bind     = bind
    this.perPage  = perPage
    this._page    = 0
    this.total    = 0
    this.loaded   = 0
    this.hasMore  = true
  }

  async next() {
    if (!this.hasMore) return []
    this._page++

    const [countRows, records] = await Promise.all([
      this._page === 1
        ? this._exec(this.countSql, this.bind)
        : Promise.resolve([{ n: this.total }]),
      this._exec(
        `${this.sql} LIMIT ? OFFSET ?`,
        [...this.bind, this.perPage, (this._page - 1) * this.perPage]
      ),
    ])

    if (this._page === 1) this.total = countRows[0]?.n ?? 0
    this.loaded  += records.length
    this.hasMore  = this.loaded < this.total
    return records
  }

  get countLabel() {
    if (this.total === 0) return 'No results'
    return `1–${this.loaded} of ${this.total.toLocaleString()}`
  }
}

export function watchScrollSentinel(sentinelId, onLoadMore) {
  const sentinel = document.getElementById(sentinelId)
  if (!sentinel) return null

  const observer = new IntersectionObserver(async entries => {
    if (!entries[0].isIntersecting) return
    observer.disconnect()
    await onLoadMore()
  }, { rootMargin: '300px' })

  observer.observe(sentinel)
  return observer
}
