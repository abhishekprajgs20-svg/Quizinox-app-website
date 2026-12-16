import { defineConfig } from 'vite';
export default defineConfig({
  base: '/',
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 2500,
    rollupOptions: { output: { assetFileNames: info => (info.names?.[0] || info.name || '').endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]' } }
  },
  // `npm run dev` (frontend only) forwards /api to the Node server: run `npm start` in a second terminal.
  server: { host: '0.0.0.0', proxy: { '/api': 'http://localhost:3000' } }
});
