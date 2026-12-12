import { defineConfig } from 'vite';
import { cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const slugs = [
  'organize-pdf', 'merge-pdf', 'split-pdf', 'rotate-pdf', 'delete-pdf-pages',
  'number-pdf', 'watermark-pdf', 'images-to-pdf', 'pdf-to-images', 'compress-pdf',
  'resize-image', 'compress-image', 'convert-image', 'crop-image'
];

export default defineConfig({
  base: '/',
  plugins: [{
    name: 'local-pdfjs-resources',
    apply: 'build',
    writeBundle({ dir }) {
      const require = createRequire(import.meta.url);
      const library = dirname(require.resolve('pdfjs-dist/package.json'));
      const output = resolve(dir, 'pdfjs-assets');
      mkdirSync(output, { recursive: true });
      for (const name of ['cmaps', 'standard_fonts', 'iccs', 'wasm', 'LICENSE']) {
        cpSync(resolve(library, name), resolve(output, name), { recursive: true });
      }
    },
  }],
  build: {
    rollupOptions: {
      input: {
        home: resolve('index.html'),
        privacy: resolve('privacy/index.html'),
        ...Object.fromEntries(slugs.map(slug => [slug, resolve('tools', slug, 'index.html')]))
      }
    }
  }
});
