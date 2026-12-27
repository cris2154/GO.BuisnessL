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

export const LIMA_DISTRICTS: readonly string[] = [
  'Ancón',
  'Ate',
  'Barranco',
  'Breña',
  'Carabayllo',
  'Cercado de Lima',
  'Chaclacayo',
  'Chorrillos',
  'Cieneguilla',
  'Comas',
  'El Agustino',
  'Independencia',
  'Jesús María',
  'La Molina',
  'La Victoria',
  'Lince',
  'Los Olivos',
  'Lurigancho-Chosica',
  'Lurín',
  'Magdalena del Mar',
  'Miraflores',
  'Pachacámac',
  'Pucusana',
  'Pueblo Libre',
  'Puente Piedra',
  'Punta Hermosa',
  'Punta Negra',
  'Rímac',
  'San Bartolo',
  'San Borja',
  'San Isidro',
  'San Juan de Lurigancho',
  'San Juan de Miraflores',
  'San Luis',
  'San Martín de Porres',
  'San Miguel',
  'Santa Anita',
  'Santa María del Mar',
  'Santa Rosa',
  'Santiago de Surco',
  'Surquillo',
  'Villa El Salvador',
  'Villa María del Triunfo'
]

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
  updatedAt: '2026-12-21T00:00:00.000Z',
  seo: {
    title: 'Estudia y genera ingresos en el área comercial | GO.BUSINESS',
    description:
      '¿Estudias en universidad o instituto? Súmate al área comercial de GO.BUSINESS: horarios flexibles según tus clases, acompañamiento desde el día uno y comisiones por resultados.'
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
      subtitle:
        'Inicia tu experiencia en el área comercial con horarios adaptados a tus clases y acompañamiento desde el primer día.',
      ctaLabel: 'Postular ahora',
      assurances: ['Postulación gratuita', 'Sin experiencia previa'],
      highlights: [
        {
          title: 'Comisiones por resultados',
          short: 'Comisiones reales',
          detail: 'Genera ingresos propios'
        },
        {
          title: 'Horarios flexibles',
          short: 'Horarios flexibles',
          detail: 'Pensados para tus clases'
        },
        {
          title: 'Experiencia real',
          short: 'Experiencia real',
          detail: 'Acompañamiento desde el día 1'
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
      titlePrefix: 'Da tus primeros pasos en el',
      titleAccent: 'área comercial',
      description:
        'Si estudias en una universidad o instituto, aquí puedes desarrollar habilidades comerciales reales, generar ingresos propios y avanzar sin descuidar tus cursos.',
      videoBadgePrefix: 'Video resumen',
      videoCardTitle: 'Descubre en segundos cómo empezar',
      cards: [
        {
          title: 'Asesoría y trato real con clientes',
          description:
            'Aprende a escuchar lo que cada persona busca, presentar soluciones claras y responder consultas con seguridad.'
        },
        {
          title: 'Horarios que respetan tus estudios',
          description:
            'Organiza tu jornada comercial alrededor de tus clases, prácticas y semanas de exámenes.'
        }
      ]
    },
    benefits: {
      kicker: 'Beneficios',
      title: 'Lo que desarrollas desde el inicio',
      subtitle:
        'Competencias prácticas que potencian tu perfil profesional y te dan respaldo real desde tus primeros ciclos.',
      moreLabel: 'Ver detalle',
      dialogApplyLabel: 'Postular ahora',
      dialogCloseLabel: 'Cerrar',
      items: [
        {
          slug: 'comunicacion',
          icon: 'messages',
          title: 'Comunicación efectiva',
          text: 'Domina la escucha activa y transmite tus ideas con claridad y seguridad.',
          summary:
            'En el área comercial de GO.BUSINESS entrenas cómo conectar con distintos perfiles de clientes desde el primer contacto, con guía práctica en cada paso.',
          points: [
            'Identifica las necesidades reales de cada cliente antes de proponer una solución.',
            'Gana soltura, claridad y persuasión al conversar uno a uno o frente a un grupo.',
            'Recibe retroalimentación constante para perfeccionar tu discurso comercial.'
          ]
        },
        {
          slug: 'ventas',
          icon: 'briefcase',
          title: 'Experiencia en ventas',
          text: 'Aprende el proceso comercial completo sin necesidad de experiencia previa.',
          summary:
            'Suma práctica comercial verificable mientras estudias, acompañado por un equipo que te guía desde tus primeras conversaciones.',
          points: [
            'Domina el ciclo completo: atención, presentación de propuestas y cierre.',
            'Aprende a resolver dudas y objeciones con argumentos claros y naturales.',
            'Construye experiencia comprobable que hace destacar tu currículum desde temprano.'
          ]
        },
        {
          slug: 'crecimiento',
          icon: 'sprout',
          title: 'Crecimiento personal',
          text: 'Fortalece tu confianza, disciplina y capacidad para trabajar por metas.',
          summary:
            'Forma hábitos de organización, autonomía y seguridad personal que te darán ventaja en cualquier carrera profesional.',
          points: [
            'Supera la timidez al conversar cada día con personas nuevas.',
            'Organiza tu tiempo con objetivos claros sin descuidar tus estudios.',
            'Intégrate a un equipo dinámico que impulsa tu liderazgo y constancia.'
          ]
        },
        {
          slug: 'ingresos',
          icon: 'wallet',
          title: 'Ingresos propios',
          text: 'Genera comisiones por resultados mientras avanzas con tu carrera.',
          summary:
            'Un esquema transparente de comisiones diseñado para estudiantes universitarios o de instituto que buscan independencia económica.',
          points: [
            'Comisiones por resultados que recompensan directamente tu dedicación y avance.',
            'Horarios adaptables para que nunca descuides tus cursos ni exámenes.',
            'Inducción inicial gratuita para que empieces con herramientas claras desde el inicio.'
          ]
        }
      ]
    },
    closing: {
      kicker: 'Tu momento',
      titlePrefix: 'Empieza a construir tu',
      titleAccent: 'experiencia hoy',
      description:
        'Desarrolla habilidades comerciales reales, genera ingresos propios y organiza tu tiempo alrededor de tus clases.',
      ctaLabel: 'Postular ahora',
      videoButtonPrefix: 'Ver presentación'
    },
    footer: {
      description:
        'Impulsamos el talento joven en el área comercial con horarios flexibles, acompañamiento real y comisiones por resultados.',
      videoLinkPrefix: 'Ver video de presentación',
      exploreTitle: 'Explora',
      formLinkLabel: 'Formulario de postulación',
      contactSectionTitle: 'Contacto y respaldo',
      contactTitle: 'Llamada y WhatsApp',
      contactText: 'Te contactamos directamente luego de registrar tu postulación.',
      privacyTitle: 'Uso responsable de datos',
      privacyText: 'Tu información se utiliza únicamente para gestionar esta convocatoria.',
      privacyLinkLabel: 'Política de privacidad',
      copyright: '© GO.BUSINESS · Área comercial',
      backToTopLabel: 'Volver arriba'
    }
  },
  form: {
    kicker: 'Postulación',
    titleMobile: 'Postula en menos de 1 minuto',
    titleDesktop: 'Da el primer paso hoy',
    intro:
      'Déjanos tus datos y nuestro equipo de selección se comunicará contigo por llamada o WhatsApp para contarte los siguientes pasos.',
    securityTitle: 'Tus datos están protegidos',
    securityText:
      'Utilizamos tu información únicamente para evaluar tu postulación y coordinar el contacto sobre esta convocatoria.',
    cardTitle: 'Registra tu postulación',
    cardSubtitle: 'Solo te tomará menos de un minuto.',
    submitLabel: 'Enviar mi postulación',
    privacyPrefix: 'Acepto la',
    privacyLinkText: 'Política de privacidad',
    privacySuffix:
      'y autorizo que GO.BUSINESS me contacte por llamada o WhatsApp sobre esta convocatoria.',
    successTitle: '¡Recibimos tu postulación!',
    successMessage:
      'Gracias por registrarte. Muy pronto nuestro equipo se pondrá en contacto contigo por llamada o WhatsApp.',
    successButtonLabel: 'Listo',
    fields: [
      {
        id: 'nombreCompleto',
        label: 'Nombre completo',
        type: 'text',
        icon: 'user',
        required: true,
        enabled: true,
        placeholder: 'Ej. Lucía Paredes Quispe',
        hint: 'Ingresa tus nombres y apellidos.',
        autocomplete: 'name',
        minLength: 2,
        maxLength: 120,
        errorMessage: 'Ingresa tu nombre completo (al menos 2 caracteres).'
      },
      {
        id: 'edad',
        label: 'Edad',
        type: 'number',
        icon: 'cake',
        required: true,
        enabled: true,
        placeholder: 'Ej. 20',
        hint: 'Convocatoria dirigida a mayores de 18 años.',
        autocomplete: 'off',
        min: 18,
        max: 120,
        maxLength: 3,
        errorMessage: 'Debes tener 18 años o más para postular (entre 18 y 120).'
      },
      {
        id: 'celular',
        label: 'Celular o WhatsApp',
        type: 'tel',
        icon: 'phone',
        required: true,
        enabled: true,
        placeholder: 'Ej. 987 654 321',
        hint: 'Número activo de 9 a 15 dígitos (puedes incluir +51).',
        autocomplete: 'tel',
        minLength: 9,
        maxLength: 16,
        pattern: '\\+?[0-9]{9,15}',
        errorMessage:
          'Ingresa un número válido de 9 a 15 dígitos (puedes incluir +51 al inicio).'
      },
      {
        id: 'distrito',
        label: 'Distrito de residencia',
        type: 'select',
        icon: 'pin',
        required: true,
        enabled: true,
        placeholder: 'Selecciona tu distrito',
        hint: 'Indica el distrito donde vives actualmente.',
        autocomplete: 'address-level2',
        options: [...LIMA_DISTRICTS],
        errorMessage: 'Selecciona el distrito donde resides.'
      },
      {
        id: 'institucionEducativa',
        label: 'Universidad o instituto',
        type: 'text',
        icon: 'school',
        required: false,
        enabled: true,
        placeholder: 'Ej. UPN, UPC, Senati, Cibertec',
        hint: 'Opcional: cuéntanos dónde estudias actualmente.',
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

    const rawType: FieldType = FIELD_TYPES.includes(item.type as FieldType)
      ? (item.type as FieldType)
      : 'text'
    const isLegacyTextDistrict = id === 'distrito' && rawType === 'text'
    const type: FieldType = isLegacyTextDistrict ? 'select' : rawType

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

    const parsedOptions =
      type === 'select' && Array.isArray(item.options)
        ? Array.from(
            new Set(
              item.options
                .map((opt) => cleanText(opt, '', 80, true))
                .filter(Boolean)
            )
          ).slice(0, 80)
        : undefined

    const options =
      type === 'select'
        ? parsedOptions && parsedOptions.length > 0
          ? parsedOptions
          : id === 'distrito'
            ? [...LIMA_DISTRICTS]
            : ['Opción 1', 'Opción 2']
        : undefined

    const maxLength =
      type === 'select' || type === 'checkbox'
        ? undefined
        : cleanOptionalInt(item.maxLength, 1, type === 'textarea' ? 1000 : 250)
    const minLength =
      type === 'select' || type === 'checkbox'
        ? undefined
        : cleanOptionalInt(item.minLength, 0, maxLength ?? 250)
    const min = type === 'number' ? cleanOptionalInt(item.min, -999999, 999999) : undefined
    const max =
      type === 'number'
        ? cleanOptionalInt(item.max, min ?? -999999, 999999)
        : undefined

    const rawPlaceholder = cleanText(item.placeholder, '', 140, true)
    const placeholder =
      isLegacyTextDistrict && (!rawPlaceholder || /^ej\./i.test(rawPlaceholder))
        ? 'Selecciona tu distrito'
        : rawPlaceholder

    const rawErrorMessage = cleanText(item.errorMessage, '', 180, true)
    const errorMessage =
      isLegacyTextDistrict && (!rawErrorMessage || /^(escribe|indica)\b/i.test(rawErrorMessage))
        ? 'Selecciona el distrito donde resides.'
        : rawErrorMessage

    const safePattern = type === 'select' || type === 'checkbox' ? undefined : sanitizeSafePattern(item.pattern)

    result.push({
      id,
      label: cleanText(item.label, `Campo ${i + 1}`, 100),
      type,
      icon,
      required: Boolean(item.required),
      enabled: item.enabled === undefined ? true : Boolean(item.enabled),
      placeholder,
      hint: cleanText(item.hint, '', 180, true),
      autocomplete: cleanText(item.autocomplete, 'off', 40, true) || 'off',
      ...(minLength !== undefined ? { minLength } : {}),
      ...(maxLength !== undefined ? { maxLength } : {}),
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
      ...(safePattern ? { pattern: safePattern } : {}),
      ...(options ? { options } : {}),
      ...(errorMessage ? { errorMessage } : {})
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
