import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { sep } from 'node:path';
const root = resolve(process.env.TEST_DIST || 'dist');
const base = (process.env.BASE_PATH ?? '/knowledge-blog').replace(/\/$/, '');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};
createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, 'http://localhost').pathname,
    );
    if (base && pathname !== base && !pathname.startsWith(base + '/'))
      throw new Error('Outside base');
    let target = resolve(root, '.' + (pathname.slice(base.length) || '/'));
    if (!target.startsWith(root + sep) && target !== root)
      throw new Error('Outside root');
    if ((await stat(target)).isDirectory()) target += '/index.html';
    res.setHeader(
      'Content-Type',
      mime[extname(target)] || 'application/octet-stream',
    );
    res.end(await readFile(target));
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}).listen(4322, '127.0.0.1', () =>
  console.log('Test server ready on port 4322'),
);
