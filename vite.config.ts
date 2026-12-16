import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { resolve } from 'node:path';

export default defineConfig({
  root: 'frontend',
  plugins: [vue(), basicSsl()],
  build: {
    outDir: '../dist/frontend', emptyOutDir: true,
    rollupOptions: {
      input: [
        resolve(process.cwd(), 'frontend/index.html'),
        resolve(process.cwd(), 'frontend/app/index.html'),
        resolve(process.cwd(), 'frontend/sorteo-amigo-invisible/index.html'),
        resolve(process.cwd(), 'frontend/como-organizar-amigo-invisible/index.html'),
        resolve(process.cwd(), 'frontend/reglas-amigo-invisible/index.html'),
        resolve(process.cwd(), 'frontend/ideas-regalos-amigo-invisible/index.html'),
        resolve(process.cwd(), 'frontend/privacidad/index.html'),
        resolve(process.cwd(), 'frontend/aviso-legal/index.html'),
        resolve(process.cwd(), 'frontend/contacto/index.html'),
      ],
    },
  },
  server: {
    host: 'localhost', port: 5173, strictPort: true,
    proxy: { 
      '/api': { 
        target: 'http://127.0.0.1:8787',
        changeOrigin: true
      }
    },
  },
});
