/**
 * History API router.
 *
 * Usage:
 *   import { createRouter } from 'bmp/router'
 *
 *   const { navigate, initRouter } = createRouter([
 *     { pattern: /^\/$/, controller: HomeController, action: 'show' },
 *     { pattern: /^\/items\/(\d+)$/, controller: ItemController, action: 'show', params: ['id'] },
 *   ], {
 *     navSelector: '#app-nav [data-navigate]',
 *     activeClass: 'active',
 *     contentId: 'main-content',
 *   })
 *
 *   initRouter()
 */
export function createRouter(routes, {
  navSelector  = '#app-nav [data-navigate]',
  activeClass  = 'text-yellow-400',
  inactiveClass = 'text-white',
  contentId    = 'main-content',
  notFound     = path => `<p>Page not found: ${path}</p>`,
} = {}) {
  function matchRoute(path) {
    for (const route of routes) {
      const match = path.match(route.pattern)
      if (!match) continue
      const params = {}
      if (route.params) {
        route.params.forEach((name, i) => { params[name] = match[i + 1] })
      }
      return { ...route, params }
    }
    return null
  }

  function syncNavActive(path) {
    const clean = path.split('?')[0]
    document.querySelectorAll(navSelector).forEach(el => {
      const href = el.dataset.navigate || el.getAttribute('href')
      const active = href === '/' ? clean === '/' : clean.startsWith(href)
      if (activeClass)   el.classList.toggle(activeClass, active)
      if (inactiveClass) el.classList.toggle(inactiveClass, !active)
    })
  }

  async function dispatch(path) {
    syncNavActive(path)
    const route = matchRoute(path.split('?')[0])
    if (!route) {
      const el = document.getElementById(contentId)
      if (el) el.innerHTML = notFound(path)
      return
    }
    const queryParams = Object.fromEntries(new URLSearchParams(location.search))
    const controller = new route.controller()
    await controller[route.action]({ ...route.params, ...queryParams })
  }

  function navigate(path) {
    history.pushState(null, '', path)
    dispatch(path)
  }

  function initRouter() {
    window.addEventListener('popstate', () => dispatch(location.pathname))

    document.addEventListener('click', e => {
      const link = e.target.closest('[data-navigate]')
      if (!link) return
      e.preventDefault()
      navigate(link.dataset.navigate || link.getAttribute('href'))
    })

    dispatch(location.pathname)
  }

  return { navigate, initRouter }
}
