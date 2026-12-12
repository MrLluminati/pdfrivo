import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const slugs = [
  'organize-pdf', 'merge-pdf', 'split-pdf', 'rotate-pdf', 'delete-pdf-pages',
  'number-pdf', 'watermark-pdf', 'images-to-pdf',
  'resize-image', 'compress-image', 'convert-image', 'crop-image'
];

export default defineConfig({
  base: '/',
  build: {
    rollupOptions: {
      input: {
        home: resolve('index.html'),
        privacy: resolve('privacy/index.html'),
        'legal-tools': resolve('legal-tools/index.html'),
        'msme-access': resolve('legal-tools/msme/index.html'),
        'msme-workspace': resolve('legal-tools/msme/workspace/index.html'),
        ...Object.fromEntries(slugs.map(slug => [slug, resolve('tools', slug, 'index.html')]))
      },
      output: {
        entryFileNames: ({ name }) => name === 'msme-workspace'
          ? 'legal-tools/msme/workspace/workspace-[hash].js'
          : 'assets/[name]-[hash].js',
      },
    }
  }
});
