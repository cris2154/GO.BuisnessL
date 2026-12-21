import type { FormFieldConfig } from './site-config'

export type DynamicFieldValues = Record<string, string | boolean>

export interface DynamicSubmission {
  values: DynamicFieldValues
  aceptaPrivacidad: boolean
}

export type DynamicSubmissionErrors = Record<string, string>

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const DEFAULT_TEL_RE = /^\+?[0-9]{9,15}$/

export function isTruthyBoolean(raw: unknown): boolean {
  return raw === true || raw === 'true' || raw === 'on' || raw === '1' || raw === 1
}

export function normalizeDynamicSubmission(
  fields: FormFieldConfig[],
  rawValues: Record<string, unknown>,
  rawPrivacy: unknown
): DynamicSubmission {
  const values: DynamicFieldValues = {}

  for (const field of fields) {
    if (!field.enabled) continue
    const raw = rawValues[field.id]

    if (field.type === 'checkbox') {
      values[field.id] = isTruthyBoolean(raw)
      continue
    }

    const maxLen = field.maxLength ?? (field.type === 'textarea' ? 1000 : 180)
    const str = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''

    if (field.type === 'tel') {
      values[field.id] = str.trim().replace(/[\s().-]+/g, '').slice(0, maxLen)
    } else if (field.type === 'number' || field.type === 'email') {
      values[field.id] = str.trim().slice(0, maxLen)
    } else if (field.type === 'textarea') {
      values[field.id] = str.trim().replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').slice(0, maxLen)
    } else {
      values[field.id] = str.trim().replace(/\s+/g, ' ').slice(0, maxLen)
    }
  }

  return {
    values,
    aceptaPrivacidad: isTruthyBoolean(rawPrivacy)
  }
}

export function validateDynamicSubmission(
  fields: FormFieldConfig[],
  submission: DynamicSubmission
): DynamicSubmissionErrors {
  const errors: DynamicSubmissionErrors = {}

  for (const field of fields) {
    if (!field.enabled) continue
    const value = submission.values[field.id]

    if (field.type === 'checkbox') {
      if (field.required && value !== true) {
        errors[field.id] = field.errorMessage || `Debes marcar "${field.label}" para continuar.`
      }
      continue
    }

    const text = typeof value === 'string' ? value : ''

    if (!text) {
      if (field.required) {
        errors[field.id] = field.errorMessage || `Completa el campo "${field.label}".`
      }
      continue
    }

    if (field.type === 'number') {
      if (!/^-?[0-9]+$/.test(text)) {
        errors[field.id] = field.errorMessage || 'Ingresa un número entero válido.'
        continue
      }
      const num = Number(text)
      if (
        !Number.isSafeInteger(num) ||
        (field.min !== undefined && num < field.min) ||
        (field.max !== undefined && num > field.max)
      ) {
        const rangeHint =
          field.min !== undefined && field.max !== undefined
            ? `Debe estar entre ${field.min} y ${field.max}.`
            : field.min !== undefined
              ? `Debe ser al menos ${field.min}.`
              : `Debe ser como máximo ${field.max}.`
        errors[field.id] = field.errorMessage || rangeHint
      }
      continue
    }

    if (field.type === 'email') {
      if (!EMAIL_RE.test(text)) {
        errors[field.id] = field.errorMessage || 'Ingresa un correo electrónico válido.'
      }
      continue
    }

    if (field.type === 'tel') {
      const telRe = field.pattern ? safeRegex(field.pattern) : DEFAULT_TEL_RE
      if (!telRe.test(text)) {
        errors[field.id] =
          field.errorMessage ||
          'Ingresa de 9 a 15 dígitos (puedes incluir + al inicio para el código de país).'
      }
      continue
    }

    if (field.type === 'select') {
      const allowed = field.options ?? []
      if (allowed.length > 0 && !allowed.includes(text)) {
        errors[field.id] = field.errorMessage || 'Selecciona una opción válida de la lista.'
      }
      continue
    }

    if (field.minLength !== undefined && text.length < field.minLength) {
      errors[field.id] =
        field.errorMessage || `Escribe al menos ${field.minLength} caracteres.`
      continue
    }

    if (field.maxLength !== undefined && text.length > field.maxLength) {
      errors[field.id] =
        field.errorMessage || `Máximo ${field.maxLength} caracteres permitidos.`
      continue
    }

    if (field.pattern) {
      const re = safeRegex(field.pattern)
      if (!re.test(text)) {
        errors[field.id] = field.errorMessage || 'El formato ingresado no es válido.'
      }
    }
  }

  if (!submission.aceptaPrivacidad) {
    errors.aceptaPrivacidad = 'Debes autorizar el contacto y uso de tus datos para continuar.'
  }

  return errors
}

function safeRegex(pattern: string): RegExp {
  try {
    return new RegExp(`^(?:${pattern})$`)
  } catch {
    return /^.*$/s
  }
}
