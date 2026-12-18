import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import authRequest from '../netlify/functions/auth-request.mjs'
import authVerify from '../netlify/functions/auth-verify.mjs'
import authLogout from '../netlify/functions/auth-logout.mjs'
import studioHandler from '../netlify/functions/studio.mjs'

function makeRequest(url, { method = 'POST', body, cookie } = {}) {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (cookie) headers.set('Cookie', cookie)
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
}

function extractCookie(response) {
  const setCookie = response.headers.get('set-cookie') || ''
  return setCookie.split(';')[0]
}

test('full magic-link auth + invite + client response flow', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'brand-studio-test-'))
  process.env.BRAND_STUDIO_DATA_DIR = tempDir
  process.env.SESSION_SECRET = 'test-session-secret-with-plenty-of-entropy'
  process.env.ADMIN_EMAILS = 'Luke Kenney <luke@kelp.agency>'
  delete process.env.RESEND_API_KEY
  delete process.env.NETLIFY

  try {
    // 1. Unauthenticated call to /api/studio fails with 401
    const unauth = await studioHandler(makeRequest('http://localhost:8888/api/studio', { body: {} }))
    assert.equal(unauth.status, 401)

    // 2. Luke requests a magic link
    const reqRes = await authRequest(
      makeRequest('http://localhost:8888/api/auth/request', {
        body: { email: 'luke@kelp.agency' },
      })
    )
    assert.equal(reqRes.status, 200)
    const reqJson = await reqRes.json()
    assert.equal(reqJson.ok, true)
    assert.ok(reqJson.devMagicUrl, 'Expected devMagicUrl in local test mode')

    const adminToken = new URL(reqJson.devMagicUrl).searchParams.get('magic')
    assert.ok(adminToken)

    // 3. Luke verifies the magic link and gets a signed HttpOnly session cookie
    const verifyRes = await authVerify(
      makeRequest('http://localhost:8888/api/auth/verify', {
        body: { token: adminToken },
      })
    )
    assert.equal(verifyRes.status, 200)
    const adminCookie = extractCookie(verifyRes)
    assert.match(adminCookie, /^kbs_session=/)

    // Token is single-use: second verification fails
    const replayRes = await authVerify(
      makeRequest('http://localhost:8888/api/auth/verify', {
        body: { token: adminToken },
      })
    )
    assert.equal(replayRes.status, 401)

    // 4. Luke creates a client project
    const createRes = await studioHandler(
      makeRequest('http://localhost:8888/api/studio', {
        cookie: adminCookie,
        body: { op: 'create', name: 'Harbor Coffee', logoKind: 'new', logos: [] },
      })
    )
    assert.equal(createRes.status, 200)
    const createdState = await createRes.json()
    assert.equal(createdState.projects.length, 1)
    const projectId = createdState.projects[0].id

    // 5. Luke invites a client Decision Maker and gets back a magic invite URL
    const inviteRes = await studioHandler(
      makeRequest('http://localhost:8888/api/studio', {
        cookie: adminCookie,
        body: {
          op: 'invite',
          p: projectId,
          name: 'Claire Client',
          email: 'claire@harborcoffee.com',
          role: 'Decision Maker',
        },
      })
    )
    assert.equal(inviteRes.status, 200)
    const inviteJson = await inviteRes.json()
    assert.ok(inviteJson.invite?.url)

    const clientToken = new URL(inviteJson.invite.url).searchParams.get('magic')
    assert.ok(clientToken)

    // 6. Client clicks magic link and signs in directly to Harbor Coffee
    const clientVerify = await authVerify(
      makeRequest('http://localhost:8888/api/auth/verify', {
        body: { token: clientToken },
      })
    )
    assert.equal(clientVerify.status, 200)
    const clientCookie = extractCookie(clientVerify)
    const clientState = await clientVerify.json()
    assert.equal(clientState.activeProjectId, projectId)
    assert.equal(clientState.projects.length, 1)
    assert.equal(clientState.projects[0].name, 'Harbor Coffee')

    // 7. Client answers Exercise 1 (Starting point)
    const saveRes = await studioHandler(
      makeRequest('http://localhost:8888/api/studio', {
        cookie: clientCookie,
        body: {
          op: 'save',
          p: projectId,
          i: 0,
          v: [
            'Harbor Coffee roasts small-batch coastal coffee.',
            'Launching online subscriptions.',
            'Friendly, unpretentious specialty coffee.',
          ],
        },
      })
    )
    assert.equal(saveRes.status, 200)
    const savedState = await saveRes.json()
    assert.equal(
      savedState.projects[0].entries[0][clientState.id][0],
      'Harbor Coffee roasts small-batch coastal coffee.'
    )

    // 8. Logout clears session cookie
    const logoutRes = await authLogout(makeRequest('http://localhost:8888/api/auth/logout', { cookie: clientCookie }))
    assert.equal(logoutRes.status, 200)
    assert.match(logoutRes.headers.get('set-cookie') || '', /Max-Age=0/)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
})
