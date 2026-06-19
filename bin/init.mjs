#!/usr/bin/env node
/**
 * bmp-init — scaffold same-origin stubs and SQLite WASM files into a new app.
 *
 * CLI:
 *   npx bmp-init [--public <dir>] [--version <v>] [--makefile]
 *
 * What it copies:
 *   @sqlite.org/sqlite-wasm/dist/*  →  <public>/sqlite/
 *   templates/db-worker-stub.js     →  <public>/js/db-worker.js
 *   templates/sw-stub.js            →  <public>/sw.js
 *   templates/Makefile.template     →  Makefile   (only with --makefile)
 */

import { cpSync, copyFileSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'fs'
import { resolve, dirname, join } from 'path'
import { parseArgs } from 'util'
import { createRequire } from 'module'

const { values: args } = parseArgs({
  options: {
    public:   { type: 'string', default: 'public' },
    version:  { type: 'string', default: 'v1' },
    makefile: { type: 'boolean', default: false },
  },
  strict: false,
})

const PUBLIC      = resolve(process.cwd(), args.public)
const BMP_VERSION = args.version
const TEMPLATES   = resolve(dirname(new URL(import.meta.url).pathname), '../templates')

function log(msg)  { console.log(`  \x1b[32m✓\x1b[0m ${msg}`) }
function warn(msg) { console.log(`  \x1b[33m~\x1b[0m ${msg}`) }
function fail(msg) { console.error(`  \x1b[31m✗\x1b[0m ${msg}`); process.exit(1) }

function copyStub(srcFile, destFile) {
  const dest = join(PUBLIC, destFile)
  if (existsSync(dest)) {
    warn(`already exists, skipping: ${destFile}`)
    return
  }
  mkdirSync(dirname(dest), { recursive: true })
  const content = readFileSync(join(TEMPLATES, srcFile), 'utf8')
    .replace(/BMP_VERSION/g, BMP_VERSION)
  writeFileSync(dest, content)
  log(`${destFile}`)
}

// --- SQLite WASM files ---
const require = createRequire(join(process.cwd(), 'package.json'))
let sqliteDist
try {
  sqliteDist = dirname(require.resolve('@sqlite.org/sqlite-wasm/package.json'))
  sqliteDist = join(sqliteDist, 'dist')
} catch {
  fail('@sqlite.org/sqlite-wasm is not installed. Run: npm install @sqlite.org/sqlite-wasm')
}

const sqliteDest = join(PUBLIC, 'sqlite')
if (existsSync(sqliteDest)) {
  warn('sqlite/ already exists, skipping')
} else {
  mkdirSync(sqliteDest, { recursive: true })
  cpSync(sqliteDist, sqliteDest, { recursive: true })
  log('sqlite/ (WASM files)')
}

// --- Same-origin stubs ---
copyStub('db-worker-stub.js', 'js/db-worker.js')
copyStub('sw-stub.js', 'sw.js')

// --- Makefile (opt-in) ---
if (args.makefile) {
  const dest = resolve(process.cwd(), 'Makefile')
  if (existsSync(dest)) {
    warn('Makefile already exists, skipping')
  } else {
    copyFileSync(join(TEMPLATES, 'Makefile.template'), dest)
    log('Makefile')
  }
}

console.log('\n  Done. Edit sw.js to set your app\'s cacheName and precache list.\n')
