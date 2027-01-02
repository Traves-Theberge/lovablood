// Serves the experiment's build output on localhost only. Node's http server is enough: the app
// itself is static HTML, host.js, style.css and app.wasm.
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const root = resolve(here, 'dist', 'public')
const port = Number(process.argv[2] ?? process.env.PORT ?? 8080)
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
}

if (!existsSync(join(root, 'app.wasm'))) {
  console.error('No build found. Run: ./experiments/webgl/build.sh')
  process.exit(1)
}

createServer((req, res) => {
  let path
  try { path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname) } catch { path = '/' }
  if (path.endsWith('/')) path += 'index.html'
  const file = resolve(root, path.replace(/^[/\\]+/, ''))
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end('forbidden'); return }
  let stat
  try { stat = statSync(file) } catch { res.writeHead(404).end('not found'); return }
  if (!stat.isFile()) { res.writeHead(404).end('not found'); return }
  res.writeHead(200, {
    'content-type': types[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': stat.size,
    'cache-control': 'no-store',
  })
  createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${port}`)
})
