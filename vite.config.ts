import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  define: { __HAS_NPC_PACK__: JSON.stringify(existsSync('public/assets/ai/forage_npcs.wsppack')) },
  server: {
    port: 5173,
    open: false,
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
});
