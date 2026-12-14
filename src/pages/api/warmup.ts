import type { APIRoute } from 'astro'
import { prewarmGoogleSheets } from '../../lib/google-sheets'

export const prerender = false

export const POST: APIRoute = () => {
  prewarmGoogleSheets()
  return new Response(null, {
    status: 204,
    headers: {
      'Cache-Control': 'no-store'
    }
  })
}
