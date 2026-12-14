# Estudia y genera ingresos — GO.BUSINESS

Landing page construida con **Astro 5 (SSG híbrido)**, **Tailwind CSS 4**, **GSAP 3 + ScrollTrigger**, **SEO técnico oficial de Astro** y carga optimizada de imágenes y video.

## Arquitectura SSG + Formulario dinámico (bajo consumo de recursos)

- **Landing 100% SSG (`src/pages/index.astro` con `export const prerender = true`):** todo el HTML, CSS en línea, `robots.txt`, `sitemap-index.xml` e imágenes responsivas (`AVIF` + `WebP`) se generan en compilación. El servidor no renderiza HTML por visita: sirve estáticos con consumo mínimo de CPU y ~40 MB de RAM.
- **Formulario dinámico SSR (`src/pages/api/postulacion.ts` con `export const prerender = false`):** único endpoint que ejecuta lógica en Node (`@astrojs/node` standalone) al enviar el formulario. Valida datos, evita duplicados por `submissionId`, filtra bots por *honeypot* y escribe en **Google Sheets** sin usar SDK pesados (`googleapis`) ni exponer credenciales en el cliente.
- **Healthcheck (`GET /api/health`):** endpoint liviano para monitoreo en Railway / VPS.

## SEO técnico (documentación oficial de Astro)

- **`astro.config.ts`** lee `SITE_URL` al compilar. La variable del entorno de despliegue tiene prioridad sobre `.env`. Si falta, se usa `https://gobusiness.pe`. Configura el dominio con protocolo y sin subrutas. Tras cambiarlo vuelve a compilar la landing. El plugin oficial `@astrojs/sitemap` genera `sitemap-index.xml` y `sitemap-0.xml` sin incluir `/api/` ni asignar la fecha de compilación al contenido.
- **`src/components/BaseHead.astro`:** URL canónica absoluta (`<link rel="canonical">`), descubrimiento `<link rel="sitemap">`, meta `robots` con `max-image-preview:large`, Open Graph (`es_PE`, `og:image` 1200×630 absoluto), Twitter Cards y **JSON-LD (`@graph`: `Organization`, `WebSite`, `WebPage` y `VideoObject`)**.
- **`src/pages/robots.txt.ts`:** genera `robots.txt` estático en compilación apuntando automáticamente al `Sitemap` del dominio configurado en `SITE_URL`.

## Navegación y movimiento

La barra conserva el botón **Postular** al abrir el menú móvil. Al desplazarte, el fondo oscuro y el subrayado señalan la sección actual. Con movimiento reducido se mantienen estas señales y se omiten las animaciones de entrada, el paralaje y la barra de progreso.

El componente web `<landing-page>` de `src/motion.ts` inicializa ScrollTrigger en el navegador. `gsap.matchMedia()` limita los selectores a la landing y revierte los efectos al desmontarla. Los cambios de altura del formulario y la carga de fuentes actualizan las posiciones de desplazamiento.

## Conexión con Google Sheets (Railway o Hostinger)

> Consulta la guía paso a paso completa en [`GUIA-DESPLIEGUE-SHEETS-SEO.md`](GUIA-DESPLIEGUE-SHEETS-SEO.md).

Copia `.env.example` a `.env` y define `SITE_URL` con tu dominio real (ejemplo: `https://postula.gobusiness.pe`). Luego elige una opción (nunca uses el prefijo `PUBLIC_`):

### Opción 1 (Recomendada — más rápida y 0 mantenimiento): Google Apps Script Web App
1. Abre tu hoja de Google Sheets → **Extensiones → Apps Script**.
2. Pega el contenido de [`scripts/google-apps-script.gs`](scripts/google-apps-script.gs) y guarda.
3. En **Configuración del proyecto → Propiedades de script**, añade `WEBHOOK_SECRET` con una clave segura y `SHEET_ID` con el identificador de la hoja entre `/d/` y `/edit`.
4. Haz clic en **Implementar → Nueva implementación → Aplicación web** (*Ejecutar como: Yo*, *Quién tiene acceso: Cualquier persona*).
5. Al actualizar una implementación, publica una nueva versión y ejecuta `actualizarPostulaciones` para asignar el ID numérico en A y conservar el código de formulario en B.
6. Configura en Railway / Hostinger:
   - `GOOGLE_SHEETS_WEBHOOK_URL` = URL `/exec` generada
   - `GOOGLE_SHEETS_WEBHOOK_SECRET` = la misma clave de `WEBHOOK_SECRET`

### Opción 2 (Empresarial): Google Sheets API v4 (Cuenta de Servicio)
1. Crea una Service Account en Google Cloud con permisos de **Google Sheets API** y comparte la hoja como **Editor** con su correo.
2. Configura `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` y opcionalmente `GOOGLE_SHEETS_RANGE` (`Postulaciones!A:I`).
3. Usa firma JWT nativa con `node:crypto` (sin librerías externas) y escribe filas en modo `RAW`.

### Despliegue en Railway o Hostinger
- **Railway (recomendado para híbrido SSG + API):**
  - Build Command: `npm run build`
  - Start Command: `npm start` (Railpack lo detecta en `package.json`).
  - Variables: `SITE_URL`, `HOST=0.0.0.0` (Railway inyecta `PORT` automáticamente) + variables de Google Sheets.
  - Healthcheck Path: `/api/health`.
- **Hostinger:**
  - En **Hostinger Node.js / VPS**: usa los mismos comandos que Railway (`npm run build` y `npm start`).
  - En **Hostinger Hosting Web Estático (sin Node.js)**: sube únicamente `dist/client/` y configura el formulario apuntando directo a un micro-endpoint/worker o Apps Script.

## Comandos locales

```bash
npm ci
npm run dev
npm run check
npm run build
npm run preview
# o en producción:
npm start
```

## Utilidades de multimedia, marca y tipografía

- **Logo oficial `GO.BUSINESS`:** extraído en vector SVG desde el brandbook (`src/components/BrandLogo.astro`, `public/logo-go-business.svg`, `public/favicon.svg`).
- **Tipografías del Brandbook:** `--font-display` prioriza **CocogooseProTrial** y `--font-sans` prioriza **Axiforma**, respaldadas en SSG por sus equivalentes geométricos autohospedados (`League Spartan Variable` y `Poppins` Latin). Si agregas los `.woff2` con licencia en `public/fonts/CocogooseProTrial-Regular.woff2` y `public/fonts/Axiforma-Book.woff2`, Astro los carga y precarga automáticamente.
- **Video vertical Full HD**. El modal usa una portada WebP y prioriza `public/campana.webm` (VP9, CRF 28, Opus). `public/campana.mp4` (H.264, AAC, faststart) sirve de respaldo. Ambos se generan en 1080 × 1920 a partir del video vertical original. Para regenerarlos instala FFmpeg con libvpx, libopus y libx264 y ejecuta `npm run importar -- "ruta/a/LANDING PAGE"` con una carpeta o un ZIP. Los videos generados se incluyen en el repositorio y Railway no necesita ejecutar FFmpeg.
