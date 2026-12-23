import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base relative : l'application fonctionne depuis n'importe quel sous-dossier (GitHub Pages, artefact, serveur local).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022', cssTarget: ['chrome111', 'safari16.2', 'firefox113'], sourcemap: false },
});
