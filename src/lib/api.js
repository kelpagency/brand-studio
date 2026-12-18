async function postJson(url, body = {}) {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || data.error) {
    const err = new Error(data.error || `Request failed (${response.status})`)
    err.status = response.status
    throw err
  }
  return data
}

export function requestMagicLink(email) {
  return postJson('/api/auth/request', { email })
}

export function verifyMagicLink(token) {
  return postJson('/api/auth/verify', { token })
}

export function logoutSession() {
  return postJson('/api/auth/logout', {})
}

export function studioApi(action = {}) {
  return postJson('/api/studio', action)
}
