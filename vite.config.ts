import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  root: 'app',
  base: './',
  plugins: mode === 'lab' ? [react(), lab()] : [react()],
  server: { port: 5173, strictPort: true, fs: { allow: ['..'] } },
  build: { outDir: '../www', emptyOutDir: true, target: 'safari17', ...(mode === 'lab' ? LAB_BUILD : {}) },
  test: { root: '.', include: ['tests/**/*.test.ts'], environment: 'node' },
}));

/**
 * The lab also opens inside another page that allows very little (docs/lab.md). So its build is one plain script and
 * one style sheet with the fonts in it: no modules, no parts that load later, and nothing that needs permission.
 */
const LAB_BUILD = {
  assetsInlineLimit: () => true,
  cssCodeSplit: false,
  modulePreload: false as const,
  chunkSizeWarningLimit: 4000,
  rolldownOptions: {
    // Capacitor's plugins ask where their parts are, which does not matter in one file.
    checks: { emptyImportMeta: false },
    output: { format: 'iife' as const, codeSplitting: false, entryFileNames: 'app.js', assetFileNames: '[name][extname]' },
  },
};

const ABOUT =
  'A prototype of Insight+, a private journal app for iPhone, filled with made-up entries. ' +
  'Turn the day like a wheel, rate how a day was from 0 to 10, and see which patterns show up over ten weeks. ' +
  'The journal also appears as a wave of particles that rises where the writing changes.';

function lab(): Plugin {
  return {
    name: 'insight-lab',
    enforce: 'pre',
    /** On a wide screen the app sits in a phone-sized column. Its sizes must follow that column, not the window. */
    transform(code, id) {
      if (!/\/app\/src\/.*\.css$/.test(id) || id.endsWith('/lab/frame.css')) return;
      return code
        .split('\n')
        .map((line) =>
          /^\s*@/.test(line)
            ? line
            : line
                .replace(/(?<![\w.-])(\d*\.?\d+)([dsl]?vh|vw)\b/g, 'calc($1 * var(--$2, 1$2))')
                .replace(/env\(safe-area-inset-(top|bottom)\)/g, 'var(--safe-$1, env(safe-area-inset-$1))'),
        )
        .join('\n');
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html, { bundle }) =>
        html
          .replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, '')
          .replace(/<title>.*<\/title>/, `<title>Insight+ Lab</title>\n    <meta name="claude:search" content="${ABOUT}" />`)
          .replace(/<(script|link)[^>]*>/g, (tag) => (bundle ? tag.replace('type="module"', 'defer').replace(' crossorigin', '') : tag)),
    },
  };
}
