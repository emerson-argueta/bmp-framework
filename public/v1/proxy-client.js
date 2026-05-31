/**
 * Proxy client wrapper.
 *
 * Re-exports browser-metered-client with a configurable 401 handler
 * and a helper to read the proxy base URL from localStorage.
 *
 * Usage:
 *   import { createClient, getProxyBaseUrl } from 'bmp/proxy-client'
 *   const client = createClient({
 *     baseUrl: getProxyBaseUrl(),
 *     on401: () => window.location.href = '/auth.html'
 *   })
 *   const result = await client.invoke('my_capability', { foo: 'bar' })
 */
export { ProxyError, InsufficientBalanceError } from 'browser-metered-client'
import { createClient as _createClient } from 'browser-metered-client'

export function getProxyBaseUrl(storageKey = 'bmp_base_url') {
  return localStorage.getItem(storageKey) || ''
}

export function createClient({ baseUrl, on401, storageKey = 'bmp_base_url', ...rest } = {}) {
  const _baseUrl = baseUrl ?? getProxyBaseUrl(storageKey)
  const client = _createClient({ baseUrl: _baseUrl, ...rest })

  const _on401 = on401 ?? (() => { window.location.href = '/auth.html' })
  const originalInvoke = client.invoke.bind(client)

  client.invoke = async (capability, payload) => {
    try {
      return await originalInvoke(capability, payload)
    } catch (e) {
      if (e.status === 401 || e.message?.includes('401') || e.message?.toLowerCase().includes('unauthorized')) {
        _on401(e)
      }
      throw e
    }
  }

  return client
}
