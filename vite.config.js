import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  base: './', // works at any address, including username.github.io/repository/
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  server: { fs: { allow: ['..'] } }, // web/ uses src/ and examples/
});
