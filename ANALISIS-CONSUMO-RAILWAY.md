# Análisis de consumo y capacidad en Railway — GO.BUSINESS

Fecha del análisis: 18 de diciembre de 2026.

Este documento resume cuánto consume la landing, si alcanza el plan Hobby de Railway (5 USD al mes) y qué mejoras quedan pendientes. Complementa al [`README.md`](README.md) y a la [`GUIA-DESPLIEGUE-SHEETS-SEO.md`](GUIA-DESPLIEGUE-SHEETS-SEO.md).

## Conclusión

El plan de 5 USD alcanza. El servidor casi no gasta CPU ni memoria; lo único que puede agotar el presupuesto es servir el video (`public/campana.mp4` y `public/campana.webm`) desde Railway, porque representa cerca del 92 % de los bytes de cada visita.

La medida más efectiva es cambiar el video a Vimeo o YouTube desde `/admin`. No requiere tocar código.

## Cómo se midió

Las cifras de este documento salen de arrancar el build de producción en una máquina local (Intel i5-13450HX, 16 núcleos) en modo demo, es decir, sin variables de Google Sheets, y aplicarle carga sintética. En Railway los números serán distintos: su CPU compartida es más lenta, y no se midió allí.

Las cifras marcadas como "estimado" son cálculos a partir de las mediciones, no mediciones directas.

## Consumo medido

| Métrica | Resultado |
|---|---|
| Memoria en reposo | 83–89 MB |
| Memoria tras tráfico, arranque anterior | 118–162 MB |
| Memoria tras tráfico, arranque actual con flags | 93–105 MB |
| Memoria en la prueba más extrema (500 conexiones a la vez) | 156 MB |
| CPU por `GET /` (HTML servido desde RAM) | 0,26–0,49 ms |
| CPU por `GET /` que responde 304 | 0,24 ms |
| CPU por visita nueva completa (HTML + 14 recursos) | ~6 ms |
| HTML de la portada | 16,6 KB con brotli (77 KB sin comprimir) |
| Peso de una visita nueva sin video | ~0,3 MB (estimado) |
| Peso de una visita nueva con el video local | ~3,75 MB (estimado) |

El README indica unos 40 MB de RAM; la medición real en reposo es aproximadamente el doble.

## Costo estimado al mes

Tarifas de Railway usadas en el cálculo: memoria 10 USD por GB, CPU 20 USD por vCPU y salida de red 0,05 USD por GB. El plan Hobby cuesta 5 USD e incluye 5 USD de uso. Conviene confirmar las tarifas vigentes en [railway.com/pricing](https://railway.com/pricing).

| Concepto | Costo |
|---|---|
| Memoria (90–160 MB) | 1–1,6 USD fijos |
| CPU | Céntimos; no es el factor limitante |
| Red con el video local, 10.000 visitas | ~1,9 USD |
| Red sin el video local, 10.000 visitas | ~0,15 USD |

Con el video local, el tope de 5 USD se alcanza cerca de las 18.000 visitas al mes. Sin el video local, el presupuesto aguanta más de 200.000 visitas.

## Capacidad máxima

| Tipo de llamada | Máximo |
|---|---|
| Abrir la portada (`GET /`) | ~4.300–4.900 por segundo, sin errores (medido en local) |
| Visitas nuevas completas, sin video | ~480–570 por segundo (medido en local) |
| Envíos del formulario, en total | 30 por minuto (límite del código) |
| Envíos del formulario, por IP | 6 cada 10 minutos (límite del código) |

En Railway el rendimiento se estima entre 2 y 4 veces menor, lo que sigue siendo cientos de visitas por segundo.

El tope más bajo es el formulario. Los límites están en `src/pages/api/postulacion.ts` (`GLOBAL_RATE_LIMIT_MAX_REQUESTS` y `RATE_LIMIT_MAX_REQUESTS`). Quien los supera recibe el mensaje "demasiados intentos". Varios estudiantes conectados al mismo Wi-Fi de una universidad comparten IP, así que solo 6 de ellos podrían postular cada 10 minutos. Es lo primero que conviene revisar antes de una campaña en un campus.

La velocidad de Google Apps Script no se midió. Escribe las postulaciones de una en una, de modo que con muchos envíos seguidos puede ser más lento que el servidor.

## Video: cambiar a Vimeo desde `/admin`

Al poner el video en modo incrustado (Vimeo o YouTube) desde `/admin`, la página muestra un `<iframe>` del proveedor en lugar del `<video>` local, y los enlaces "Ver video" apuntan al proveedor. Railway deja de enviar los ~3,4 MB del video en cada visita.

No hay que eliminar `campana.mp4` ni `campana.webm` del proyecto, y es mejor conservarlos:

- Tenerlos en el deploy no cuesta. Railway cobra la red cuando alguien descarga el archivo, y un archivo en disco no ocupa memoria.
- Son el respaldo. Si la URL de Vimeo es inválida, o si Google Sheets falla al arrancar y el sitio usa la configuración por defecto, el código vuelve al video local (`resolveVideoPlayback` en `src/lib/site-config.ts`). Sin los archivos, el video saldría roto en esos casos.

Puntos a tener en cuenta al cambiarlo:

1. Después de guardar, abrir la landing y confirmar que el modal muestra el reproductor de Vimeo. Si la URL no es válida, el sitio vuelve al video local sin avisar.
2. Para Vimeo el formato sugerido es 16:9. Si el video es vertical, elegir 9:16 en el panel.
3. Al abrirse solo, el video incrustado empieza sin sonido. El video local intenta primero con sonido.
4. Revisar que el plan de Vimeo permita insertar el video en otros sitios. Sus condiciones actuales no se verificaron.

El archivo sigue accesible en `/campana.mp4` para quien tenga el enlace directo; solo esas descargas contarían como salida de red.

## Cambio aplicado

El comando `start` de `package.json` quedó así:

```
MALLOC_ARENA_MAX=2 node --max-old-space-size=96 --max-semi-space-size=2 ./server.mjs
```

- Reduce la memoria tras tráfico en unos 25–55 MB y no cambia la velocidad de respuesta.
- El tope de 96 MB de heap deja margen: bajo una ráfaga fuerte (HTML, 404, video completo y POST grandes), el heap usado llegó a 18,8 MB.
- En Railway no hay que cambiar nada mientras el Start Command sea `npm start`. Si se configuró `node server.mjs` a mano, los flags no se aplican.
- La sintaxis `VARIABLE=valor` funciona en Linux (Railway, Hostinger), no en Windows.

## Mejoras pendientes

Ninguna de estas está aplicada. Están ordenadas por impacto dentro de cada grupo.

### Consumo

1. **Cloudflare gratis delante de Railway.** Cachea imágenes, fuentes, CSS y JS, con lo que Railway casi solo sirve el HTML. El video no debe pasar por ahí: su CDN gratuito no permite servir video.
2. **Alerta de uso en Railway.** Avisa antes de pasar de los 5 USD.
3. **Recortar las fuentes a caracteres latinos.** Las dos fuentes pesan 126 KB, cerca del 40 % de una visita sin video.

### Estabilidad

4. **Arranque en frío.** Tras cada deploy o reinicio, el primer visitante espera la respuesta de Apps Script, con un timeout de 9 segundos (`WEBHOOK_TIMEOUT_MS` en `src/lib/google-sheets.ts`). Conviene cargar la configuración al arrancar y que `/api/health` no responda OK hasta entonces.
5. **Fallo de Sheets al arrancar.** Si la lectura falla y no hay copia local, se sirve el contenido por defecto durante 30 minutos (`startConfigLoad` y `CONFIG_TTL_MS` en `src/lib/site-store.ts`). Hace falta un reintento corto en ese caso.
6. **`.data/` es efímero en Railway.** Cuando Sheets falla al guardar, el panel avisa "Guardado localmente y activo en la web", pero ese archivo se pierde en el siguiente deploy.
7. **Límite de 50.000 caracteres por celda de Google Sheets.** La imagen subida del hero (hasta 38.000 caracteres, `MAX_HERO_UPLOAD_DATA_URL_CHARS`) se guarda en la misma celda que el resto de `sections` (`saveSiteConfigToSheets` en `src/lib/google-sheets.ts`). Con textos largos el guardado puede fallar. La imagen debería ir en su propia fila.

### Seguridad con efecto en el costo

8. **IP del visitante falsificable.** El código confía primero en la cabecera `cf-connecting-ip` (`sanitizeForwardedHeaders` en `server.mjs` y `resolveClientIp` en `src/pages/api/postulacion.ts`). Según hilos del foro de Railway, no su documentación oficial, el edge de Railway solo sobrescribe `X-Real-IP` y las cabeceras `X-Forwarded-*`. De ser así, cualquiera puede enviar una IP inventada y saltarse el límite por IP. Eso permitiría llenar la hoja de spam, bloquear el formulario para todos mediante el límite global y gastar CPU en el login. Propuesta: usar `x-real-ip` y aceptar la cabecera de Cloudflare solo con una variable de entorno explícita.

### Despliegue y documentación

9. **README y guía desactualizados.** Describen la landing como 100 % SSG, pero `src/pages/index.astro` usa `prerender = false` con caché del HTML en RAM y existe un panel `/admin`. Los pasos de Railway no listan `ADMIN_PASSWORD_HASH` ni `ADMIN_SESSION_SECRET`; sin la contraseña, `/admin` queda deshabilitado en producción.
10. **Versión de Node sin fijar.** `package.json` no declara `engines.node`.
11. **Dependencia sin declarar.** `scripts/optimize-images.mjs` usa `sharp`, que hoy llega de forma indirecta a través de Astro.
12. **Licencia de la fuente.** La fuente de títulos es `CocogooseProTrial`, una versión de prueba. Revisar la licencia antes de publicar.

## Fuentes

- [Railway — planes y precios](https://docs.railway.com/pricing/plans)
- [Railway — página de precios](https://railway.com/pricing)
- [Foro de Railway — confianza en `X-Forwarded-For` en el edge público](https://station.railway.com/questions/security-clarification-x-forwarded-for-fb0bba28)
- [Foro de Railway — qué cabecera usar para la IP real del cliente](https://station.railway.com/questions/which-header-should-i-rely-on-for-real-c-d78a6f96)
