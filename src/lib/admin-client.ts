import {
  BENEFIT_ICONS,
  FIELD_ICONS,
  FIELD_TYPES,
  MAX_HERO_UPLOAD_DATA_URL_CHARS,
  parseEmbedVideoUrl,
  resolveVideoPlayback,
  sanitizeExternalHttpsUrl,
  type BenefitItem,
  type FieldIconKey,
  type FieldType,
  type FormFieldConfig,
  type SiteConfig
} from './site-config'

interface AdminAuthStatusPayload {
  configured: boolean
  usingDevFallback: boolean
  expectedUser: string
  source:
    | 'sheets-webhook'
    | 'sheets-api'
    | 'local-file'
    | 'env-hash'
    | 'env-plain'
    | 'dev-default'
    | 'unconfigured'
  updatedAt: string | null
  syncedToSheets: boolean
}

interface AdminBootPayload {
  config: SiteConfig
  localVideo: { mp4: string; webm: string | null; vtt: string | null; poster: string }
  localHeroImage: { src: string; width: number; height: number }
  diagnostics: {
    version: number
    updatedAt: string
    storage: string
    sheetsMode: string
    syncedToSheets: boolean
    outdatedScript: boolean
    lastSheetsError: string | null
  }
  authStatus: AdminAuthStatusPayload
}

const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: 'Texto corto',
  number: 'Número entero',
  tel: 'Teléfono / WhatsApp',
  email: 'Correo electrónico',
  select: 'Lista desplegable (select)',
  textarea: 'Texto largo (párrafo)',
  checkbox: 'Casilla de verificación'
}

const FIELD_ICON_LABELS: Record<FieldIconKey, string> = {
  user: 'Persona',
  cake: 'Edad / Pastel',
  phone: 'Teléfono',
  pin: 'Ubicación',
  school: 'Estudios',
  mail: 'Correo',
  text: 'Texto',
  list: 'Lista',
  check: 'Check',
  briefcase: 'Trabajo',
  hash: 'Número'
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function setByPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.')
  let cur: unknown = obj
  for (let i = 0; i < keys.length - 1; i += 1) {
    const k = keys[i]
    if (Array.isArray(cur)) {
      cur = cur[Number(k)]
    } else if (cur && typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[k]
    } else {
      return
    }
  }
  const last = keys[keys.length - 1]
  if (Array.isArray(cur)) {
    cur[Number(last)] = value
  } else if (cur && typeof cur === 'object') {
    ;(cur as Record<string, unknown>)[last] = value
  }
}

function getByPath(obj: Record<string, unknown>, path: string): unknown {
  const keys = path.split('.')
  let cur: unknown = obj
  for (const k of keys) {
    if (Array.isArray(cur)) cur = cur[Number(k)]
    else if (cur && typeof cur === 'object') cur = (cur as Record<string, unknown>)[k]
    else return undefined
  }
  return cur
}

export function initAdminApp(): void {
  const bootEl = document.getElementById('admin-boot-data')
  if (!bootEl?.textContent) return
  const boot = JSON.parse(bootEl.textContent) as AdminBootPayload

  let state: SiteConfig = structuredClone(boot.config)
  let dirty = false

  const saveBtn = document.getElementById('admin-save-btn') as HTMLButtonElement
  const resetBtn = document.getElementById('admin-reset-btn') as HTMLButtonElement
  const dirtyBadge = document.getElementById('admin-dirty-badge')!
  const toastEl = document.getElementById('admin-toast')!
  const toastTitle = document.getElementById('admin-toast-title')!
  const toastBody = document.getElementById('admin-toast-body')!
  const syncPill = document.getElementById('admin-sync-pill')!
  const versionMeta = document.getElementById('admin-version-meta')!
  const confirmDialog = document.getElementById('admin-confirm-dialog') as HTMLDialogElement
  const confirmTitle = document.getElementById('admin-confirm-title')!
  const confirmMsg = document.getElementById('admin-confirm-message')!
  const confirmOkBtn = document.getElementById('admin-confirm-ok') as HTMLButtonElement

  let pendingConfirmAction: (() => void) | null = null

  function askConfirm(title: string, message: string, onConfirm: () => void) {
    confirmTitle.textContent = title
    confirmMsg.textContent = message
    pendingConfirmAction = onConfirm
    confirmDialog.showModal()
  }

  confirmOkBtn.addEventListener('click', () => {
    const action = pendingConfirmAction
    pendingConfirmAction = null
    confirmDialog.close()
    action?.()
  })
  confirmDialog.addEventListener('cancel', () => {
    pendingConfirmAction = null
  })

  function markDirty(next = true) {
    dirty = next
    dirtyBadge.classList.toggle('hidden', !dirty)
    dirtyBadge.classList.toggle('inline-flex', dirty)
  }

  function showToast(kind: 'ok' | 'warn' | 'err', title: string, detail: string) {
    toastEl.classList.remove(
      'hidden',
      'border-emerald-300',
      'bg-emerald-50',
      'text-emerald-950',
      'border-amber-300',
      'bg-amber-50',
      'text-amber-950',
      'border-red-300',
      'bg-red-50',
      'text-red-950'
    )
    if (kind === 'ok') toastEl.classList.add('border-emerald-300', 'bg-emerald-50', 'text-emerald-950')
    else if (kind === 'warn') toastEl.classList.add('border-amber-300', 'bg-amber-50', 'text-amber-950')
    else toastEl.classList.add('border-red-300', 'bg-red-50', 'text-red-950')
    toastTitle.textContent = title
    toastBody.textContent = detail
  }

  function updateSyncStatus(diag: AdminBootPayload['diagnostics']) {
    syncPill.classList.remove(
      'border-emerald-400/40',
      'bg-emerald-400/15',
      'text-emerald-200',
      'border-amber-400/40',
      'bg-amber-400/15',
      'text-amber-100'
    )
    if (diag.syncedToSheets) {
      syncPill.classList.add('border-emerald-400/40', 'bg-emerald-400/15', 'text-emerald-200')
      syncPill.textContent = 'Google Sheets · ConfigSitio sincronizado'
    } else if (diag.outdatedScript) {
      syncPill.classList.add('border-amber-400/40', 'bg-amber-400/15', 'text-amber-100')
      syncPill.textContent = 'Modo local · Actualiza Apps Script para ver en Sheets'
    } else {
      syncPill.classList.add('border-amber-400/40', 'bg-amber-400/15', 'text-amber-100')
      syncPill.textContent = 'Guardado local (.data/site-config.json)'
    }
    const dt = new Date(diag.updatedAt)
    const formatted = Number.isNaN(dt.getTime())
      ? diag.updatedAt
      : dt.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
    versionMeta.textContent = `Versión ${diag.version} · Último cambio: ${formatted}`
  }

  // --- Accessible Tabs (follows modern-web-guidance `tabs` guide) ---
  const tablist = document.querySelector<HTMLElement>('[role="tablist"]')!
  const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'))

  function selectTab(targetTab: HTMLButtonElement, moveFocus = false) {
    for (let i = 0; i < tabs.length; i += 1) {
      const tab = tabs[i]
      const panel = panels[i]
      const active = tab === targetTab
      tab.setAttribute('aria-selected', String(active))
      tab.tabIndex = active ? 0 : -1
      tab.toggleAttribute('focusgroupstart', active)
      if (panel) {
        if (active) {
          panel.removeAttribute('hidden')
        } else {
          panel.setAttribute('hidden', 'until-found')
        }
      }
    }
    targetTab.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (moveFocus) targetTab.focus()
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab))
    tab.addEventListener('keydown', (event) => {
      let nextIdx = -1
      if (event.key === 'ArrowRight') nextIdx = (index + 1) % tabs.length
      else if (event.key === 'ArrowLeft') nextIdx = (index - 1 + tabs.length) % tabs.length
      else if (event.key === 'Home') nextIdx = 0
      else if (event.key === 'End') nextIdx = tabs.length - 1
      if (nextIdx >= 0) {
        event.preventDefault()
        selectTab(tabs[nextIdx], true)
      }
    })
  })

  panels.forEach((panel, index) => {
    panel.addEventListener('beforematch', () => {
      if (tabs[index]) selectTab(tabs[index])
    })
  })

  // --- Bound simple text/checkbox/select inputs via data-bind ---
  const boundInputs = Array.from(
    document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[data-bind]')
  )

  function hydrateBoundInputs() {
    for (const input of boundInputs) {
      const path = input.dataset.bind!
      const val = getByPath(state as unknown as Record<string, unknown>, path)
      if (input instanceof HTMLInputElement && input.type === 'checkbox') {
        input.checked = Boolean(val)
      } else if (input instanceof HTMLInputElement && input.type === 'radio') {
        input.checked = String(val) === input.value
      } else {
        input.value = val === undefined || val === null ? '' : String(val)
      }
    }
  }

  for (const input of boundInputs) {
    const handler = () => {
      const path = input.dataset.bind!
      if (input instanceof HTMLInputElement && input.type === 'checkbox') {
        setByPath(state as unknown as Record<string, unknown>, path, input.checked)
      } else if (input instanceof HTMLInputElement && input.type === 'radio') {
        if (!input.checked) return
        setByPath(state as unknown as Record<string, unknown>, path, input.value)
      } else {
        setByPath(state as unknown as Record<string, unknown>, path, input.value)
      }
      markDirty(true)
      if (path.startsWith('video.')) {
        syncVideoModeUI()
        renderVideoPreview()
      } else if (path.startsWith('sections.hero.image.')) {
        syncHeroImageModeUI()
        renderHeroImagePreview()
      } else if (path.startsWith('form.')) {
        renderFormPreview()
      }
    }
    input.addEventListener('input', handler)
    input.addEventListener('change', handler)
  }

  // --- Video Tab UI & Live Preview ---
  const embedFieldsBox = document.getElementById('video-embed-fields')!
  const externalFieldsBox = document.getElementById('video-external-fields')!
  const localInfoBox = document.getElementById('video-local-info')!
  const embedStatus = document.getElementById('video-embed-status')!
  const videoPreviewSlot = document.getElementById('video-preview-slot')!
  const videoPreviewCaption = document.getElementById('video-preview-caption')!

  function syncVideoModeUI() {
    const mode = state.video.mode
    embedFieldsBox.classList.toggle('hidden', mode !== 'embed')
    externalFieldsBox.classList.toggle('hidden', mode !== 'external-file')
    localInfoBox.classList.toggle('hidden', mode !== 'local')

    if (mode === 'embed') {
      const raw = state.video.embedUrl.trim()
      if (!raw) {
        embedStatus.textContent = 'Pega un enlace de YouTube, YouTube Shorts o Vimeo.'
        embedStatus.className = 'mt-1.5 text-xs text-copy'
      } else {
        const parsed = parseEmbedVideoUrl(raw)
        if (parsed) {
          embedStatus.textContent = `Enlace válido (${parsed.provider === 'youtube' ? 'YouTube Privacidad Mejorada' : 'Vimeo'}) · Relación sugerida: ${parsed.suggestedAspect}`
          embedStatus.className = 'mt-1.5 text-xs font-medium text-emerald-700'
        } else {
          embedStatus.textContent =
            'No se reconoce como enlace de YouTube o Vimeo. Usa https://youtube.com/watch?v=..., https://youtu.be/..., /shorts/... o https://vimeo.com/...'
          embedStatus.className = 'mt-1.5 text-xs font-medium text-red-700'
        }
      }
    }
  }

  function renderVideoPreview() {
    const resolved = resolveVideoPlayback(state.video, boot.localVideo)
    const isLandscape = resolved.aspectRatio === '16/9'
    videoPreviewSlot.replaceChildren()

    const wrapper = el(
      'div',
      isLandscape
        ? 'mx-auto w-full max-w-xl overflow-hidden rounded-2xl border border-white/15 bg-black shadow-lg aspect-video'
        : 'mx-auto w-full max-w-[240px] overflow-hidden rounded-2xl border border-white/15 bg-black shadow-lg aspect-[9/16]'
    )

    if (resolved.kind === 'embed') {
      const iframe = document.createElement('iframe')
      iframe.src = resolved.embedSrc
      iframe.title = 'Vista previa de video incrustado'
      iframe.className = 'h-full w-full border-0'
      iframe.setAttribute(
        'allow',
        'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen'
      )
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
      wrapper.appendChild(iframe)
      videoPreviewCaption.textContent = `Video incrustado (${resolved.provider.toUpperCase()}) · Duración mostrada: ${resolved.durationLabel} · Auto-abrir: ${resolved.autoOpen ? 'Sí' : 'No'}`
    } else {
      const video = document.createElement('video')
      video.controls = true
      video.playsInline = true
      video.preload = 'metadata'
      video.poster = boot.localVideo.poster
      video.className = 'h-full w-full object-cover'
      if (resolved.webm) {
        const sWebm = document.createElement('source')
        sWebm.src = resolved.webm
        sWebm.type = 'video/webm'
        video.appendChild(sWebm)
      }
      const sMp4 = document.createElement('source')
      sMp4.src = resolved.mp4
      sMp4.type = 'video/mp4'
      video.appendChild(sMp4)
      wrapper.appendChild(video)
      videoPreviewCaption.textContent = `${resolved.isExternal ? 'Archivo externo HTTPS' : 'Video local del proyecto'} · Duración mostrada: ${resolved.durationLabel} · Auto-abrir: ${resolved.autoOpen ? 'Sí' : 'No'}`
    }

    videoPreviewSlot.appendChild(wrapper)
  }

  // --- Hero Image Tab UI, Client-Side WebP Compressor & Live Preview ---
  const heroExternalBox = document.getElementById('hero-img-external-fields')!
  const heroUploadBox = document.getElementById('hero-img-upload-fields')!
  const heroLocalBox = document.getElementById('hero-img-local-info')!
  const heroExternalStatus = document.getElementById('hero-img-external-status')!
  const heroUploadStatus = document.getElementById('hero-img-upload-status')!
  const heroFileInput = document.getElementById('hero-img-file-input') as HTMLInputElement
  const heroClearUploadBtn = document.getElementById('hero-img-clear-upload') as HTMLButtonElement
  const heroPreviewSlot = document.getElementById('hero-img-preview-slot')!
  const heroPreviewCaption = document.getElementById('hero-img-preview-caption')!

  const TARGET_HERO_DATA_URL_CHARS = Math.min(36_000, MAX_HERO_UPLOAD_DATA_URL_CHARS - 2_000)

  function estimateDataUrlBytes(dataUrl: string): number {
    const comma = dataUrl.indexOf(',')
    if (comma < 0) return 0
    return Math.floor(((dataUrl.length - comma - 1) * 3) / 4)
  }

  function formatKb(bytes: number): string {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    return `${(bytes / 1024).toFixed(1)} KB`
  }

  async function loadImageSource(file: File): Promise<{
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
    width: number
    height: number
    cleanup: () => void
  }> {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file)
      return {
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close()
      }
    }

    const objectUrl = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const elImg = new Image()
        elImg.onload = () => resolve(elImg)
        elImg.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'))
        elImg.src = objectUrl
      })
      return {
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(objectUrl)
      }
    } catch (err) {
      URL.revokeObjectURL(objectUrl)
      throw err
    }
  }

  async function compressHeroImageFile(file: File): Promise<{
    dataUrl: string
    width: number
    height: number
    mime: string
    originalBytes: number
    finalBytes: number
  }> {
    if (!file.type.startsWith('image/')) {
      throw new Error('Selecciona un archivo de imagen válido (PNG, WebP o JPG).')
    }
    if (file.size > 15 * 1024 * 1024) {
      throw new Error('La imagen supera los 15 MB. Usa una versión más pequeña o enlázala por URL externa.')
    }

    const source = await loadImageSource(file)
    try {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Tu navegador no soporta compresión Canvas.')

      const tryFormat = (mime: 'image/webp' | 'image/jpeg', maxWidths: number[], qualities: number[], opaqueBg: boolean) => {
        for (const maxW of maxWidths) {
          const scale = Math.min(1, maxW / Math.max(source.width, source.height))
          const w = Math.max(1, Math.round(source.width * scale))
          const h = Math.max(1, Math.round(source.height * scale))
          canvas.width = w
          canvas.height = h
          ctx.clearRect(0, 0, w, h)
          if (opaqueBg) {
            ctx.fillStyle = '#0b2855'
            ctx.fillRect(0, 0, w, h)
          }
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          source.draw(ctx, w, h)

          for (const q of qualities) {
            const candidate = canvas.toDataURL(mime, q)
            if (!candidate.startsWith(`data:${mime};base64,`)) {
              return null // Navegador no soporta este formato en canvas.toDataURL
            }
            if (candidate.length <= TARGET_HERO_DATA_URL_CHARS) {
              return {
                dataUrl: candidate,
                width: w,
                height: h,
                mime,
                originalBytes: file.size,
                finalBytes: estimateDataUrlBytes(candidate)
              }
            }
          }
        }
        return null
      }

      const webpResult = tryFormat('image/webp', [720, 600, 480, 400, 340, 280], [0.8, 0.7, 0.58, 0.46, 0.36], false)
      if (webpResult) return webpResult

      const jpegResult = tryFormat('image/jpeg', [640, 520, 420, 340, 260], [0.78, 0.66, 0.54, 0.42, 0.32], true)
      if (jpegResult) return jpegResult

      throw new Error(
        'No se pudo comprimir por debajo de 26 KB manteniendo nitidez. Usa la opción "URL externa" (Cloudflare R2 o Cloudinary).'
      )
    } finally {
      source.cleanup()
    }
  }

  function syncHeroImageModeUI() {
    const imgCfg = state.sections.hero.image
    heroExternalBox.classList.toggle('hidden', imgCfg.mode !== 'external')
    heroUploadBox.classList.toggle('hidden', imgCfg.mode !== 'upload')
    heroLocalBox.classList.toggle('hidden', imgCfg.mode !== 'local')

    const hasUpload = Boolean(imgCfg.uploadDataUrl)
    heroClearUploadBtn.classList.toggle('hidden', !hasUpload)
    heroClearUploadBtn.classList.toggle('inline-flex', hasUpload)

    if (imgCfg.mode === 'external') {
      const raw = imgCfg.externalUrl.trim()
      if (!raw) {
        heroExternalStatus.textContent = 'Pega un enlace HTTPS directo a una imagen (.webp, .png o .jpg).'
        heroExternalStatus.className = 'text-xs text-copy'
      } else if (sanitizeExternalHttpsUrl(raw)) {
        heroExternalStatus.textContent = 'URL HTTPS válida · Comprobando vista previa...'
        heroExternalStatus.className = 'text-xs font-medium text-emerald-700'
      } else {
        heroExternalStatus.textContent = 'Debe ser una URL válida que empiece con https://'
        heroExternalStatus.className = 'text-xs font-medium text-red-700'
      }
    }

    if (imgCfg.mode === 'upload') {
      if (hasUpload) {
        const bytes = estimateDataUrlBytes(imgCfg.uploadDataUrl)
        const mimeMatch = /^data:image\/([a-z]+);base64,/.exec(imgCfg.uploadDataUrl)
        const fmt = (mimeMatch?.[1] || 'webp').toUpperCase()
        heroUploadStatus.textContent = `Imagen lista (${formatKb(bytes)} ${fmt} · ${imgCfg.uploadDataUrl.length.toLocaleString('es-PE')} caracteres en ConfigSitio). Pulsa "Guardar cambios" para publicarla.`
        heroUploadStatus.className = 'text-xs font-medium text-emerald-700'
      } else {
        heroUploadStatus.textContent = 'Aún no subes una imagen. Mientras esté vacía se mostrará la imagen local (Maya).'
        heroUploadStatus.className = 'text-xs text-copy'
      }
    }
  }

  function renderHeroImagePreview() {
    const imgCfg = state.sections.hero.image
    heroPreviewSlot.replaceChildren()

    const validExternal = imgCfg.mode === 'external' ? sanitizeExternalHttpsUrl(imgCfg.externalUrl) : ''
    const hasUpload = imgCfg.mode === 'upload' && Boolean(imgCfg.uploadDataUrl)
    const activeSrc = validExternal || (hasUpload ? imgCfg.uploadDataUrl : boot.localHeroImage.src)
    const isCustom = Boolean(validExternal || hasUpload)
    const isCover = isCustom && imgCfg.fit === 'cover'

    const art = el('div', 'hero-preview-art')
    const img = document.createElement('img')
    img.src = activeSrc
    img.alt = imgCfg.alt || 'Vista previa Hero'
    if (validExternal) {
      img.referrerPolicy = 'no-referrer'
      img.addEventListener('load', () => {
        if (state.sections.hero.image.externalUrl.trim() === imgCfg.externalUrl.trim()) {
          heroExternalStatus.textContent = `Imagen cargada correctamente (${img.naturalWidth}×${img.naturalHeight} px).`
          heroExternalStatus.className = 'text-xs font-medium text-emerald-700'
        }
      })
      img.addEventListener('error', () => {
        if (state.sections.hero.image.externalUrl.trim() === imgCfg.externalUrl.trim()) {
          heroExternalStatus.textContent =
            'No se pudo cargar esta URL. Verifica que el enlace sea público y apunte directo al archivo de imagen.'
          heroExternalStatus.className = 'text-xs font-medium text-red-700'
        }
      })
    }

    if (isCover) {
      const circle = el('div', 'hero-preview-circle')
      img.className = imgCfg.flipHorizontal ? 'hero-preview-cover hero-preview-flipped' : 'hero-preview-cover'
      circle.appendChild(img)
      art.appendChild(circle)
    } else {
      const clip = el('div', 'hero-preview-clip')
      const frame = el('span', 'hero-preview-frame')
      img.className = imgCfg.flipHorizontal ? 'hero-preview-cutout hero-preview-flipped' : 'hero-preview-cutout'
      frame.appendChild(img)
      clip.appendChild(frame)
      art.appendChild(clip)
    }

    heroPreviewSlot.appendChild(art)

    const sourceLabel = validExternal
      ? 'URL externa HTTPS (0 tráfico en Railway)'
      : hasUpload
        ? `Subida comprimida (${formatKb(estimateDataUrlBytes(imgCfg.uploadDataUrl))} · caché inmutable)`
        : 'Imagen local original (Maya AVIF/WebP)'
    const fitLabel = isCover ? 'Foto en círculo' : 'Recorte sobre círculo'
    heroPreviewCaption.textContent = `${sourceLabel} · ${fitLabel}${imgCfg.flipHorizontal ? ' · Volteada' : ''}`
  }

  heroFileInput.addEventListener('change', async () => {
    const file = heroFileInput.files?.[0]
    heroFileInput.value = ''
    if (!file) return

    heroUploadStatus.textContent = 'Comprimiendo imagen a WebP liviano...'
    heroUploadStatus.className = 'text-xs font-medium text-deep'

    try {
      const compressed = await compressHeroImageFile(file)
      const wasLocal = state.sections.hero.image.mode === 'local' && !state.sections.hero.image.uploadDataUrl
      state.sections.hero.image.mode = 'upload'
      state.sections.hero.image.uploadDataUrl = compressed.dataUrl
      if (wasLocal) {
        state.sections.hero.image.flipHorizontal = false
      }
      hydrateBoundInputs()
      syncHeroImageModeUI()
      renderHeroImagePreview()
      markDirty(true)
      heroUploadStatus.textContent = `Comprimida: ${formatKb(compressed.originalBytes)} → ${formatKb(compressed.finalBytes)} ${compressed.mime.replace('image/', '').toUpperCase()} (${compressed.width}×${compressed.height} px). Pulsa "Guardar cambios".`
      heroUploadStatus.className = 'text-xs font-medium text-emerald-700'
    } catch (err) {
      heroUploadStatus.textContent = err instanceof Error ? err.message : 'No se pudo procesar la imagen.'
      heroUploadStatus.className = 'text-xs font-medium text-red-700'
    }
  })

  heroClearUploadBtn.addEventListener('click', () => {
    state.sections.hero.image.uploadDataUrl = ''
    syncHeroImageModeUI()
    renderHeroImagePreview()
    markDirty(true)
  })

  // --- Benefits Dynamic Editor ---
  const benefitsListEl = document.getElementById('admin-benefits-list')!

  function renderBenefitsEditor() {
    benefitsListEl.replaceChildren()
    state.sections.benefits.items.forEach((item: BenefitItem, idx: number) => {
      const card = el('div', 'rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3')
      const head = el('div', 'flex flex-wrap items-center justify-between gap-2')
      head.appendChild(el('h4', 'font-bold text-ink text-sm', `Tarjeta #${idx + 1}: ${item.title}`))

      const iconSelect = el('select', 'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs')
      iconSelect.setAttribute('aria-label', `Ícono de beneficio ${idx + 1}`)
      for (const ic of BENEFIT_ICONS) {
        const opt = document.createElement('option')
        opt.value = ic
        opt.textContent =
          ic === 'messages'
            ? 'Ícono: Comunicación'
            : ic === 'briefcase'
              ? 'Ícono: Ventas'
              : ic === 'sprout'
                ? 'Ícono: Crecimiento'
                : 'Ícono: Ingresos'
        opt.selected = item.icon === ic
        iconSelect.appendChild(opt)
      }
      iconSelect.addEventListener('change', () => {
        item.icon = iconSelect.value as BenefitItem['icon']
        markDirty(true)
      })
      head.appendChild(iconSelect)
      card.appendChild(head)

      const grid = el('div', 'grid gap-3 sm:grid-cols-2')
      const titleWrap = el('div')
      const titleLbl = el('label', 'block text-xs font-semibold text-copy', 'Título')
      const titleIn = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      titleIn.type = 'text'
      titleIn.value = item.title
      titleIn.addEventListener('input', () => {
        item.title = titleIn.value
        head.querySelector('h4')!.textContent = `Tarjeta #${idx + 1}: ${item.title}`
        markDirty(true)
      })
      titleWrap.append(titleLbl, titleIn)

      const textWrap = el('div')
      const textLbl = el('label', 'block text-xs font-semibold text-copy', 'Texto corto de tarjeta')
      const textIn = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      textIn.type = 'text'
      textIn.value = item.text
      textIn.addEventListener('input', () => {
        item.text = textIn.value
        markDirty(true)
      })
      textWrap.append(textLbl, textIn)
      grid.append(titleWrap, textWrap)
      card.appendChild(grid)

      const sumWrap = el('div')
      const sumLbl = el('label', 'block text-xs font-semibold text-copy', 'Resumen en el modal')
      const sumIn = el('textarea', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      sumIn.rows = 2
      sumIn.value = item.summary
      sumIn.addEventListener('input', () => {
        item.summary = sumIn.value
        markDirty(true)
      })
      sumWrap.append(sumLbl, sumIn)
      card.appendChild(sumWrap)

      const ptsWrap = el('div')
      const ptsLbl = el('label', 'block text-xs font-semibold text-copy', 'Lista de puntos del modal (uno por línea)')
      const ptsIn = el('textarea', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      ptsIn.rows = 3
      ptsIn.value = item.points.join('\n')
      ptsIn.addEventListener('input', () => {
        item.points = ptsIn.value
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
        markDirty(true)
      })
      ptsWrap.append(ptsLbl, ptsIn)
      card.appendChild(ptsWrap)

      benefitsListEl.appendChild(card)
    })
  }

  // --- Dynamic Form Fields Builder & Live Preview ---
  const fieldsContainer = document.getElementById('admin-fields-list')!
  const addFieldBtn = document.getElementById('admin-add-field-btn') as HTMLButtonElement
  const sheetsColsSlot = document.getElementById('admin-sheets-columns')!
  const formPreviewSlot = document.getElementById('admin-form-preview')!

  function renderSheetsColumnsPreview() {
    sheetsColsSlot.replaceChildren()
    const baseCols = ['ID', 'Código de formulario', 'Fecha', 'Hora', 'Privacidad']
    for (const col of baseCols) {
      sheetsColsSlot.appendChild(
        el('span', 'rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700', col)
      )
    }
    for (const field of state.form.fields) {
      if (!field.enabled) continue
      sheetsColsSlot.appendChild(
        el(
          'span',
          'rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-deep',
          field.label || field.id
        )
      )
    }
  }

  function renderFormPreview() {
    renderSheetsColumnsPreview()
    formPreviewSlot.replaceChildren()

    const card = el('div', 'rounded-2xl border border-[#c9dce8] bg-white p-5 shadow-sm space-y-3.5')
    card.appendChild(el('h4', 'font-display text-lg font-bold text-ink', state.form.cardTitle))
    card.appendChild(el('p', 'text-xs text-copy -mt-2', state.form.cardSubtitle))

    for (const field of state.form.fields) {
      if (!field.enabled) continue
      const row = el('div', 'space-y-1')
      if (field.type === 'checkbox') {
        const line = el('div', 'flex items-center gap-2 text-xs text-ink font-medium')
        const cb = document.createElement('input')
        cb.type = 'checkbox'
        cb.disabled = true
        cb.className = 'size-4 accent-deep'
        line.append(cb, document.createTextNode(field.label + (field.required ? ' *' : ' (opcional)')))
        row.appendChild(line)
      } else {
        const lbl = el('div', 'text-xs font-semibold text-ink')
        lbl.appendChild(document.createTextNode(field.label))
        if (field.required) {
          lbl.appendChild(el('span', 'text-deep', ' *'))
        } else {
          lbl.appendChild(el('span', 'font-normal text-copy', ' (opcional)'))
        }
        row.appendChild(lbl)

        if (field.type === 'select') {
          const sel = el('select', 'w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600')
          sel.disabled = true
          const first = document.createElement('option')
          first.textContent = field.placeholder || 'Selecciona una opción...'
          sel.appendChild(first)
          for (const optText of field.options ?? []) {
            const opt = document.createElement('option')
            opt.textContent = optText
            sel.appendChild(opt)
          }
          row.appendChild(sel)
        } else if (field.type === 'textarea') {
          const ta = el('textarea', 'w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-500')
          ta.rows = 2
          ta.disabled = true
          ta.placeholder = field.placeholder
          row.appendChild(ta)
        } else {
          const inp = el('input', 'w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-500')
          inp.type = 'text'
          inp.disabled = true
          inp.placeholder = field.placeholder
          row.appendChild(inp)
        }
      }
      if (field.hint) row.appendChild(el('p', 'text-[11px] text-slate-500', field.hint))
      card.appendChild(row)
    }

    const fakeBtn = el(
      'div',
      'mt-2 rounded-full bg-ink px-4 py-2.5 text-center font-display text-xs font-bold text-white',
      state.form.submitLabel
    )
    card.appendChild(fakeBtn)
    formPreviewSlot.appendChild(card)
  }

  function renderFieldsBuilder() {
    fieldsContainer.replaceChildren()

    state.form.fields.forEach((field: FormFieldConfig, index: number) => {
      const card = el(
        'div',
        `rounded-2xl border p-4 space-y-3 transition-colors ${
          field.enabled ? 'border-slate-300 bg-white' : 'border-dashed border-slate-300 bg-slate-100/75 opacity-80'
        }`
      )

      const topBar = el('div', 'flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5')
      const titleGroup = el('div', 'flex items-center gap-2 min-w-0')
      titleGroup.appendChild(
        el('span', 'inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-aqua', String(index + 1))
      )
      const cardHeading = el('strong', 'truncate text-sm font-bold text-ink', field.label || field.id)
      const typePill = el('span', 'rounded-md bg-mist px-2 py-0.5 text-[11px] font-semibold text-deep', FIELD_TYPE_LABELS[field.type])
      titleGroup.append(cardHeading, typePill)

      const actions = el('div', 'flex flex-wrap items-center gap-1.5')

      const upBtn = el('button', 'rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 disabled:opacity-40', '↑')
      upBtn.type = 'button'
      upBtn.setAttribute('aria-label', `Subir campo ${field.label}`)
      upBtn.disabled = index === 0
      upBtn.addEventListener('click', () => {
        if (index === 0) return
        const prev = state.form.fields[index - 1]
        state.form.fields[index - 1] = field
        state.form.fields[index] = prev
        markDirty(true)
        renderFieldsBuilder()
        renderFormPreview()
      })

      const downBtn = el('button', 'rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 disabled:opacity-40', '↓')
      downBtn.type = 'button'
      downBtn.setAttribute('aria-label', `Bajar campo ${field.label}`)
      downBtn.disabled = index === state.form.fields.length - 1
      downBtn.addEventListener('click', () => {
        if (index >= state.form.fields.length - 1) return
        const next = state.form.fields[index + 1]
        state.form.fields[index + 1] = field
        state.form.fields[index] = next
        markDirty(true)
        renderFieldsBuilder()
        renderFormPreview()
      })

      const toggleBtn = el(
        'button',
        `rounded-lg border px-2.5 py-1 text-xs font-semibold ${
          field.enabled
            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            : 'border-slate-300 bg-slate-200 text-slate-700 hover:bg-slate-300'
        }`,
        field.enabled ? 'Activo' : 'Oculto'
      )
      toggleBtn.type = 'button'
      toggleBtn.addEventListener('click', () => {
        const enabledCount = state.form.fields.filter((f) => f.enabled).length
        if (field.enabled && enabledCount <= 1) {
          showToast('warn', 'Se requiere al menos 1 campo', 'El formulario debe mantener al menos un campo activo.')
          return
        }
        field.enabled = !field.enabled
        markDirty(true)
        renderFieldsBuilder()
        renderFormPreview()
      })

      const delBtn = el('button', 'rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40', 'Eliminar')
      delBtn.type = 'button'
      delBtn.disabled = state.form.fields.length <= 1
      delBtn.addEventListener('click', () => {
        askConfirm(
          `¿Eliminar "${field.label}"?`,
          'Esto quitará el campo del formulario (las postulaciones ya guardadas en Google Sheets no se borran).',
          () => {
            state.form.fields.splice(index, 1)
            if (!state.form.fields.some((f) => f.enabled) && state.form.fields[0]) {
              state.form.fields[0].enabled = true
            }
            markDirty(true)
            renderFieldsBuilder()
            renderFormPreview()
          }
        )
      })

      actions.append(upBtn, downBtn, toggleBtn, delBtn)
      topBar.append(titleGroup, actions)
      card.appendChild(topBar)

      // Row 1: Label, Type, Icon, Required
      const row1 = el('div', 'grid gap-3 sm:grid-cols-2 lg:grid-cols-4')

      const lblWrap = el('div', 'sm:col-span-2 lg:col-span-1')
      lblWrap.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Etiqueta visible (y columna Sheets)'))
      const lblInput = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      lblInput.type = 'text'
      lblInput.value = field.label
      lblInput.addEventListener('input', () => {
        field.label = lblInput.value
        cardHeading.textContent = field.label || field.id
        markDirty(true)
        renderFormPreview()
      })
      lblWrap.appendChild(lblInput)

      const typeWrap = el('div')
      typeWrap.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Tipo de campo'))
      const typeSel = el('select', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      for (const t of FIELD_TYPES) {
        const opt = document.createElement('option')
        opt.value = t
        opt.textContent = FIELD_TYPE_LABELS[t]
        opt.selected = field.type === t
        typeSel.appendChild(opt)
      }
      typeSel.addEventListener('change', () => {
        field.type = typeSel.value as FieldType
        if (field.type === 'select' && (!field.options || field.options.length === 0)) {
          field.options = ['Mañana', 'Tarde', 'Noche']
        }
        if (field.type === 'number') {
          field.min ??= 0
          field.max ??= 999
        }
        markDirty(true)
        renderFieldsBuilder()
        renderFormPreview()
      })
      typeWrap.appendChild(typeSel)

      const iconWrap = el('div')
      iconWrap.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Ícono'))
      const iconSel = el('select', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      for (const ic of FIELD_ICONS) {
        const opt = document.createElement('option')
        opt.value = ic
        opt.textContent = FIELD_ICON_LABELS[ic]
        opt.selected = field.icon === ic
        iconSel.appendChild(opt)
      }
      iconSel.addEventListener('change', () => {
        field.icon = iconSel.value as FieldIconKey
        markDirty(true)
      })
      iconWrap.appendChild(iconSel)

      const reqWrap = el('div', 'flex items-end pb-2')
      const reqLabel = el('label', 'inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink')
      const reqCheck = document.createElement('input')
      reqCheck.type = 'checkbox'
      reqCheck.checked = field.required
      reqCheck.className = 'size-4 accent-deep'
      reqCheck.addEventListener('change', () => {
        field.required = reqCheck.checked
        markDirty(true)
        renderFormPreview()
      })
      reqLabel.append(reqCheck, document.createTextNode('Campo obligatorio'))
      reqWrap.appendChild(reqLabel)

      row1.append(lblWrap, typeWrap, iconWrap, reqWrap)
      card.appendChild(row1)

      // Row 2: Placeholder, Hint, ID
      const row2 = el('div', 'grid gap-3 sm:grid-cols-3')
      const phWrap = el('div')
      phWrap.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Placeholder / ejemplo'))
      const phInput = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      phInput.type = 'text'
      phInput.value = field.placeholder
      phInput.addEventListener('input', () => {
        field.placeholder = phInput.value
        markDirty(true)
        renderFormPreview()
      })
      phWrap.appendChild(phInput)

      const hintWrap = el('div')
      hintWrap.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Texto de ayuda'))
      const hintInput = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
      hintInput.type = 'text'
      hintInput.value = field.hint
      hintInput.addEventListener('input', () => {
        field.hint = hintInput.value
        markDirty(true)
        renderFormPreview()
      })
      hintWrap.appendChild(hintInput)

      const idWrap = el('div')
      idWrap.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Clave técnica (ID)'))
      const idInput = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs')
      idInput.type = 'text'
      idInput.value = field.id
      idInput.addEventListener('input', () => {
        field.id = idInput.value.replace(/[^a-zA-Z0-9_]/g, '')
        markDirty(true)
      })
      idWrap.appendChild(idInput)

      row2.append(phWrap, hintWrap, idWrap)
      card.appendChild(row2)

      // Conditional Row 3: Select options OR Number min/max OR Text lengths
      if (field.type === 'select') {
        const optWrap = el('div')
        optWrap.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Opciones de la lista (una por línea)'))
        const optTa = el('textarea', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
        optTa.rows = 3
        optTa.value = (field.options ?? []).join('\n')
        optTa.addEventListener('input', () => {
          field.options = optTa.value
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
          markDirty(true)
          renderFormPreview()
        })
        optWrap.appendChild(optTa)
        card.appendChild(optWrap)
      } else if (field.type === 'number') {
        const numRow = el('div', 'grid gap-3 sm:grid-cols-3')
        const minW = el('div')
        minW.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Valor mínimo'))
        const minIn = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
        minIn.type = 'number'
        minIn.value = field.min !== undefined ? String(field.min) : ''
        minIn.addEventListener('input', () => {
          field.min = minIn.value === '' ? undefined : Number(minIn.value)
          markDirty(true)
        })
        minW.appendChild(minIn)

        const maxW = el('div')
        maxW.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Valor máximo'))
        const maxIn = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
        maxIn.type = 'number'
        maxIn.value = field.max !== undefined ? String(field.max) : ''
        maxIn.addEventListener('input', () => {
          field.max = maxIn.value === '' ? undefined : Number(maxIn.value)
          markDirty(true)
        })
        maxW.appendChild(maxIn)

        const errW = el('div')
        errW.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Mensaje de error'))
        const errIn = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
        errIn.type = 'text'
        errIn.value = field.errorMessage ?? ''
        errIn.addEventListener('input', () => {
          field.errorMessage = errIn.value
          markDirty(true)
        })
        errW.appendChild(errIn)

        numRow.append(minW, maxW, errW)
        card.appendChild(numRow)
      } else if (field.type !== 'checkbox') {
        const txtRow = el('div', 'grid gap-3 sm:grid-cols-3')
        const minLenW = el('div')
        minLenW.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Mín. caracteres'))
        const minLenIn = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
        minLenIn.type = 'number'
        minLenIn.min = '0'
        minLenIn.value = field.minLength !== undefined ? String(field.minLength) : ''
        minLenIn.addEventListener('input', () => {
          field.minLength = minLenIn.value === '' ? undefined : Number(minLenIn.value)
          markDirty(true)
        })
        minLenW.appendChild(minLenIn)

        const maxLenW = el('div')
        maxLenW.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Máx. caracteres'))
        const maxLenIn = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
        maxLenIn.type = 'number'
        maxLenIn.min = '1'
        maxLenIn.value = field.maxLength !== undefined ? String(field.maxLength) : ''
        maxLenIn.addEventListener('input', () => {
          field.maxLength = maxLenIn.value === '' ? undefined : Number(maxLenIn.value)
          markDirty(true)
        })
        maxLenW.appendChild(maxLenIn)

        const errW = el('div')
        errW.appendChild(el('label', 'block text-xs font-semibold text-copy', 'Mensaje de error (opcional)'))
        const errIn = el('input', 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm')
        errIn.type = 'text'
        errIn.value = field.errorMessage ?? ''
        errIn.addEventListener('input', () => {
          field.errorMessage = errIn.value
          markDirty(true)
        })
        errW.appendChild(errIn)

        txtRow.append(minLenW, maxLenW, errW)
        card.appendChild(txtRow)
      }

      fieldsContainer.appendChild(card)
    })
  }

  addFieldBtn.addEventListener('click', () => {
    const idx = state.form.fields.length + 1
    state.form.fields.push({
      id: `campoExtra${idx}`,
      label: `Nuevo campo ${idx}`,
      type: 'text',
      icon: 'text',
      required: false,
      enabled: true,
      placeholder: 'Escribe aquí...',
      hint: '',
      autocomplete: 'off',
      maxLength: 120
    })
    markDirty(true)
    renderFieldsBuilder()
    renderFormPreview()
  })

  // --- Save & Reset ---
  saveBtn.addEventListener('click', async () => {
    if (saveBtn.disabled) return
    if (state.video.mode === 'embed' && state.video.embedUrl.trim() && !parseEmbedVideoUrl(state.video.embedUrl)) {
      showToast('err', 'URL de video incrustado inválida', 'Usa un enlace válido de YouTube, YouTube Shorts o Vimeo antes de guardar.')
      selectTab(tabs[0], true)
      return
    }

    const orig = saveBtn.textContent || 'Guardar cambios'
    saveBtn.disabled = true
    saveBtn.textContent = 'Guardando...'

    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(state)
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        config?: SiteConfig
        syncedToSheets?: boolean
        unchanged?: boolean
        warning?: string
        message?: string
        diagnostics?: AdminBootPayload['diagnostics']
      }

      if (res.status === 401) {
        window.location.assign('/admin/login')
        return
      }
      if (!res.ok || !data.ok || !data.config) {
        showToast('err', 'No se pudo guardar', data.message || 'Error al guardar la configuración.')
        return
      }

      state = structuredClone(data.config)
      hydrateBoundInputs()
      syncVideoModeUI()
      renderVideoPreview()
      syncHeroImageModeUI()
      renderHeroImagePreview()
      renderBenefitsEditor()
      renderFieldsBuilder()
      renderFormPreview()
      markDirty(false)
      if (data.diagnostics) updateSyncStatus(data.diagnostics)

      if (data.unchanged) {
        showToast(
          'ok',
          'Sin cambios nuevos',
          'La configuración ya estaba al día (no fue necesario reescribir en Google Sheets).'
        )
      } else if (data.syncedToSheets) {
        showToast(
          'ok',
          'Cambios guardados en la web y en Google Sheets',
          'Ya puedes ver los cambios en vivo en la landing y en la pestaña ConfigSitio de tu hoja.'
        )
      } else {
        showToast(
          'warn',
          'Cambios aplicados en vivo en la web',
          data.warning || 'Guardado localmente.'
        )
      }
    } catch {
      showToast('err', 'Sin conexión', 'No pudimos conectar con el servidor.')
    } finally {
      saveBtn.disabled = false
      saveBtn.textContent = orig
    }
  })

  resetBtn.addEventListener('click', () => {
    askConfirm(
      '¿Restaurar configuración original?',
      'Esto devolverá todos los textos, el video local y los 5 campos originales del formulario.',
      async () => {
        resetBtn.disabled = true
        try {
          const res = await fetch('/api/admin/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ action: 'reset' })
          })
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean
            config?: SiteConfig
            syncedToSheets?: boolean
            warning?: string
            diagnostics?: AdminBootPayload['diagnostics']
          }
          if (res.status === 401) {
            window.location.assign('/admin/login')
            return
          }
          if (data.ok && data.config) {
            state = structuredClone(data.config)
            hydrateBoundInputs()
            syncVideoModeUI()
            renderVideoPreview()
            syncHeroImageModeUI()
            renderHeroImagePreview()
            renderBenefitsEditor()
            renderFieldsBuilder()
            renderFormPreview()
            markDirty(false)
            if (data.diagnostics) updateSyncStatus(data.diagnostics)
            showToast(
              data.syncedToSheets ? 'ok' : 'warn',
              'Valores originales restaurados',
              data.syncedToSheets
                ? 'Sincronizado en la landing y en Google Sheets (ConfigSitio).'
                : data.warning || 'Restaurado localmente.'
            )
          }
        } finally {
          resetBtn.disabled = false
        }
      }
    )
  })

  // --- Security / Password Change Tab ---
  const pwdForm = document.getElementById('admin-password-form') as HTMLFormElement | null
  const currentPwdInput = document.getElementById('sec-current-password') as HTMLInputElement | null
  const newPwdInput = document.getElementById('sec-new-password') as HTMLInputElement | null
  const pwdSubmitBtn = document.getElementById('sec-pwd-submit') as HTMLButtonElement | null
  const pwdFeedback = document.getElementById('sec-pwd-feedback')
  const secStatusUser = document.getElementById('sec-status-user')
  const secStatusSource = document.getElementById('sec-status-source')
  const secStatusUpdated = document.getElementById('sec-status-updated')

  const AUTH_SOURCE_LABELS: Record<AdminAuthStatusPayload['source'], string> = {
    'sheets-webhook': 'Google Sheets · ConfigSitio (scrypt)',
    'sheets-api': 'Google Sheets API · ConfigSitio (scrypt)',
    'local-file': 'Archivo local (.data/admin-auth.json)',
    'env-hash': 'Variable de entorno (ADMIN_PASSWORD_HASH)',
    'env-plain': 'Variable de entorno (ADMIN_PASSWORD)',
    'dev-default': 'Clave local de prueba (admin1234)',
    unconfigured: 'No configurado'
  }

  function renderAuthStatus(status: AdminAuthStatusPayload) {
    if (secStatusUser) secStatusUser.textContent = status.expectedUser
    if (secStatusSource) secStatusSource.textContent = AUTH_SOURCE_LABELS[status.source] || status.source
    if (secStatusUpdated) {
      if (!status.updatedAt) {
        secStatusUpdated.textContent = 'Sin cambios desde el panel'
      } else {
        const dt = new Date(status.updatedAt)
        secStatusUpdated.textContent = Number.isNaN(dt.getTime())
          ? status.updatedAt
          : dt.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
      }
    }
  }

  function showPwdFeedback(kind: 'ok' | 'warn' | 'err', message: string) {
    if (!pwdFeedback) return
    pwdFeedback.classList.remove(
      'hidden',
      'border-emerald-300',
      'bg-emerald-50',
      'text-emerald-950',
      'border-amber-300',
      'bg-amber-50',
      'text-amber-950',
      'border-red-300',
      'bg-red-50',
      'text-red-950'
    )
    if (kind === 'ok') pwdFeedback.classList.add('border-emerald-300', 'bg-emerald-50', 'text-emerald-950')
    else if (kind === 'warn') pwdFeedback.classList.add('border-amber-300', 'bg-amber-50', 'text-amber-950')
    else pwdFeedback.classList.add('border-red-300', 'bg-red-50', 'text-red-950')
    pwdFeedback.textContent = message
  }

  // Sync aria-invalid & aria-describedby with :user-invalid (validate-input-after-interaction)
  function syncPwdAria(input: HTMLInputElement) {
    const invalid = input.matches(':user-invalid')
    input.setAttribute('aria-invalid', invalid ? 'true' : 'false')
    const errorId = input.dataset.error
    if (!errorId) return
    const ids = (input.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId)
    if (invalid) ids.push(errorId)
    if (ids.length) input.setAttribute('aria-describedby', ids.join(' '))
    else input.removeAttribute('aria-describedby')
  }

  if (pwdForm) {
    const pwdInputs = Array.from(pwdForm.querySelectorAll<HTMLInputElement>('.pwd-input'))
    for (const input of pwdInputs) {
      input.addEventListener('blur', () => syncPwdAria(input))
      input.addEventListener('input', () => syncPwdAria(input))
      input.addEventListener('invalid', () => syncPwdAria(input))
    }

    pwdForm.querySelectorAll<HTMLButtonElement>('[data-toggle-pwd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.togglePwd
        const target = targetId ? (document.getElementById(targetId) as HTMLInputElement | null) : null
        if (!target) return
        const show = target.type === 'password'
        target.type = show ? 'text' : 'password'
        btn.setAttribute('aria-pressed', String(show))
        btn.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña')
        btn.querySelector('[data-eye-show]')?.classList.toggle('hidden', show)
        btn.querySelector('[data-eye-hide]')?.classList.toggle('hidden', !show)
      })
    })

    pwdForm.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (!currentPwdInput || !newPwdInput || !pwdSubmitBtn) return
      if (!pwdForm.reportValidity()) {
        for (const input of pwdInputs) syncPwdAria(input)
        return
      }

      pwdSubmitBtn.disabled = true
      const origLabel = pwdSubmitBtn.textContent
      pwdSubmitBtn.textContent = 'Actualizando...'

      try {
        const res = await fetch('/api/admin/password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            currentPassword: currentPwdInput.value,
            newPassword: newPwdInput.value
          })
        })
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean
          message?: string
          syncedToSheets?: boolean
          warning?: string
          authStatus?: AdminAuthStatusPayload
        }

        if (res.status === 401) {
          window.location.assign('/admin/login')
          return
        }
        if (!res.ok || !data.ok) {
          showPwdFeedback('err', data.message || 'No se pudo actualizar la contraseña.')
          return
        }

        pwdForm.reset()
        setTimeout(() => {
          for (const input of pwdInputs) syncPwdAria(input)
        }, 0)

        if (data.authStatus) renderAuthStatus(data.authStatus)

        if (data.syncedToSheets) {
          showPwdFeedback(
            'ok',
            'Contraseña actualizada y guardada encriptada (scrypt) en Google Sheets (ConfigSitio). Las demás sesiones activas quedaron cerradas.'
          )
        } else {
          showPwdFeedback('warn', data.warning || data.message || 'Contraseña actualizada localmente.')
        }
      } catch {
        showPwdFeedback('err', 'No pudimos conectar con el servidor.')
      } finally {
        pwdSubmitBtn.disabled = false
        pwdSubmitBtn.textContent = origLabel
      }
    })
  }

  // Initial paint
  // Accessible Expand/Collapse All for sections accordion (follows modern-web-guidance `accordion`)
  const sectionsAccordion = document.getElementById('admin-sections-accordion')
  const toggleAllSectionsBtn = document.getElementById('admin-sections-toggle-all') as HTMLButtonElement | null
  if (sectionsAccordion && toggleAllSectionsBtn) {
    const getItems = () =>
      Array.from(sectionsAccordion.querySelectorAll<HTMLDetailsElement>(':scope > details'))

    const syncToggleAllState = () => {
      const items = getItems()
      const allOpen = items.length > 0 && items.every((item) => item.open)
      toggleAllSectionsBtn.setAttribute('aria-expanded', String(allOpen))
    }

    const toggleAll = () => {
      const expand = toggleAllSectionsBtn.getAttribute('aria-expanded') !== 'true'
      for (const item of getItems()) {
        item.open = expand
      }
      syncToggleAllState()
    }

    if (Object.hasOwn(HTMLButtonElement.prototype, 'commandForElement')) {
      sectionsAccordion.addEventListener(
        'command',
        (event) => {
          const cmdEvent = event as Event & { command?: string }
          if (cmdEvent.command !== '--toggle-all') return
          toggleAll()
        },
        { capture: true }
      )
    } else {
      toggleAllSectionsBtn.addEventListener('click', toggleAll)
    }

    sectionsAccordion.addEventListener(
      'toggle',
      (event) => {
        if ((event.target as Element | null)?.matches('#admin-sections-accordion > details')) {
          syncToggleAllState()
        }
      },
      { capture: true }
    )

    syncToggleAllState()
  }

  const logoutForm = document.getElementById('admin-logout-form') as HTMLFormElement | null
  logoutForm?.addEventListener('submit', async (event) => {
    event.preventDefault()
    try {
      await fetch(logoutForm.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}'
      })
    } finally {
      window.location.assign('/admin/login')
    }
  })

  updateSyncStatus(boot.diagnostics)
  renderAuthStatus(boot.authStatus)
  hydrateBoundInputs()
  syncVideoModeUI()
  renderVideoPreview()
  syncHeroImageModeUI()
  renderHeroImagePreview()
  renderBenefitsEditor()
  renderFieldsBuilder()
  renderFormPreview()
}
