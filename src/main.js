import './styles/studio.css'
import {
  PAGES,
  AXES,
  CHECKS,
  IDEAS,
  MEANINGS,
  READING,
  PERSONA_ROWS,
  PERSONA_HINTS,
  KEEP_LIST,
  LOGO_USES,
  LOGO_ACTIONS,
} from '../shared/exercises.mjs'
import {
  logoutSession,
  requestMagicLink,
  studioApi,
  verifyMagicLink,
} from './lib/api.js'

const el = (x) => document.getElementById(x)
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

let s = null
let id = ''
let pid = ''
let i = -2
let timer = null
let lastInvite = null
let mobileMenuOpen = false

const me = () => s?.people?.find((x) => x.id === id)
const project = () => s?.projects?.find((x) => x.id === pid)
const who = (k) => s?.people?.find((x) => x.id === k) || { id: k, name: 'Former member', role: 'Stakeholder' }
const tag = (x) => `${esc(x.name)} · ${esc(x.role)}`

function note(x) {
  const bar = el('status')
  if (!bar) return
  bar.textContent = x
  clearTimeout(timer)
  timer = setTimeout(() => {
    bar.textContent = ''
  }, 4500)
}

function applyServerState(data, { keepProject = true } = {}) {
  s = data
  if (!keepProject || (pid && !s.projects.some((p) => p.id === pid))) {
    pid = data.activeProjectId || ''
  } else if (!pid && data.activeProjectId) {
    pid = data.activeProjectId
  }
  const activeProjectViewer = pid
    ? s.people.find((p) => p.project === pid && p.email === s.email)
    : null
  const globalViewer = s.people.find((p) => !p.project && p.email === s.email)
  id = globalViewer?.id || activeProjectViewer?.id || data.id || ''
}

async function api(action = {}) {
  const payload = pid && !action.p && action.op !== 'create' ? { ...action, p: pid } : action
  const data = await studioApi(payload)
  if (data.invite) {
    lastInvite = data.invite
  }
  applyServerState(data, { keepProject: action.op !== 'create' && action.op !== 'deleteProject' })
  return data
}

const btn = (label, fn, c = '') =>
  `<button type="button" class="${c}" onclick="${fn}">${label}</button>`

function go(n, p = pid) {
  i = n
  pid = p
  mobileMenuOpen = false
  if (s && pid) {
    const globalViewer = s.people.find((x) => !x.project && x.email === s.email)
    const projectViewer = s.people.find((x) => x.project === pid && x.email === s.email)
    id = globalViewer?.id || projectViewer?.id || s.id
  }
  lastInvite = null
  render()
  window.scrollTo(0, 0)
}

function toggleMobileMenu() {
  mobileMenuOpen = !mobileMenuOpen
  const shell = el('projectShell')
  const toggleBtn = el('mobileMenuBtn')
  if (shell) shell.classList.toggle('menuOpen', mobileMenuOpen)
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', String(mobileMenuOpen))
    toggleBtn.querySelector('.menuLabel').textContent = mobileMenuOpen ? 'Close menu' : 'Menu'
  }
}

function exportKelpPdf() {
  go(12)
  setTimeout(() => window.print(), 150)
}

async function refresh() {
  try {
    await api()
    render()
  } catch (err) {
    if (err.status === 401) {
      s = null
      renderSignIn()
    } else {
      note(err.message)
    }
  }
}

window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.status === 401) {
    s = null
    renderSignIn('Your session expired. Request a new sign-in link below.')
    return
  }
  note(e.reason?.message || 'Something went wrong.')
})

function draft(k) {
  return ['kbsDraft', id, pid, i, k].join(':')
}

function profiles(v) {
  const out = [{}, {}, {}]
  for (const [j, text] of (v || []).entries()) {
    if (!text) continue
    if (!/^Persona [123]\n/.test(text)) {
      if (j && /^Audience [12] · /.test(text)) {
        for (const block of text.split(/\n\n(?=Audience [12] · )/)) {
          const [name, goal, channel, pain] = block.split(/\n(?:Goal|Discovery|Barrier and help) · /)
          out[+name[9]] = {
            Name: name.slice(13),
            'Goal 1': goal,
            Channels: channel,
            'Pain points': pain,
          }
        }
      } else {
        out[j].Notes = text
      }
      continue
    }
    for (const block of text.split(/\n\n(?=Persona [123]\n)/)) {
      const person = out[Number(block[8]) - 1]
      let key = 'Notes'
      for (const line of block.split('\n').slice(1)) {
        const label = line.split(' · ')[0]
        if (PERSONA_ROWS.includes(label) && line.includes(' · ')) {
          key = label
          person[key] = line.slice(key.length + 3)
        } else {
          person[key] = (person[key] || '') + '\n' + line.replace(/^ /, '')
        }
      }
    }
  }
  return out
}

function personaFields(k, v) {
  const parsed = profiles(v)
  return (
    '<div class="profiles"><details><summary>View example persona</summary><p><b>Casey, 36 · Office manager</b><br>Finds local outfitters through Google Maps and parent groups. Wants a short kayak trip, clear pricing and equipment for the kids. Worries about safety and surprise fees. Show the route, life jacket sizes and total family price before booking.</p></details>' +
    parsed
      .map(
        (person, n) =>
          `<fieldset ${n && !Object.keys(person).length ? 'hidden' : ''}><legend>Persona ${n + 1}${n ? '' : ' · Primary audience'}</legend>` +
          PERSONA_ROWS.map((label, j) => {
            if (j === 10 && !person.Notes) return ''
            const key = `${k}-p${n}-${j}`
            const options = [
              null,
              ['Under 18', '18–24', '25–34', '35–44', '45–54', '55–64', '65+'],
              ['Woman', 'Man', 'Nonbinary', 'Any gender'],
              null,
              [
                'Google Search',
                'Google Maps',
                'Referrals',
                'Instagram',
                'Facebook',
                'LinkedIn',
                'Email',
                'Local events',
              ],
            ][j]
            return (
              `<div><label for="${key}">${label}</label>` +
              (options
                ? `<select aria-label="${label} suggestions" onchange="if(this.value&&this.value!==&quot;custom&quot;&&${j !== 4})this.nextElementSibling.value=String();suggest(this)"><option value="">${j === 4 ? 'Add a channel' : 'Choose or type below'}</option>${options.map((t) => `<option>${t}</option>`).join('')}<option value="custom">Custom</option></select>`
                : '') +
              `<textarea data-row="${j}" id="${key}" rows="${j >= 8 ? 3 : 1}" placeholder="${PERSONA_HINTS[j]}">${esc(person[label])}</textarea></div>`
            )
          }).join('') +
          '</fieldset>'
      )
      .join('') +
    `<button type="button" ${parsed.slice(1).every((x) => Object.keys(x).length) ? 'hidden' : ''} onclick="revealPersona(this)">+ Add another persona</button></div>`
  )
}

function revealPersona(b) {
  const f = b.parentElement.querySelector('fieldset[hidden]')
  if (f) {
    f.hidden = false
    f.querySelector('textarea')?.focus()
  }
  b.hidden = !b.parentElement.querySelector('fieldset[hidden]')
}

function personaValues(area) {
  const data = [...area.querySelectorAll('fieldset')].map((f, n) => {
    const lines = [...f.querySelectorAll('textarea')]
      .filter((t) => t.value.trim())
      .map((t) => `${PERSONA_ROWS[t.dataset.row]} · ${t.value.replaceAll('\n', '\n ')}`)
    return lines.length ? `Persona ${n + 1}\n${lines.join('\n')}` : ''
  })
  return [data[0] || '', data.slice(1).filter(Boolean).join('\n\n')]
}

function comparison(v) {
  const people = profiles(v)
    .map((x, n) => ({ ...x, num: n + 1 }))
    .filter((x) => PERSONA_ROWS.some((k) => x[k]))
  if (!people.length) return ''
  return (
    '<div class="compare"><table><thead><tr><th>Audience</th>' +
    people.map((x) => `<th>Persona ${x.num}</th>`).join('') +
    '</tr></thead><tbody>' +
    PERSONA_ROWS.filter((k) => people.some((x) => x[k]))
      .map(
        (k) =>
          `<tr><th>${k}</th>` +
          people.map((x) => `<td>${esc(x[k] || '—')}</td>`).join('') +
          '</tr>'
      )
      .join('') +
    '</tbody></table></div>'
  )
}

function logoSetup(p = {}) {
  return (
    '<div class="logoSetup"><label>Does the organization have a logo?<select required name="logoKind" onchange="this.closest(\'.logoSetup\').querySelector(\'.uploads\').hidden=this.value===\'new\'||!this.value">' +
    [
      ['', 'Choose one'],
      ['new', 'No, this is a new brand'],
      ['one', 'Yes, one logo'],
      ['many', 'Yes, multiple versions'],
    ]
      .map(([v, t]) => `<option value="${v}" ${p.logoKind === v ? 'selected' : ''}>${t}</option>`)
      .join('') +
    `</select></label><div class="uploads" ${!p.logoKind || p.logoKind === 'new' ? 'hidden' : ''}><label>Current logo files · optional<input type="file" multiple accept="image/png,image/jpeg,image/webp,image/svg+xml" class="logoFiles"></label><div class="clue">PNG, JPG, SVG or WebP. Up to three versions. ${p.logos?.length ? 'New files replace the previews. Choosing a new brand removes them.' : ''}</div></div></div>`
  )
}

async function logoData(f, p = {}) {
  const logoKind = f.elements.logoKind.value
  const files = [...f.querySelector('.logoFiles').files]
  if (logoKind === 'new') return { logoKind, logos: [] }
  const max = logoKind === 'many' ? 3 : 1
  if ((files.length || p.logos?.length || 0) > max) {
    throw new Error(`Choose up to ${max} logo files for this setting.`)
  }
  if (!files.length) return { logoKind, logos: p.logos || [] }
  const logos = []
  for (const file of files) {
    const img = new Image()
    const url = URL.createObjectURL(file)
    try {
      img.src = url
      await img.decode()
    } catch {
      throw new Error('Could not read that logo. Try a PNG.')
    } finally {
      URL.revokeObjectURL(url)
    }
    const c = document.createElement('canvas')
    for (const size of [800, 560, 360, 220]) {
      const scale = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight))
      c.width = Math.max(1, Math.round(img.naturalWidth * scale))
      c.height = Math.max(1, Math.round(img.naturalHeight * scale))
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      const data = c.toDataURL('image/webp', 0.94)
      if (data.length <= 42000) {
        logos.push(data)
        break
      }
      if (size === 220) throw new Error('Please upload a smaller logo.')
    }
  }
  return { logoKind, logos }
}

async function updateLogos(f) {
  const data = await logoData(f, project())
  await api({ op: 'logos', p: pid, ...data })
  render()
  note('Logo settings saved')
}

function logoContext(p, staff) {
  let html =
    '<section class="brandRef"><small>Current identity</small><h2>' +
    ({ new: 'New brand', one: 'Existing logo', many: 'Existing logo versions' }[p.logoKind] ||
      'Logo status pending') +
    '</h2>'
  if (p.logos?.length) {
    html +=
      '<div class="logoShelf">' +
      p.logos.map((src, n) => `<img src="${esc(src)}" alt="Current logo ${n + 1}">`).join('') +
      '</div>'
  }
  if (staff) {
    html +=
      '<details><summary>Manage project logos</summary><form onsubmit="event.preventDefault();updateLogos(this)">' +
      logoSetup(p) +
      '<button type="submit" class="primary">Save logo settings</button></form></details>'
  }
  if (i === 9) {
    html +=
      '<hr><small>Approved brand attributes</small>' +
      (p.final[8]
        ? `<p class="answer">${esc(p.final[8].v[0])}</p>`
        : '<p>These will appear when the decision maker approves Attribute Spectrum.</p>' +
          btn('View Attribute Spectrum', 'go(8)'))
  }
  return html + '</section>'
}

function strongest(scores) {
  const ranked = AXES.map((pair, j) => {
    const n = scores[j] ?? 50
    return [Math.abs(n - 50), pair.split('|')[Number(n > 50)]]
  })
    .filter((x) => x[0] >= 10)
    .sort((a, b) => b[0] - a[0])
  return ranked.slice(0, 5).map((x) => x[1]).join(', ') || 'Balanced'
}

function traitFields(k, v) {
  const auto = strongest(v.slice(1))
  return (
    `<div id="${k}" oninput="cache(this.id)"><div class="question"><b>Defining attributes</b><p class="clue">Your strongest preferences appear here as you move the sliders. Aim for three to five words. Edit them or add context if needed.</p><textarea aria-label="Defining attributes" data-auto="${!v[0] || v[0] === auto}" oninput="this.dataset.auto=false">${esc(v[0] || auto)}</textarea><button type="button" onclick="useTraits(this)">Use suggested attributes</button></div>` +
    AXES.map((_, j) => `<input type="hidden" value="${v[j + 1] ?? 50}">`).join('') +
    '</div>'
  )
}

function useTraits(b) {
  const box = b.previousElementSibling
  box.value = strongest(values('mine').slice(1))
  box.dataset.auto = 'true'
  cache('mine')
}

function optionsFor(list, v) {
  return (
    '<div class="pickList">' +
    list
      .map(
        (t) =>
          `<button type="button" aria-pressed="${(v || '').split('\n').includes(t)}" onclick="toggleLine(this)">${t}</button>`
      )
      .join('') +
    '</div>'
  )
}

function toggleLine(b) {
  const box = b.closest('.question').querySelector('textarea')
  const label = b.textContent
  let lines = box.value.split('\n').filter(Boolean)
  if (lines.includes(label)) {
    lines = lines.filter((t) => t !== label)
  } else {
    if (KEEP_LIST.includes(label)) {
      lines = lines.filter((t) => (label === 'Nothing' ? !KEEP_LIST.includes(t) : t !== 'Nothing'))
    }
    lines.push(label)
  }
  box.value = lines.join('\n')
  box.dispatchEvent(new Event('input', { bubbles: true }))
}

function syncOptions(e) {
  const box = e.target
  if (box.tagName !== 'TEXTAREA') return
  const lines = box.value.split('\n')
  const q = box.closest('.question')
  q.querySelectorAll('.pickList button').forEach((b) =>
    b.setAttribute('aria-pressed', lines.includes(b.textContent))
  )
  const select = q.querySelector('select')
  if (select) select.value = LOGO_ACTIONS.includes(lines[0]) ? lines[0] : ''
}

function changeAction(menu) {
  const box = menu.closest('.question').querySelector('textarea')
  box.value = [menu.value, ...box.value.split('\n').filter((t) => !LOGO_ACTIONS.includes(t))]
    .filter(Boolean)
    .join('\n')
  box.dispatchEvent(new Event('input', { bubbles: true }))
}

function directionFields(k, v) {
  const fresh = project().logoKind === 'new'
  const first = v[0] || ''
  const box = (title, choices, val, h) =>
    `<div class="question"><b>${title}</b>${choices}<textarea maxlength="6000" aria-label="${title}" placeholder="${h}">${esc(val)}</textarea></div>`
  const choose =
    '<select aria-label="Logo direction" onchange="changeAction(this)"><option value="">Choose a direction or write your own</option>' +
    LOGO_ACTIONS.map((t) => `<option ${first.split('\n')[0] === t ? 'selected' : ''}>${t}</option>`).join('') +
    '</select><p>What should we preserve?</p>' +
    optionsFor(KEEP_LIST, first)
  return (
    `<div id="${k}" oninput="syncOptions(event);cache(this.id)">` +
    (fresh
      ? '<div class="question"><textarea hidden aria-label="New logo">New logo</textarea></div>'
      : box('How much should change?', choose, first, 'Add any other details to preserve.')) +
    box('Where will the logo appear?', optionsFor(LOGO_USES, v[1]), v[1], 'Other uses, sizes or production needs') +
    '</div>'
  )
}

function guided(title, h, value) {
  const list = IDEAS[title]
  return (
    `<div class="question"><b>${title}</b><div class="clue">${h}</div>` +
    (list
      ? `<select aria-label="Suggestions for ${title}" onchange="suggest(this)"><option value="">Choose an idea or write below…</option>${list.map((t) => `<option>${esc(t)}</option>`).join('')}<option value="custom">Other · Write my own</option></select>`
      : '') +
    `<textarea aria-label="${title}" maxlength="6000" placeholder="Write here…">${esc(value || '')}</textarea></div>`
  )
}

function suggest(menu) {
  const box = menu.nextElementSibling
  const word = menu.value
  if (word && word !== 'custom' && !box.value.split(/, |\n/).includes(word)) {
    const extra = (box.value.trim() ? ', ' : '') + word
    if (box.value.length + extra.length <= 6000) {
      box.value += extra
      box.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }
  menu.selectedIndex = 0
  box.focus()
}

function groupSpec(page) {
  return page === 2
    ? [
        'Competitor',
        3,
        [
          'Name or alternative',
          'What do they offer, to whom and how do they reach them?',
          'Why do customers choose them?',
          'Where do customers struggle?',
        ],
      ]
    : [
        'Audience',
        2,
        [
          'Group name',
          'What are they trying to do?',
          'How do they find you?',
          'What gets in their way and how can you help?',
        ],
      ]
}

function grouped(page, value) {
  const [noun, count, labels] = groupSpec(page)
  return (
    `<div class="grouped"><b>${page === 2 ? 'Who competes with us?' : 'Other audiences'}</b><div class="clue">${page === 2 ? 'Compare up to three alternatives. Doing it themselves counts, too.' : 'Add up to two groups if their needs differ from your primary audience. Leave blank if none apply.'}</div>` +
    Array.from({ length: count }, (_, j) => {
      const chunks = (value || '').split(new RegExp(`(?:^|\\n\\n)${noun} ([1-3]) · `))
      const idx = chunks.findIndex((x, n) => n % 2 === 1 && x === String(j + 1))
      const parts =
        idx < 0
          ? []
          : chunks[idx + 1].split(/\n(?:Offer and reach|Strength|Gap|Goal|Discovery|Barrier and help) · /)
      if (!j && value && chunks.length === 1) parts[1] = value
      return (
        `<fieldset><legend>${noun} ${j + 1}</legend>` +
        labels
          .map(
            (t, n) =>
              `<label>${t}${n ? `<textarea maxlength="6000">${esc(parts[n] || '')}</textarea>` : `<input maxlength="180" value="${esc(parts[n] || '')}">`}</label>`
          )
          .join('') +
        '</fieldset>'
      )
    }).join('') +
    '</div>'
  )
}

function collectGroup(group) {
  const [noun] = groupSpec(i)
  const keys = i === 2 ? ['Offer and reach', 'Strength', 'Gap'] : ['Goal', 'Discovery', 'Barrier and help']
  return [...group.querySelectorAll('fieldset')]
    .map((f, j) => {
      const [name, ...answers] = [...f.querySelectorAll('input,textarea')].map((e) => e.value)
      if (![name, ...answers].some((t) => t.trim())) return ''
      return `${noun} ${j + 1} · ${name}${answers.map((a, n) => `\n${keys[n]} · ${a}`).join('')}`
    })
    .filter(Boolean)
    .join('\n\n')
}

function logoAnswers(v) {
  return v && v.length === 3 ? [v[0], v[2]] : v || []
}

function fields(k, v = []) {
  v = JSON.parse(localStorage.getItem(draft(k)) || 'null') || v
  if (i === 8) return traitFields(k, v)
  if (i === 9) return directionFields(k, logoAnswers(v))
  if (i === 1) return `<div id="${k}" oninput="cache(this.id)">${personaFields(k, v)}</div>`
  return (
    `<div id="${k}" oninput="cache(this.id)">` +
    PAGES[i]
      .slice(3)
      .map((q, j) => {
        const [title, h] = q.split('|')
        return (i === 1 && j === 1) || (i === 2 && j === 0) ? grouped(i, v[j]) : guided(title, h, v[j])
      })
      .join('') +
    '</div>'
  )
}

function values(k) {
  const area = el(k)
  if (!area) return []
  if (i === 1) return personaValues(area)
  return [...area.querySelectorAll('.grouped,.question textarea,:scope > input,:scope > label input')].map(
    (x) =>
      x.classList.contains('grouped')
        ? collectGroup(x)
        : x.type === 'checkbox'
          ? x.checked
          : x.type === 'hidden'
            ? +x.value
            : x.value
  )
}

function cache(k) {
  localStorage.setItem(draft(k), JSON.stringify(values(k)))
}

function term(word) {
  return `<button type="button" class="term" aria-description="${esc(MEANINGS[word])}">${word}</button>`
}

let currentTerm = null
let tip = null

function hideTerm() {
  tip?.remove()
  tip = null
  currentTerm = null
}

function showTerm(b) {
  if (!b || currentTerm === b) return
  hideTerm()
  currentTerm = b
  tip = document.createElement('div')
  tip.className = 'termTip'
  tip.setAttribute('aria-hidden', 'true')
  tip.textContent = MEANINGS[b.textContent] || ''
  document.body.appendChild(tip)
  const r = b.getBoundingClientRect()
  const h = tip.offsetHeight
  tip.style.left = `${Math.max(10, Math.min(window.innerWidth - tip.offsetWidth - 10, (r.left + r.right - tip.offsetWidth) / 2))}px`
  tip.style.top = `${r.top > h + 10 ? r.top - h - 6 : r.bottom + 6}px`
}

window.addEventListener('pointerover', (e) => {
  if (e.pointerType === 'mouse') showTerm(e.target.closest?.('.term'))
})
window.addEventListener('pointerout', (e) => {
  if (e.pointerType === 'mouse' && currentTerm === e.target && document.activeElement !== currentTerm) {
    hideTerm()
  }
})
window.addEventListener('pointerdown', (e) => {
  if (currentTerm && currentTerm !== e.target) hideTerm()
})
window.addEventListener('focusin', (e) => showTerm(e.target.closest?.('.term')))
window.addEventListener('focusout', (e) => {
  if (e.target === currentTerm) hideTerm()
})
window.addEventListener('click', (e) => showTerm(e.target.closest?.('.term')))
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') hideTerm()
})
window.addEventListener('scroll', hideTerm, true)
window.addEventListener('resize', hideTerm)

function teamText(value) {
  return esc(value)
    .split(/\r?\n/)
    .map((line) => {
      if (/^Competitor [1-3] · /.test(line)) {
        return `<strong class="competitorTitle">${line}</strong>`
      }
      return line
        ? `<span class="inputLine">${line.replace(/^(Offer and reach|Strength|Gap) · /, '<strong class="inputLabel">$1</strong> · ')}</span>`
        : ''
    })
    .join('')
}

function answer(n, v, approved = false, teamView = false) {
  if (!v) return ''
  if (n === 2 && teamView && v.slice(1).some(Boolean)) {
    const overall = v
      .slice(1)
      .map((value, j) =>
        value ? `<b>${PAGES[2][4 + j].split('|')[0]}</b><div class="answer">${esc(value)}</div>` : ''
      )
      .join('')
    return `${answer(2, [v[0]], false, true)}<div class="overallReview"><h3>Overall assessment</h3>${overall}</div>`
  }
  if (n === 9) v = logoAnswers(v)
  if (n === 1) return comparison(v)
  return (
    PAGES[n]
      .slice(3)
      .map((x, j) =>
        v[j]
          ? `<b>${x.split('|')[0]}</b><div class="answer">${(teamView && n === 2 && j === 0 ? teamText : esc)(
              (n === 2 && j === 0) || (n === 1 && j === 1)
                ? v[j].replace(/^(?:Offer and reach|Strength|Gap|Goal|Discovery|Barrier and help) · $\n?/gm, '')
                : v[j]
            )}</div>`
          : ''
      )
      .join('') +
    (n === 8 && (i === 11 || i === 12 || approved)
      ? AXES.map(
          (x, j) =>
            `<div class="row">${x.split('|').map(term).join(`<b>${v[j + 1]}</b>`)}</div><div class="track"><div style="width:${v[j + 1]}%"></div></div>`
        ).join('')
      : '')
  )
}

function copyButton(author, target) {
  return `<div class="copyAction">${btn('Use as starting point', `copyResponse(this,'${author}','${target}')`)}</div>`
}

function copyResponse(button, author, target, replace = false) {
  const area = el(target)
  const p = project()
  const entry = p.entries[i]?.[author]
  if (!area || !entry || p.final[i]) return note('Refresh responses and try again.')
  const existing = values(target)
  if (
    !replace &&
    existing.some((v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? v !== 50 : v))
  ) {
    button.parentElement.innerHTML =
      `<p>Replace your ${target === 'decision' ? 'Final direction' : 'personal'} draft with the response from ${esc(who(author).name)}?</p>` +
      btn('Replace draft', `copyResponse(this,'${author}','${target}',true)`, 'primary') +
      btn('Keep my draft', `this.parentElement.outerHTML=copyButton('${author}','${target}')`)
    return
  }
  const source = who(author).name
  localStorage.setItem(draft(target), JSON.stringify(entry))
  render()
  const dest = el(target)
  const message = document.createElement('p')
  message.setAttribute('role', 'status')
  message.style.cssText = 'padding:12px;background:#e2f6e9;color:#145c36;border-radius:8px;font-weight:650'
  message.textContent = `Copied from ${source} into ${target === 'decision' ? 'Final direction' : 'your response'}. ${i === 8 ? 'The spectrum positions were copied too. ' : ''}You can edit this draft before ${target === 'decision' ? 'approving.' : 'sharing.'}`
  dest.before(message)
  dest.querySelector('input:not([type=hidden]),textarea:not([hidden])')?.focus({ preventScroll: true })
  message.scrollIntoView({ block: 'center' })
}

async function approveSpectrum() {
  const v = values('mine')
  if (!v[0].trim()) return note('Add your defining attributes before approval.')
  await api({ op: 'approve', p: pid, i: 8, v })
  localStorage.removeItem(draft('mine'))
  render()
  note('Final direction approved')
}

async function save(k) {
  const v = values(k)
  await api({ op: k === 'mine' ? 'save' : 'approve', p: pid, i, v })
  localStorage.removeItem(draft(k))
  render()
  note(k === 'mine' ? 'Shared with your team' : 'Approved and added to the toolkit')
}

async function reopen() {
  if (confirm('Remove this section from the toolkit while you revise it?')) {
    const v = project().final[i].v
    await api({ op: 'reopen', i, p: pid })
    localStorage.setItem(draft(i === 8 ? 'mine' : 'decision'), JSON.stringify(v))
    render()
  }
}

function renderSignIn(errorMessage = '', successMessage = '', devMagicUrl = '') {
  el('account').innerHTML = ''
  el('root').innerHTML = `
    <section class="authCard">
      <small>Kelp’s Brand Studio</small>
      <h1>Sign in with a link</h1>
      <p>Enter the email address invited to your project. We’ll email you a one-click sign-in link—no password required.</p>
      ${errorMessage ? `<div class="authAlert error" role="alert">${esc(errorMessage)}</div>` : ''}
      ${successMessage ? `<div class="authAlert ok" role="status">${esc(successMessage)}</div>` : ''}
      ${
        devMagicUrl
          ? `<div class="authAlert ok">Local dev mode (no email service configured): <a href="${esc(devMagicUrl)}">Click here to sign in &rarr;</a></div>`
          : ''
      }
      <form onsubmit="event.preventDefault();submitSignIn(this)">
        <label>Email address
          <input required type="email" name="email" autocomplete="email" placeholder="you@company.com" />
        </label>
        <button type="submit" class="primary">Email me a sign-in link</button>
      </form>
    </section>
  `
}

async function submitSignIn(form) {
  const email = form.elements.email.value.trim()
  const submit = form.querySelector('button[type="submit"]')
  submit.disabled = true
  submit.textContent = 'Sending link…'
  try {
    const res = await requestMagicLink(email)
    renderSignIn('', res.message, res.devMagicUrl || '')
  } catch (err) {
    renderSignIn(err.message)
  }
}

async function leaveProject() {
  try {
    await logoutSession()
  } catch {
    // ignore
  }
  s = null
  id = ''
  pid = ''
  lastInvite = null
  renderSignIn()
}

async function createProject(form) {
  const submit = form.querySelector('button[type="submit"]')
  submit.disabled = true
  try {
    const a = Object.fromEntries(new FormData(form))
    const data = await logoData(form)
    const res = await api({ op: 'create', name: a.name, ...data })
    const created = res.projects.at(-1)
    if (created) {
      go(-2, created.id)
      note(`Created ${created.name}`)
    }
  } finally {
    submit.disabled = false
  }
}

async function inviteMember(form) {
  const a = Object.fromEntries(new FormData(form))
  const submit = form.querySelector('button[type="submit"]')
  submit.disabled = true
  try {
    await api({
      op: a.member ? 'updateMember' : 'invite',
      p: pid,
      member: a.member || undefined,
      name: a.name,
      email: a.email.trim().toLowerCase(),
      role: a.role,
    })
    render()
    el('invite')?.scrollIntoView({ block: 'center' })
  } finally {
    submit.disabled = false
  }
}

async function resendMemberInvite(memberId) {
  await api({ op: 'resendInvite', p: pid, member: memberId })
  render()
  el('invite')?.scrollIntoView({ block: 'center' })
}

async function removeProjectMember(memberId, memberName) {
  if (!confirm(`Remove ${memberName} from this project? Their existing responses will stay archived.`)) {
    return
  }
  await api({ op: 'removeMember', p: pid, member: memberId })
  render()
  note(`${memberName} removed`)
}

function invitePanel() {
  if (!lastInvite) return '<div id="invite"></div>'
  const { member, projectName, url, emailSent, emailReason } = lastInvite
  const body = [
    `Hi ${member.name},`,
    '',
    `You have been invited to ${projectName} in Kelp’s Brand Studio as a ${member.role}.`,
    '',
    'Click your personal sign-in link below (valid for 7 days):',
    url,
    '',
    '— Kelp',
  ].join('\n')
  const compose = `mailto:${member.email}?subject=${encodeURIComponent(`Kelp’s Brand Studio invitation | ${projectName}`)}&body=${encodeURIComponent(body)}`
  return `
    <div id="invite">
      <section class="hint">
        <div class="row">
          <h2>${esc(member.name)}</h2>
          <span class="badge ${emailSent ? 'sent' : 'warn'}">${emailSent ? 'Magic link emailed' : 'Email not sent · copy link below'}</span>
        </div>
        <p>${
          emailSent
            ? `We emailed a one-click sign-in link to <strong>${esc(member.email)}</strong>. You can also copy the link below if you want to send it directly.`
            : `Email delivery is not configured (${esc(emailReason || 'no RESEND_API_KEY')}). Copy the invitation below or open an email draft to send it manually.`
        }</p>
        <textarea readonly aria-label="Invitation" style="min-height:190px" onclick="this.select()">${esc(body)}</textarea>
        <nav>
          ${btn('Copy login link', 'copyInviteLink()', 'primary')}
          ${btn('Copy full message', 'copyInviteMessage()')}
          <a class="mail" href="${esc(compose)}">Open email draft</a>
          ${btn('Done', 'clearInvite()')}
        </nav>
      </section>
    </div>
  `
}

async function copyInviteLink() {
  if (!lastInvite?.url) return
  try {
    await navigator.clipboard.writeText(lastInvite.url)
    note('Sign-in link copied')
  } catch {
    note('Could not copy automatically. Select the link from the box.')
  }
}

async function copyInviteMessage() {
  const box = el('invite')?.querySelector('textarea')
  if (!box) return
  box.select()
  try {
    await navigator.clipboard.writeText(box.value)
    note('Invitation copied')
  } catch {
    note('Invitation selected. Press Copy to copy it.')
  }
}

function clearInvite() {
  lastInvite = null
  render()
}

function memberProgress(p, x, staff) {
  const shared = p.sharedSteps?.[x.id] || []
  const states = PAGES.map((_, n) => (shared.includes(n) ? 'Shared' : p.final?.[n] ? 'Closed' : 'Open'))
  const next = states.indexOf('Open')
  const status =
    next >= 0
      ? `Next open exercise · ${PAGES[next][0]}`
      : shared.length === PAGES.length
        ? 'All exercises shared'
        : 'No open exercises'
  return (
    `<div class="memberProgress" style="--ink:${color(x)}">` +
    roster(x, staff) +
    `<div class="row"><b>${shared.length} of ${PAGES.length} shared</b><span>${status}</span></div>` +
    `<details><summary><span class="steps" aria-hidden="true">${states
      .map((label, n) => `<span class="${label}" title="${esc(PAGES[n][0])} · ${label}">${n + 1}</span>`)
      .join('')}</span>Exercise details</summary>` +
    states
      .map(
        (label, n) =>
          `<div class="stepRow"><span>${String(n + 1).padStart(2, '0')} · ${esc(PAGES[n][0])}</span><b class="${label}">${label}</b></div>`
      )
      .join('') +
    '</details></div>'
  )
}

function roster(x, staff) {
  const manage = staff && x.project === pid && x.id !== id
  return (
    `<div class="roster row">` +
    identity(x) +
    (staff && x.email ? `<span class="muted">${esc(x.email)}</span>` : '') +
    (manage
      ? `<div class="flex">
          ${btn('Send login link', `resendMemberInvite('${esc(x.id)}')`)}
          <details>
            <summary>Edit</summary>
            <form onsubmit="event.preventDefault();inviteMember(this)">
              <input type="hidden" name="member" value="${esc(x.id)}" />
              <label>Full name<input name="name" required maxlength="90" value="${esc(x.name)}" /></label>
              <label>Email<input type="email" name="email" required value="${esc(x.email || '')}" /></label>
              <label>Role
                <select name="role">
                  ${['Stakeholder', 'Decision Maker', 'Kelp']
                    .map((r) => `<option ${x.role === r ? 'selected' : ''}>${r}</option>`)
                    .join('')}
                </select>
              </label>
              <div class="actions">
                <button type="submit" class="primary">Save &amp; send new link</button>
                ${btn('Remove', `removeProjectMember('${esc(x.id)}','${esc(x.name).replaceAll("'", "\\'")}')`, 'danger')}
              </div>
            </form>
          </details>
        </div>`
      : '') +
    '</div>'
  )
}

function inviteForm() {
  return `
    <form class="flex" onsubmit="event.preventDefault();inviteMember(this)">
      <input style="flex:1;min-width:160px" required maxlength="90" name="name" placeholder="Full name" />
      <input style="flex:1;min-width:200px" type="email" name="email" placeholder="Email address" aria-label="Email address" required />
      <select name="role" aria-label="Role">
        <option>Stakeholder</option>
        <option>Decision Maker</option>
        <option>Kelp</option>
      </select>
      <button type="submit" class="primary">Invite &amp; email link</button>
    </form>
  `
}

function projectCreateForm() {
  return `
    <form class="flex" onsubmit="event.preventDefault();createProject(this)">
      <input style="flex:1;min-width:200px" required maxlength="90" name="name" placeholder="Client or project name" />
      ${logoSetup()}
      <button type="submit" class="primary">Create project</button>
    </form>
  `
}

function color(x) {
  const n = s.people.findIndex((y) => y.id === x.id)
  return (
    ['#5547df', '#bf480d', '#007b71', '#b52469', '#1968ad', '#68770c', '#863898', '#9e6810'][n] ||
    `hsl(${(Math.max(0, n) * 137.508) % 360} 70% 35%)`
  )
}

function face(x) {
  const parts = (x.name || '?').trim().split(/\s+/)
  const letters = [parts[0], ...(parts.length > 1 ? [parts.at(-1)] : [])]
    .map((t) => Array.from(t)[0])
    .join('')
    .toUpperCase()
  return `<span class="face" aria-hidden="true" style="--ink:${color(x)}">${x.photo ? `<img alt="" src="${esc(x.photo)}">` : esc(letters)}</span>`
}

function identity(x, status = '') {
  return `<span class="identity">${face(x)}<span><strong>${esc(x.name)}${x.id === id ? ' (you)' : ''}</strong><em>${esc(x.role)}${status}</em></span></span>`
}

async function profilePhoto(file, owner) {
  if (!file && !confirm('Remove your profile photo?')) return
  let photo = ''
  if (file) {
    try {
      const img = new Image()
      const url = URL.createObjectURL(file)
      try {
        img.src = url
        await img.decode()
      } finally {
        URL.revokeObjectURL(url)
      }
      const c = document.createElement('canvas')
      const size = Math.min(img.naturalWidth, img.naturalHeight)
      c.width = c.height = 160
      const g = c.getContext('2d')
      g.fillStyle = 'white'
      g.fillRect(0, 0, 160, 160)
      g.drawImage(img, (img.naturalWidth - size) / 2, (img.naturalHeight - size) / 2, size, size, 0, 0, 160, 160)
      photo = c.toDataURL('image/jpeg', 0.82)
      if (photo.length > 32000) photo = c.toDataURL('image/jpeg', 0.55)
    } catch {
      return note('Choose a JPG, PNG or WebP image.')
    }
  }
  if (id !== owner) return
  await api({ op: 'photo', photo })
  render()
  note(photo ? 'Profile photo saved' : 'Photo removed')
}

function researchCard(p, step, staff) {
  const item = p.research?.[step]
  const dateLabel = item?.updatedAt
    ? new Date(item.updatedAt).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : ''
  const linksHtml = item?.links?.length
    ? `<div class="researchLinks">${item.links
        .map(
          (l) =>
            `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`
        )
        .join(' · ')}</div>`
    : ''
  const linksText = (item?.links || []).map((l) => `${l.label} | ${l.url}`).join('\n')

  if (!item && !staff) return ''

  const editor = staff
    ? `
      <details class="researchEditor noprint">
        <summary>${item ? 'Edit Kelp research note' : '+ Add Kelp research note for this exercise'}</summary>
        <form onsubmit="event.preventDefault();saveResearchNote(this, ${step})">
          <label>Research note
            <span>Visible to everyone on this project as context for this exercise.</span>
            <textarea name="note" maxlength="2000" placeholder="Add context, observations, or questions for the client to confirm…">${esc(item?.note || '')}</textarea>
          </label>
          <label>Reference links (optional)
            <span>One per line, formatted as Label | https://example.com</span>
            <textarea name="links" rows="3" placeholder="Homepage | https://example.com&#10;About page | https://example.com/about">${esc(linksText)}</textarea>
          </label>
          <div class="actions">
            <button type="submit" class="primary">Save research note</button>
            ${item ? btn('Remove note', `clearResearchNote(${step})`, 'danger') : ''}
          </div>
        </form>
      </details>
    `
    : ''

  if (!item && staff) {
    return `<section class="noprint" style="padding:14px 20px">${editor}</section>`
  }

  return `
    <section class="hint">
      <small>Kelp research note${dateLabel ? ` · ${esc(dateLabel)}` : ''}</small>
      ${item.note ? `<p style="white-space:pre-wrap;margin-bottom:8px">${esc(item.note)}</p>` : ''}
      ${linksHtml}
      ${editor}
    </section>
  `
}

async function saveResearchNote(form, step) {
  const noteText = form.elements.note.value.trim()
  const rawLinks = form.elements.links.value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf('|')
      if (idx > -1) {
        return { label: line.slice(0, idx).trim(), url: line.slice(idx + 1).trim() }
      }
      return { label: line.replace(/^https?:\/\//i, ''), url: line }
    })
  await api({ op: 'research', p: pid, i: step, note: noteText, links: rawLinks })
  render()
  note('Research note saved')
}

async function clearResearchNote(step) {
  await api({ op: 'research', p: pid, i: step, note: '', links: [] })
  render()
  note('Research note removed')
}

function spectrum(team, entries, final, dm) {
  const members = team.filter((x) => entries[x.id] || (!final && x.id === id) || final?.id === x.id)
  const legend = team
    .map(
      (x) =>
        `<div>${identity(
          x,
          (x.role === 'Decision Maker' ? ' · ◆ Final direction' : '') +
            (!entries[x.id] ? (x.id === id && !final ? ' · Draft' : ' · Waiting') : '')
        )}${entries[x.id]?.[0] ? `<div class="axisNote">${esc(entries[x.id][0])}</div>` : ''}</div>`
    )
    .join('')
  return (
    `<section id="spectrum"><div class="row"><h2>Team spectrum</h2>${btn('Refresh responses', 'refresh()')}</div><p>${
      final
        ? 'The diamond marks the approved direction. All positions are locked.'
        : dm
          ? 'Drag your diamond to set the final direction. The colored circles show submitted team responses. Approve below when ready.'
          : 'Drag your circle or use the arrow keys. Share your response to compare positions. The decision maker’s diamond sets the final direction.'
    }</p><div class="keyring">${legend}</div>` +
    AXES.map((pair, j) => {
      const [left, right] = pair.split('|')
      function marker(name, ink, num, kind, editable) {
        const label = esc(name)
        const desc = `${label} · ${num}/100`
        return `<div class="pin ${kind === 'decision' ? 'diamond ' : ''}${editable ? 'move' : 'fixed'}" style="--ink:${ink};left:${num}%" data-name="${label}" data-num="${num}" ${
          editable
            ? `role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${num}" data-field="mine"`
            : 'role="img"'
        } tabindex="0" aria-label="${label} · ${left} to ${right}${editable ? '' : ` · ${num}/100`}"><i></i><span>${desc}</span></div>`
      }
      const points = members
        .map((x) => {
          const editable = x.id === id && !final
          const lead = x.role === 'Decision Maker'
          const score =
            final?.id === x.id ? final.v[j + 1] : editable ? values('mine')[j + 1] : entries[x.id][j + 1]
          return marker(
            x.name + (lead ? ' · Final direction' : ''),
            color(x),
            score ?? 50,
            lead ? 'decision' : 'mine',
            editable
          )
        })
        .join('')
      return `<div class="axis"><div class="row">${term(left)}${term(right)}</div><div class="rail" data-axis="${j}">${points}</div></div>`
    }).join('') +
    '</section>'
  )
}

function alignPins(rail) {
  const lanes = []
  for (const pin of [...rail.children].sort(
    (a, b) => Number(b.classList.contains('move')) - Number(a.classList.contains('move'))
  )) {
    const pos = (rail.clientWidth * Number(pin.dataset.num)) / 100
    let lane = 0
    while (lanes[lane]?.some((v) => Math.abs(v - pos) < 29)) lane++
    ;(lanes[lane] ??= []).push(pos)
    pin.style.top = `${16 + lane * 29}px`
    pin.style.setProperty('--stem', `${lane * 29}px`)
    const half = Math.min(105, rail.clientWidth / 2)
    pin.style.setProperty('--shift', `${Math.max(half, Math.min(rail.clientWidth - half, pos)) - pos}px`)
    pin.style.setProperty('--rail', `${rail.clientWidth}px`)
  }
  rail.style.height = `${6 + 29 * Math.max(1, lanes.length)}px`
}

function bindPins() {
  document.querySelectorAll('.rail').forEach((rail) => {
    alignPins(rail)
    rail.querySelectorAll('.move').forEach((pin) => {
      const update = (value) => {
        const n = Math.min(100, Math.max(0, Math.round(value)))
        pin.dataset.num = n
        pin.style.left = `${n}%`
        pin.setAttribute('aria-valuenow', n)
        pin.querySelector('span').textContent = `${pin.dataset.name} · ${n}/100`
        const k = pin.dataset.field
        el(k).querySelectorAll('input')[Number(rail.dataset.axis)].value = n
        const words = el(k).querySelector('textarea')
        if (words.dataset.auto === 'true') words.value = strongest(values(k).slice(1))
        cache(k)
        alignPins(rail)
      }
      pin.setScore = update
      let offset = 0
      pin.onpointerdown = (e) => {
        if (e.button !== 0) return
        pin.focus({ preventScroll: true })
        pin.setPointerCapture(e.pointerId)
        offset = e.clientX - rail.getBoundingClientRect().left - (rail.clientWidth * Number(pin.dataset.num)) / 100
      }
      pin.onpointermove = (e) => {
        if (pin.hasPointerCapture(e.pointerId)) {
          update(((e.clientX - rail.getBoundingClientRect().left - offset) * 100) / rail.clientWidth)
        }
      }
      pin.onkeydown = (e) => {
        const n = Number(pin.dataset.num)
        const d = e.shiftKey ? 10 : 1
        const next = {
          ArrowRight: n + d,
          ArrowUp: n + d,
          ArrowLeft: n - d,
          ArrowDown: n - d,
          Home: 0,
          End: 100,
        }[e.key]
        if (next !== undefined) {
          e.preventDefault()
          update(next)
        }
      }
    })
  })
}

window.addEventListener('resize', () => document.querySelectorAll('.rail').forEach(alignPins))

function earlyToggle(role, entry, final, on) {
  if (role !== 'Kelp' || !entry || final) return ''
  const icon = on
    ? '<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>'
    : '<path d="M2 9Q12 21 22 9M5 12l-2 3m6-1-1 4m7-4 1 4m3-6 2 3"/>'
  return `<button id="visibilityToggle" type="button" role="switch" aria-label="Show my suggestion before others respond" aria-checked="${on}" onclick="guidance(${!on})"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>Show my suggestion before others respond<span>${on ? 'On' : 'Off'}</span></button>`
}

async function guidance(on) {
  if (me().role !== 'Kelp') return
  await api({ op: 'guide', p: pid, i, on })
  render()
  el('visibilityToggle')?.focus({ preventScroll: true })
}

function approvals(p) {
  return PAGES.filter((_, j) => p.final?.[j]).length
}

function creativeBrief(p) {
  if (approvals(p) !== 11) {
    return `<section class="noprint hint"><h2>Creative Brief</h2><p>Your Creative Brief will appear here automatically once the decision maker approves all 11 exercises (${approvals(p)} of 11 approved so far).</p></section>`
  }
  const items = [
    ['Why now', 0, 1],
    ['Who we’re reaching', 1, 0],
    ['Why they choose us', 2, 2],
    ['Our purpose', 3, 0],
    ['How we sound', 4, 0],
    ['The promise to lead with', 5, 1],
    ['What to keep or change', 6, 2],
    ['Where to stand apart', 7, 2],
    ['Design attributes', 8, 0],
    ['Logo direction', 9, 0],
    ['Applications', 9, 1],
    ['Photography and illustration', 10, 2],
  ]
  return (
    `<section class="brief"><small>Creative Brief</small><h2>${esc(p.name)}</h2><p>Selected from the 11 approved exercises. The complete responses follow.</p>` +
    items
      .map(
        ([title, n, j]) =>
          `<div><b>${title}</b><div class="answer">${esc(
            n === 9
              ? logoAnswers(p.final[n].v)[j]
              : n === 1
                ? Object.values(profiles(p.final[n].v)[0]).filter(Boolean).join(' · ')
                : p.final[n].v[j]
          )}</div></div>`
      )
      .join('') +
    '</section>'
  )
}

function production(p) {
  const v = p.production || ['']
  return (
    '<section><small>Kelp only</small><h1>Identity checklist</h1><p>Check each item against the finished work. This list is shared with Kelp staff and stays out of the client toolkit.</p><form id="production" onsubmit="event.preventDefault();saveProduction(this)">' +
    CHECKS.map(
      (t, n) => `<label class="checkRow"><input type="checkbox" ${v[n + 1] ? 'checked' : ''}> ${t}</label>`
    ).join('') +
    `<label>Handoff notes<textarea maxlength="6000">${esc(v[0])}</textarea></label><button type="submit" class="primary">Save checklist</button></form></section>`
  )
}

async function saveProduction(form) {
  const v = [
    form.querySelector('textarea').value,
    ...[...form.querySelectorAll('input[type="checkbox"]')].map((t) => t.checked),
  ]
  await api({ op: 'production', p: pid, v })
  render()
  note('Checklist saved for Kelp')
}

function roleProgress(p, dm) {
  const next = PAGES.findIndex((_, n) => !p.final?.[n] && !p.entries?.[n]?.[id])
  const done = PAGES.filter((_, n) => p.entries?.[n]?.[id]).length
  const pending = PAGES.findIndex((_, n) => !p.final?.[n])
  const target = next >= 0 ? next : dm && pending >= 0 ? pending : 11
  return { done, target }
}

function roleCard(p, u, dm, staff) {
  const { done, target } = roleProgress(p, dm)
  return `<section class="hint"><small>Your role · ${esc(u.role)}</small><h2>${esc(u.name)}</h2><p>${
    dm
      ? 'After sharing your perspective, review the team’s ideas. Give everyone time to respond before you approve each section.'
      : staff
        ? 'Use Project team to invite participants via email link. You can share your recommendation in advance on any exercise where the client needs a starting point.'
        : 'Bring examples from your day-to-day work. Your input helps the decision maker understand what customers and staff experience.'
  }</p>
  <b>${done} of 11 responses shared by you</b><progress aria-label="Your shared responses" max="11" value="${done}"></progress>
  ${btn(target === 11 ? 'View toolkit →' : `Go to ${PAGES[target][0]} →`, `go(${target})`, 'primary')}</section>`
}

function welcome(p, u, dm, staff) {
  const { done, target } = roleProgress(p, dm)
  return `<article><small>Welcome to Kelp’s Brand Studio</small><h1>What should people remember about ${esc(p.name)}?</h1><p>Bring your team’s ideas together in one guide for the people who write, design and speak for your brand.</p>${btn(
    target === 11 ? 'View your toolkit →' : `${done ? 'Continue with ' : 'Begin with '}${PAGES[target][0]} →`,
    `go(${target})`,
    'green'
  )}</article>
  <section><small>What you’ll build</small><h2>One guide in two parts</h2>
  <p><b>01 &nbsp; Brand strategy</b><br>Decide who you’re trying to reach, why they would choose you and how to talk to them. You’ll leave with a clear promise and examples of what to say.</p>
  <p><b>02 &nbsp; Brand identity</b><br>Turn those ideas into design choices. Agree on the feel of your logo, colors, type and photography, and decide how those choices should work together.</p></section>
  <section><small>How it works</small><h2>Start on your own time</h2>
  <p><b>1. Give your take.</b> Work through one exercise at a time, whenever it suits you. Short notes and real examples are enough. Unshared drafts stay in this browser. Come back on the same device and browser to finish them.</p>
  <p><b>2. Compare notes.</b> Select “Share with team” to reveal the other responses and slider positions for that exercise. In Team spectrum, the decision maker can compare submitted positions immediately and set the final direction with the diamond. When Kelp provides a starting suggestion, you’ll see it clearly labeled. You can update your answer until approval.</p>
  <p><b>3. Agree on a direction.</b> The decision maker reviews the responses and chooses or rewrites the final wording. Approval locks that exercise. Only approved decisions appear in the printable toolkit.</p>
  <h3>Working together as a group?</h3>
  <p>Whether you're meeting in person or virtually, each participant should sign in with their own link and navigate to the same exercise. Take a few minutes to complete the exercise independently before sharing your responses. This helps everyone contribute their own perspective without being influenced by others.</p>
  <p>Once everyone has submitted their answers, refresh the responses to review them together. Discuss where your perspectives align, explore differences and work toward a shared direction.</p>
  <p>Your designated Decision Maker can then consolidate the team's feedback and approve the final direction, either during the meeting or at a later time.</p></section>
  <section><small>What you’ll receive</small><h2>Your brand strategy and identity toolkit</h2>
  <p>Once your decision maker approves all 11 exercises, Kelp’s Brand Studio brings the final answers together in one guide. Each section shows who approved it and when. Individual responses and drafts stay out of the guide.</p>
  <p>The toolkit covers your audience, what sets you apart, and how your brand should sound and look. It opens with a Creative Brief built automatically from your approved answers, including your primary audience, promise, voice and visual direction. The full guide follows, including your attribute spectrum.</p>
  <p>Select <b>View toolkit</b>, then <b>Print / Save PDF</b> to share a copy with your team or a creative partner.</p></section>
  ${roleCard(p, u, dm, staff)}`
}

function furtherReading(step) {
  const item = READING[step]
  if (!item) return ''
  return `<footer class="reading noprint"><a href="${item[1]}" target="_blank" rel="noopener noreferrer" aria-label="${esc(item[0])} by Luke Kenney, opens in a new tab">${esc(item[0])} ↗</a><div>By Luke Kenney · Kelp</div></footer>`
}

function visibilityEye(p, n, staff) {
  if (!staff || p.final?.[n] || !p.guides?.[n]?.[id] || !p.entries?.[n]?.[id]) return ''
  return '<svg role="img" aria-label="Your suggestion is visible before others respond" viewBox="0 0 24 24" width="17" height="17" style="flex:0 0 17px;margin-left:auto!important;color:#5547df" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><title>Your suggestion is visible before others respond.</title><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>'
}

function draftForStep(step, k = 'mine') {
  try {
    return JSON.parse(localStorage.getItem(['kbsDraft', id, pid, step, k].join(':')) || 'null')
  } catch {
    return null
  }
}

function hasDraftContent(v) {
  if (!Array.isArray(v)) return false
  return v.some((val) => (typeof val === 'string' ? val.trim() : typeof val === 'number' ? val !== 50 : Boolean(val)))
}

function renderKelpRecommendations(p, team) {
  const preparedDate = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
  const kelpMembers = team.filter((x) => x.role === 'Kelp')
  let completedCount = 0
  let draftCount = 0

  const sections = PAGES.map((page, n) => {
    const entries = p.entries?.[n] || {}
    const contributors = kelpMembers
      .filter((member) => entries[member.id])
      .map((member) => ({ member, values: entries[member.id], isDraft: false }))

    const localDraft = draftForStep(n, 'mine')
    const currentUser = me()
    if (
      currentUser?.role === 'Kelp' &&
      hasDraftContent(localDraft) &&
      JSON.stringify(localDraft) !== JSON.stringify(entries[id] || null)
    ) {
      draftCount++
      const existingIdx = contributors.findIndex((c) => c.member.id === id)
      if (existingIdx >= 0) {
        contributors[existingIdx] = { member: currentUser, values: localDraft, isDraft: true }
      } else {
        contributors.push({ member: currentUser, values: localDraft, isDraft: true })
      }
    }

    const research = p.research?.[n]
    const hasContent = contributors.length > 0
    if (hasContent) completedCount++

    const researchDate = research?.updatedAt
      ? new Date(research.updatedAt).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : ''

    const researchHtml = research
      ? `<div class="pdfResearch">
          <small>Kelp research note${researchDate ? ` · ${esc(researchDate)}` : ''}</small>
          ${research.note ? `<p style="white-space:pre-wrap;margin:6px 0 8px">${esc(research.note)}</p>` : ''}
          ${
            research.links?.length
              ? `<div class="researchLinks">${research.links
                  .map(
                    (l) =>
                      `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`
                  )
                  .join(' · ')}</div>`
              : ''
          }
        </div>`
      : ''

    const bodyHtml = contributors.length
      ? contributors
          .map(
            ({ member, values: vals, isDraft }) => `
              <div class="pdfContrib" style="--ink:${color(member)}">
                <div class="pdfContribHeader">
                  ${identity(member, isDraft ? ' · Draft (not yet shared)' : '')}
                  ${isDraft ? '<span class="badge warn">Draft · Not yet shared</span>' : '<span class="badge sent">Kelp recommendation</span>'}
                </div>
                <div class="pdfContribBody">${answer(n, vals, true, true)}</div>
              </div>
            `
          )
          .join('')
      : '<div class="pdfIncomplete">Incomplete — no Kelp recommendation has been added for this exercise yet.</div>'

    return `
      <section class="pdfExercise">
        <div class="row">
          <h2>${n + 1} · ${page[0]}</h2>
          ${
            !hasContent
              ? '<span class="badge warn">Incomplete</span>'
              : contributors.some((c) => c.isDraft)
                ? '<span class="badge warn">Includes draft</span>'
                : ''
          }
        </div>
        ${researchHtml}
        ${bodyHtml}
        <div class="noprint" style="margin-top:14px">${btn('Edit exercise →', `go(${n})`)}</div>
      </section>
    `
  }).join('')

  return (
    `<article>
      <small>Kelp recommendations · For discussion</small>
      <h1>${esc(p.name)}</h1>
      <p>Prepared ${esc(preparedDate)} · ${completedCount} of 11 exercises with Kelp recommendations${
        draftCount ? ` · ${draftCount} unshared ${draftCount === 1 ? 'draft' : 'drafts'} included` : ''
      }. For discussion only — not yet client-approved.</p>
    </article>` +
    `<nav class="noprint">${btn('Print / Save PDF', 'window.print()', 'primary')}${btn('Refresh', 'refresh()')}${btn('View approved toolkit →', 'go(11)')}</nav>` +
    sections
  )
}

function renderToolkit(p) {
  const approvedCount = approvals(p)
  return (
    `<article><small>Brand strategy &amp; identity toolkit</small><h1>${esc(p.name)}</h1><p>${approvedCount} of 11 exercises approved.</p></article>` +
    `<nav class="noprint">${btn('Print / Save PDF', 'window.print()', 'primary')}${btn('Refresh toolkit', 'refresh()')}</nav>` +
    creativeBrief(p) +
    PAGES.map((page, n) => {
      const fin = p.final?.[n]
      if (fin) {
        return `<section class="pdfExercise"><h2>${n + 1} · ${page[0]}</h2><div class="pdfContribBody">${answer(n, fin.v, true, true)}</div><p class="muted">Approved by ${esc(who(fin.id).name)} · ${esc(fin.date.slice(0, 10))}</p><div class="noprint">${btn('View exercise', `go(${n})`)}</div></section>`
      }
      return `<section class="noprint"><div class="row"><h2>${n + 1} · ${page[0]}</h2><span class="badge">In progress</span></div><p class="muted">Not yet approved by the Decision Maker.</p>${btn('Open exercise →', `go(${n})`)}</section>`
    }).join('')
  )
}

function render() {
  hideTerm()
  if (!s) {
    renderSignIn()
    return
  }
  const u = me()
  if (!u) {
    renderSignIn('Please sign in to access your project.')
    return
  }
  const p = project()
  const dm = u.role === 'Decision Maker'
  const staff = u.role === 'Kelp'
  const root = el('root')

  el('account').innerHTML =
    btn(face(u) + (u.photo ? 'Change photo' : 'Add photo'), "el('photoInput').click()", 'photoBtn') +
    `<input hidden style="display:none" id="photoInput" type="file" accept="image/jpeg,image/png,image/webp" onchange="if(this.files.length)profilePhoto(this.files[0],'${esc(id)}');this.value=String()"> ` +
    (u.photo ? btn('Remove photo', `profilePhoto(null,'${esc(id)}')`) : '') +
    `<span>${tag(u)}</span>` +
    ((s.isAdmin || s.projects.length > 1) && p ? btn('All projects', "go(-2,'')") : '') +
    btn('Sign out', 'leaveProject()')

  if (!p) {
    root.innerHTML =
      `<article><small>Kelp workspace</small><h1>Brand projects</h1><p>Add clients, send one-click email invitations, and guide their team through Luke’s 11 brand strategy and identity exercises.</p></article>` +
      (s.isAdmin ? `<section><h2>Start a client project</h2>${projectCreateForm()}</section>` : '') +
      (s.projects.length
        ? s.projects
            .map((x) => {
              const memberCount = s.people.filter((person) => person.project === x.id).length
              return `<section class="row"><div><h2>${esc(x.name)}</h2><div class="muted">${approvals(x)} of 11 approved · ${memberCount} client ${memberCount === 1 ? 'member' : 'members'}</div></div>${btn('Open project →', `go(-2,'${esc(x.id)}')`, 'primary')}</section>`
            })
            .join('')
        : '<section><p class="muted">No client projects yet. Create your first project above to invite a client.</p></section>')
    return
  }

  document.title = `${p.name} | Kelp’s Brand Studio`
  const count = approvals(p)
  const team = s.people.filter((x) => !x.project || x.project === pid)

  const openBookIcon =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4.5h6.5a3.5 3.5 0 0 1 3.5 3.5v12a2.5 2.5 0 0 0-2.5-2.5H2z"/><path d="M22 4.5h-6.5A3.5 3.5 0 0 0 12 8v12a2.5 2.5 0 0 1 2.5-2.5H22z"/></svg>'

  const hamburgerIcon =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

  const navStepsHtml =
    `<b>${count} / 11 approved</b><progress max="11" value="${count}"></progress>` +
    btn(`${openBookIcon}<span>Introduction / How To</span>`, 'go(-2)', `introNav${i === -2 ? ' active' : ''}`) +
    PAGES.map(
      (x, n) =>
        (n === 0 ? '<small>01 / Strategy</small>' : n === 6 ? '<small>02 / Identity</small>' : '') +
        btn(
          (p.final?.[n]
            ? '<svg width="26" height="26" viewBox="0 0 28 28" style="vertical-align:middle;margin-right:4px;flex:none" role="img" aria-label="Approved"><circle cx="14" cy="14" r="14" fill="#5547df"/><path d="M4.5 14l4.5 5 8-10 M12 16l3 3 8-10" fill="none" stroke="white" stroke-width="2.9" stroke-linejoin="round" stroke-linecap="round"/></svg> '
            : p.entries?.[n]?.[id]
              ? '<svg width="26" height="26" viewBox="0 0 28 28" style="vertical-align:middle;margin-right:4px;flex:none" role="img" aria-label="Submitted"><circle cx="14" cy="14" r="14" fill="#0b9c49"/><path d="M7 14l5 5 9-10" fill="none" stroke="white" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg> '
              : `<span style="color:#54585E">${String(n + 1).padStart(2, '0')}</span> `) +
            x[0] +
            visibilityEye(p, n, staff),
          `go(${n})`,
          i === n ? 'active' : ''
        )
    ).join('') +
    '<div class="navLegend"><span style="color:#08783d"><svg width="16" height="16" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14" fill="#0b9c49"/><path d="M7 14l5 5 9-10" fill="none" stroke="white" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>Submitted</span><span style="color:#5547df"><svg width="16" height="16" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14" fill="#5547df"/><path d="M4.5 14l4.5 5 8-10 M12 16l3 3 8-10" fill="none" stroke="white" stroke-width="2.9" stroke-linejoin="round" stroke-linecap="round"/></svg>Approved</span></div>'

  const menuActionsHtml =
    btn('Project team', 'go(-1)', i === -1 ? 'active' : '') +
    (staff ? btn('Identity checklist', 'go(-3)', i === -3 ? 'active' : '') : '') +
    (staff ? btn('Export Kelp recommendations PDF', 'exportKelpPdf()', i === 12 ? 'active' : '') : '')

  root.innerHTML =
    `<div id="projectShell" class="projectShell${mobileMenuOpen ? ' menuOpen' : ''}">` +
    `<div class="row projectHeader noprint"><h2>${esc(p.name)}</h2>` +
    `<nav class="projectActions">${menuActionsHtml}${btn('View toolkit →', 'go(11)', 'primary')}</nav></div>` +
    `<div class="mobileStickyWrap noprint"><div class="mobileStickyBar">` +
    `<button id="mobileMenuBtn" type="button" class="mobileMenuBtn" aria-expanded="${mobileMenuOpen}" aria-controls="mobileNavDrawer" onclick="toggleMobileMenu()">${hamburgerIcon}<span class="menuLabel">${mobileMenuOpen ? 'Close menu' : 'Menu'}</span></button>` +
    `${btn('View toolkit →', 'go(11)', 'primary')}</div>` +
    `<div id="mobileNavDrawer" class="mobileDrawer"><div class="mobileDrawerActions">${menuActionsHtml}</div>${navStepsHtml}</div></div>` +
    `<div class="layout"><div class="studioSide noprint"><aside>${navStepsHtml}</aside>${roleCard(p, u, dm, staff)}</div><div id="work"></div></div></div>`

  const w = el('work')
  if (i === -3 && staff) {
    w.innerHTML = production(p)
    return
  }
  if (i === -2) {
    w.innerHTML = welcome(p, u, dm, staff)
    return
  }
  if (i === -1) {
    w.innerHTML =
      `<section><div class="row"><h2>Project team</h2>${btn('Refresh progress', 'refresh()')}</div><p>Each number represents one exercise. Green means shared, gray means open, and purple means the decision maker approved it before this person responded. Private drafts don’t count.</p>` +
      team.map((x) => memberProgress(p, x, staff)).join('') +
      (staff
        ? `<h2>Add team member</h2><p>Invite a client stakeholder, decision maker, or Kelp teammate. We’ll email them a one-click sign-in link right away.</p>${inviteForm()}${invitePanel()}`
        : '') +
      `</section>${btn('Start working →', 'go(0)')}`
    return
  }
  if (i === 11) {
    w.innerHTML = renderToolkit(p)
    return
  }
  if (i === 12 && staff) {
    w.innerHTML = renderKelpRecommendations(p, team)
    return
  }

  const [title, , help] = PAGES[i]
  const entries = p.entries?.[i] || {}
  const final = p.final?.[i]
  const unlocked = Boolean(entries[id] || final)
  const early = Boolean(p.guides?.[i]?.[id])
  const guideButton = earlyToggle(u.role, entries[id], final, early)
  const preview = !unlocked
    ? Object.keys(entries)
        .map(
          (k) =>
            `<section><small>Kelp suggestion · ${esc(who(k).name)}</small><p>Use this as a starting point or propose a different direction.</p>${answer(i, entries[k])}${copyButton(k, 'mine')}</section>`
        )
        .join('')
    : ''

  if (i === 8) {
    if (dm && !final && localStorage.getItem(draft('decision'))) {
      localStorage.setItem(draft('mine'), localStorage.getItem(draft('decision')))
      localStorage.removeItem(draft('decision'))
    }
    const chartEntries = dm ? { ...p.teamScores, ...entries } : entries
    const panel = final
      ? `<section class="decision"><h2>Approved direction</h2><p>${esc(final.v[0])}</p><b>Approved by ${esc(who(final.id).name)} · ${esc(final.date.slice(0, 10))}</b>${dm ? `<div class="actions">${btn('Reopen for edits', 'reopen()')}</div>` : ''}</section>`
      : `<section><h2>${dm ? 'Final direction' : 'Your perspective'}</h2>${fields('mine', entries[id])}<div class="actions">${btn(entries[id] ? 'Update response' : 'Share with team', "save('mine')", 'primary')}${dm ? btn('Approve direction', 'approveSpectrum()', 'green') : guideButton}</div></section>`

    w.innerHTML =
      `<section class="hint"><small>Step 9 of 11</small><h1>${title}</h1><p>${help}</p></section>` +
      researchCard(p, i, staff) +
      panel +
      `<nav>${i ? btn('← Back', `go(${i - 1})`) : btn('← Introduction', 'go(-2)')}${btn(
        i === 10 ? 'Review toolkit →' : `Next · ${PAGES[i + 1][0]} →`,
        `go(${i + 1})`,
        'primary'
      )}</nav>` +
      furtherReading(i)
    w.querySelector('.hint').insertAdjacentHTML('afterend', spectrum(team, chartEntries, final, dm))
    bindPins()
    return
  }

  w.innerHTML =
    `<section class="hint"><small>Step ${i + 1} of 11</small><h1>${title}</h1><p>${help}</p></section>` +
    researchCard(p, i, staff) +
    ([6, 9].includes(i) ? logoContext(p, staff) : '') +
    preview +
    (final
      ? ''
      : `<section>${identity(u)}<h2>${staff ? 'Kelp recommendation' : 'Your perspective'}</h2><p>Share when ready. You can update your response until approval.</p>${fields('mine', entries[id])}<div class="actions">${btn(entries[id] ? 'Update response' : 'Share with team', "save('mine')", 'primary')}${guideButton}</div></section>`) +
    (!unlocked
      ? `<section><b>Independent response</b><p>Share your answer to see the team’s responses for this exercise. Your draft stays in this browser until then.</p></section>`
      : `<section><div class="row"><h2>Team input · ${Object.keys(entries).length}</h2>${btn('Refresh responses', 'refresh()')}</div>` +
        (final && !entries[id] ? [] : team)
          .map((x) =>
            entries[x.id]
              ? `<details open class="teamReply" style="--ink:${color(x)}"><summary>${identity(x)}</summary><div class="replyBody">${answer(i, entries[x.id], false, true)}${dm && !final ? copyButton(x.id, 'decision') : ''}</div></details>`
              : `<div class="roster">${identity(x, ' · Waiting')}</div>`
          )
          .join('') +
        `</section><section class="decision"><h2>${final ? 'Approved direction' : 'Final direction'}</h2>` +
        (final
          ? `${answer(i, final.v, true)}<p class="approval">Approved by ${esc(who(final.id).name)} · Decision Maker · ${esc(final.date.slice(0, 10))}</p>${dm ? btn('Reopen for edits', 'reopen()') : ''}`
          : dm
            ? (i === 0
                ? `<p>Your shared answers start this draft. Edit the wording below or use a teammate’s response. Approval adds these three answers to the toolkit.</p><div class="copyAction">${btn('Use my shared answers', `copyResponse(this,'${id}','decision')`)}</div>`
                : '<p>Review the responses above. Copy one or combine ideas below. Only the approved version will appear in the toolkit.</p>') +
              fields('decision', i === 0 ? entries[id] : []) +
              btn('Approve direction', "save('decision')", 'green')
            : '<p>The decision maker will refine and approve this section here.</p>') +
        '</section>') +
    (!unlocked && dm && i === 0
      ? '<section class="decision"><h2>Final direction</h2><p>Share your perspective above to start your decision draft. You can then review the team’s responses and approve the wording.</p></section>'
      : '') +
    `<nav>${i ? btn('← Back', `go(${i - 1})`) : btn('← Introduction', 'go(-2)')}${btn(
      i === 10 ? 'Review toolkit →' : `Next · ${PAGES[i + 1][0]} →`,
      `go(${i + 1})`,
      'primary'
    )}</nav>` +
    furtherReading(i)
}

Object.assign(window, {
  el,
  go,
  toggleMobileMenu,
  exportKelpPdf,
  refresh,
  suggest,
  revealPersona,
  updateLogos,
  useTraits,
  toggleLine,
  syncOptions,
  changeAction,
  cache,
  copyButton,
  copyResponse,
  approveSpectrum,
  save,
  reopen,
  submitSignIn,
  leaveProject,
  createProject,
  inviteMember,
  resendMemberInvite,
  removeProjectMember,
  copyInviteLink,
  copyInviteMessage,
  clearInvite,
  profilePhoto,
  saveResearchNote,
  clearResearchNote,
  guidance,
  saveProduction,
})

async function boot() {
  const params = new URLSearchParams(window.location.search)
  const magic = params.get('magic')
  if (magic) {
    el('root').innerHTML =
      '<section class="authCard"><small>Kelp’s Brand Studio</small><h1>Signing you in…</h1><p>Verifying your one-click sign-in link.</p></section>'
    window.history.replaceState(null, '', window.location.pathname)
    try {
      const data = await verifyMagicLink(magic)
      applyServerState(data, { keepProject: false })
      i = -2
      render()
      note('Signed in')
      return
    } catch (err) {
      renderSignIn(err.message)
      return
    }
  }

  await refresh()
}

boot()
