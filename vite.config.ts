import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: 'JammyOS',
  server: { port: 1420, strictPort: true, host: '127.0.0.1', watch: { ignored: ['**/src-tauri/target/**', '**/node_modules/**'] } },
  clearScreen: false,
  build: { outDir: 'dist' }
});
