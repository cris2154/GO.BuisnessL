# Guía de Despliegue, Conexión con Google Sheets y SEO — GO.BUSINESS

Esta guía explica paso a paso cómo conectar el formulario con **Google Sheets** gastando el mínimo de recursos en **Railway** o **Hostinger**, y cómo funciona y se verifica el **SEO técnico** implementado según la documentación oficial de Astro.

---

## 1. Arquitectura de bajo consumo (SSG + API mínima)

El proyecto usa **Astro 5 en modo híbrido (`output: 'static'` + `@astrojs/node`)**:

- **Landing 100 % SSG (`src/pages/index.astro`, `src/pages/robots.txt.ts`):** se compila a HTML estático, CSS en línea, `sitemap-index.xml`, `robots.txt` e imágenes `AVIF`/`WebP` en `dist/client/`. El servidor sirve archivos estáticos casi con **0 % de CPU** y **~40 MB de RAM**.
- **Solo el formulario corre en servidor (`src/pages/api/postulacion.ts`, `export const prerender = false`):** valida en servidor, evita duplicados por `submissionId`, filtra bots por *honeypot* y envía la fila a Google Sheets usando `fetch` y `node:crypto` nativos (sin instalar el SDK pesado `googleapis`).
- **Healthcheck liviano:** `GET /api/health` (`src/pages/api/health.ts`) devuelve `{ "ok": true, "mode": "webhook" | "sheets-api" | "demo" }` para monitoreo en Railway o VPS.

---

## 2. Cómo conectar el formulario con Google Sheets

Nunca uses el prefijo `PUBLIC_` para las credenciales de Google Sheets. Todas las variables deben configurarse solo en el servidor.

### Opción A (Recomendada — más rápida, gratis y sin Google Cloud Console): Google Apps Script

Usa el script ya incluido en [`scripts/google-apps-script.gs`](scripts/google-apps-script.gs). Crea automáticamente la hoja `Postulaciones` con sus encabezados, protege contra inyección de fórmulas (`=`, `+`, `-`, `@`) escribiendo texto plano y evita filas duplicadas por `submissionId`.

1. Crea o abre tu hoja de cálculo en Google Sheets.
2. Ve al menú **Extensiones → Apps Script**.
3. Borra el contenido inicial, pega todo el código de [`scripts/google-apps-script.gs`](scripts/google-apps-script.gs) y guarda.
4. *(Recomendado)* Ve a **Configuración del proyecto (ícono de engranaje) → Propiedades de script → Agregar propiedad de script**:
   - **Propiedad:** `WEBHOOK_SECRET`
   - **Valor:** una clave larga y secreta (por ejemplo generada con `openssl rand -hex 24`).
5. Haz clic en **Implementar → Nueva implementación**:
   - **Tipo:** `Aplicación web`
   - **Ejecutar como:** `Yo`
   - **Quién tiene acceso:** `Cualquier persona`
6. Autoriza los permisos cuando Google lo solicite y copia la URL terminada en `/exec`.
7. Configura estas variables en tu servidor (Railway o Hostinger):
   ```env
   GOOGLE_SHEETS_WEBHOOK_URL=https://script.google.com/macros/s/TU_ID/exec
   GOOGLE_SHEETS_WEBHOOK_SECRET=tu-clave-secreta
   ```

### Opción B (Empresarial): Google Sheets API v4 con Cuenta de Servicio

1. En [Google Cloud Console](https://console.cloud.google.com/), crea un proyecto y habilita **Google Sheets API**.
2. Crea una **Cuenta de Servicio** (*Service Account*) y genera una clave en formato **JSON**.
3. Abre tu Google Sheet y compártelo con el correo `client_email` de la cuenta de servicio con permiso de **Editor**.
4. Crea la pestaña `Postulaciones` con los encabezados en la fila 1:
   `Fecha ISO | ID Envío | Nombre completo | Celular | Distrito | Institución educativa | Privacidad`
5. Configura estas variables en tu servidor:
   ```env
   GOOGLE_SHEETS_ID=1AbC...tu_spreadsheet_id
   GOOGLE_SERVICE_ACCOUNT_EMAIL=nombre@proyecto.iam.gserviceaccount.com
   GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   GOOGLE_SHEETS_RANGE=Postulaciones!A:G
   ```

> Si no defines ninguna de las dos opciones, `POST /api/postulacion` funciona en **modo vista previa seguro** (`mode: "demo"`) para probar validaciones sin escribir externamente.

---

## 3. Despliegue en Railway o Hostinger

### Railway (opción recomendada para el modo híbrido SSG + API)
1. Conecta el repositorio `cris2154/GO.BuisnessL` en Railway.
2. Configura los comandos de despliegue:
   - **Build Command:** `npm run build`
   - **Start Command:** `node ./dist/server/entry.mjs`
   - **Healthcheck Path:** `/api/health`
3. Agrega las variables de entorno en **Variables**:
   ```env
   SITE_URL=https://tu-dominio-final.com
   HOST=0.0.0.0
   GOOGLE_SHEETS_WEBHOOK_URL=https://script.google.com/macros/s/TU_ID/exec
   GOOGLE_SHEETS_WEBHOOK_SECRET=tu-clave-secreta
   ```
   *(Railway inyecta `PORT` automáticamente; no necesitas fijarlo manualmente).*
4. Tras conectar tu dominio personalizado, vuelve a ejecutar un despliegue para que el build SSG genere el `canonical`, `og:image`, `robots.txt` y `sitemap-index.xml` con tu dominio real.

### Hostinger
- **Plan Hostinger Node.js Web App o VPS (recomendado):**
  - Usa los mismos comandos y variables que en Railway (`npm run build` → `node ./dist/server/entry.mjs`).
  - Verifica con `GET https://tu-dominio.com/api/health` que responda `{"ok":true,"mode":"webhook"}` (o `"sheets-api"`).
- **Plan Hostinger Hosting Web compartido (solo archivos estáticos, sin Node.js):**
  - Este plan no ejecuta el servidor Node (`dist/server/entry.mjs`).
  - Sube el contenido de `dist/client/` al `public_html` para mantener el 100 % de velocidad SSG y SEO, y delega únicamente `POST /api/postulacion` a un micro-endpoint externo (por ejemplo Railway en consumo mínimo o Cloudflare Worker) que reenvíe a Apps Script sin exponer secretos en el navegador.

---

## 4. SEO implementado (documentación oficial de Astro)

| Elemento SEO | Archivo | Qué hace |
| :--- | :--- | :--- |
| Dominio `site` + Sitemap XML | [`astro.config.ts`](astro.config.ts) | Usa `@astrojs/sitemap` para generar automáticamente `sitemap-index.xml` y `sitemap-0.xml` excluyendo `/api/`. |
| `robots.txt` dinámico en SSG | [`src/pages/robots.txt.ts`](src/pages/robots.txt.ts) | Permite indexar `/`, bloquea `/api/` y apunta automáticamente al `Sitemap` de `SITE_URL`. |
| Metadatos, Canonical, OG y Twitter | [`src/components/BaseHead.astro`](src/components/BaseHead.astro) | Emite `<link rel="canonical">` absoluto, `<link rel="sitemap">`, `robots` con `max-image-preview:large`, Open Graph (`es_PE`, `og:image` 1200×630 absoluto) y `twitter:card="summary_large_image"`. |
| Datos estructurados JSON-LD | [`src/components/BaseHead.astro`](src/components/BaseHead.astro) | Inyecta `@graph` válido de Schema.org con `Organization`, `WebSite`, `WebPage` y `VideoObject` (`PT27S`). |
| Rendimiento Core Web Vitals | [`src/components/Hero.astro`](src/components/Hero.astro), [`src/components/VideoPresentation.astro`](src/components/VideoPresentation.astro) | CSS en línea sin bloqueo de render, imagen LCP en `AVIF`/`WebP` con `fetchpriority="high"`, y video `WebM`/`MP4` + póster diferidos hasta la interacción (0 bytes compitiendo con LCP). |

---

## 5. Checklist antes de salir a producción

1. Definir `SITE_URL=https://tu-dominio-real.com` antes de compilar (`npm run build`).
2. Confirmar que `GET /api/health` responda `{"ok":true,"mode":"webhook"}` o `"sheets-api"`.
3. Enviar una postulación de prueba y verificar que aparezca la nueva fila en la pestaña `Postulaciones` de Google Sheets.
4. Verificar en navegador:
   - `https://tu-dominio-real.com/robots.txt`
   - `https://tu-dominio-real.com/sitemap-index.xml`
5. Validar la URL publicada en:
   - **Google Search Console** (enviar `sitemap-index.xml`).
   - **Rich Results Test** de Google (confirmar `Organization`, `WebSite`, `WebPage` y `VideoObject`).
   - **PageSpeed Insights** (LCP, CLS e INP).
