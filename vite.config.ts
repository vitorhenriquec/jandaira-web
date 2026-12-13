import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'script-defer',
      manifest: {
        name: 'Jandaira',
        short_name: 'Jandaira',
        description: 'Prepare a aula uma vez. Ela sai pronta para todos.',
        lang: 'pt-BR',
        start_url: '/',
        display: 'standalone',
        theme_color: '#1F4E8C',
        background_color: '#FFF8E7',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,svg,woff2}'],
        // A API nunca é respondida pela cópia guardada no aparelho.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
})
