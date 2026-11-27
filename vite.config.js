import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [
    react(),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/@supabase/')) return 'supabase-vendor';
          return undefined;
        },
      },
    },
  },
  test: {
    exclude: [...configDefaults.exclude, 'e2e/**', 'supabase/**'],
    setupFiles: ['./src/test/setup.js'],
  },
});
