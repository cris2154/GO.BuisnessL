<div align="center">
  <img src="docs/screenshots/banner-go-business.jpg" alt="GO.BUSINESS — Estudia y genera ingresos" width="100%" />

  <h1>Estudia y genera ingresos — GO.BUSINESS</h1>

  <p>
    Landing comercial de alto rendimiento con <strong>panel CMS integrado (<code>/admin</code>)</strong>, formulario dinámico conectado a <strong>Google Sheets</strong> y arquitectura híbrida de bajo consumo en <strong>Astro 7</strong>.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Astro-7.5-BC52EE?style=for-the-badge&logo=astro&logoColor=white" alt="Astro 7.5" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/GSAP-3_%2B_Lenis-88CE02?style=for-the-badge&logo=greensock&logoColor=black" alt="GSAP 3 + Lenis" />
    <img src="https://img.shields.io/badge/Google_Sheets-CMS_%26_Leads-34A853?style=for-the-badge&logo=googlesheets&logoColor=white" alt="Google Sheets" />
    <img src="https://img.shields.io/badge/Node.js-Standalone-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js Standalone" />
  </p>
</div>

---

## Capturas de la aplicación

> Capturas tomadas en vivo sobre la aplicación con **Playwright** (desktop `1440×900` y móvil `390×844`).

### Portada y experiencia responsive

| Vista Desktop (`1440×900`) | Vista Móvil (`390×844`) |
| :---: | :---: |
| <img src="docs/screenshots/landing-hero.png" alt="Portada Desktop de GO.BUSINESS" width="100%" /> | <img src="docs/screenshots/landing-mobile.png" alt="Portada Móvil de GO.BUSINESS" width="240" /> |

### Beneficios y formulario dinámico de postulación

| Sección Beneficios | Formulario de Postulación |
| :---: | :---: |
| <img src="docs/screenshots/landing-beneficios.png" alt="Sección de Beneficios GO.BUSINESS" width="100%" /> | <img src="docs/screenshots/landing-formulario.png" alt="Formulario de Postulación GO.BUSINESS" width="100%" /> |

### Panel Administrador integrado (`/admin`)

| Editor de Video y Vista Previa en Vivo | Editor de Formulario Dinámico y Columnas de Sheets |
| :---: | :---: |
| <img src="docs/screenshots/admin-panel.png" alt="Panel Admin — Editor de Video" width="100%" /> | <img src="docs/screenshots/admin-formulario.png" alt="Panel Admin — Formulario Dinámico" width="100%" /> |

---

## Características principales

- **Arquitectura híbrida optimizada para bajo consumo (`server.mjs` + `@astrojs/node`):**
  - Portada dinámica (`src/pages/index.astro` con `prerender = false`) servida con **caché HTML en RAM** (`Brotli` ~16.6 KB, `Gzip` y `ETag`) que se invalida al instante al guardar desde `/admin`.
  - Páginas y metadatos estáticos (`/privacidad`, `/404`, `robots.txt`, `sitemap-index.xml`) + recursos precomprimidos en compilación (`scripts/precompress-dist.mjs`).
  - Consumo medido de **~90–105 MB de RAM** tras tráfico con `MALLOC_ARENA_MAX=2` y flags de heap en `npm start`.
- **Panel Administrador sin código (`/admin` y `/admin/login`):**
  - **Video de presentación:** cambia entre YouTube/Shorts, Vimeo, MP4 externo o video local con vista previa en vivo y apertura automática opcional.
  - **Imagen Hero:** sube una imagen desde tu dispositivo, usa un enlace externo o vuelve a la foto original, con encuadre *cutout/cover* y espejo horizontal.
  - **Textos y SEO:** edita las 5 secciones de la landing (SEO/Header, Hero, Oportunidad, Beneficios + modales, Cierre y Footer) sin redesplegar.
  - **Formulario dinámico:** agrega, reordena u oculta campos con validación y sincronización automática de columnas en Google Sheets.
  - **Seguridad del panel:** contraseñas con hash `scrypt` (`timingSafeEqual`), sesiones firmadas con HMAC (`HttpOnly`), protección CSRF (`checkOrigin`) y cambio de contraseña desde el propio panel.
- **Formulario público blindado (`POST /api/postulacion`):**
  - Validación en servidor según el esquema activo, límite de payload (8 KiB), *rate limiting* global y por IP, filtro anti-bots por *honeypot*, aislamiento Fetch Metadata (`src/middleware.ts`) y deduplicación por `submissionId`.
  - Integración directa con **Google Sheets** mediante **Google Apps Script** (recomendado) o **Google Sheets API v4** con firma JWT nativa (`node:crypto`), sin dependencias pesadas.
- **SEO técnico, CSP y performance:**
  - `@astrojs/sitemap`, `<link rel="canonical">`, `robots.txt` dinámico según `SITE_URL`, Open Graph (`es_PE`, `og:image` 1200×630), Twitter Cards y **JSON-LD `@graph`** (`Organization`, `WebSite`, `WebPage`, `VideoObject`).
  - **CSP nativa SHA-256** configurada en [`astro.config.ts`](astro.config.ts).
  - **Astro Fonts API** local (`CocogooseProTrial` + `Axiforma` con `unicodeRange` para dígitos), imágenes responsivas `AVIF`/`WebP` (`scripts/optimize-images.mjs`) y animaciones **GSAP 3 + ScrollTrigger + Lenis** respetando `prefers-reduced-motion`.

---

## Arquitectura general

```mermaid
flowchart LR
  U["Visitante / Postulante"] -->|GET /| S["server.mjs<br/>Caché HTML RAM · Brotli · CSP"]
  U -->|POST /api/postulacion| API["API Astro<br/>Validación · Rate Limit · Honeypot"]
  A["Administrador"] -->|/admin + /admin/login| ADM["Panel CMS /admin<br/>scrypt · HMAC · Vista previa"]
  S --> PAGE["index.astro<br/>SSR + Caché 30 min SWR"]
  PAGE --> STORE["site-store.ts<br/>Caché RAM + .data/site-config.json"]
  ADM -->|Guardar cambios| STORE
  STORE <-->|Configuración| GS["Google Sheets<br/>Apps Script o API v4"]
  API -->|Nueva postulación| GS
```

---

## Inicio rápido en local

### Requisitos
- **Node.js 22+** y **npm 11+** (opcionalmente **FFmpeg** solo si regeneras el video con `npm run importar`).

### Instalación y ejecución

```bash
# 1. Instalar dependencias
npm ci

# 2. Crear archivo de entorno local
cp .env.example .env

# 3. Iniciar servidor de desarrollo (puerto 4321)
npm run dev
```

- **Landing local:** `http://localhost:4321`
- **Panel Admin local:** `http://localhost:4321/admin` *(en `astro dev` sin variables de admin, usa `admin` / `admin1234`)*
- **Diagnóstico de conexión:** `http://localhost:4321/api/health`

### Comandos disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia Astro en modo desarrollo con recarga en vivo. |
| `npm run check` | Ejecuta validación de tipos TypeScript y plantillas Astro (`astro check`). |
| `npm run optimize-images` | Genera variantes responsivas `AVIF`/`WebP` y el mapa `src/lib/static-images.generated.json`. |
| `npm run build` | Optimiza imágenes, compila Astro y precomprime estáticos (`.br` y `.gz`). |
| `npm run preview` | Previsualiza el build compilado localmente. |
| `npm start` | Ejecuta `server.mjs` en modo producción con optimización de memoria para Linux/Railway. |
| `npm run importar -- "ruta"` | Importa y codifica video vertical (`WebM` VP9 + `MP4` H.264 + `VTT`) usando FFmpeg. |

---

## Variables de entorno

Copia [`.env.example`](.env.example) a `.env` y configura las variables en tu servidor (nunca uses el prefijo `PUBLIC_` para secretos):

| Variable | Requerida | Descripción |
| :--- | :---: | :--- |
| `SITE_URL` | Sí (prod) | Dominio público con protocolo y sin subrutas (ej. `https://postula.gobusiness.pe`). Usado en `canonical`, `og:image`, `sitemap`, `robots.txt` y CSRF. |
| `HOST` / `PORT` | Opcional | `HOST=0.0.0.0` en producción (Railway inyecta `PORT` automáticamente; local usa `4321`). |
| `GOOGLE_SHEETS_WEBHOOK_URL` | Opción 1 | URL `/exec` de tu Web App de Google Apps Script ([`scripts/google-apps-script.gs`](scripts/google-apps-script.gs)). |
| `GOOGLE_SHEETS_WEBHOOK_SECRET` | Opción 1 | Clave compartida que coincide con `WEBHOOK_SECRET` en Apps Script. |
| `GOOGLE_SHEETS_URL` | Opcional | Enlace directo a la hoja para el botón **Ver Sheets** en `/admin`. |
| `GOOGLE_SHEETS_ID` | Opción 2 | ID del documento de Google Sheets (API v4 con Cuenta de Servicio). |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Opción 2 | Correo `client_email` de la cuenta de servicio con permiso de Editor. |
| `GOOGLE_PRIVATE_KEY` | Opción 2 | Clave privada PEM de la cuenta de servicio. |
| `GOOGLE_SHEETS_RANGE` | Opcional | Rango destino para API v4 (por defecto `Postulaciones!A:I`). |
| `ADMIN_USER` | Opcional | Usuario del panel `/admin` (por defecto `admin`). |
| `ADMIN_PASSWORD_HASH` | Sí (prod) | Hash `scrypt` para habilitar `/admin` en producción. |
| `ADMIN_SESSION_SECRET` | Sí (prod) | Secreto hexadecimal de 32+ bytes para firmar cookies de sesión en `/admin`. |

Generar `ADMIN_PASSWORD_HASH` y `ADMIN_SESSION_SECRET`:

```bash
# Hash scrypt de la contraseña del panel /admin
node -e "const c=require('node:crypto'),s=c.randomBytes(16).toString('hex');console.log('scrypt:'+s+':'+c.scryptSync('TU_CLAVE_SEGURA',s,64).toString('hex'))"

# Secreto de sesión (64 caracteres hex)
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

> Sin variables de Google Sheets, `POST /api/postulacion` opera en **modo demo seguro** (`mode: "demo"`) y `/admin` guarda temporalmente en `.data/site-config.json`.

---

## Despliegue en producción (Railway / Hostinger)

### Railway (recomendado)
1. Conecta el repositorio `cris2154/GO.BuisnessL` en Railway.
2. Configura:
   - **Build Command:** `npm run build`
   - **Start Command:** `npm start`
   - **Healthcheck Path:** `/api/health`
3. Define en **Variables**: `SITE_URL`, `HOST=0.0.0.0`, las credenciales de Google Sheets (`GOOGLE_SHEETS_WEBHOOK_URL` + `GOOGLE_SHEETS_WEBHOOK_SECRET`), `ADMIN_PASSWORD_HASH` y `ADMIN_SESSION_SECRET`.
4. **Optimización de costo de red:** para reducir en ~92 % el tráfico saliente en Railway, cambia el video de presentación a **YouTube o Vimeo** desde `/admin` (conservando `public/campana.mp4` y `public/campana.webm` en el repo como respaldo automático).

### Hostinger
- **Node.js Web App / VPS:** usa los mismos comandos (`npm run build` → `npm start`) y variables que en Railway.

---

## Estructura del proyecto

```text
GO.BuisnessL/
├── astro.config.ts                  # Astro 7, CSP SHA-256, Fonts API, Sitemap y schema de env
├── server.mjs                       # Servidor Node standalone con caché RAM, Brotli/Gzip y cabeceras
├── docs/screenshots/                # Banner Gemini y capturas reales de Playwright para documentación
├── public/                          # Logo SVG, favicons, video HD (WebM/MP4/VTT) y media responsiva
├── scripts/
│   ├── google-apps-script.gs        # Script listo para pegar en Google Sheets (Web App)
│   ├── optimize-images.mjs          # Generador de variantes AVIF/WebP
│   ├── precompress-dist.mjs         # Precompresión Brotli + Gzip tras astro build
│   └── importar.ts                  # Importación/codificación de video con FFmpeg
└── src/
    ├── components/                  # BaseHead, Header, Hero, Opportunity, Benefits, ApplicationForm, Footer...
    ├── lib/                         # admin-auth, google-sheets, site-store, site-config, form-engine, media
    ├── pages/
    │   ├── index.astro              # Landing principal (SSR con caché RAM)
    │   ├── privacidad.astro         # Política de privacidad (SSG)
    │   ├── admin/                   # Panel CMS (/admin) y autenticación (/admin/login)
    │   └── api/                     # /api/postulacion, /api/health, /api/warmup y /api/admin/*
    ├── middleware.ts                # Seguridad Fetch Metadata y aislamiento
    ├── motion.ts                    # GSAP 3 + ScrollTrigger + Lenis (<landing-page>)
    └── styles.css                   # Tokens de marca GO.BUSINESS y Tailwind CSS 4
```

---

## Documentación complementaria

- **Guía completa de Google Sheets, SEO y despliegue:** [`GUIA-DESPLIEGUE-SHEETS-SEO.md`](GUIA-DESPLIEGUE-SHEETS-SEO.md)
- **Benchmarks de consumo, RAM y capacidad en Railway:** [`ANALISIS-CONSUMO-RAILWAY.md`](ANALISIS-CONSUMO-RAILWAY.md)
