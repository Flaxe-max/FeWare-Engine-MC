import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    preserveSymlinks: true
  },
  server: {
    host: '0.0.0.0',
    port: 4795
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
