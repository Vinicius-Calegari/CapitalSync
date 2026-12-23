import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Caminho relativo: o mesmo build serve no Render (raiz) e no GitHub Pages (/CapitalSync/).
  base: './',
  plugins: [react()],
  build: {
    // A API serve o front pela wwwroot; o conteúdo dela é gerado e não vai para o Git.
    outDir: '../CarteiraFinanceira.Api/wwwroot',
    emptyOutDir: true,
  },
  server: {
    port: 3008,
    proxy: { '/api': process.env.API_ALVO ?? 'http://localhost:5110' },
  },
})
