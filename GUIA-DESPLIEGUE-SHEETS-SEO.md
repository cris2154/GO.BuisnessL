# Guía de Despliegue, Conexión con Google Sheets y SEO — GO.BUSINESS

Esta guía cubre la conexión del formulario con Google Sheets, la actualización de hojas existentes, el despliegue en Railway o Hostinger y las pruebas de SEO. Si ya recibes postulaciones y quieres activar el ID numérico, empieza en [Actualizar una implementación existente](#actualizar-una-implementación-existente).

---

## 1. Arquitectura de bajo consumo (SSG + API mínima)

El proyecto usa **Astro 7 en modo híbrido (`output: 'static'` + `@astrojs/node`, `session: false`, `security.csp` y `staticHeaders: true`)**:

- **Landing 100 % SSG (`src/pages/index.astro`, `src/pages/privacidad.astro`, `src/pages/404.astro`, `src/pages/robots.txt.ts`):** se compila a HTML estático, CSS en línea, `sitemap-index.xml`, `robots.txt`, fuentes inmutables en `/_astro/fonts/` e imágenes `AVIF`/`WebP` en `dist/client/`. El servidor (`server.mjs`) añade cabeceras de seguridad HTTP y caché optimizada para recursos estáticos.
- **Formulario en el servidor (`src/pages/api/postulacion.ts`, `export const prerender = false`):** valida en servidor (edad 18–120), aplica límite de tamaño (8 KiB), rate limiting por IP, aislamiento Fetch Metadata (`src/middleware.ts`), evita duplicados por `submissionId` (en memoria y en la hoja), filtra bots por *honeypot* y escribe en Google Sheets usando `astro:env/server`, `fetch` y `node:crypto` nativos.
- **Healthcheck liviano:** `GET /api/health` (`src/pages/api/health.ts`) devuelve `{ "ok": true, "mode": "webhook" | "sheets-api" | "demo" }` para monitoreo en Railway o VPS.

---

## 2. Conectar el formulario con Google Sheets

**Si la hoja ya recibe postulaciones**, ve directamente a [Actualizar una implementación existente](#actualizar-una-implementación-existente). Para empezar desde cero, sigue la opción A. La opción B es independiente y usa otra estructura de columnas.

### Opción A · Google Apps Script

El formulario envía los datos a [la API de Astro](src/pages/api/postulacion.ts). El [conector del servidor](src/lib/google-sheets.ts) envía los datos y una clave compartida a Apps Script, que comprueba la clave y escribe en la pestaña **Postulaciones**. La hoja puede permanecer privada.

#### Paso 1. Crear la hoja y abrir el editor

1. Abre [Google Sheets](https://sheets.new) con la cuenta que administrará las postulaciones. Puedes llamar al archivo **Postulaciones GO.BUSINESS**. El script crea la pestaña `Postulaciones` y sus encabezados.
2. Copia el identificador del archivo desde la barra de direcciones. En `https://docs.google.com/spreadsheets/d/ID_DE_LA_HOJA/edit#gid=0`, copia solo `ID_DE_LA_HOJA`. El número `gid` identifica una pestaña.
3. En la hoja, abre **Extensiones → Apps Script**. Puedes cambiar «Proyecto sin título» por «GO.BUSINESS Postulaciones» para reconocerlo al autorizarlo.
4. En **Editor** (`<>`), reemplaza el código de ejemplo de `Código.gs` por el contenido completo de [scripts/google-apps-script.gs](scripts/google-apps-script.gs). Guarda con **Ctrl + S**.

#### Paso 2. Configurar las dos propiedades

Genera una clave aleatoria en la terminal local con Node.js. Guarda el resultado en privado para usarlo también en el paso 4.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

En Apps Script, abre el engranaje **Configuración del proyecto**. Selecciona la zona horaria de **Lima, Perú** y baja hasta **Propiedades de las secuencias de comandos**, debajo de la sección de Google Cloud. Pulsa **Agregar propiedad de secuencia de comandos** para cada fila y después **Guardar propiedades**.

| Propiedad en Google | Valor |
| --- | --- |
| `SHEET_ID` | El identificador de la hoja que copiaste en el paso 1. Evita copiar el «ID de la secuencia de comandos» que aparece en esta pantalla. |
| `WEBHOOK_SECRET` | La clave generada en la terminal, sin espacios adicionales. |

Si una clave apareció en un chat, captura o repositorio, genera otra. Actualiza la propiedad de Google, el archivo local y los entornos publicados que usen esa clave. Reinicia los servidores afectados.

#### Paso 3. Publicar y autorizar la aplicación web

1. Vuelve al editor y pulsa **Implementar → Nueva implementación**. En el engranaje de tipo, selecciona **Aplicación web**.
2. Escribe una descripción, por ejemplo «GO.BUSINESS Landing». En **Ejecutar como**, elige **Yo**. En **Quién tiene acceso**, elige **Cualquier persona**. El servidor envía solicitudes sin iniciar sesión en Google. El script comprueba `WEBHOOK_SECRET` antes de guardar datos.
3. Pulsa **Implementar → Autorizar acceso** y elige la cuenta que tiene permiso para editar la hoja.
4. Si aparece «Google hasn't verified this app», verifica que reconoces al desarrollador, el proyecto y el código. Revisa los permisos de Google Sheets. Solo si confías en el proyecto, abre **Configuración avanzada** si aparece, selecciona **Ir a [nombre del proyecto]** y pulsa **Permitir**. Si ves permisos inesperados, cancela y revisa el código.
5. En el cuadro final, busca **App web → URL** y pulsa el botón **Copiar** de esa sección. La dirección debe terminar en `/exec`. El primer botón copia únicamente el ID de implementación. La dirección `/dev` es para pruebas del editor.

#### Paso 4. Configurar el proyecto local

Abre la carpeta que contiene [package.json](package.json). Si acabas de descargar el proyecto, ejecuta `npm ci`. Si falta `.env`, crea una copia de [.env.example](.env.example) llamada `.env`. Si ya existe, conserva las demás variables y modifica solo estas dos líneas.

```env
GOOGLE_SHEETS_WEBHOOK_URL=https://script.google.com/macros/s/ID_DE_IMPLEMENTACION/exec
GOOGLE_SHEETS_WEBHOOK_SECRET=REEMPLAZAR_POR_LA_CLAVE_GENERADA
```

Pega la URL completa del paso 3 y la misma clave que guardaste como `WEBHOOK_SECRET`. Para esta opción, el ID de la hoja se guarda en Apps Script. Deja vacías las credenciales de la opción B. Guarda con **Ctrl + S**.

**Mantén los secretos en el servidor.** Evita el prefijo `PUBLIC_`, el código del navegador, las capturas de pantalla y los archivos versionados. El archivo `.env` está excluido de Git. En producción debes configurar las variables en el hosting.

#### Paso 5. Probar desde el formulario

1. Si Astro está corriendo, detén el proceso con **Ctrl + C**. Ejecuta `npm run dev` desde la raíz. En desarrollo, el conector lee el `.env` mediante Astro. Como alternativa para cargarlo explícitamente con Node, usa `node --env-file=.env ./node_modules/astro/astro.js dev`.
2. Usa la dirección que muestre la terminal. Si es el puerto 4321, abre [el diagnóstico local](http://localhost:4321/api/health). La respuesta esperada es `{"ok":true,"mode":"webhook"}`. Este diagnóstico indica qué configuración se seleccionó. La prueba de escritura se hace en el paso siguiente.
3. Abre [el formulario local](http://localhost:4321/#postular). Usa «PRUEBA WEB - NO CONTACTAR», edad `21`, celular `000000000` y distrito «Prueba». La institución es opcional. Marca la autorización de contacto y pulsa **Enviar mis datos**.
4. Comprueba el mensaje de éxito y abre la pestaña **Postulaciones**. Busca una única fila nueva con el nombre de prueba, el código completo, la hora de Lima y `21` en J. Comprueba también que una edad vacía, decimal o fuera de 18 a 120 impida el envío.
5. Repite la prueba desde el dominio público después del despliegue. El entorno local y el hosting se configuran por separado.

### Actualizar una implementación existente

**Guardar el archivo en el editor y publicar una versión son pasos distintos.** Para actualizar la hoja que ya está conectada, conserva el proyecto de Apps Script y su implementación activa.

1. Si hay datos reales, conviene hacer una copia de respaldo de la hoja. Deja los encabezados originales y su orden intactos para que el script reconozca la versión anterior.
2. Abre **Extensiones → Apps Script → Editor**. Sustituye el contenido anterior por [el script actualizado](scripts/google-apps-script.gs). Guarda y comprueba con **Ctrl + F** que aparece `function actualizarPostulaciones()`.
3. Ve a **Implementar → Administrar implementaciones** (también puede aparecer como **Gestionar implementaciones**). Selecciona la implementación cuya URL coincide con la del servidor y pulsa el lápiz **Editar**.
4. En **Versión**, selecciona **Nueva versión** y pulsa **Implementar**. Al editar la implementación existente se conserva la URL. Si creaste otra, actualiza la URL en `.env` y en el hosting, y reinicia ambos servidores.
5. Vuelve al editor. En el selector junto a **Ejecutar**, elige **actualizarPostulaciones** y pulsa **Ejecutar**. Esta función reorganiza la hoja sin crear una postulación ficticia. `doPost` requiere una solicitud del servidor y `migrateHeaders` es una función interna.
6. Revisa el registro de ejecución y actualiza la hoja. Comprueba los encabezados A–J, los datos anteriores y el orden. Repite la prueba del formulario para verificar que la URL publicada también usa el nuevo código.

El primer envío válido también activa la migración. Se admiten los formatos anteriores con **Fecha ISO** e **ID Envío**, o con **ID Envío**, **Fecha** y **Hora**. La conversión conserva los códigos existentes, separa la fecha y la hora cuando corresponde y asigna el ID 1 al registro más antiguo.

### Columnas, orden y estilos

| Columna | Encabezado | Contenido |
| --- | --- | --- |
| A | ID | Número fijo que aumenta con cada registro nuevo. |
| B | Código de formulario | UUID completo del envío. Permite detectar reintentos con el mismo código. |
| C | Fecha | Día, mes y año en Lima, por ejemplo `12/12/2026`. |
| D | Hora | Hora local con segundos, por ejemplo `20:54:38`. |
| E | Nombre completo | Nombre de la persona postulante. |
| F | Celular | Teléfono o WhatsApp como texto para conservar el prefijo y los ceros. |
| G | Distrito | Distrito de residencia. |
| H | Institución educativa | Campo opcional. |
| I | Privacidad | Autorización de contacto y uso de datos. |
| J | Edad | Años completos, de 18 a 120. |

Las filas se ordenan por fecha y hora de Lima en orden descendente. Si coinciden, aparece primero el ID más alto. Ordenar la hoja conserva los números asignados. Si eliminas la prueba, su número queda reservado. Conserva la propiedad automática `LAST_ID_…` del script.

Puedes cambiar colores, tipografía, bordes, alineación, anchos, alturas y colores alternos. También puedes inmovilizar la primera fila y usar filtros. Mantén la pestaña `Postulaciones`, los títulos exactos en la fila 1 y el orden A–J. Al ordenar manualmente, selecciona todas las columnas del registro para mantener cada dato junto a su código.

### Solución de problemas

| Síntoma | Qué comprobar |
| --- | --- |
| `mode: "demo"` o «modo vista previa» | En ese modo no se guardan filas. Comprueba que editaste `.env` en la raíz, guardaste tanto `GOOGLE_SHEETS_WEBHOOK_URL` como `GOOGLE_SHEETS_WEBHOOK_SECRET` y reiniciaste Astro. En producción revisa las variables del servicio Node. Reenvía la postulación tras corregirlo. |
| `mode: "sheets-api"` cuando esperabas `webhook` | Las tres credenciales completas de la opción B tienen prioridad. Retíralas del entorno que usa Apps Script y reinicia. |
| Google devuelve 401 o redirige al inicio de sesión | Revisa la implementación activa, **Ejecutar como → Yo** y **Quién tiene acceso → Cualquier persona**. Si tu organización restringe esta opción, consulta al administrador o evalúa la opción B. |
| Apps Script devuelve `unauthorized` | Comprueba que `WEBHOOK_SECRET` coincide exactamente con `GOOGLE_SHEETS_WEBHOOK_SECRET`. Mantén los valores fuera de los registros de diagnóstico. |
| El formulario falla con 502 | Consulta la terminal o los registros del hosting y **Ejecuciones** en Apps Script. Comprueba la URL `/exec`, el `SHEET_ID`, los permisos de edición y los encabezados. Antes de reenviar, revisa si ya apareció la fila. |
| La hoja sigue mostrando `Fecha ISO` o `ID Envío` | Publica **Nueva versión** sobre la implementación correcta y ejecuta `actualizarPostulaciones`. Si el script rechaza los encabezados, revisa si fueron renombrados o desplazados. |
| La API indica `webhook` pero no encuentras el registro | Confirma el archivo asociado a `SHEET_ID`, revisa los filtros y busca el nombre de prueba en `Postulaciones`. Comprueba que abriste el mismo dominio y puerto que usaste para consultar la API. |

Consulta la documentación de Google sobre [propiedades del script](https://developers.google.com/apps-script/guides/properties), [aplicaciones web](https://developers.google.com/apps-script/guides/web), [permisos y verificación](https://developers.google.com/apps-script/guides/client-verification) y [versiones publicadas](https://developers.google.com/apps-script/concepts/deployments).

### Opción B · API de Google Sheets con cuenta de servicio

1. En [Google Cloud Console](https://console.cloud.google.com/), crea un proyecto y habilita **Google Sheets API**.
2. Crea una **Cuenta de Servicio** (*Service Account*) y genera una clave en formato **JSON**.
3. Abre tu Google Sheet y compártelo con el correo `client_email` de la cuenta de servicio con permiso de **Editor**.
4. Crea la pestaña `Postulaciones` con estos encabezados en la fila 1. Esta alternativa usa nueve columnas sin contador numérico. Usa una pestaña independiente si ya activaste la numeración con Apps Script.
   `ID Envío | Fecha | Hora | Nombre completo | Celular | Distrito | Institución educativa | Privacidad | Edad`
5. Configura estas variables en tu servidor:
   ```env
   GOOGLE_SHEETS_ID=1AbC...tu_spreadsheet_id
   GOOGLE_SERVICE_ACCOUNT_EMAIL=nombre@proyecto.iam.gserviceaccount.com
   GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   GOOGLE_SHEETS_RANGE=Postulaciones!A:I
   ```

> Si no defines ninguna de las dos opciones, `POST /api/postulacion` funciona en **modo vista previa seguro** (`mode: "demo"`) para probar validaciones sin escribir externamente.

---

## 3. Despliegue en Railway o Hostinger

Antes de publicar, ejecuta `npm run check` y `npm run build`. Verifica que el servidor tenga las variables privadas del método elegido. Los ejemplos siguientes usan Apps Script.

### Railway
1. Conecta el repositorio `cris2154/GO.BuisnessL` en Railway.
2. Configura los comandos de despliegue:
   - **Build Command:** `npm run build`
   - **Start Command:** `npm start` (Railpack lo detecta en `package.json`).
   - **Healthcheck Path:** `/api/health`
3. En **Variables**, agrega el dominio real, la URL completa de la aplicación web y la misma clave guardada en Google.
   ```env
   SITE_URL=https://tu-dominio-final.com
   HOST=0.0.0.0
   GOOGLE_SHEETS_WEBHOOK_URL=https://script.google.com/macros/s/TU_ID/exec
   GOOGLE_SHEETS_WEBHOOK_SECRET=tu-clave-secreta
   ```
   *(Railway inyecta `PORT` automáticamente; no necesitas fijarlo manualmente).*
4. Guarda los cambios y despliega el servicio. Tras conectar tu dominio personalizado, vuelve a ejecutar un despliegue para que el build SSG genere el `canonical`, `og:image`, `robots.txt` y `sitemap-index.xml` con tu dominio real.

### Hostinger
- **Plan Hostinger Node.js Web App o VPS (recomendado):**
  - Usa los mismos comandos y variables que en Railway (`npm run build` → `npm start`).
  - Guarda las variables y reinicia el servicio. Verifica con `GET https://tu-dominio.com/api/health` que responda `{"ok":true,"mode":"webhook"}` (o `"sheets-api"`).
- **Plan Hostinger Hosting Web compartido (solo archivos estáticos, sin Node.js):**
  - Este plan no ejecuta el servidor Node (`dist/server/entry.mjs`).
  - Si solo subes `dist/client/`, el formulario no tendrá acceso a su API. Aloja el servidor Node por separado y configura un proxy para dirigir `/api/postulacion` y `/api/health` a ese servicio. Mantén las credenciales en el servidor.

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
3. Enviar una postulación de prueba desde la web publicada y comprobar que aparezca una sola fila en Google Sheets. Con Apps Script, verificar el ID en A, el código en B, la fecha y la hora en C y D y la edad en J.
4. Verificar en navegador:
   - `https://tu-dominio-real.com/robots.txt`
   - `https://tu-dominio-real.com/sitemap-index.xml`
5. Validar la URL publicada en:
   - **Google Search Console** (enviar `sitemap-index.xml`).
   - **Rich Results Test** de Google (confirmar `Organization`, `WebSite`, `WebPage` y `VideoObject`).
   - **PageSpeed Insights** (LCP, CLS e INP).
