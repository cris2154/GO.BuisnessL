# Estudia y genera ingresos — GO.BUSINESS

Landing page construida con **Astro 5 (SSG híbrido)**, **Tailwind CSS 4**, **GSAP 3 + ScrollTrigger** y carga optimizada de imágenes y video.

## Arquitectura SSG + Formulario dinámico

- **Landing 100% SSG (`src/pages/index.astro` con `export const prerender = true`):** todo el HTML, CSS en línea e imágenes responsivas (`AVIF` + `WebP`) se generan en tiempo de compilación para una carga instantánea y excelente rendimiento de LCP/CLS.
- **Formulario dinámico SSR (`src/pages/api/postulacion.ts` con `export const prerender = false`):** único endpoint ejecutado en servidor (con `@astrojs/node` en modo `standalone`) para validar datos en servidor, evitar duplicados por `submissionId` y guardar directamente en **Google Sheets** sin exponer credenciales en el navegador.

## Comandos

Usa Node 24 y npm desde esta carpeta:

```bash
npm ci
npm run dev
```

Para verificar tipos, compilar el sitio SSG + servidor de formulario y ejecutarlo:

```bash
npm run check
npm run build
npm run preview
# o en producción directamente:
node ./dist/server/entry.mjs
```

## Conexión con Google Sheets

Copia `.env.example` a `.env` y configura una de las dos opciones (nunca uses el prefijo `PUBLIC_`):

1. **Google Sheets API v4 (Cuenta de Servicio, recomendado):** define `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` y opcionalmente `GOOGLE_SHEETS_RANGE` (por defecto `Postulaciones!A:G`). Escribe filas en modo `RAW` con las columnas:
   `Fecha ISO | ID Envío | Nombre completo | Celular | Distrito | Institución educativa | Privacidad`.
2. **Webhook de Google Apps Script:** define `GOOGLE_SHEETS_WEBHOOK_URL` (y opcionalmente `GOOGLE_SHEETS_WEBHOOK_SECRET`).

Si no hay variables configuradas, `/api/postulacion` opera en modo vista previa seguro (valida en servidor y confirma sin escribir externamente).

## Utilidades de multimedia y marca

- **Logo oficial `GO.BUSINESS`:** extraído en vector SVG desde el brandbook (`src/components/BrandLogo.astro`, `public/logo-go-business.svg`, `public/favicon.svg`).
- **Tipografías del Brandbook:** la pila de títulos (`--font-display`) prioriza **CocogooseProTrial** y la de cuerpo (`--font-sans`) prioriza **Axiforma**, respaldadas en SSG por sus equivalentes geométricos open-source autohospedados (`League Spartan Variable` y `Poppins` Latin, ambos con `a` geométrica de un piso y soporte completo de español). Si dispones de los archivos `.woff2` con licencia, colócalos en `public/fonts/CocogooseProTrial-Regular.woff2` y `public/fonts/Axiforma-Book.woff2` y Astro los precargará automáticamente al compilar.
- **Imágenes optimizadas en SSG:** `src/assets/Maya.png` y `src/assets/presentacion-poster.webp` se compilan a `AVIF` + `WebP` responsivos con `<Picture>` (`fetchpriority="high"` solo en la imagen LCP del hero; `loading="lazy"` en vistas previas bajo el pliegue). `src/assets/campana-og.jpg` genera la vista previa Open Graph (`og:image`).
- **Video optimizado bajo demanda:** `public/campana.webm` (VP9 + Opus) como fuente primaria y `public/campana.mp4` (H.264 + AAC `+faststart`) como respaldo. El reproductor modal difiere tanto el póster como las fuentes de video hasta que el usuario interactúa.
- **Importación y optimización desde carpeta o ZIP:**
  ```bash
  npm run importar -- "ruta/a/LANDING PAGE"
  ```
- **Animaciones GSAP (`src/motion.ts`):** usa `gsap.defaults()`, `gsap.matchMedia()` (responsive + `prefers-reduced-motion`), timelines con etiquetas, `ScrollTrigger.batch()`, parallax `scrub` en escritorio, `gsap.quickTo()` en hover y `ScrollTrigger.refresh()` tras cargar fuentes.
