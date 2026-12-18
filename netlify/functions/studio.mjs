import { randomUUID } from 'node:crypto'
import { change, findViewerRecord, visibleState } from '../../shared/domain.mjs'
import {
  createMagicLink,
  getSessionFromRequest,
  jsonResponse,
} from './_lib/auth.mjs'
import { sendMagicLinkEmail } from './_lib/email.mjs'
import { loadState, mutateState } from './_lib/store.mjs'

export default async function handler(request) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, { status: 405 })
  }

  const session = getSessionFromRequest(request)
  if (!session) {
    return jsonResponse({ error: 'Please sign in to continue.' }, { status: 401 })
  }

  let action = {}
  try {
    const text = await request.text()
    if (text.trim()) action = JSON.parse(text)
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  const requestedProjectId = action?.p || session.projectId || null

  try {
    if (!action?.op) {
      const { state } = await loadState()
      const viewer = findViewerRecord(state, session.email, requestedProjectId)
      if (!viewer) {
        return jsonResponse({ error: 'Access revoked. Please sign in again.' }, { status: 401 })
      }
      return jsonResponse(visibleState(state, session.email, requestedProjectId))
    }

    if (action.op === 'resendInvite') {
      const { state } = await loadState()
      const viewer = findViewerRecord(state, session.email, action.p)
      if (!viewer || viewer.role !== 'Kelp') {
        return jsonResponse({ error: 'Access denied' }, { status: 403 })
      }
      const project = state.projects.find((p) => p.id === action.p)
      const member = state.people.find((p) => p.id === action.member && p.project === action.p)
      if (!project || !member) {
        return jsonResponse({ error: 'Member not found.' }, { status: 404 })
      }

      const { url } = await createMagicLink({
        email: member.email,
        projectId: project.id,
        kind: 'invite',
        origin: request,
      })

      const delivery = await sendMagicLinkEmail({
        to: member.email,
        name: member.name,
        projectName: project.name,
        role: member.role,
        magicUrl: url,
        kind: 'invite',
      })

      const data = visibleState(state, session.email, project.id)
      return jsonResponse({
        ...data,
        invite: {
          member: {
            id: member.id,
            name: member.name,
            email: member.email,
            role: member.role,
          },
          projectName: project.name,
          url,
          emailSent: delivery.sent,
          emailReason: delivery.reason || '',
        },
      })
    }

    const { state, result } = await mutateState(async (draftState) => {
      const viewer = findViewerRecord(draftState, session.email, action.p || session.projectId || null)
      if (!viewer) {
        const err = new Error('Access denied')
        err.status = 401
        throw err
      }
      return change(draftState, viewer.id, {
        ...action,
        key: randomUUID(),
      })
    })

    let invite = null
    if (
      (action.op === 'invite' || (action.op === 'updateMember' && action.sendInvite !== false)) &&
      result?.member
    ) {
      const project = state.projects.find((p) => p.id === action.p)
      if (project) {
        const { url } = await createMagicLink({
          email: result.member.email,
          projectId: project.id,
          kind: 'invite',
          origin: request,
        })
        const delivery = await sendMagicLinkEmail({
          to: result.member.email,
          name: result.member.name,
          projectName: project.name,
          role: result.member.role,
          magicUrl: url,
          kind: 'invite',
        })
        invite = {
          member: {
            id: result.member.id,
            name: result.member.name,
            email: result.member.email,
            role: result.member.role,
          },
          projectName: project.name,
          url,
          emailSent: delivery.sent,
          emailReason: delivery.reason || '',
        }
      }
    }

    const nextProjectId =
      action.op === 'create'
        ? result?.project?.id || null
        : action.op === 'deleteProject'
          ? null
          : action.p || session.projectId || null

    const data = visibleState(state, session.email, nextProjectId)
    return jsonResponse({
      ...data,
      ...(invite ? { invite } : {}),
    })
  } catch (err) {
    const status = err?.status || (err?.message === 'Access denied' ? 403 : 400)
    return jsonResponse({ error: err?.message || 'Something went wrong.' }, { status })
  }
}
