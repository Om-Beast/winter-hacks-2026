import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The font is inlined so Lambda only ever serves text files.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  build: { outDir: '../dist/web', emptyOutDir: true, assetsInlineLimit: 400_000 },
  server: { proxy: { '/dashboard': 'http://localhost:3000', '/pickups': 'http://localhost:3000', '/shelters': 'http://localhost:3000' } },
});
