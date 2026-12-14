export interface Postulacion {
  nombreCompleto: string
  edad: string
  celular: string
  distrito: string
  institucionEducativa?: string
  aceptaPrivacidad: boolean
}

export type ErroresPostulacion = Partial<Record<keyof Postulacion, string>>

export const EDAD_MINIMA = 18
export const EDAD_MAXIMA = 120

export const reglasNumericas = {
  edad: {
    pattern: '1[89]|[2-9][0-9]|1[01][0-9]|120',
    maxlength: 3,
    defaultError: 'Debes tener al menos 18 años. Ingresa una edad de 18 a 120 años.'
  },
  celular: {
    pattern: '\\+?[0-9]{9,15}',
    maxlength: 16,
    defaultError: 'Ingresa de 9 a 15 dígitos (puedes incluir + al inicio para el código de país).'
  }
}

export function normalizar(datos: Postulacion): Postulacion {
  const limpiar = (valor: string | undefined, max: number) =>
    (valor ?? '').trim().replace(/\s+/g, ' ').slice(0, max)

  return {
    nombreCompleto: limpiar(datos.nombreCompleto, 120),
    edad: (datos.edad ?? '').trim(),
    celular: (datos.celular ?? '').trim(),
    distrito: limpiar(datos.distrito, 80),
    institucionEducativa: limpiar(datos.institucionEducativa, 120),
    aceptaPrivacidad: Boolean(datos.aceptaPrivacidad)
  }
}

export function validar(datos: Postulacion): ErroresPostulacion {
  const limpio = normalizar(datos)
  const errores: ErroresPostulacion = {}

  if (limpio.nombreCompleto.length < 2) {
    errores.nombreCompleto = 'Escribe tu nombre completo (mínimo 2 caracteres).'
  }
  for (const campo of ['edad', 'celular'] as const) {
    const regla = reglasNumericas[campo]
    if (!new RegExp('^(?:' + regla.pattern + ')$').test(limpio[campo])) {
      errores[campo] = regla.defaultError
    }
  }
  if (limpio.distrito.length < 2) {
    errores.distrito = 'Escribe tu distrito de residencia.'
  }
  if (!limpio.aceptaPrivacidad) {
    errores.aceptaPrivacidad = 'Debes autorizar el contacto y uso de tus datos para continuar.'
  }

  return errores
}
