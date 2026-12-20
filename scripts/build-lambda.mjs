import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

if (!existsSync('dist/web/index.html')) throw new Error('Run "npm run build:web" first.');
rmSync('dist/lambda', { recursive: true, force: true });
mkdirSync('dist/lambda', { recursive: true });
await build({
  entryPoints: ['backend/src/handler.ts'], outfile: 'dist/lambda/index.js',
  bundle: true, platform: 'node', target: 'node22', format: 'cjs', minify: true, sourcemap: false, logLevel: 'info',
});
writeFileSync('dist/lambda/package.json', '{"type":"commonjs"}\n');
cpSync('dist/web', 'dist/lambda/web', { recursive: true });
