import {
  ensureDomainAdmin,
  findViewerRecord,
  isAdminDomainEmail,
  isValidEmail,
  normalizeEmail,
} from '../../shared/domain.mjs'
import { createMagicLink, jsonResponse } from './_lib/auth.mjs'
import { sendMagicLinkEmail } from './_lib/email.mjs'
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

  const email = normalizeEmail(body?.email)
  if (!isValidEmail(email)) {
    return jsonResponse({ error: 'Enter a valid email address.' }, { status: 400 })
  }

  let { state } = await loadState()
  if (isAdminDomainEmail(email, process.env.ADMIN_DOMAINS)) {
    const existingGlobal = state.people.find(
      (p) => !p.project && normalizeEmail(p.email) === email && p.role === 'Kelp'
    )
    if (!existingGlobal) {
      const updated = await mutateState(async (draft) => {
        ensureDomainAdmin(draft, email, process.env.ADMIN_DOMAINS)
      })
      state = updated.state
    }
  }

  const viewer = findViewerRecord(state, email)

  let devMagicUrl = null
  if (viewer) {
    const project = viewer.project
      ? state.projects.find((p) => p.id === viewer.project)
      : null

    const { url } = await createMagicLink({
      email,
      projectId: project?.id || '',
      kind: 'signin',
      origin: request,
    })

    const delivery = await sendMagicLinkEmail({
      to: email,
      name: viewer.name,
      projectName: project?.name || '',
      role: viewer.role,
      magicUrl: url,
      kind: 'signin',
    })

    if (!delivery.sent && !process.env.NETLIFY) {
      devMagicUrl = url
    }
  }

  return jsonResponse({
    ok: true,
    message:
      'If that email has access to Kelp’s Brand Studio, a one-click sign-in link has been sent.',
    ...(devMagicUrl ? { devMagicUrl } : {}),
  })
}
