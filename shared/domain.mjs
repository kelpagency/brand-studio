import { PAGES, CHECKS } from './exercises.mjs'

export const EMAIL_REGEX = /^[a-z0-9._+-]+@[a-z0-9.-]+[.][a-z]{2,}$/i

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase()
}

export function isValidEmail(email) {
  const e = normalizeEmail(email)
  return e.length > 0 && e.length <= 254 && EMAIL_REGEX.test(e)
}

export function createEmptyState() {
  return {
    version: 1,
    people: [],
    projects: [],
  }
}

export function parseAdminEnv(adminEnv) {
  if (!adminEnv) return []
  return String(adminEnv)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const match = entry.match(/^(.+?)\s*<([^>]+)>$/)
      if (match) {
        const name = match[1].trim().slice(0, 90)
        const email = normalizeEmail(match[2])
        return isValidEmail(email) ? { name: name || defaultNameFromEmail(email), email } : null
      }
      const email = normalizeEmail(entry)
      return isValidEmail(email) ? { name: defaultNameFromEmail(email), email } : null
    })
    .filter(Boolean)
}

function defaultNameFromEmail(email) {
  const local = email.split('@')[0] || 'Kelp Admin'
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ')
    .slice(0, 90)
}

export const DEFAULT_ADMIN_DOMAINS = 'kelp.agency'

export function parseAdminDomains(domainsEnv = DEFAULT_ADMIN_DOMAINS) {
  const raw = domainsEnv === undefined || domainsEnv === null || String(domainsEnv).trim() === ''
    ? DEFAULT_ADMIN_DOMAINS
    : String(domainsEnv)
  return raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean)
}

export function isAdminDomainEmail(email, domainsEnv = DEFAULT_ADMIN_DOMAINS) {
  const normalized = normalizeEmail(email)
  if (!isValidEmail(normalized)) return false
  const domain = normalized.split('@')[1]
  return parseAdminDomains(domainsEnv).includes(domain)
}

export function ensureDomainAdmin(
  state,
  email,
  domainsEnv = DEFAULT_ADMIN_DOMAINS,
  makeId = () => crypto.randomUUID()
) {
  const normalized = normalizeEmail(email)
  if (!isAdminDomainEmail(normalized, domainsEnv)) return false
  const existing = state.people.find((p) => !p.project && normalizeEmail(p.email) === normalized)
  if (!existing) {
    state.people.push({
      id: makeId(),
      name: defaultNameFromEmail(normalized),
      email: normalized,
      role: 'Kelp',
    })
    return true
  }
  if (existing.role !== 'Kelp') {
    existing.role = 'Kelp'
    return true
  }
  return false
}

export function ensureAdmins(state, adminEnv, makeId = () => crypto.randomUUID()) {
  const admins = parseAdminEnv(adminEnv)
  let changed = false
  for (const admin of admins) {
    const existing = state.people.find((p) => !p.project && normalizeEmail(p.email) === admin.email)
    if (!existing) {
      state.people.push({
        id: makeId(),
        name: admin.name,
        email: admin.email,
        role: 'Kelp',
      })
      changed = true
    } else if (existing.role !== 'Kelp') {
      existing.role = 'Kelp'
      changed = true
    }
  }
  return changed
}

export function findViewerRecord(state, email, projectId = null) {
  const normalized = normalizeEmail(email)
  if (!normalized) return null
  const globalAdmin = state.people.find(
    (p) => !p.project && normalizeEmail(p.email) === normalized && p.role === 'Kelp'
  )
  if (globalAdmin) return globalAdmin
  if (projectId) {
    const inProject = state.people.find(
      (p) => p.project === projectId && normalizeEmail(p.email) === normalized
    )
    if (inProject) return inProject
  }
  return state.people.find((p) => normalizeEmail(p.email) === normalized) || null
}

export function accessibleProjectIds(state, email) {
  const normalized = normalizeEmail(email)
  const globalAdmin = state.people.find(
    (p) => !p.project && normalizeEmail(p.email) === normalized && p.role === 'Kelp'
  )
  if (globalAdmin) return state.projects.map((p) => p.id)
  return [
    ...new Set(
      state.people
        .filter((p) => p.project && normalizeEmail(p.email) === normalized)
        .map((p) => p.project)
    ),
  ]
}

function sanitizeResearchLinks(links) {
  if (!Array.isArray(links)) return []
  return links
    .slice(0, 12)
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const url = String(item.url || '').trim()
      if (!/^https?:\/\/\S+$/i.test(url)) return null
      const label = String(item.label || url).trim().slice(0, 120)
      return { label: label || url, url: url.slice(0, 500) }
    })
    .filter(Boolean)
}

export function change(state, viewerId, action) {
  const me = state.people.find((x) => x.id === viewerId)
  const staff = me?.role === 'Kelp'
  const admin = staff && !me.project

  function need(ok, msg = 'Access denied') {
    if (!ok) throw new Error(msg)
  }

  need(me)

  if (action.op === 'photo') {
    need(
      typeof action.photo === 'string' &&
        action.photo.length <= 32000 &&
        (!action.photo || /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(action.photo)),
      'Choose a smaller photo.'
    )
    const email = normalizeEmail(me.email)
    for (const person of state.people) {
      if (person.id === me.id || (email && normalizeEmail(person.email) === email)) {
        person.photo = action.photo
      }
    }
    return { updated: true }
  }

  const name = String(action.name || '').trim().slice(0, 90)

  function logoSettings() {
    const { logoKind, logos = [] } = action
    const maxMap = { new: 0, one: 1, many: 3 }
    need(
      ['one', 'many', 'new'].includes(logoKind) &&
        Array.isArray(logos) &&
        logos.length <= maxMap[logoKind] &&
        logos.every(
          (x) =>
            typeof x === 'string' &&
            x.length <= 42000 &&
            /^data:image\/(webp|png);base64,[a-zA-Z0-9+/]+=*$/.test(x)
        ),
      'Check the logo files and project type.'
    )
    return { logoKind, logos }
  }

  if (action.op === 'create') {
    need(admin && name, 'Enter a client or project name.')
    const project = {
      id: action.key,
      name,
      createdAt: new Date().toISOString(),
      entries: {},
      final: {},
      guides: {},
      research: {},
      ...(action.logoKind ? logoSettings() : { logoKind: 'new', logos: [] }),
    }
    state.projects.push(project)
    return { project }
  }

  const project = state.projects.find((x) => x.id === action.p)
  need(project && (admin || me.project === project.id), 'Project not found.')

  if (action.op === 'renameProject') {
    need(admin && name, 'Enter a valid project name.')
    project.name = name
    return { project }
  }

  if (action.op === 'deleteProject') {
    need(admin, 'Only Kelp admins can delete projects.')
    state.projects = state.projects.filter((x) => x.id !== project.id)
    state.people = state.people.filter((x) => x.project !== project.id)
    return { deletedProjectId: project.id }
  }

  if (action.op === 'logos') {
    need(staff)
    Object.assign(project, logoSettings())
    return { project }
  }

  if (action.op === 'research') {
    need(staff)
    const step = action.i
    need(Number.isInteger(step) && PAGES[step], 'Invalid exercise.')
    const note = String(action.note || '').trim().slice(0, 2000)
    const links = sanitizeResearchLinks(action.links)
    project.research ??= {}
    if (!note && !links.length) {
      delete project.research[step]
    } else {
      project.research[step] = {
        note,
        links,
        updatedAt: new Date().toISOString(),
        authorId: me.id,
      }
    }
    return { research: project.research[step] || null }
  }

  if (action.op === 'invite' || action.op === 'updateMember') {
    need(staff)
    const email = normalizeEmail(action.email)
    need(isValidEmail(email), 'Enter a valid email address.')

    const target =
      action.op === 'updateMember'
        ? state.people.find((x) => x.id === action.member && x.project === project.id)
        : null

    if (action.op === 'updateMember') {
      need(target && target.id !== viewerId, 'Member not found.')
    }

    need(
      !state.people.some(
        (x) => x.project === project.id && normalizeEmail(x.email) === email && x !== target
      ),
      'This email already belongs to a member of this project.'
    )

    const role = action.role || target?.role
    need(['Kelp', 'Decision Maker', 'Stakeholder'].includes(role), 'Choose a valid role.')
    need(
      role !== 'Decision Maker' ||
        !state.people.some(
          (x) => x.project === project.id && x.role === 'Decision Maker' && x !== target
        ),
      'A decision maker is already assigned to this project.'
    )

    if (target) {
      if (name) target.name = name
      target.email = email
      target.role = role
      return { member: target }
    }

    need(name, 'Enter the participant’s name.')
    const member = {
      id: action.key,
      name,
      email,
      role,
      project: project.id,
      invitedAt: new Date().toISOString(),
    }
    state.people.push(member)
    return { member }
  }

  if (action.op === 'removeMember') {
    need(staff)
    const target = state.people.find((x) => x.id === action.member && x.project === project.id)
    need(target && target.id !== viewerId, 'Cannot remove this member.')
    state.people = state.people.filter((x) => x.id !== target.id)
    return { removedMemberId: target.id }
  }

  if (action.op === 'production') {
    const v = action.v
    need(
      staff &&
        Array.isArray(v) &&
        v.length === CHECKS.length + 1 &&
        typeof v[0] === 'string' &&
        v[0].length <= 6000 &&
        v.slice(1).every((x) => typeof x === 'boolean'),
      'Check the identity checklist fields.'
    )
    project.production = v
    return { production: v }
  }

  const i = action.i
  need(Number.isInteger(i) && PAGES[i], 'Invalid exercise.')

  if (action.op === 'reopen') {
    need(me.role === 'Decision Maker', 'Only the Decision Maker can reopen an exercise.')
    delete project.final[i]
    return { reopened: i }
  }

  need(!project.final[i], 'Already approved. Refresh to see the decision.')

  if (action.op === 'guide') {
    need(staff && project.entries[i]?.[viewerId] && typeof action.on === 'boolean')
    const visible = ((project.guides ??= {})[i] ??= {})
    if (action.on) visible[viewerId] = true
    else delete visible[viewerId]
    return { guide: action.on }
  }

  const v = action.v
  const expectedLength = PAGES[i].length - 3 + (i === 8 ? 10 : 0)
  need(
    Array.isArray(v) &&
      v.length === expectedLength &&
      v.every((x, j) =>
        j < PAGES[i].length - 3
          ? typeof x === 'string' && x.length <= 6000
          : Number.isInteger(x) && x >= 0 && x <= 100
      ),
    'Check your answers.'
  )
  need(v[0].trim(), 'Fill in the first field before saving.')

  if (action.op === 'approve') {
    need(
      me.role === 'Decision Maker' && (i === 8 || project.entries[i]?.[viewerId]),
      'Share your own answer before approving.'
    )
    need(
      v.slice(0, PAGES[i].length - 3).every((x, j) => x.trim() || (i === 1 && j === 1)),
      'Complete each final answer or explain why it does not apply.'
    )
    if (i === 8) (project.entries[i] ??= {})[viewerId] = v
    project.final[i] = { id: viewerId, v, date: new Date().toISOString() }
    return { approved: i }
  }

  need(action.op === 'save', 'Unknown action.')
  ;(project.entries[i] ??= {})[viewerId] = v
  return { saved: i }
}

export function visibleState(state, viewerEmail, requestedProjectId = null) {
  const normalized = normalizeEmail(viewerEmail)
  const allowedProjectIds = accessibleProjectIds(state, normalized)
  const globalAdmin = state.people.find(
    (p) => !p.project && normalizeEmail(p.email) === normalized && p.role === 'Kelp'
  )

  const visibleProjects = []
  const includedPeopleMap = new Map()

  for (const rawProject of state.projects) {
    if (!allowedProjectIds.includes(rawProject.id)) continue
    const project = structuredClone(rawProject)
    const viewer =
      globalAdmin ||
      state.people.find((p) => p.project === project.id && normalizeEmail(p.email) === normalized)
    if (!viewer) continue

    const isStaff = viewer.role === 'Kelp'
    const isDm = viewer.role === 'Decision Maker'

    const projectTeam = state.people.filter((p) => !p.project || p.project === project.id)
    for (const member of projectTeam) {
      const existing = includedPeopleMap.get(member.id)
      const sanitizedMember = {
        id: member.id,
        name: member.name,
        role: member.role,
        ...(member.project ? { project: member.project } : {}),
        ...(member.photo ? { photo: member.photo } : {}),
        ...(isStaff || normalizeEmail(member.email) === normalized ? { email: member.email } : {}),
      }
      if (!existing || (!existing.email && sanitizedMember.email)) {
        includedPeopleMap.set(member.id, sanitizedMember)
      }
    }

    project.sharedSteps = Object.fromEntries(
      projectTeam.map((x) => [
        x.id,
        PAGES.flatMap((_, n) => (project.entries?.[n]?.[x.id] ? [n] : [])),
      ])
    )

    if (!isStaff) {
      delete project.production
    }

    for (const [step, answers] of Object.entries(project.entries || {})) {
      if (step === '8' && isDm) {
        project.teamScores = Object.fromEntries(
          Object.entries(answers).map(([key, v]) => [key, [null, ...v.slice(1, 11)]])
        )
      }
      if (!answers[viewer.id] && !project.final?.[step]) {
        for (const author of Object.keys(answers)) {
          if (!project.guides?.[step]?.[author]) {
            delete answers[author]
          }
        }
      }
    }

    visibleProjects.push(project)
  }

  if (globalAdmin && !includedPeopleMap.has(globalAdmin.id)) {
    includedPeopleMap.set(globalAdmin.id, {
      id: globalAdmin.id,
      name: globalAdmin.name,
      role: globalAdmin.role,
      email: globalAdmin.email,
      ...(globalAdmin.photo ? { photo: globalAdmin.photo } : {}),
    })
  }

  let activeProjectId = ''
  if (requestedProjectId && visibleProjects.some((p) => p.id === requestedProjectId)) {
    activeProjectId = requestedProjectId
  } else if (!globalAdmin && visibleProjects.length === 1) {
    activeProjectId = visibleProjects[0].id
  }

  const activeViewer = findViewerRecord(state, normalized, activeProjectId || null)

  return {
    id: activeViewer?.id || '',
    email: normalized,
    isAdmin: Boolean(globalAdmin),
    activeProjectId,
    people: [...includedPeopleMap.values()],
    projects: visibleProjects,
  }
}
