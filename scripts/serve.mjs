import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const root = process.argv.includes('--dist') ? path.join(projectRoot, 'dist') : projectRoot;
const port = Number(process.env.PORT || 5173);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

// Serve only the game's public assets, including when running from the source folder.
const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/src/styles.css', ['src/styles.css', 'text/css; charset=utf-8']],
  ['/src/game.js', ['src/game.js', 'text/javascript; charset=utf-8']],
  ['/src/online.js', ['src/online.js', 'text/javascript; charset=utf-8']],
  ['/src/config.js', ['src/config.js', 'text/javascript; charset=utf-8']],
  ['/src/vendor/supabase.js', ['src/vendor/supabase.js', 'text/javascript; charset=utf-8']]
]);

const server = http.createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end('Method not allowed');
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400); response.end('Invalid URL'); return;
  }
  if (pathname === '/favicon.ico') {
    response.writeHead(204); response.end(); return;
  }
  const asset = routes.get(pathname);
  if (!asset) {
    response.writeHead(404); response.end('Not found'); return;
  }
  try {
    const bytes = await readFile(path.join(root, asset[0]));
    response.writeHead(200, { 'Content-Type': asset[1], 'Content-Length': bytes.length });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    const missing = error.code === 'ENOENT';
    response.writeHead(missing ? 404 : 500);
    response.end(missing ? 'File not found. Run npm run build before npm run preview.' : 'Unable to serve file');
  }
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is in use. Set PORT to another number and try again.`
    : error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Flappy Vietnam: http://127.0.0.1:${port}`);
  console.log(`Serving ${process.argv.includes('--dist') ? 'the production build' : 'source files'}. Press Ctrl+C to stop.`);
});
