import { defineConfig } from 'astro/config'
import node from '@astrojs/node'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'

const siteUrl = process.env.SITE_URL?.trim() || 'https://gobusiness.pe'
const allowedDomains: Array<{ protocol?: 'http' | 'https'; hostname: string; port?: string }> = [
  { protocol: 'http', hostname: 'localhost' },
  { protocol: 'http', hostname: '127.0.0.1' }
]

try {
  const parsed = new URL(siteUrl)
  allowedDomains.push({
    protocol: parsed.protocol === 'http:' ? 'http' : 'https',
    hostname: parsed.hostname,
    ...(parsed.port ? { port: parsed.port } : {})
  })
} catch {
  // Ignora SITE_URL inválida para no bloquear la compilación
}

export default defineConfig({
  site: siteUrl,
  output: 'static',
  adapter: node({ mode: 'standalone' }),
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/api/'),
      changefreq: 'weekly',
      priority: 1.0,
      lastmod: new Date()
    })
  ],
  compressHTML: true,
  security: {
    checkOrigin: true,
    allowedDomains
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
