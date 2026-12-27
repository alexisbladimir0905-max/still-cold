// Builds the app and serves the result, as Amplify hosting would.
import { build } from 'vite'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
export async function serve(out, port, alias = {}) {
  await build({ logLevel: 'error', resolve: { alias }, build: { outDir: out, emptyOutDir: true } });
  return new Promise(ok => { const s = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(out, u === '/' ? 'index.html' : path.normalize(u)); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': M[path.extname(f)] ?? 'application/octet-stream' }); r.end(e ? '' : d); }); }).listen(port, () => ok(s)); });
}
