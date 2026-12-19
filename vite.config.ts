import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Using relative base './' keeps assets working on GitHub Pages subpaths
// (e.g. https://<user>.github.io/SilverList/) without hardcoding the repo name.
export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react(), tailwindcss()],
});
