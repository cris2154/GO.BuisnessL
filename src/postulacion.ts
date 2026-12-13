export interface Postulacion {
  nombreCompleto: string
  edad: string
  celular: string
  distrito: string
  institucionEducativa?: string
  aceptaPrivacidad: boolean
}

export type ErroresPostulacion = Partial<Record<keyof Postulacion, string>>

export function normalizar(datos: Postulacion): Postulacion {
  const limpiar = (valor: string | undefined, max: number) =>
    (valor ?? '').trim().replace(/\s+/g, ' ').slice(0, max)

  return {
    nombreCompleto: limpiar(datos.nombreCompleto, 120),
    edad: (datos.edad ?? '').trim(),
    celular: (datos.celular ?? '').trim().replace(/[\s()-]+/g, '').slice(0, 20),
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
  if (!/^[1-9][0-9]{0,2}$/.test(limpio.edad) || Number(limpio.edad) > 120) {
    errores.edad = 'Ingresa tu edad en años completos, entre 1 y 120.'
  }
  if (!/^\+?\d{7,15}$/.test(limpio.celular)) {
    errores.celular = 'Ingresa un número válido de 7 a 15 dígitos (ej. +51 999 999 999).'
  }
  if (limpio.distrito.length < 2) {
    errores.distrito = 'Escribe tu distrito de residencia.'
  }
  if (!limpio.aceptaPrivacidad) {
    errores.aceptaPrivacidad = 'Debes autorizar el contacto y uso de tus datos para continuar.'
  }

  return errores
}
