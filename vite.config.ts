import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkgSrc = (rel: string) =>
  fileURLToPath(new URL(`./packages/peertube-federated-search/src/${rel}`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      'peertube-federated-search/peerseek': pkgSrc('providers/peerseek.ts'),
      'peertube-federated-search/sepia': pkgSrc('providers/sepiaSearch.ts'),
      'peertube-federated-search/instance': pkgSrc('providers/peertubeInstance.ts'),
      'peertube-federated-search/federation': pkgSrc('providers/directFederation.ts'),
      'peertube-federated-search/enrich': pkgSrc('enrich.ts'),
      'peertube-federated-search': pkgSrc('index.ts'),
    },
  },
});
