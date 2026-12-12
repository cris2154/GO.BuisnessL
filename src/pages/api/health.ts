import type { APIRoute } from 'astro'
import { getConfiguredMode } from '../../lib/google-sheets'

export const prerender = false

export const GET: APIRoute = () => {
  return new Response(
    JSON.stringify({
      ok: true,
      mode: getConfiguredMode()
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    }
  )
}
