import { defineConfig } from 'astro/config'
import node from '@astrojs/node'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import { loadEnv } from 'vite'

const { SITE_URL } = loadEnv(process.env.NODE_ENV ?? 'development', process.cwd(), 'SITE_URL')
const site = new URL(SITE_URL?.trim() || 'https://gobusiness.pe')
if (!['http:', 'https:'].includes(site.protocol)) {
  throw new Error('SITE_URL debe ser una URL pública con protocolo http o https.')
}

export default defineConfig({
  site: site.origin,
  output: 'static',
  server: { host: process.env.NODE_ENV === 'production' },
  adapter: node({ mode: 'standalone' }),
  integrations: [
    sitemap({ filter: (page) => !new URL(page).pathname.startsWith('/api/') })
  ],
  compressHTML: true,
  security: {
    checkOrigin: true,
    allowedDomains: [
      { protocol: 'http', hostname: 'localhost' },
      { protocol: 'http', hostname: '127.0.0.1' },
      {
        protocol: site.protocol === 'http:' ? 'http' : 'https',
        hostname: site.hostname,
        ...(site.port ? { port: site.port } : {})
      }
    ]
  },
  build: {
    inlineStylesheets: 'always'
  },
  image: {
    responsiveStyles: false
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/gsap')) return 'gsap'
          }
        }
      }
    }
  }
})
