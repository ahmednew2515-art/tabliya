// Puts an app's static files inside the Worker itself, for deploy setups that can't use the Workers
// assets upload (it needs its own short-lived token). Run in an app folder after `cf:build`, then:
//   wrangler deploy -c wrangler.inline.jsonc
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = '.open-next/assets';
const types = {
  js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json', png: 'image/png', ico: 'image/x-icon',
};

const files = {};
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = path.join(entry.parentPath, entry.name);
  const type = types[path.extname(file).slice(1)];
  // .woff is only a fallback for browsers that predate woff2; leaving it out keeps the Worker small.
  if (type) files[`/${path.relative(root, file).split(path.sep).join('/')}`] = [type, readFileSync(file).toString('base64')];
}

writeFileSync('.open-next/inline-worker.js', `import app from './worker.js';
export * from './worker.js';
const files = ${JSON.stringify(files)};
export default {
  fetch(request, env, ctx) {
    let path = new URL(request.url).pathname;
    try { path = decodeURIComponent(path); } catch {}
    const file = Object.hasOwn(files, path) && (request.method === 'GET' || request.method === 'HEAD') ? files[path] : null;
    if (!file) return app.fetch(request, env, ctx);
    const body = request.method === 'HEAD' ? null : Uint8Array.from(atob(file[1]), (c) => c.charCodeAt(0));
    return new Response(body, { headers: {
      'content-type': file[0],
      'cache-control': path.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
    } });
  },
};
`);

// Same settings as wrangler.jsonc (its comments are whole lines), minus the assets binding.
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));
delete config.assets;
config.main = '.open-next/inline-worker.js';
writeFileSync('wrangler.inline.jsonc', `${JSON.stringify(config, null, 2)}\n`);
console.log(`Inlined ${Object.keys(files).length} static files.`);
