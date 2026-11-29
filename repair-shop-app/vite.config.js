import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// "single" mode inlines everything into one index.html (used for the
// shareable preview and for the Android WebView bundle).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [preact(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    target: 'es2019',
    assetsInlineLimit: mode === 'single' ? 100000000 : 4096,
  },
}));
