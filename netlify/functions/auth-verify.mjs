import {
  ensureDomainAdmin,
  findViewerRecord,
  isAdminDomainEmail,
  normalizeEmail,
  visibleState,
} from '../../shared/domain.mjs'
import {
  buildSessionCookie,
  jsonResponse,
  signSession,
  verifyMagicToken,
} from './_lib/auth.mjs'
import { loadState, mutateState } from './_lib/store.mjs'

export default async function handler(request) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, { status: 405 })
  }

  let body
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, { status: 400 })
  }

  const token = String(body?.token || '').trim()
  const payload = await verifyMagicToken(token)
  if (!payload) {
    return jsonResponse(
      {
        error:
          'This sign-in link has expired or was already used. Request a fresh link with your email below.',
      },
      { status: 401 }
    )
  }

  let { state } = await loadState()
  if (isAdminDomainEmail(payload.email, process.env.ADMIN_DOMAINS)) {
    const existingGlobal = state.people.find(
      (p) => !p.project && normalizeEmail(p.email) === normalizeEmail(payload.email) && p.role === 'Kelp'
    )
    if (!existingGlobal) {
      const updated = await mutateState(async (draft) => {
        ensureDomainAdmin(draft, payload.email, process.env.ADMIN_DOMAINS)
      })
      state = updated.state
    }
  }

  const viewer = findViewerRecord(state, payload.email, payload.projectId || null)
  if (!viewer) {
    return jsonResponse(
      {
        error:
          'Your email no longer has access to this workspace. Ask your Kelp contact for a new invitation.',
      },
      { status: 403 }
    )
  }

  const sessionToken = signSession({
    email: payload.email,
    projectId: payload.projectId || viewer.project || '',
  })

  const data = visibleState(state, payload.email, payload.projectId || null)
  return jsonResponse(data, {
    status: 200,
    headers: {
      'Set-Cookie': buildSessionCookie(sessionToken, request),
    },
  })
}
