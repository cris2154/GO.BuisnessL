import type { DynamicFieldValues } from './form-engine'
import type { FormFieldConfig } from './site-config'

export const whatsappContact = {
  countryCode: '51',
  localNumber: '913491056',
  e164: '+51913491056',
  displayNumber: '913 491 056',
  displayInternational: '+51 913 491 056',
  defaultMessage:
    '¡Hola! Vi la página de GO.BUSINESS sobre la oportunidad en el área comercial para estudiantes y quiero recibir más información para postular.'
} as const

export function buildWhatsAppUrl(message: string = whatsappContact.defaultMessage): string {
  const digits = `${whatsappContact.countryCode}${whatsappContact.localNumber}`
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

export function buildPostulacionWhatsAppMessage(
  fields: readonly FormFieldConfig[],
  values: DynamicFieldValues
): string {
  const dataLines: string[] = []

  for (const field of fields) {
    if (!field.enabled) continue
    const raw = values[field.id]
    if (field.type === 'checkbox') {
      if (raw === true) dataLines.push(`- ${field.label}: Sí`)
      continue
    }
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (!text) continue
    const formatted =
      field.id === 'edad' && /^[0-9]+$/.test(text) ? `${text} años` : text
    dataLines.push(`- ${field.label}: ${formatted}`)
  }

  const lines = [
    '¡Hola! Acabo de enviar mi postulación en la página de GO.BUSINESS para el área comercial.'
  ]

  if (dataLines.length > 0) {
    lines.push('', 'Mis datos:', ...dataLines)
  }

  lines.push('', 'Quedo atento(a) para continuar con el proceso.')
  return lines.join('\n')
}

export function buildPostulacionWhatsAppUrl(
  fields: readonly FormFieldConfig[],
  values: DynamicFieldValues
): string {
  return buildWhatsAppUrl(buildPostulacionWhatsAppMessage(fields, values))
}

export const whatsappUrl = buildWhatsAppUrl()
