import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
};

/** Reads the built site once per container. Requests are looked up by exact name, so no path can escape it. */
let files: Map<string, { body: string; type: string }> | undefined;
export function asset(path: string) {
  files ??= load(process.env.WEB_DIR ?? (typeof __dirname === 'undefined' ? 'dist/web' : join(__dirname, 'web')));
  return files.get(path === '/' ? '/index.html' : path);
}
function load(dir: string) {
  const map = new Map<string, { body: string; type: string }>();
  if (!existsSync(dir)) return map;
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const type = TYPES[extname(name)];
    if (type) map.set(`/${name.replaceAll('\\', '/')}`, { body: readFileSync(join(dir, name), 'utf8'), type });
  }
  return map;
}
