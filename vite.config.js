import { defineConfig } from 'vite'; import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const url = process.env.AMPLIFY_BACKEND_URL ?? '', key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '';
// amplify.jsonc cannot set headers, so the page carries its own policy. Scripts only from this site; data only to our backend.
const csp = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; manifest-src 'self'; worker-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; connect-src 'self' ${url ? new URL(url).origin : ''}`.trim();
let out;
export default defineConfig({
  define: { 'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(url), 'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(key) },
  // The CSS minifier folds font-stretch into the font shorthand and the browser then drops the whole line.
  build: { target: 'es2022', cssMinify: false, rolldownOptions: { input: ['index.html', 'two.html'] } },
  plugins: [{
    name: 'still-cold', apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }],
    configResolved(c) { out = path.resolve(c.root, c.build.outDir); },
    closeBundle() { // the service worker needs the final names of every file
      const all = fs.readdirSync(out, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f !== 'sw.js' && fs.statSync(path.join(out, f)).isFile()).sort(), h = createHash('sha256');
      for (const f of all) h.update(f).update(fs.readFileSync(path.join(out, f)));
      fs.writeFileSync(path.join(out, 'sw.js'), fs.readFileSync('src/sw.js', 'utf8').replace('__VERSION__', 'cold-' + h.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(['/', ...all.filter(f => f !== 'index.html').map(f => '/' + f)])));
    },
  }],
});
