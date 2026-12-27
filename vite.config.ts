import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'app',
  base: './',
  plugins: [react()],
  server: { port: 5173, strictPort: true, fs: { allow: ['..'] } },
  build: { outDir: '../www', emptyOutDir: true, target: 'safari17' },
  test: { root: '.', include: ['tests/**/*.test.ts'], environment: 'node' },
});
