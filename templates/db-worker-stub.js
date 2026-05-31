/**
 * db-worker.js — copy this file to your app's public/js/ directory.
 *
 * This stub must live at your app's origin because Web Workers are
 * same-origin only. It delegates all logic to the CDN-hosted core.
 *
 * Replace BMP_VERSION with the version you want to pin (e.g. "v1").
 */
import { runWorker } from 'https://bmp-framework.pages.dev/BMP_VERSION/db-worker-core.js'
import sqlite3InitModule from '/sqlite/index.mjs'

runWorker({ sqlite3InitModule })
