import { defineConfig, envField, fontProviders, passthroughImageService } from 'astro/config'
import node from '@astrojs/node'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import { loadEnv } from 'vite'

const envMode = process.env.NODE_ENV ?? 'production'
const loadedEnv = loadEnv(envMode, process.cwd(), 'SITE_URL')
const rawSiteUrl = process.env.SITE_URL?.trim() || loadedEnv.SITE_URL?.trim() || 'https://gobusiness.pe'
const site = new URL(rawSiteUrl)
if (!['http:', 'https:'].includes(site.protocol)) {
  throw new Error('SITE_URL debe ser una URL pública con protocolo http o https.')
}

const isDev = process.env.NODE_ENV === 'development'

export default defineConfig({
  site: site.origin,
  output: 'static',
  session: false,
  adapter: node({
    mode: 'standalone',
    staticHeaders: true,
    bodySizeLimit: 96 * 1024
  }),
  integrations: [
    sitemap({
      customPages: [new URL('/', site).href],
      filter: (page) => {
        const pathname = new URL(page).pathname
        return (
          !pathname.startsWith('/api/') &&
          !pathname.startsWith('/admin') &&
          pathname !== '/404' &&
          pathname !== '/404/' &&
          pathname !== '/500' &&
          pathname !== '/500/'
        )
      }
    })
  ],
  compressHTML: true,
  markdown: {
    syntaxHighlight: false
  },
  env: {
    schema: {
      GOOGLE_SHEETS_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_SHEETS_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_SERVICE_ACCOUNT_EMAIL: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_PRIVATE_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_SHEETS_RANGE: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_SHEETS_WEBHOOK_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_SHEETS_WEBHOOK_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      ADMIN_USER: envField.string({ context: 'server', access: 'secret', optional: true }),
      ADMIN_PASSWORD: envField.string({ context: 'server', access: 'secret', optional: true }),
      ADMIN_PASSWORD_HASH: envField.string({ context: 'server', access: 'secret', optional: true }),
      ADMIN_SESSION_SECRET: envField.string({ context: 'server', access: 'secret', optional: true })
    }
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'CocogooseProTrial',
      cssVariable: '--font-brand-display',
      fallbacks: ['sans-serif'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/CocogooseProTrial-Regular.woff2'],
            weight: '400 800',
            style: 'normal',
            display: 'swap',
            // CocogooseProTrial reemplaza 0-9 con un sello "TRIAL" y deja % vacío.
            unicodeRange: [
              'U+0020-0024',
              'U+0026-002F',
              'U+003A-00B1',
              'U+00B4-00B8',
              'U+00BA-00BB',
              'U+00BF-024F',
              'U+2000-206F'
            ]
          },
          {
            // Usa Axiforma para dígitos (0-9) y símbolos faltantes en --font-brand-display.
            src: ['./src/assets/fonts/Axiforma-Book.woff2'],
            weight: '400 800',
            style: 'normal',
            display: 'swap',
            unicodeRange: ['U+0025', 'U+0030-0039', 'U+00B2-00B3', 'U+00B9', 'U+00BC-00BE']
          }
        ]
      }
    },
    {
      provider: fontProviders.local(),
      name: 'Axiforma',
      cssVariable: '--font-brand-sans',
      fallbacks: ['sans-serif'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/Axiforma-Book.woff2'],
            weight: 400,
            style: 'normal',
            display: 'swap'
          }
        ]
      }
    }
  ],
  security: {
    checkOrigin: true,
    allowedDomains: [
      ...(isDev
        ? [
            { protocol: 'http' as const, hostname: 'localhost' },
            { protocol: 'http' as const, hostname: '127.0.0.1' }
          ]
        : []),
      {
        protocol: site.protocol === 'http:' ? 'http' : 'https',
        hostname: site.hostname,
        ...(site.port ? { port: site.port } : {})
      }
    ],
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        "img-src 'self' data: https:",
        "media-src 'self' https:",
        "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'"
      ],
      scriptDirective: {
        resources: ["'self'", "'report-sample'"]
      },
      styleDirective: {
        resources: [
          { resource: "'self'", kind: 'element' },
          { resource: "'unsafe-inline'", kind: 'attribute' }
        ]
      }
    }
  },
  build: {
    inlineStylesheets: 'auto'
  },
  image: {
    service: passthroughImageService(),
    responsiveStyles: false
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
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
