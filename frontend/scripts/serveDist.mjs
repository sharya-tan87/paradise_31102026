/**
 * Tiny static server for trying dist/ locally the way GitHub Pages serves it:
 * /about -> about.html, unknown paths -> 404.html with a 404 status. Not used in any build or deploy.
 *
 *   node scripts/serveDist.mjs [port] [base]      e.g. node scripts/serveDist.mjs 4173 /paradise_31102026/
 *
 * For the Hostinger rules use frontend/deploy/htaccess.example with a real Apache.
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const port = Number(process.argv[2] || 4173)
const base = (process.argv[3] || '/').replace(/\/+$/, '')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' }

const isFile = (path) => existsSync(path) && statSync(path).isFile()

createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  const relative = decodeURIComponent(pathname).slice(base.length).replace(/^\/+/, '')
  let file = null
  if (pathname.startsWith(`${base}/`) || pathname === base) {
    const target = normalize(join(dist, relative))
    const candidates = relative === '' ? [join(dist, 'index.html')] : [target, `${target}.html`, join(target, 'index.html')]
    file = target.startsWith(dist) ? candidates.find(isFile) ?? null : null
  }
  const status = file ? 200 : 404
  file ??= join(dist, '404.html')
  response.writeHead(status, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
  if (isFile(file)) createReadStream(file).pipe(response)
  else response.end('Not found')
}).listen(port, () => console.log(`serving dist/ on http://localhost:${port}${base || '/'}`))
