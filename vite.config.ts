import { defineConfig } from 'vite';

// Relative paths, so the build works at any address, GitHub Pages included.
export default defineConfig({ base: './', build: { target: 'es2022' }, worker: { format: 'es' } });
