import { clearSessionCookie, jsonResponse } from './_lib/auth.mjs'

export default async function handler(request) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, { status: 405 })
  }
  return jsonResponse(
    { ok: true },
    {
      status: 200,
      headers: {
        'Set-Cookie': clearSessionCookie(request),
      },
    }
  )
}
