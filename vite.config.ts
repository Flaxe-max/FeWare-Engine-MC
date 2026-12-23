import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ command }) => ({
  plugins: command === 'serve' ? [react(), basicSsl()] : [react()],
  resolve: {
    preserveSymlinks: true,
  },
  server: {
    host: '0.0.0.0',
    port: 4795,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4789',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://127.0.0.1:4789',
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
}));
