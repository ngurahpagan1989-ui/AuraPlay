import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base './' ensures the app works seamlessly on GitHub Pages subpaths
// (e.g. https://<user>.github.io/<repo>/) as well as root domains and localhost.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
  },
});
