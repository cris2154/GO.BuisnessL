export type VideoMode = 'local' | 'external-file' | 'embed'
export type VideoAspectRatio = '9/16' | '16/9'
export type HeroImageMode = 'local' | 'external' | 'upload'
export type HeroImageFit = 'cutout' | 'cover'

export const MAX_HERO_UPLOAD_DATA_URL_CHARS = 38_000

export type FieldType = 'text' | 'number' | 'tel' | 'email' | 'select' | 'textarea' | 'checkbox'

export type FieldIconKey =
  | 'user'
  | 'cake'
  | 'phone'
  | 'pin'
  | 'school'
  | 'mail'
  | 'text'
  | 'list'
  | 'check'
  | 'briefcase'
  | 'hash'

export type BenefitIconKey = 'messages' | 'briefcase' | 'sprout' | 'wallet'

export interface FormFieldConfig {
  id: string
  label: string
  type: FieldType
  icon: FieldIconKey
  required: boolean
  enabled: boolean
  placeholder: string
  hint: string
  autocomplete: string
  minLength?: number
  maxLength?: number
  min?: number
  max?: number
  pattern?: string
  options?: string[]
  errorMessage?: string
}

export interface VideoConfig {
  mode: VideoMode
  externalMp4Url: string
  externalWebmUrl: string
  externalVttUrl: string
  embedUrl: string
  durationLabel: string
  autoOpen: boolean
  heroButtonLabel: string
  aspectRatio: VideoAspectRatio
}

export interface HeroImageConfig {
  mode: HeroImageMode
  externalUrl: string
  uploadDataUrl: string
  alt: string
  fit: HeroImageFit
  flipHorizontal: boolean
}

export interface HeroHighlight {
  title: string
  short: string
  detail: string
}

export interface OpportunityCard {
  title: string
  description: string
}

export interface BenefitItem {
  slug: string
  icon: BenefitIconKey
  title: string
  text: string
  summary: string
  points: string[]
}

export interface SiteConfig {
  version: number
  updatedAt: string
  seo: {
    title: string
    description: string
  }
  header: {
    opportunityLabel: string
    benefitsLabel: string
    ctaLabel: string
  }
  video: VideoConfig
  sections: {
    hero: {
      titleLine1: string
      titleLine2: string
      subtitle: string
      ctaLabel: string
      assurances: [string, string]
      highlights: [HeroHighlight, HeroHighlight, HeroHighlight]
      image: HeroImageConfig
    }
    opportunity: {
      kicker: string
      titlePrefix: string
      titleAccent: string
      description: string
      videoBadgePrefix: string
      videoCardTitle: string
      cards: [OpportunityCard, OpportunityCard]
    }
    benefits: {
      kicker: string
      title: string
      subtitle: string
      moreLabel: string
      dialogApplyLabel: string
      dialogCloseLabel: string
      items: BenefitItem[]
    }
    closing: {
      kicker: string
      titlePrefix: string
      titleAccent: string
      description: string
      ctaLabel: string
      videoButtonPrefix: string
    }
    footer: {
      description: string
      videoLinkPrefix: string
      exploreTitle: string
      formLinkLabel: string
      contactSectionTitle: string
      contactTitle: string
      contactText: string
      privacyTitle: string
      privacyText: string
      privacyLinkLabel: string
      copyright: string
      backToTopLabel: string
    }
  }
  form: {
    kicker: string
    titleMobile: string
    titleDesktop: string
    intro: string
    securityTitle: string
    securityText: string
    cardTitle: string
    cardSubtitle: string
    submitLabel: string
    privacyPrefix: string
    privacyLinkText: string
    privacySuffix: string
    successTitle: string
    successMessage: string
    successButtonLabel: string
    fields: FormFieldConfig[]
  }
}

export interface ResolvedVideoEmbed {
  kind: 'embed'
  provider: 'youtube' | 'vimeo'
  embedSrc: string
  watchUrl: string
  aspectRatio: VideoAspectRatio
  durationLabel: string
  autoOpen: boolean
}

export interface ResolvedVideoFile {
  kind: 'file'
  mp4: string
  webm: string | null
  vtt: string | null
  aspectRatio: VideoAspectRatio
  durationLabel: string
  autoOpen: boolean
  isExternal: boolean
}

export type ResolvedVideo = ResolvedVideoEmbed | ResolvedVideoFile

export const FIELD_TYPES: readonly FieldType[] = [
  'text',
  'number',
  'tel',
  'email',
  'select',
  'textarea',
  'checkbox'
]

export const FIELD_ICONS: readonly FieldIconKey[] = [
  'user',
  'cake',
  'phone',
  'pin',
  'school',
  'mail',
  'text',
  'list',
  'check',
  'briefcase',
  'hash'
]

export const BENEFIT_ICONS: readonly BenefitIconKey[] = ['messages', 'briefcase', 'sprout', 'wallet']

const RESERVED_FIELD_IDS = new Set([
  'submissionId',
  'website',
  'aceptaPrivacidad',
  'id',
  'fecha',
  'hora',
  'privacidad',
  'secret',
  'action'
])

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  version: 1,
  updatedAt: '2026-12-18T00:00:00.000Z',
  seo: {
    title: 'Ventas para estudiantes con horarios flexibles | GO.BUSINESS',
    description:
      '¿Estudias en una universidad o instituto? Postula al área comercial de GO.BUSINESS y gana experiencia en ventas con horarios flexibles y comisiones por resultados.'
  },
  header: {
    opportunityLabel: 'La oportunidad',
    benefitsLabel: 'Beneficios',
    ctaLabel: 'Postular'
  },
  video: {
    mode: 'local',
    externalMp4Url: '',
    externalWebmUrl: '',
    externalVttUrl: '',
    embedUrl: '',
    durationLabel: '0:27',
    autoOpen: true,
    heroButtonLabel: 'Ver video',
    aspectRatio: '9/16'
  },
  sections: {
    hero: {
      titleLine1: 'Estudia y',
      titleLine2: 'genera ingresos',
      subtitle: 'Gana experiencia en ventas sin dejar tus estudios.',
      ctaLabel: 'Quiero postular',
      assurances: ['Registro gratuito', 'Sin experiencia previa'],
      highlights: [
        {
          title: 'Comisiones por resultados',
          short: 'Gana comisiones',
          detail: 'Ingresos mientras estudias'
        },
        {
          title: 'Horarios flexibles',
          short: 'Horarios flexibles',
          detail: 'Adaptados a tus clases'
        },
        {
          title: 'Experiencia comercial',
          short: 'Trato con clientes',
          detail: 'Trato real con clientes'
        }
      ],
      image: {
        mode: 'local',
        externalUrl: '',
        uploadDataUrl: '',
        alt: '',
        fit: 'cutout',
        flipHorizontal: true
      }
    },
    opportunity: {
      kicker: 'La oportunidad',
      titlePrefix: 'Tus primeros pasos en el',
      titleAccent: 'área comercial',
      description:
        'Si estudias en una universidad o instituto, puedes empezar a ganar experiencia en ventas mientras sigues con tus clases.',
      videoBadgePrefix: 'Video',
      videoCardTitle: 'Conoce cómo funciona la oportunidad',
      cards: [
        {
          title: 'Trato con clientes',
          description:
            'Aprende a identificar qué necesita cada persona, presentar una propuesta y resolver sus dudas.'
        },
        {
          title: 'Horarios flexibles',
          description:
            'Organiza la actividad comercial en función de tus clases y tu tiempo de estudio.'
        }
      ]
    },
    benefits: {
      kicker: 'Beneficios',
      title: '¿Qué puedes desarrollar?',
      subtitle:
        'Habilidades comerciales y personales que potencian tu perfil profesional desde tus primeros ciclos.',
      moreLabel: 'Ver más',
      dialogApplyLabel: 'Quiero postular',
      dialogCloseLabel: 'Entendido',
      items: [
        {
          slug: 'comunicacion',
          icon: 'messages',
          title: 'Comunicación',
          text: 'Practica la escucha activa y aprende a explicar tus ideas con claridad.',
          summary:
            'En el área comercial de GO.BUSINESS entrenarás cómo conectar con distintos perfiles de clientes desde el primer contacto.',
          points: [
            'Aprende a escuchar necesidades reales antes de proponer una solución.',
            'Mejora tu claridad, seguridad y persuasión al hablar en público o uno a uno.',
            'Recibe retroalimentación constante para pulir tu discurso comercial.'
          ]
        },
        {
          slug: 'ventas',
          icon: 'briefcase',
          title: 'Experiencia en ventas',
          text: 'Gana práctica al presentar opciones y responder preguntas de clientes.',
          summary:
            'Adquiere experiencia real en gestión comercial sin esperar a terminar tus estudios ni necesitar experiencia previa.',
          points: [
            'Conoce el ciclo completo de atención, presentación de propuestas y cierre.',
            'Aprende a manejar objeciones y resolver dudas con argumentos claros.',
            'Suma experiencia comprobable en el área comercial para tu perfil profesional.'
          ]
        },
        {
          slug: 'crecimiento',
          icon: 'sprout',
          title: 'Crecimiento personal',
          text: 'Desarrolla confianza al hablar con personas nuevas y afrontar retos.',
          summary:
            'Formarás hábitos de disciplina, trabajo por objetivos y seguridad personal que te servirán en cualquier carrera.',
          points: [
            'Supera la timidez al interactuar diariamente con personas nuevas.',
            'Trabaja con metas claras y aprende a organizar tu tiempo junto a tus clases.',
            'Intégrate a un equipo dinámico que impulsa tu autonomía y liderazgo.'
          ]
        },
        {
          slug: 'ingresos',
          icon: 'wallet',
          title: 'Ingresos propios',
          text: 'Explora la posibilidad de generar ingresos mientras estudias.',
          summary:
            'Genera comisiones por resultados con horarios flexibles pensados para estudiantes de universidad o instituto.',
          points: [
            'Comisiones por resultados que recompensan tu dedicación y avance.',
            'Horarios adaptables para que no descuides tus cursos ni exámenes.',
            'Acompañamiento inicial gratuito para que empieces a producir desde temprano.'
          ]
        }
      ]
    },
    closing: {
      kicker: 'Tu momento',
      titlePrefix: 'Tu próxima oportunidad',
      titleAccent: 'puede comenzar aquí',
      description:
        'Desarrolla habilidades comerciales reales, genera ingresos propios y organiza tus horarios según tus clases.',
      ctaLabel: 'Postula ahora',
      videoButtonPrefix: 'Ver video'
    },
    footer: {
      description:
        'Una oportunidad en el área comercial para estudiantes que quieren aprender a vender y ganar experiencia.',
      videoLinkPrefix: 'Ver presentación',
      exploreTitle: 'Explora',
      formLinkLabel: 'Formulario de postulación',
      contactSectionTitle: 'Contacto y privacidad',
      contactTitle: 'Teléfono y WhatsApp',
      contactText: 'Contacto tras registrar tu postulación',
      privacyTitle: 'Privacidad de datos',
      privacyText: 'Tus datos se usan exclusivamente para esta convocatoria.',
      privacyLinkLabel: 'Política de privacidad',
      copyright: 'GO.BUSINESS · Área comercial',
      backToTopLabel: 'Volver al inicio'
    }
  },
  form: {
    kicker: 'Postulación',
    titleMobile: 'Postulación',
    titleDesktop: 'Da el siguiente paso',
    intro:
      'Déjanos tus datos y el equipo de selección de GO.BUSINESS te contactará por teléfono o WhatsApp.',
    securityTitle: 'Registro directo y seguro',
    securityText:
      'Tus datos se validan en el servidor y se utilizan únicamente para contactarte sobre esta convocatoria.',
    cardTitle: 'Completa tus datos',
    cardSubtitle: 'Te tomará menos de un minuto.',
    submitLabel: 'Enviar mis datos',
    privacyPrefix: 'Acepto la',
    privacyLinkText: 'Política de privacidad',
    privacySuffix:
      'y autorizo que GO.BUSINESS me contacte por teléfono o WhatsApp para esta convocatoria.',
    successTitle: '¡Postulación recibida!',
    successMessage: 'Gracias por postular. Pronto te contactaremos por teléfono o WhatsApp.',
    successButtonLabel: 'Entendido',
    fields: [
      {
        id: 'nombreCompleto',
        label: 'Nombre completo',
        type: 'text',
        icon: 'user',
        required: true,
        enabled: true,
        placeholder: 'Ej. Lucía Paredes',
        hint: 'Escribe tus nombres y apellidos completos.',
        autocomplete: 'name',
        minLength: 2,
        maxLength: 120,
        errorMessage: 'Escribe tu nombre completo (mínimo 2 caracteres).'
      },
      {
        id: 'edad',
        label: 'Edad (18 años a más)',
        type: 'number',
        icon: 'cake',
        required: true,
        enabled: true,
        placeholder: 'Ej. 21',
        hint: 'Solo números enteros, de 18 a 120 años.',
        autocomplete: 'off',
        min: 18,
        max: 120,
        maxLength: 3,
        errorMessage: 'Debes tener al menos 18 años. Ingresa una edad de 18 a 120 años.'
      },
      {
        id: 'celular',
        label: 'Celular o WhatsApp',
        type: 'tel',
        icon: 'phone',
        required: true,
        enabled: true,
        placeholder: 'Ej. 987654321 o +51987654321',
        hint: 'Solo números y opcional + al inicio para el código (ej. +51987654321).',
        autocomplete: 'tel',
        minLength: 9,
        maxLength: 16,
        pattern: '\\+?[0-9]{9,15}',
        errorMessage:
          'Ingresa de 9 a 15 dígitos (puedes incluir + al inicio para el código de país).'
      },
      {
        id: 'distrito',
        label: 'Distrito de residencia',
        type: 'text',
        icon: 'pin',
        required: true,
        enabled: true,
        placeholder: 'Ej. Surco',
        hint: 'Indica el distrito donde vives actualmente.',
        autocomplete: 'address-level2',
        minLength: 2,
        maxLength: 80,
        errorMessage: 'Escribe tu distrito de residencia.'
      },
      {
        id: 'institucionEducativa',
        label: 'Institución educativa',
        type: 'text',
        icon: 'school',
        required: false,
        enabled: true,
        placeholder: 'Ej. Instituto Central',
        hint: 'Opcional: universidad, instituto o centro de estudios.',
        autocomplete: 'organization',
        maxLength: 120,
        errorMessage: ''
      }
    ]
  }
}

export function cloneDefaultSiteConfig(): SiteConfig {
  return structuredClone(DEFAULT_SITE_CONFIG)
}

export function parseEmbedVideoUrl(
  rawUrl: string
): { provider: 'youtube' | 'vimeo'; embedSrc: string; watchUrl: string; suggestedAspect: VideoAspectRatio } | null {
  const value = String(rawUrl ?? '').trim()
  if (!value) return null
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
  const segments = parsed.pathname.split('/').filter(Boolean)

  // YouTube (watch, youtu.be, shorts, embed)
  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
    let videoId = ''
    let isShort = false

    if (host === 'youtu.be') {
      videoId = segments[0] ?? ''
    } else if (segments[0] === 'watch') {
      videoId = parsed.searchParams.get('v') ?? ''
    } else if (segments[0] === 'shorts' && segments[1]) {
      videoId = segments[1]
      isShort = true
    } else if (segments[0] === 'embed' && segments[1]) {
      videoId = segments[1]
    }

    if (/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return {
        provider: 'youtube',
        embedSrc: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&playsinline=1`,
        watchUrl: isShort
          ? `https://www.youtube.com/shorts/${videoId}`
          : `https://www.youtube.com/watch?v=${videoId}`,
        suggestedAspect: isShort ? '9/16' : '16/9'
      }
    }
    return null
  }

  // Vimeo (vimeo.com/123456, player.vimeo.com/video/123456)
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const idSegment =
      host === 'player.vimeo.com' && segments[0] === 'video'
        ? segments[1]
        : segments.find((part) => /^[0-9]{6,12}$/.test(part))
    if (idSegment && /^[0-9]{6,12}$/.test(idSegment)) {
      return {
        provider: 'vimeo',
        embedSrc: `https://player.vimeo.com/video/${idSegment}?dnt=1&title=0&byline=0&portrait=0`,
        watchUrl: `https://vimeo.com/${idSegment}`,
        suggestedAspect: '16/9'
      }
    }
    return null
  }

  return null
}

export function sanitizeExternalHttpsUrl(raw: unknown): string {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:') return ''
    return parsed.href.slice(0, 600)
  } catch {
    return ''
  }
}

export function sanitizeUploadedImageDataUrl(raw: unknown): string {
  const value = String(raw ?? '').trim()
  if (!value || value.length > MAX_HERO_UPLOAD_DATA_URL_CHARS) return ''
  if (!/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(value)) return ''
  return value
}

export function resolveVideoPlayback(
  video: VideoConfig,
  localFallback: { mp4: string; webm: string | null; vtt: string | null }
): ResolvedVideo {
  const durationLabel = video.durationLabel.trim() || '0:27'
  const aspectRatio: VideoAspectRatio = video.aspectRatio === '16/9' ? '16/9' : '9/16'

  if (video.mode === 'embed') {
    const embed = parseEmbedVideoUrl(video.embedUrl)
    if (embed) {
      return {
        kind: 'embed',
        provider: embed.provider,
        embedSrc: embed.embedSrc,
        watchUrl: embed.watchUrl,
        aspectRatio,
        durationLabel,
        autoOpen: Boolean(video.autoOpen)
      }
    }
  }

  if (video.mode === 'external-file') {
    const mp4 = sanitizeExternalHttpsUrl(video.externalMp4Url)
    const webm = sanitizeExternalHttpsUrl(video.externalWebmUrl) || null
    const vtt = sanitizeExternalHttpsUrl(video.externalVttUrl) || null
    if (mp4 || webm) {
      return {
        kind: 'file',
        mp4: mp4 || webm!,
        webm,
        vtt,
        aspectRatio,
        durationLabel,
        autoOpen: Boolean(video.autoOpen),
        isExternal: true
      }
    }
  }

  return {
    kind: 'file',
    mp4: localFallback.mp4,
    webm: localFallback.webm,
    vtt: localFallback.vtt,
    aspectRatio: '9/16',
    durationLabel,
    autoOpen: Boolean(video.autoOpen),
    isExternal: false
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function cleanText(value: unknown, fallback: string, maxLen: number, allowEmpty = false): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim().replace(/\s+/g, ' ').slice(0, maxLen)
  if (!trimmed && !allowEmpty) return fallback
  return trimmed
}

function cleanOptionalInt(value: unknown, minBound: number, maxBound: number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const num = Number(value)
  if (!Number.isFinite(num)) return undefined
  return Math.max(minBound, Math.min(maxBound, Math.trunc(num)))
}

function slugifyFieldId(raw: unknown, index: number): string {
  const base = String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)

  const candidate = base && /^[a-zA-Z]/.test(base) ? base : `campo_${index + 1}`
  if (RESERVED_FIELD_IDS.has(candidate)) {
    return `${candidate}_custom`
  }
  return candidate
}

function sanitizeSafePattern(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const pattern = raw.trim().slice(0, 120)
  if (!pattern) return undefined
  try {
    new RegExp(`^(?:${pattern})$`)
    return pattern
  } catch {
    return undefined
  }
}

function sanitizeFields(rawFields: unknown, fallback: FormFieldConfig[]): FormFieldConfig[] {
  if (!Array.isArray(rawFields) || rawFields.length === 0) {
    return structuredClone(fallback)
  }

  const usedIds = new Set<string>()
  const result: FormFieldConfig[] = []

  for (let i = 0; i < Math.min(rawFields.length, 20); i += 1) {
    const item = asRecord(rawFields[i])
    let id = slugifyFieldId(item.id || item.label, i)
    let suffix = 2
    while (usedIds.has(id) || RESERVED_FIELD_IDS.has(id)) {
      id = `${slugifyFieldId(item.id || item.label, i).slice(0, 34)}_${suffix++}`
    }
    usedIds.add(id)

    const type: FieldType = FIELD_TYPES.includes(item.type as FieldType)
      ? (item.type as FieldType)
      : 'text'
    const icon: FieldIconKey = FIELD_ICONS.includes(item.icon as FieldIconKey)
      ? (item.icon as FieldIconKey)
      : type === 'email'
        ? 'mail'
        : type === 'tel'
          ? 'phone'
          : type === 'number'
            ? 'hash'
            : type === 'select'
              ? 'list'
              : type === 'checkbox'
                ? 'check'
                : 'text'

    const options =
      type === 'select' && Array.isArray(item.options)
        ? item.options
            .map((opt) => cleanText(opt, '', 80, true))
            .filter(Boolean)
            .slice(0, 30)
        : type === 'select'
          ? ['Opción 1', 'Opción 2']
          : undefined

    const maxLength = cleanOptionalInt(item.maxLength, 1, type === 'textarea' ? 1000 : 250)
    const minLength = cleanOptionalInt(item.minLength, 0, maxLength ?? 250)
    const min = type === 'number' ? cleanOptionalInt(item.min, -999999, 999999) : undefined
    const max =
      type === 'number'
        ? cleanOptionalInt(item.max, min ?? -999999, 999999)
        : undefined

    result.push({
      id,
      label: cleanText(item.label, `Campo ${i + 1}`, 100),
      type,
      icon,
      required: Boolean(item.required),
      enabled: item.enabled === undefined ? true : Boolean(item.enabled),
      placeholder: cleanText(item.placeholder, '', 140, true),
      hint: cleanText(item.hint, '', 180, true),
      autocomplete: cleanText(item.autocomplete, 'off', 40, true) || 'off',
      ...(minLength !== undefined ? { minLength } : {}),
      ...(maxLength !== undefined ? { maxLength } : {}),
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
      ...(sanitizeSafePattern(item.pattern) ? { pattern: sanitizeSafePattern(item.pattern) } : {}),
      ...(options ? { options } : {}),
      ...(cleanText(item.errorMessage, '', 180, true)
        ? { errorMessage: cleanText(item.errorMessage, '', 180, true) }
        : {})
    })
  }

  if (!result.some((field) => field.enabled)) {
    result[0].enabled = true
  }

  return result
}

export function sanitizeSiteConfig(raw: unknown): SiteConfig {
  const base = cloneDefaultSiteConfig()
  const root = asRecord(raw)
  const seo = asRecord(root.seo)
  const header = asRecord(root.header)
  const video = asRecord(root.video)
  const sections = asRecord(root.sections)
  const hero = asRecord(sections.hero)
  const opportunity = asRecord(sections.opportunity)
  const benefits = asRecord(sections.benefits)
  const closing = asRecord(sections.closing)
  const footer = asRecord(sections.footer)
  const form = asRecord(root.form)

  const versionNum = Number(root.version)
  base.version = Number.isInteger(versionNum) && versionNum >= 1 ? versionNum : 1
  base.updatedAt =
    typeof root.updatedAt === 'string' && !Number.isNaN(Date.parse(root.updatedAt))
      ? root.updatedAt
      : new Date().toISOString()

  base.seo.title = cleanText(seo.title, base.seo.title, 120)
  base.seo.description = cleanText(seo.description, base.seo.description, 260)

  base.header.opportunityLabel = cleanText(header.opportunityLabel, base.header.opportunityLabel, 40)
  base.header.benefitsLabel = cleanText(header.benefitsLabel, base.header.benefitsLabel, 40)
  base.header.ctaLabel = cleanText(header.ctaLabel, base.header.ctaLabel, 30)

  const rawMode = video.mode
  base.video.mode =
    rawMode === 'local' || rawMode === 'external-file' || rawMode === 'embed' ? rawMode : 'local'
  base.video.externalMp4Url = sanitizeExternalHttpsUrl(video.externalMp4Url)
  base.video.externalWebmUrl = sanitizeExternalHttpsUrl(video.externalWebmUrl)
  base.video.externalVttUrl = sanitizeExternalHttpsUrl(video.externalVttUrl)
  const parsedEmbed = typeof video.embedUrl === 'string' ? parseEmbedVideoUrl(video.embedUrl) : null
  base.video.embedUrl = parsedEmbed ? String(video.embedUrl).trim().slice(0, 400) : ''
  base.video.durationLabel = cleanText(video.durationLabel, base.video.durationLabel, 16)
  base.video.autoOpen = video.autoOpen === undefined ? base.video.autoOpen : Boolean(video.autoOpen)
  base.video.heroButtonLabel = cleanText(video.heroButtonLabel, base.video.heroButtonLabel, 40)
  base.video.aspectRatio = video.aspectRatio === '16/9' ? '16/9' : '9/16'

  base.sections.hero.titleLine1 = cleanText(hero.titleLine1, base.sections.hero.titleLine1, 60)
  base.sections.hero.titleLine2 = cleanText(hero.titleLine2, base.sections.hero.titleLine2, 60)
  base.sections.hero.subtitle = cleanText(hero.subtitle, base.sections.hero.subtitle, 180)
  base.sections.hero.ctaLabel = cleanText(hero.ctaLabel, base.sections.hero.ctaLabel, 40)
  if (Array.isArray(hero.assurances)) {
    base.sections.hero.assurances = [
      cleanText(hero.assurances[0], base.sections.hero.assurances[0], 50),
      cleanText(hero.assurances[1], base.sections.hero.assurances[1], 50)
    ]
  }
  const rawHighlights = hero.highlights
  if (Array.isArray(rawHighlights)) {
    base.sections.hero.highlights = [0, 1, 2].map((idx) => {
      const item = asRecord(rawHighlights[idx])
      const def = base.sections.hero.highlights[idx]
      return {
        title: cleanText(item.title, def.title, 60),
        short: cleanText(item.short, def.short, 40),
        detail: cleanText(item.detail, def.detail, 80)
      }
    }) as [HeroHighlight, HeroHighlight, HeroHighlight]
  }
  const heroImg = asRecord(hero.image)
  const rawImgMode = heroImg.mode
  base.sections.hero.image.mode =
    rawImgMode === 'local' || rawImgMode === 'external' || rawImgMode === 'upload' ? rawImgMode : 'local'
  base.sections.hero.image.externalUrl = sanitizeExternalHttpsUrl(heroImg.externalUrl)
  // Solo persistimos el base64 comprimido cuando el modo activo es 'upload' para mantener ConfigSitio liviano.
  base.sections.hero.image.uploadDataUrl =
    base.sections.hero.image.mode === 'upload' ? sanitizeUploadedImageDataUrl(heroImg.uploadDataUrl) : ''
  base.sections.hero.image.alt = cleanText(heroImg.alt, '', 140, true)
  base.sections.hero.image.fit = heroImg.fit === 'cover' ? 'cover' : 'cutout'
  base.sections.hero.image.flipHorizontal =
    heroImg.flipHorizontal === undefined
      ? base.sections.hero.image.mode === 'local'
      : Boolean(heroImg.flipHorizontal)

  base.sections.opportunity.kicker = cleanText(opportunity.kicker, base.sections.opportunity.kicker, 40)
  base.sections.opportunity.titlePrefix = cleanText(
    opportunity.titlePrefix,
    base.sections.opportunity.titlePrefix,
    80
  )
  base.sections.opportunity.titleAccent = cleanText(
    opportunity.titleAccent,
    base.sections.opportunity.titleAccent,
    60
  )
  base.sections.opportunity.description = cleanText(
    opportunity.description,
    base.sections.opportunity.description,
    240
  )
  base.sections.opportunity.videoBadgePrefix = cleanText(
    opportunity.videoBadgePrefix,
    base.sections.opportunity.videoBadgePrefix,
    30
  )
  base.sections.opportunity.videoCardTitle = cleanText(
    opportunity.videoCardTitle,
    base.sections.opportunity.videoCardTitle,
    90
  )
  const rawOppCards = opportunity.cards
  if (Array.isArray(rawOppCards)) {
    base.sections.opportunity.cards = [0, 1].map((idx) => {
      const item = asRecord(rawOppCards[idx])
      const def = base.sections.opportunity.cards[idx]
      return {
        title: cleanText(item.title, def.title, 60),
        description: cleanText(item.description, def.description, 220)
      }
    }) as [OpportunityCard, OpportunityCard]
  }

  base.sections.benefits.kicker = cleanText(benefits.kicker, base.sections.benefits.kicker, 40)
  base.sections.benefits.title = cleanText(benefits.title, base.sections.benefits.title, 80)
  base.sections.benefits.subtitle = cleanText(benefits.subtitle, base.sections.benefits.subtitle, 220)
  base.sections.benefits.moreLabel = cleanText(benefits.moreLabel, base.sections.benefits.moreLabel, 30)
  base.sections.benefits.dialogApplyLabel = cleanText(
    benefits.dialogApplyLabel,
    base.sections.benefits.dialogApplyLabel,
    40
  )
  base.sections.benefits.dialogCloseLabel = cleanText(
    benefits.dialogCloseLabel,
    base.sections.benefits.dialogCloseLabel,
    30
  )
  if (Array.isArray(benefits.items) && benefits.items.length > 0) {
    base.sections.benefits.items = benefits.items.slice(0, 8).map((rawItem, idx) => {
      const item = asRecord(rawItem)
      const def = base.sections.benefits.items[idx] ?? base.sections.benefits.items[0]
      const icon: BenefitIconKey = BENEFIT_ICONS.includes(item.icon as BenefitIconKey)
        ? (item.icon as BenefitIconKey)
        : def.icon
      const points = Array.isArray(item.points)
        ? item.points
            .map((p) => cleanText(p, '', 200, true))
            .filter(Boolean)
            .slice(0, 6)
        : def.points
      return {
        slug: slugifyFieldId(item.slug || item.title, idx).toLowerCase(),
        icon,
        title: cleanText(item.title, def.title, 70),
        text: cleanText(item.text, def.text, 180),
        summary: cleanText(item.summary, def.summary, 320),
        points: points.length ? points : def.points
      }
    })
  }

  base.sections.closing.kicker = cleanText(closing.kicker, base.sections.closing.kicker, 40)
  base.sections.closing.titlePrefix = cleanText(closing.titlePrefix, base.sections.closing.titlePrefix, 80)
  base.sections.closing.titleAccent = cleanText(closing.titleAccent, base.sections.closing.titleAccent, 80)
  base.sections.closing.description = cleanText(closing.description, base.sections.closing.description, 240)
  base.sections.closing.ctaLabel = cleanText(closing.ctaLabel, base.sections.closing.ctaLabel, 40)
  base.sections.closing.videoButtonPrefix = cleanText(
    closing.videoButtonPrefix,
    base.sections.closing.videoButtonPrefix,
    40
  )

  base.sections.footer.description = cleanText(footer.description, base.sections.footer.description, 220)
  base.sections.footer.videoLinkPrefix = cleanText(
    footer.videoLinkPrefix,
    base.sections.footer.videoLinkPrefix,
    50
  )
  base.sections.footer.exploreTitle = cleanText(footer.exploreTitle, base.sections.footer.exploreTitle, 40)
  base.sections.footer.formLinkLabel = cleanText(footer.formLinkLabel, base.sections.footer.formLinkLabel, 60)
  base.sections.footer.contactSectionTitle = cleanText(
    footer.contactSectionTitle,
    base.sections.footer.contactSectionTitle,
    60
  )
  base.sections.footer.contactTitle = cleanText(footer.contactTitle, base.sections.footer.contactTitle, 60)
  base.sections.footer.contactText = cleanText(footer.contactText, base.sections.footer.contactText, 140)
  base.sections.footer.privacyTitle = cleanText(footer.privacyTitle, base.sections.footer.privacyTitle, 60)
  base.sections.footer.privacyText = cleanText(footer.privacyText, base.sections.footer.privacyText, 180)
  base.sections.footer.privacyLinkLabel = cleanText(
    footer.privacyLinkLabel,
    base.sections.footer.privacyLinkLabel,
    50
  )
  base.sections.footer.copyright = cleanText(footer.copyright, base.sections.footer.copyright, 80)
  base.sections.footer.backToTopLabel = cleanText(
    footer.backToTopLabel,
    base.sections.footer.backToTopLabel,
    40
  )

  base.form.kicker = cleanText(form.kicker, base.form.kicker, 40)
  base.form.titleMobile = cleanText(form.titleMobile, base.form.titleMobile, 60)
  base.form.titleDesktop = cleanText(form.titleDesktop, base.form.titleDesktop, 80)
  base.form.intro = cleanText(form.intro, base.form.intro, 240)
  base.form.securityTitle = cleanText(form.securityTitle, base.form.securityTitle, 80)
  base.form.securityText = cleanText(form.securityText, base.form.securityText, 240)
  base.form.cardTitle = cleanText(form.cardTitle, base.form.cardTitle, 80)
  base.form.cardSubtitle = cleanText(form.cardSubtitle, base.form.cardSubtitle, 120)
  base.form.submitLabel = cleanText(form.submitLabel, base.form.submitLabel, 50)
  base.form.privacyPrefix = cleanText(form.privacyPrefix, base.form.privacyPrefix, 60)
  base.form.privacyLinkText = cleanText(form.privacyLinkText, base.form.privacyLinkText, 60)
  base.form.privacySuffix = cleanText(form.privacySuffix, base.form.privacySuffix, 220)
  base.form.successTitle = cleanText(form.successTitle, base.form.successTitle, 80)
  base.form.successMessage = cleanText(form.successMessage, base.form.successMessage, 240)
  base.form.successButtonLabel = cleanText(form.successButtonLabel, base.form.successButtonLabel, 40)
  base.form.fields = sanitizeFields(form.fields, base.form.fields)

  return base
}
