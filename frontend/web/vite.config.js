import { defineConfig, searchForWorkspaceRoot } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'

// Serve the static About entry for both spellings before Vite's SPA fallback.
function aboutRedirect() {
  const install = (server) => {
    server.middlewares.use((request, response, next) => {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname !== '/about') return next();
      response.writeHead(308, { Location: `/about/${url.search}` });
      response.end();
    });
  };
  return { name: 'goodlang-about-redirect', configureServer: install, configurePreviewServer: install };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), aboutRedirect()],
  build: { rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), about: fileURLToPath(new URL('./about/index.html', import.meta.url)) } } },
  server:{
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), fileURLToPath(new URL('../../shared', import.meta.url)),
        fileURLToPath(new URL('../resources', import.meta.url))] },
    allowedHosts: [
        'goodlang.beampie.com',
        'goodlang.app'],
    //proxy:{ '/translations': 'http://localhost:3000' }
  }
})
