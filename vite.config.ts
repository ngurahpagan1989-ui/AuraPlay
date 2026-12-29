import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base './' ensures the app works seamlessly on GitHub Pages subpaths
// (e.g. https://<user>.github.io/<repo>/) as well as root domains and localhost.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('music-metadata') || id.includes('strtok3') || id.includes('token-types')) {
              return 'vendor-metadata';
            }
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    open: false,
  },
});
