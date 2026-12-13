import type { APIRoute } from 'astro'
import { randomUUID } from 'node:crypto'
import { normalizar, validar, type Postulacion } from '../../postulacion'
import { appendPostulacionToSheet } from '../../lib/google-sheets'

export const prerender = false

function submissionUuid(value: unknown): string {
  const id = String(value ?? '').trim()
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ? id : randomUUID()
}

function wantsJson(request: Request): boolean {
  const accept = request.headers.get('accept') || ''
  const contentType = request.headers.get('content-type') || ''
  return accept.includes('application/json') || contentType.includes('application/json')
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  })
}

async function parseBody(request: Request): Promise<{
  datos: Postulacion
  submissionId: string
  honeypot: string
}> {
  const contentType = request.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    return {
      datos: {
        nombreCompleto: String(body.nombreCompleto ?? ''),
        edad: typeof body.edad === 'string' || typeof body.edad === 'number' ? String(body.edad) : '',
        celular: String(body.celular ?? ''),
        distrito: String(body.distrito ?? ''),
        institucionEducativa: String(body.institucionEducativa ?? ''),
        aceptaPrivacidad: body.aceptaPrivacidad === true || body.aceptaPrivacidad === 'on' || body.aceptaPrivacidad === 'true'
      },
      submissionId: submissionUuid(body.submissionId),
      honeypot: String(body.website ?? '').trim()
    }
  }

  const formData = await request.formData()
  const rawPrivacy = formData.get('aceptaPrivacidad')
  return {
    datos: {
      nombreCompleto: String(formData.get('nombreCompleto') ?? ''),
      edad: String(formData.get('edad') ?? ''),
      celular: String(formData.get('celular') ?? ''),
      distrito: String(formData.get('distrito') ?? ''),
      institucionEducativa: String(formData.get('institucionEducativa') ?? ''),
      aceptaPrivacidad: rawPrivacy === 'on' || rawPrivacy === 'true' || rawPrivacy === '1'
    },
    submissionId: submissionUuid(formData.get('submissionId')),
    honeypot: String(formData.get('website') ?? '').trim()
  }
}

export const POST: APIRoute = async ({ request }) => {
  const asJson = wantsJson(request)

  try {
    const { datos, submissionId, honeypot } = await parseBody(request)

    // Silent drop for automated bots filling the hidden honeypot field
    if (honeypot) {
      if (asJson) {
        return jsonResponse({ ok: true, mode: 'demo', message: 'Postulación recibida.' }, 200)
      }
      return new Response(null, { status: 303, headers: { Location: '/?postulacion=ok#postular' } })
    }

    const limpio = normalizar(datos)
    const errores = validar(limpio)

    if (Object.keys(errores).length > 0) {
      if (asJson) {
        return jsonResponse({ ok: false, errores, message: 'Revisa los campos marcados.' }, 400)
      }
      return new Response(null, { status: 303, headers: { Location: '/?postulacion=error#postular' } })
    }

    const result = await appendPostulacionToSheet(limpio, submissionId)

    const message =
      result.mode === 'demo'
        ? 'Postulación validada en servidor (modo vista previa). Configura las variables de Google Sheets en .env para guardar en tu tabla.'
        : '¡Gracias! Recibimos tu postulación correctamente. Pronto nos pondremos en contacto contigo.'

    if (asJson) {
      return jsonResponse(
        {
          ok: true,
          mode: result.mode,
          submissionId: result.submissionId,
          duplicate: Boolean(result.duplicate),
          message
        },
        200
      )
    }

    return new Response(null, {
      status: 303,
      headers: {
        Location: `/?postulacion=${result.mode === 'demo' ? 'demo' : 'ok'}#postular`,
        'Cache-Control': 'no-store'
      }
    })
  } catch (err) {
    console.error('[api/postulacion]', err)
    const message = 'No pudimos registrar tu postulación en este momento. Intenta nuevamente en unos segundos.'
    if (asJson) {
      return jsonResponse({ ok: false, message }, 502)
    }
    return new Response(null, { status: 303, headers: { Location: '/?postulacion=server-error#postular' } })
  }
}
