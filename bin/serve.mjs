#!/usr/bin/env node
/**
 * bmp-serve — dev server for local-first bmp apps.
 *
 * Serves a static public dir with the COOP/COEP headers required for
 * SharedArrayBuffer (OPFS/sqlite), injects PROXY_BASE_URL at runtime,
 * and falls back to index.html for History API routes.
 *
 * CLI:
 *   npx bmp-serve [--public <dir>] [--port <n>] [--proxy-url <url>] [--app-name <name>]
 *
 * Env vars (override CLI):
 *   PUBLIC_DIR      path to static dir (default: ./public)
 *   PORT            port (default: 3200)
 *   PROXY_BASE_URL  injected into auth.html __PROXY_BASE_URL__ placeholder
 *   APP_NAME        display name in terminal output
 *
 * Paths listed in COEP_UNSAFE_NONE_PATHS get COOP: unsafe-none so OAuth
 * popups can post back via window.opener (e.g. Plaid link).
 */

import { createServer }                       from 'http'
import { readFileSync, existsSync, statSync } from 'fs'
import { resolve, extname, join }             from 'path'
import { parseArgs }                          from 'util'

const { values: args } = parseArgs({
  options: {
    public:    { type: 'string', short: 'p' },
    port:      { type: 'string' },
    'proxy-url': { type: 'string' },
    'app-name':  { type: 'string' },
  },
  strict: false,
})

const PUBLIC   = resolve(process.env.PUBLIC_DIR    || args.public    || 'public')
const PORT     = parseInt(process.env.PORT         || args.port      || '3200', 10)
const PROXY_URL = process.env.PROXY_BASE_URL       || args['proxy-url'] || ''
const APP_NAME  = process.env.APP_NAME             || args['app-name']  || 'App'

const COEP_UNSAFE_NONE_PATHS = (process.env.COEP_UNSAFE_NONE_PATHS || '/banks-link.html').split(',').map(s => s.trim())

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.mjs':  'application/javascript',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.css':  'text/css',
  '.png':  'image/png',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.txt':  'text/plain',
  '.map':  'application/json',
}

const server = createServer((req, res) => {
  const urlPath = req.url.split('?')[0]

  if (COEP_UNSAFE_NONE_PATHS.includes(urlPath)) {
    res.setHeader('Cross-Origin-Opener-Policy', 'unsafe-none')
  } else {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless')
  }
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')

  function send(filePath) {
    const ext = extname(filePath).toLowerCase()
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream')
    res.setHeader('Cache-Control',
      urlPath.startsWith('/sqlite/') && ext === '.wasm'
        ? 'public, max-age=3600'
        : 'no-store'
    )
    if (urlPath === '/sw.js') res.setHeader('Service-Worker-Allowed', '/')
    try {
      res.writeHead(200)
      res.end(readFileSync(filePath))
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end('Internal server error')
    }
  }

  // Inject proxy URL into auth.html (same pattern as make deploy sed)
  if (urlPath === '/auth.html') {
    const html = readFileSync(join(PUBLIC, 'auth.html'), 'utf8')
      .replace('__PROXY_BASE_URL__', PROXY_URL)
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.writeHead(200)
    res.end(html)
    return
  }

  const filePath = join(PUBLIC, urlPath === '/' ? 'index.html' : urlPath)
  if (existsSync(filePath) && !statSync(filePath).isDirectory()) return send(filePath)

  // History API fallback — no extension = app route
  if (!extname(urlPath)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.writeHead(200)
    res.end(readFileSync(join(PUBLIC, 'index.html')))
    return
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' })
  res.end(`Not found: ${urlPath}`)
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  ${APP_NAME} — http://localhost:${PORT}\n`)
})
