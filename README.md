# bmp-framework

Reusable JavaScript modules for building **local-first apps** backed by a [browser-metered-proxy](https://github.com/emerson-argueta/browser-metered-proxy).

Hosted on Cloudflare Pages — pull any module via importmap, no bundler required.

## CDN URL

```
https://bmp-framework.pages.dev/v1/<module>.js
```

## Available modules

| Import key | File | What it does |
|---|---|---|
| `bmp/db` | `v1/db.js` | Main-thread SQLite façade (worker-backed) |
| `bmp/db-worker-core` | `v1/db-worker-core.js` | Worker logic (OPFS + IDB fallback) |
| `bmp/router` | `v1/router.js` | History API router |
| `bmp/proxy-client` | `v1/proxy-client.js` | browser-metered-client wrapper + 401 guard |
| `bmp/capability-confirm` | `v1/capability-confirm.js` | Cost-confirmation modals |
| `bmp/billing-controller` | `v1/billing-controller.js` | Stimulus billing controller |
| `bmp/paginator` | `v1/paginator.js` | Infinite-scroll paginator |
| `bmp/sw-core` | `v1/sw-core.js` | Service Worker logic |
| `bmp/app` | `v1/app.js` | App boot helper |

## Usage

### 1. Add importmap to `index.html`

```html
<script type="importmap">
{
  "imports": {
    "bmp/db":                   "https://bmp-framework.pages.dev/v1/db.js",
    "bmp/router":               "https://bmp-framework.pages.dev/v1/router.js",
    "bmp/proxy-client":         "https://bmp-framework.pages.dev/v1/proxy-client.js",
    "bmp/capability-confirm":   "https://bmp-framework.pages.dev/v1/capability-confirm.js",
    "bmp/billing-controller":   "https://bmp-framework.pages.dev/v1/billing-controller.js",
    "bmp/paginator":            "https://bmp-framework.pages.dev/v1/paginator.js",
    "bmp/app":                  "https://bmp-framework.pages.dev/v1/app.js"
  }
}
</script>
```

### 2. Scaffold static files with `bmp-init`

Run this once in your project root after installing dependencies:

```bash
npx bmp-init
```

This copies into your `public/` directory:

| Source | Destination |
|---|---|
| `@sqlite.org/sqlite-wasm/dist/*` | `public/sqlite/` |
| `templates/db-worker-stub.js` | `public/js/db-worker.js` |
| `templates/sw-stub.js` | `public/sw.js` |

SQLite WASM files must be served from your own origin (required for COOP/COEP headers). The worker and service worker stubs must also be same-origin — they delegate all logic to the CDN-hosted core.

`bmp-init` is safe to re-run; it skips any file that already exists.

**Options:**

| Flag | Default | Description |
|---|---|---|
| `--public <dir>` | `public` | Path to your static files directory |
| `--version <v>` | `v1` | CDN version pinned in the stubs |
| `--makefile` | off | Also copy `Makefile.template` → `Makefile` |

After running, edit `public/sw.js` to set your app's `cacheName` and `precache` list.

### 3. Use the Makefile template

With `--makefile` (or manually copying `templates/Makefile.template` → `Makefile`), set `APP_NAME`, `CF_PROJECT`, and `PROXY_BASE_URL` at the top, then:

```bash
make dev      # local dev server on :3200
make deploy   # deploy to Cloudflare Pages
```

### 4. Dev server (npm)

```bash
npm install -D bmp-framework
npx bmp-serve --public public --port 3200 --proxy-url https://your-proxy.example.com --app-name "My App"
```

Or via env vars:

```bash
PUBLIC_DIR=public PORT=3200 PROXY_BASE_URL=https://... APP_NAME="My App" npx bmp-serve
```

## Versioning

Breaking changes get a new path prefix (`/v2/`, `/v3/`).  
All `/v1/*` files are served with `Cache-Control: immutable` — safe to use as-is.

Pin to a specific version by using that prefix in your importmap.

## Deploying the framework itself

```bash
wrangler pages deploy public --project-name bmp-framework --branch main
```

## What stays app-specific

- `migrations.js` — schema is always per-app
- MVC controllers and views — app logic
- `sqlite/` WASM files — served from app origin for correct COOP/COEP
- `auth.html` — branding + `__PROXY_BASE_URL__` placeholder substituted at deploy time
