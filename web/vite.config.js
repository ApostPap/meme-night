import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // 5180 rather than the Vite default 5173, which other projects on this machine already use.
  server: { port: 5180, strictPort: true },
  preview: { port: 5180, strictPort: true },
});
