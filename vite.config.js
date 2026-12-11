import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: 'index.html',
        features: 'features.html',
        screenshots: 'screenshots.html',
        download: 'download.html',
        about: 'about.html',
        privacy: 'privacy.html',
        contact: 'contact.html',
      },
    },
  },
  server: {
    port: 3100,
    open: false,
  },
});
